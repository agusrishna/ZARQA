import datetime
import time
import uuid
import hashlib
import json

from google.api_core.exceptions import Aborted
from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from adapters import biteship
from services.checkout_timing import CheckoutTiming
from shared.config import RESERVATION_TTL_HOURS
from shared.firestore_client import db
from services.loyalty import LoyaltyError, points_below_cost, read_redeem, stage_redeem
from services.preorder import order_preorder, preorder_days
from services.purchase_limit import (BUYER_ORDERS_SCANNED, PurchaseLimitError, buyer_limit, check_buyer_limits,
                                     check_purchase_limits, units_bought)
from services.shipping_settings import auto_call_minutes, clean_point, load_shipping_settings
from services.cod import CodError, check_buyer, check_total, cod_fee
from services.bundles import active_bundles, below_cost_with_voucher, bundle_lines, bundle_savings
from shared.transactions import transact
from services.flash_sale import claim_patch, flash_price, promo_price, unit_price
from services.stock_service import InsufficientStockError, find_variant, with_reserved_delta
from services.warehouses import load_warehouses, origin_of, pick_warehouse, with_origin
from services.voucher_scope import in_scope, scoped_base


class CheckoutError(Exception):
    pass


class ShippingQuoteChangedError(CheckoutError):
    pass


def _resolve_voucher(transaction, voucher_code: str | None, subtotal: int,
                     shipping_fee: int | None = None, order_items=None, bundle_discount: int = 0) -> tuple[dict | None, int]:
    """Reads and validates a voucher inside the transaction's read phase.

    An order takes at most one goods voucher and one shipping voucher. Passing
    shipping_fee asks for the shipping one: its discount comes off the fee,
    while the minimum spend still counts goods.

    Returns (voucher_dict_or_None, discount). Never trusts a client-computed
    discount value — the amount is always derived here from the voucher doc.
    """
    if not voucher_code:
        return None, 0

    voucher_ref = db.collection('vouchers').document(voucher_code.upper())
    voucher_snap = voucher_ref.get(transaction=transaction)
    if not voucher_snap.exists:
        raise CheckoutError('Voucher tidak ditemukan')

    voucher = voucher_snap.to_dict()
    if not voucher.get('isActive'):
        raise CheckoutError('Voucher tidak aktif')
    if voucher.get('kind', 'goods') != ('goods' if shipping_fee is None else 'shipping'):
        raise CheckoutError('Jenis voucher tidak sesuai. Pilih ulang voucher.')
    expires_at = voucher.get('expiresAt')
    if type(expires_at) is not int or expires_at <= time.time() * 1000:
        raise CheckoutError('Voucher sudah kedaluwarsa')
    minimum = voucher.get('minSpend', 0)
    value = voucher.get('discountValue')
    maximum = voucher.get('maxDiscount', 0)
    kind = voucher.get('discountType')
    if (type(minimum) is not int or minimum < 0
            or type(value) is not int or value <= 0
            or type(maximum) is not int or maximum < 0
            or kind not in ('percentage', 'fixed')
            or (kind == 'percentage' and value > 100)):
        raise CheckoutError('Nilai voucher tidak valid')
    reserved = voucher.get('reservedCount', 0)
    redeemed = voucher.get('redeemedCount', 0)
    usage_limit = voucher.get('usageLimit')
    if (type(reserved) is not int or reserved < 0
            or type(redeemed) is not int or redeemed < 0
            or (usage_limit is not None and (type(usage_limit) is not int or usage_limit <= 0))):
        raise CheckoutError('Kuota voucher tidak valid')
    if usage_limit is not None and reserved + redeemed >= usage_limit:
        raise CheckoutError('Kuota voucher habis')
    if voucher.get('scope') is not None:
        subtotal = scoped_base(voucher, order_items or [], bundle_discount)
        if subtotal <= 0:
            raise CheckoutError('Voucher tidak berlaku untuk barang di pesanan ini')
    if subtotal < minimum:
        raise CheckoutError('Belanja belum memenuhi syarat minimum voucher')

    base = subtotal if shipping_fee is None else shipping_fee
    if kind == 'percentage':
        discount = base * value // 100
        if maximum:
            discount = min(discount, maximum)
    else:
        discount = value

    discount = min(discount, base)
    return voucher, discount


