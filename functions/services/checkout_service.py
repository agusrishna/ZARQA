import time
import uuid

from google.cloud import firestore

from adapters import biteship
from shared.config import RESERVATION_TTL_HOURS
from shared.firestore_client import db
from services.stock_service import InsufficientStockError, find_variant, with_reserved_delta


class CheckoutError(Exception):
    pass


def _resolve_voucher(transaction, voucher_code: str | None, subtotal: int) -> tuple[dict | None, int]:
    """Reads and validates a voucher inside the transaction's read phase.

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
    if voucher.get('expiresAt', 0) < time.time() * 1000:
        raise CheckoutError('Voucher sudah kedaluwarsa')
    if subtotal < voucher.get('minSpend', 0):
        raise CheckoutError('Belanja belum memenuhi syarat minimum voucher')

    if voucher['discountType'] == 'percentage':
        discount = subtotal * voucher['discountValue'] / 100
        if voucher.get('maxDiscount'):
            discount = min(discount, voucher['maxDiscount'])
    else:
        discount = voucher['discountValue']

    discount = int(min(discount, subtotal))
    return voucher, discount


def validate_courier(courier: dict, destination_district_id: str, total_weight_grams: int) -> dict:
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

    rates = biteship.get_rates(destination_district_id, max(total_weight_grams, 1))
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
        raise CheckoutError(f'Ekspedisi {courier_code} tidak tersedia untuk alamat ini')

    expected_price = int(matching['price'])
    actual_price = courier.get('price')

    if not isinstance(actual_price, (int, float)) or float(actual_price) != float(expected_price):
        raise CheckoutError(
            f'Ongkir tidak sesuai: server {expected_price}, client {actual_price}'
        )

    return matching


@firestore.transactional
def _run_checkout_transaction(
    transaction,
    uid: str,
    items_input: list[dict],
    shipping: dict,
    courier: dict,
    destination_district_id: str,
    voucher_code: str | None = None,
) -> dict:
    order_id = f'ORD-{uuid.uuid4().hex[:12].upper()}'
    order_ref = db.collection('orders').document(order_id)

    # --- READ PHASE — every read must happen before any write in a
    # Firestore transaction, so we resolve all products/costs up front. ---
    reads = []
    for item in items_input:
        product_ref = db.collection('products').document(item['productId'])
        product_snap = product_ref.get(transaction=transaction)
        if not product_snap.exists:
            raise CheckoutError(f'Product {item["productId"]} not found')
        cost_snap = product_ref.collection('costs').document('current').get(transaction=transaction)
        reads.append((item, product_ref, product_snap, cost_snap))

    order_items = []
    item_costs = []
    subtotal = 0
    hpp_total = 0
    total_weight = 0
    staged_variant_updates: dict = {}

    for item, product_ref, product_snap, cost_snap in reads:
        data = product_snap.to_dict()
        variants = data.get('variants', [])
        variant = find_variant(variants, item['sku'])
        if variant is None:
            raise CheckoutError(f'SKU {item["sku"]} not found on product {product_ref.id}')

        qty = int(item['quantity'])
        if qty < 1:
            raise CheckoutError(f'Invalid quantity for SKU {item["sku"]}')
        total_weight += int(variant.get('weight_grams', 0)) * qty
        if (variant['stock'] - variant['reserved']) < qty:
            raise InsufficientStockError(item['sku'])

        # Server is the only source of truth for price — any client-sent
        # price is ignored entirely, preventing checkout price manipulation.
        price = data['price']
        hpp = cost_snap.to_dict().get('base_hpp', 0) if cost_snap.exists else 0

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
            'image': (data.get('images') or [''])[0],
        })
        item_costs.append({'sku': variant['sku'], 'hpp_at_purchase': hpp})

        current_variants = staged_variant_updates.get(product_ref, variants)
        staged_variant_updates[product_ref] = with_reserved_delta(current_variants, item['sku'], qty)

    # Voucher lookup also happens in the read phase (Firestore transactions
    # require all reads before any write) — discount is server-computed,
    # never taken from the client.
    voucher, discount = _resolve_voucher(transaction, voucher_code, subtotal)

    # Shipping fee is validated server-side against live Biteship rates —
    # the client-provided price is never used directly.
    validated_courier = validate_courier(courier, destination_district_id, total_weight)
    shipping_fee = int(validated_courier['price'])
    total = subtotal + shipping_fee - discount
    net_profit = subtotal - hpp_total
    now = firestore.SERVER_TIMESTAMP
    reservation_expires_at = time.time() + RESERVATION_TTL_HOURS * 3600
    product_ids = list({item['productId'] for item in order_items})

    # --- WRITE PHASE ---
    for product_ref, new_variants in staged_variant_updates.items():
        transaction.update(product_ref, {'variants': new_variants})

    financials = {'subtotal': subtotal, 'shipping_fee': shipping_fee, 'total': total}
    if discount:
        financials['discount'] = discount

    transaction.set(order_ref, {
        'id': order_id,
        'userId': uid,
        'items': order_items,
        'productIds': product_ids,
        'financials': financials,
        'shipping': {
            'courier': courier['courier_code'],
            'courier_service': courier.get('courier_service_code', ''),
            'status': 'pending',
            'customer_name': shipping['customer_name'],
            'phone': shipping['phone'],
            'address': shipping['address'],
        },
        'payment': {'method': 'midtrans', 'status': 'pending'},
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
        'order_items': order_items,
        'customer_name': shipping['customer_name'],
        'phone': shipping['phone'],
    }


def run_checkout(
    uid: str,
    items_input: list[dict],
    shipping: dict,
    courier: dict,
    destination_district_id: str,
    voucher_code: str | None = None,
) -> dict:
    transaction = db.transaction()
    return _run_checkout_transaction(
        transaction, uid, items_input, shipping, courier, destination_district_id, voucher_code
    )
