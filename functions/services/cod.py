"""Cash on delivery (Bayar di Tempat).

An accepted COD order is placed at once: `payment.status` is `cod` and the
goods leave the stock, exactly like a paid order. The courier collects the
total; delivery marks the order paid. An order that ends undelivered owes the
buyer nothing, so no refund exists: stock, vouchers and points go back instead.

zarqa_settings/cod holds the owner's rules. COD is off until the owner turns
it on, because couriers must be enabled for it on the Biteship account.
"""
import time

from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from services.flash_sale import released_sold
from services.loyalty import stage_refund
from services.stock_service import with_restock
from services.webhook_ledger import confirm_cod_order
from shared.firestore_client import db
from shared.transactions import transact

DAY = 24 * 60 * 60
DEFAULTS = {'enabled': False, 'maxTotal': 5_000_000, 'feePermille': 0, 'blockAfter': 2, 'blockDays': 60}
# Biteship refuses more than Rp15.000.000 per parcel.
LIMITS = {'maxTotal': (10_000, 15_000_000), 'feePermille': (0, 100), 'blockAfter': (0, 10), 'blockDays': (1, 365)}


class CodError(Exception):
    """A refusal the buyer or staff can read."""


def clean_settings(data):
    out = dict(DEFAULTS)
    if isinstance(data, dict):
        if isinstance(data.get('enabled'), bool):
            out['enabled'] = data['enabled']
        for key, (low, high) in LIMITS.items():
            if type(data.get(key)) is int and low <= data[key] <= high:
                out[key] = data[key]
    return out


def cod_fee(amount, settings):
    """The buyer's handling fee, rounded up to a whole rupiah."""
    return -(-amount * settings['feePermille'] // 1000)


def rupiah(amount):
    return 'Rp' + f'{amount:,}'.replace(',', '.')


def check_buyer(uid, courier, now=None):
    """The rules, when this buyer may use COD with this courier service."""
    snapshot = db.collection('zarqa_settings').document('cod').get()
    settings = clean_settings(snapshot.to_dict() if snapshot.exists else None)
    if not settings['enabled']:
        raise CodError('Bayar di Tempat (COD) sedang tidak tersedia. Pilih metode lain.')
    if courier.get('available_for_cash_on_delivery') is not True:
        raise CodError('Ekspedisi ini tidak melayani COD. Pilih ekspedisi atau metode lain.')
    if settings['blockAfter']:
        since = (time.time() if now is None else now) - settings['blockDays'] * DAY
        failed = (db.collection('orders').where(filter=FieldFilter('userId', '==', uid))
                  .where(filter=FieldFilter('cod_failed_at', '>=', since)).limit(settings['blockAfter']).get())
        if len(failed) >= settings['blockAfter']:
            raise CodError('COD belum bisa dipakai di akun ini karena ada beberapa paket COD yang tidak diterima. '
                           'Pilih metode lain.')
    return settings


def check_total(total, order_items, settings):
    if any(item.get('preorder_days') for item in order_items):
        raise CodError('Produk Pre-Order tidak bisa dibayar di tempat. Pilih metode lain.')
    if total > settings['maxTotal']:
        raise CodError(f"COD hanya untuk pesanan sampai {rupiah(settings['maxTotal'])}. Pilih metode lain.")


def confirm_cod(order_id):
    """Place the order. Safe to repeat. Raises when the order can no longer be placed."""
    ref = db.collection('orders').document(order_id)
    if ref.get(['payment.status']).get('payment.status') == 'pending':
        confirm_cod_order(order_id)
    if ref.get(['payment.status']).get('payment.status') not in ('cod', 'paid'):
        raise CodError(f'Periksa status pesanan {order_id} sebelum mencoba lagi')


def release_plan(transaction, order, restock):
    """Read what an undelivered COD order gives back; returns the writes as a function.

    restock False leaves the units out: the parcel is not back in the shop yet,
    and staff record what can be sold again."""
    products = {}
    for item in order['items']:
        pid = item['productId']
        if pid not in products:
            ref = db.collection('products').document(pid)
            snapshot = ref.get(transaction=transaction)
            products[pid] = [ref, snapshot.to_dict() if snapshot.exists else None, 0]
        entry = products[pid]
        entry[2] += item['quantity']
        if restock:
            try:
                entry[1] = {**entry[1], 'variants': with_restock(entry[1]['variants'], item['sku'], item['quantity'])}
            except (KeyError, TypeError, ValueError):
                raise CodError('Stok produk berubah, jadi pesanan belum bisa dibatalkan. Hubungi tim ZARQA.') from None
    vouchers = []
    for code in filter(None, (order.get('voucherCode'), order.get('shippingVoucherCode'))):
        ref = db.collection('vouchers').document(code)
        redeemed = (ref.get(transaction=transaction).to_dict() or {}).get('redeemedCount')
        if type(redeemed) is int and redeemed > 0:
            vouchers.append(ref)

    def write():
        for pid, (ref, product, count) in products.items():
            if product is None:
                continue
            patch = {'soldCount': firestore.Increment(-count)}
            if restock:
                patch['variants'] = product['variants']
                sold = released_sold(product, [i for i in order['items'] if i['productId'] == pid])
                if sold is not None:
                    patch['flashSale.sold'] = sold
            transaction.update(ref, patch)
        for ref in vouchers:
            transaction.update(ref, {'redeemedCount': firestore.Increment(-1)})
        stage_refund(db, transaction, order)

    return write


def cancellable(order):
    shipping = order.get('shipping') or {}
    return ((order.get('payment') or {}).get('status') == 'cod' and order.get('status') == 'paid'
            and shipping.get('status') == 'pending' and not shipping.get('biteship_order_id')
            and not shipping.get('pickup_state') and not shipping.get('previous_shipments'))


def _cancel(transaction, ref, uid, by, reason):
    snapshot = ref.get(transaction=transaction)
    order = snapshot.to_dict() or {}
    if not order or (uid is not None and order.get('userId') != uid):
        raise CodError('Pesanan tidak ditemukan.')
    order['id'] = ref.id
    if order.get('status') == 'cancelled' and (order.get('cancellation') or {}).get('by') == by:
        return 'cancelled'
    if not cancellable(order):
        raise CodError('Pesanan COD hanya bisa dibatalkan sebelum pengirimannya diatur.')
    write = release_plan(transaction, order, True)
    write()
    transaction.update(ref, {
        'status': 'cancelled', 'payment.status': 'failed',
        'cancellation': {'by': by, 'reason': reason, 'at': firestore.SERVER_TIMESTAMP},
        'updatedAt': firestore.SERVER_TIMESTAMP,
    })
    return 'cancelled'


def cancel_cod(order_id, by, reason, uid=None):
    """Cancel before a courier is booked. uid limits it to that buyer's own order."""
    return transact(_cancel, db.collection('orders').document(order_id), uid, by, reason)