def choose_origin(items):
    """The extra warehouse these items ship from, or None for the main one."""
    warehouses = load_warehouses(db)
    if not warehouses:
        return None
    items = normalize(items)
    refs = _product_refs(items)
    products = {s.id: s.to_dict() for s in db.get_all(list(refs.values()), field_paths=['variants']) if s.exists}
    lines = [(find_variant((products.get(i['productId']) or {}).get('variants', []), i['sku']), i['quantity']) for i in items]
    if any(variant is None for variant, _ in lines):
        return None
    return origin_of(pick_warehouse(lines, warehouses))


def validate_courier(courier: dict, destination_district_id: str, packages: list[dict],
                     point: dict | None = None, origin: dict | None = None) -> dict:
    """Validates the client-selected courier against live Biteship rates.

    The client picks a courier from the list returned by calculate_shipping,
    but that list is not authoritative — the price is re-fetched here so a
    tampered client payload cannot set an arbitrary shipping fee.
    """
    if not isinstance(courier, dict):
        raise CheckoutError('Ekspedisi tidak valid')

    courier_code = courier.get('courier_code')
    service_code = courier.get('courier_service_code', '')

    if not isinstance(courier_code, str) or not courier_code.strip():
        raise CheckoutError('Ekspedisi tidak valid')

    settings = with_origin(load_shipping_settings(db=db), origin)
    # Passed only when the owner saved settings, so the call stays the same otherwise.
    rates = biteship.get_rates(destination_district_id, packages, *([settings, point] if settings else []))
    matching = next(
        (
            rate
            for rate in rates
            if rate.get('courier_code') == courier_code
            and rate.get('courier_service_code') == service_code
        ),
        None,
    )

    if matching is None:
        raise ShippingQuoteChangedError(f'Ekspedisi {courier_code} tidak tersedia untuk alamat ini')

    expected_price = int(matching['price'])
    actual_price = courier.get('price')

    if type(actual_price) is not int or actual_price != expected_price or expected_price < 0:
        raise ShippingQuoteChangedError(
            f'Ongkir tidak sesuai: server {expected_price}, client {actual_price}'
        )

    minutes = auto_call_minutes(settings, courier_code, service_code)
    return {**matching, 'auto_call_minutes': minutes} if minutes else matching


def normalize(items):
    if not isinstance(items, list) or not 1 <= len(items) <= 100:
        raise CheckoutError('Keranjang tidak valid')
    grouped = {}
    for item in items:
        if not isinstance(item, dict):
            raise CheckoutError('Item tidak valid')
        pid, sku, qty = (item.get(k) for k in ('productId', 'sku', 'quantity'))
        if not all(isinstance(x, str) and x.strip() for x in (pid, sku)) or '/' in pid:
            raise CheckoutError('Produk atau SKU tidak valid')
        if type(qty) is not int or qty < 1:
            raise CheckoutError('Jumlah tidak valid')
        grouped[pid, sku] = grouped.get((pid, sku), 0) + qty
    return [{'productId': p, 'sku': s, 'quantity': q} for (p, s), q in sorted(grouped.items())]


def weight_of(product, variant):
    weight = variant.get('weight_grams', product.get('weight_grams'))
    if type(weight) is not int or weight <= 0:
        raise CheckoutError('Berat produk tidak valid')
    return weight


def dimensions_of(product):
    """Packed size of one unit in cm, or {} when the shop has not filled it in."""
    size = product.get('dimensions_cm')
    if not isinstance(size, dict):
        return {}
    size = {key: size.get(key) for key in ('length', 'width', 'height')}
    return size if all(type(value) is int and 0 < value <= 200 for value in size.values()) else {}


def package(product, variant, quantity):
    price = unit_price(product, variant)
    if type(price) is not int or price <= 0:
        raise CheckoutError('Harga produk tidak valid')
    return {'name': product['name'], 'value': price,
            'weight': weight_of(product, variant), 'quantity': quantity, **dimensions_of(product)}


def _product_refs(items):
    return {pid: db.collection('products').document(pid)
            for pid in dict.fromkeys(item['productId'] for item in items)}


def shipment_items(items):
    items = normalize(items)
    refs = _product_refs(items)
    snapshots = db.get_all(
        list(refs.values()), field_paths=['isActive', 'name', 'price', 'weight_grams', 'dimensions_cm', 'variants'],
    )
    products = {snapshot.id: snapshot.to_dict() for snapshot in snapshots if snapshot.exists}
    packages = []
    for item in items:
        product = products.get(item['productId'], {})
        variant = find_variant(product.get('variants', []), item['sku'])
        if not product.get('isActive') or not variant:
            raise CheckoutError('Produk tidak tersedia')
        packages.append(package(product, variant, item['quantity']))
    return packages


def snap_items(result):
    # Midtrans takes at most 50 characters for both; the end of a SKU names the variant.
    lines = [{'id': item['sku'][-50:], 'price': item['price_at_purchase'],
              'quantity': item['quantity'], 'name': item['name'][:50]}
             for item in result['order_items']]
    for name, price in [('Ongkir', result['shipping_fee']), ('Voucher', -result['discount']),
                        ('Voucher ongkir', -result.get('shipping_discount', 0)),
                        ('Paket hemat', -result.get('bundle_discount', 0)),
                        ('Poin', -result.get('points_discount', 0))]:
        if price:
            lines.append({'id': name, 'name': name, 'quantity': 1, 'price': price})
    if sum(line['price'] * line['quantity'] for line in lines) != result['total']:
        raise CheckoutError('Total pembayaran tidak cocok')
    return lines


def replay(order, fingerprint):
    if order.get('requestHash') != fingerprint:
        raise CheckoutError('Permintaan checkout sudah berubah')
    payment = order['payment']
    token = payment.get('snap_token')
    if payment.get('method') == 'cod' and payment['status'] in ('pending', 'cod'):
        return {'order_id': order['id'], 'snap_token': None, 'replayed': True}
    if payment['status'] != 'pending' or order.get('status') != 'awaiting_payment':
        raise CheckoutError(f"Periksa status pesanan {order['id']} sebelum mencoba lagi")
    if token or payment.get('instructions'):
        return {'order_id': order['id'], 'snap_token': token, 'replayed': True}
    # Only a Snap request Midtrans rejected outright may be sent again: after a
    # timeout the transaction may already exist, so that order waits for review.
    if not payment.get('snap_rejected') or order.get('reservation_expires_at', 0) < time.time() + 300:
        raise CheckoutError(f"Periksa status pesanan {order['id']} sebelum mencoba lagi")
    return order_result(order)


def order_result(order):
    """What a payment request needs, rebuilt from a stored order."""
    financials, shipping = order['financials'], order['shipping']
    return {
        'order_id': order['id'],
        'snap_token': None,
        'total': financials['total'],
        'shipping_fee': financials['shipping_fee'],
        'discount': financials.get('discount', 0),
        'shipping_discount': financials.get('shipping_discount', 0),
        'bundle_discount': financials.get('bundle_discount', 0),
        'points_discount': financials.get('points_discount', 0),
        'order_items': order['items'],
        'customer_name': shipping['customer_name'],
        'phone': shipping['phone'],
        'reservation_expires_at': order['reservation_expires_at'],
    }


def _buyer_units(transaction, uid, product_ids):
    """Units of each product in the buyer's earlier orders, read inside the checkout transaction."""
    bought = {}
    for pid in product_ids:
        orders = (db.collection('orders')
                  .where(filter=FieldFilter('userId', '==', uid))
                  .where(filter=FieldFilter('productIds', 'array_contains', pid))
                  .limit(BUYER_ORDERS_SCANNED))
        bought[pid] = units_bought((doc.to_dict() for doc in transaction.get(orders)), pid)
    return bought


def _run_checkout_transaction(transaction, uid, items_input, shipping, courier,
                              quoted_packages, voucher_code, order_ref, fingerprint, expected_total, points=None,
                              shipping_voucher_code=None, cod=None, origin=None):
    order_id = order_ref.id
    existing = order_ref.get(transaction=transaction)
    if existing.exists:
        return replay(existing.to_dict(), fingerprint)
    products = _product_refs(items_input)
    costs = {pid: ref.collection('costs').document('current') for pid, ref in products.items()}
    snapshots = db.get_all([*products.values(), *costs.values()], transaction=transaction)
    by_path = {snapshot.reference.path: snapshot for snapshot in snapshots if snapshot.exists}

    order_items = []
    item_costs = []
    subtotal = 0
    hpp_total = 0
    packages = []
    staged_variant_updates: dict = {}
    flash_claims: dict = {}
    now_utc = datetime.datetime.now(datetime.timezone.utc)

    product_data = {pid: (by_path[ref.path].to_dict() if ref.path in by_path else {}) for pid, ref in products.items()}
    try:
        check_purchase_limits(items_input, product_data)
        capped = [pid for pid, data in product_data.items() if buyer_limit(data) is not None]
        if capped:
            check_buyer_limits(items_input, product_data, _buyer_units(transaction, uid, capped))
    except PurchaseLimitError as exc:
        raise CheckoutError(str(exc)) from exc
    for item in items_input:
        pid = item['productId']
        product_ref = products[pid]
        product_snap = by_path.get(product_ref.path)
        data = product_snap.to_dict() if product_snap else {}
        if not data.get('isActive'):
            raise CheckoutError('Produk tidak tersedia')
        cost_snap = by_path.get(costs[pid].path)
        variants = data.get('variants', [])
        variant = find_variant(variants, item['sku'])
        if variant is None:
            raise CheckoutError(f'SKU {item["sku"]} not found on product {product_ref.id}')

        qty = int(item['quantity'])
        if qty < 1:
            raise CheckoutError(f'Invalid quantity for SKU {item["sku"]}')
        shipping_item = package(data, variant, qty)
        packages.append(shipping_item)
        if (variant['stock'] - variant['reserved']) < qty:
            raise InsufficientStockError(item['sku'])

        # Server is the only source of truth for price — any client-sent
        # price is ignored entirely, preventing checkout price manipulation.
        # A live flash sale lowers the price while its quota lasts.
        claimed = flash_claims.get(product_ref, {})
        price, flash_id = flash_price(data, qty, sum(claimed.values()), now_utc, variant)
        promo_id = None
        if not flash_id:
            # A scheduled shop discount on this variant, when no flash price applies.
            price, promo_id = promo_price(data, now_utc, variant) or (price, None)
        if type(price) is not int or price <= 0:
            raise CheckoutError('Harga produk tidak valid')
        if flash_id:
            flash_claims[product_ref] = {**claimed, variant['sku']: qty}
        hpp = cost_snap.to_dict().get('base_hpp', 0) if cost_snap else 0

        subtotal += price * qty
        hpp_total += hpp * qty

        order_items.append({
            'productId': product_ref.id,
            'sku': variant['sku'],
            'name': data['name'],
            'size': variant['size'],
            'color': variant['color'],
            'quantity': qty,
            'price_at_purchase': price,
            **({'flash_sale_id': flash_id} if flash_id else {'promo_id': promo_id} if promo_id else {}),
            **({'regular_price': unit_price(data, variant)} if flash_id or promo_id else {}),
            'weight_grams': shipping_item['weight'],
            **({'dimensions_cm': dimensions_of(data)} if dimensions_of(data) else {}),
            **({'preorder_days': preorder_days(data)} if preorder_days(data) else {}),
            'image': (data.get('images') or [''])[0],
        })
        item_costs.append({'sku': variant['sku'], 'hpp_at_purchase': hpp})

        current_variants = staged_variant_updates.get(product_ref, variants)
        staged_variant_updates[product_ref] = with_reserved_delta(
            current_variants, item['sku'], qty, (origin or {}).get('id'))

    # Voucher lookup also happens in the read phase (Firestore transactions
    # require all reads before any write) — discount is server-computed,
    # never taken from the client.
    # Flash sale units do not also count toward bundles.
    bundle_discount, bundles_applied = bundle_savings(active_bundles(db, transaction), bundle_lines(order_items))
    bundle_discount = min(bundle_discount, subtotal)
    # Bundle savings lower the voucher-eligible goods total, including its
    # minimum spend. Both decisions are made inside the same transaction.
    voucher_base = subtotal - bundle_discount
    voucher, discount = _resolve_voucher(transaction, voucher_code, voucher_base, None, order_items, bundle_discount)
    below_cost = below_cost_with_voucher(subtotal, bundle_discount, discount, hpp_total)
    if voucher and voucher.get('scope') is not None:
        # The other goods in the cart must not hide a loss on the scoped ones.
        scoped_hpp = sum(cost['hpp_at_purchase'] * item['quantity'] for item, cost in zip(order_items, item_costs) if in_scope(voucher, item))
        below_cost = below_cost or below_cost_with_voucher(scoped_base(voucher, order_items, bundle_discount), 0, discount, scoped_hpp)
    if below_cost:
        raise CheckoutError('Voucher ini tidak dapat dipakai untuk barang di keranjang. Hapus voucher untuk melanjutkan.')
    # Points come off what is left of the goods after bundles and the voucher.
    try:
        redeem_points, points_discount = read_redeem(db, transaction, uid, points, voucher_base - discount)
    except LoyaltyError as exc:
        raise CheckoutError(str(exc)) from exc
    if points_below_cost(voucher_base - discount, points_discount, hpp_total):
        raise CheckoutError('Poin sebanyak ini tidak dapat dipakai untuk barang di keranjang. Kurangi poin untuk melanjutkan.')

    # Shipping fee is validated server-side against live Biteship rates —
    # the client-provided price is never used directly.
    warehouses = load_warehouses(db) if origin else []
    if origin:
        lines = [(find_variant(product_data[i['productId']].get('variants', []), i['sku']), int(i['quantity'])) for i in items_input]
        if (pick_warehouse(lines, warehouses) or {}).get('id') != origin['id']:
            raise ShippingQuoteChangedError('Stok gudang berubah. Hitung ulang ongkir.')
    if packages != quoted_packages:
        raise ShippingQuoteChangedError('Produk berubah. Hitung ulang ongkir.')
    shipping_fee = courier['price']
    _, shipping_discount = _resolve_voucher(transaction, shipping_voucher_code, voucher_base, shipping_fee, order_items, bundle_discount)
    total = subtotal + shipping_fee - shipping_discount - discount - bundle_discount - points_discount
    if type(total) is not int or total <= 0:
        raise CheckoutError('Total pembayaran tidak valid')
    handling_fee = 0
    if cod:
        handling_fee = cod_fee(total, cod)
        total += handling_fee
        try:
            check_total(total, order_items, cod)
        except CodError as exc:
            raise CheckoutError(str(exc)) from exc
    if expected_total is not None and (type(expected_total) is not int or expected_total != total):
        raise CheckoutError('Total berubah. Periksa kembali pesanan dan konfirmasi ulang.')
    net_profit = subtotal - hpp_total
    now = firestore.SERVER_TIMESTAMP
    reservation_expires_at = time.time() + RESERVATION_TTL_HOURS * 3600
    product_ids = list({item['productId'] for item in order_items})

    # --- WRITE PHASE ---
    for product_ref, new_variants in staged_variant_updates.items():
        patch = {'variants': new_variants}
        if flash_claims.get(product_ref):
            patch.update(claim_patch(product_data[product_ref.id], flash_claims[product_ref]))
        transaction.update(product_ref, patch)
    for code in filter(None, (voucher_code, shipping_voucher_code)):
        transaction.update(db.collection('vouchers').document(code.upper()), {
            'reservedCount': firestore.Increment(1),
        })
    stage_redeem(db, transaction, uid, order_id, redeem_points, points_discount)

    financials = {'subtotal': subtotal, 'shipping_fee': shipping_fee, 'total': total}
    if discount:
        financials['discount'] = discount
    if shipping_discount:
        financials['shipping_discount'] = shipping_discount
    if bundle_discount:
        financials['bundle_discount'] = bundle_discount
    if points_discount:
        financials['points_discount'] = points_discount
    if handling_fee:
        financials['cod_fee'] = handling_fee

    transaction.set(order_ref, {
        'id': order_id,
        'requestHash': fingerprint,
        'userId': uid,
        'items': order_items,
        'productIds': product_ids,
        **({'voucherCode': voucher_code.upper()} if voucher_code else {}),
        **({'shippingVoucherCode': shipping_voucher_code.upper()} if shipping_voucher_code else {}),
        **({'bundles': bundles_applied} if bundles_applied else {}),
        **({'loyalty': {'points': redeem_points, 'value': points_discount}} if redeem_points else {}),
        **order_preorder(order_items),
        'financials': financials,
        'shipping': {
            'courier': courier['courier_code'],
            'courier_service': courier.get('courier_service_code', ''),
            **({'available_collection_method': courier['available_collection_method']}
               if isinstance(courier.get('available_collection_method'), list) else {}),
            **({'auto_call_minutes': courier['auto_call_minutes']} if courier.get('auto_call_minutes') else {}),
            'status': 'pending',
            **({'origin': origin} if origin else {}),
            'customer_name': shipping['customer_name'],
            'phone': shipping['phone'],
            'address': shipping['address'],
        },
        'payment': {'method': 'cod' if cod else 'midtrans', 'status': 'pending'},
        'status': 'awaiting_payment',
        'reservation_expires_at': reservation_expires_at,
        'createdAt': now,
        'updatedAt': now,
    })

    transaction.set(order_ref.collection('internal').document('financials'), {
        'hpp_at_purchase_total': hpp_total,
        'net_profit': net_profit,
        'item_costs': item_costs,
        'createdAt': now,
    })

    return {
        'order_id': order_id,
        'total': total,
        'shipping_fee': shipping_fee,
        'discount': discount,
        'shipping_discount': shipping_discount,
        'bundle_discount': bundle_discount,
        'points_discount': points_discount,
        'order_items': order_items,
        'customer_name': shipping['customer_name'],
        'phone': shipping['phone'],
        'reservation_expires_at': reservation_expires_at,
    }


def run_checkout(
    uid: str,
    items_input: list[dict],
    shipping: dict,
    courier: dict,
    destination_district_id: str,
    voucher_code: str | None = None,
    request_id: str | None = None,
    expected_total: int | None = None,
    timing: CheckoutTiming | None = None,
    points: int | None = None,
    shipping_voucher_code: str | None = None,
    cod: bool = False,
) -> dict:
    timing = timing or CheckoutTiming()
    with timing.measure('validate_input'):
        items = normalize(items_input)
        if not isinstance(shipping, dict) or not isinstance(shipping.get('address'), dict):
            raise CheckoutError('Alamat tidak valid')
        if not isinstance(destination_district_id, str) or not destination_district_id.strip() or (
                shipping['address'].get('district_id') != destination_district_id):
            raise CheckoutError('Kecamatan tidak cocok')
        if not all(isinstance(shipping.get(k), str) and shipping[k].strip() for k in ('customer_name', 'phone')):
            raise CheckoutError('Penerima tidak valid')
        for code in filter(None, (voucher_code, shipping_voucher_code)):
            if not isinstance(code, str) or '/' in code:
                raise CheckoutError('Kode voucher tidak valid')
        if request_id is None:
            request_id = uuid.uuid4().hex
        if not isinstance(request_id, str) or not 16 <= len(request_id) <= 128:
            raise CheckoutError('ID checkout tidak valid')
        digest = hashlib.sha256(json.dumps([uid, request_id]).encode()).hexdigest()
        ref = db.collection('orders').document('ORD-' + digest[:32].upper())
        fields = [uid, items, shipping, courier, voucher_code, expected_total]
        if points:
            fields.append({'points': points})
        if shipping_voucher_code:
            fields.append({'shippingVoucherCode': shipping_voucher_code})
        if cod:
            fields.append({'cod': True})
        payload = json.dumps(fields, sort_keys=True)
        fingerprint = hashlib.sha256(payload.encode()).hexdigest()
    with timing.measure('order_lookup'):
        existing = ref.get()
    if existing.exists:
        return replay(existing.to_dict(), fingerprint)
    with timing.measure('catalog_and_package'):
        packages = shipment_items(items)
    with timing.measure('courier_quote'):
        origin = choose_origin(items)
        validated = validate_courier(courier, destination_district_id, packages, clean_point(shipping['address']),
                                     *([origin] if origin else []))
    try:
        cod_rules = check_buyer(uid, validated) if cod else None
    except CodError as exc:
        raise CheckoutError(str(exc)) from exc
    try:
        with timing.measure('firestore_transaction'):
            # Many buyers on one product queue here; keep trying for some seconds
            # before telling someone to retry while units are still left.
            return transact(_run_checkout_transaction, uid, items, shipping, validated, packages,
                            voucher_code, ref, fingerprint, expected_total, points, shipping_voucher_code, cod_rules,
                            *([origin] if origin else []),
                            attempts=8)
    except Aborted as exc:
        raise CheckoutError('Stok sedang diperbarui. Silakan coba lagi.') from exc
