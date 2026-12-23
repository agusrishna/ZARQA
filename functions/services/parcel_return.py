"""Stock decision for a parcel that came back after a shipment was cancelled for refund.

The courier returns the goods to the warehouse. Once staff have the parcel and
checked it, they record which units can be sold again (restock) or that none
can (no_restock). The decision is made once per order; repeating the same
call returns the same result.
"""
from google.cloud import firestore

from services.return_inventory import _selected_items
from services.returns_service import ReturnError
from services.shipment_followup import RESHIPPABLE
from services.stock_service import with_restock
from services.warehouses import order_warehouse
from shared.firestore_client import db
from shared.payment_state import is_cod
from shared.transactions import transact


class ParcelError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def ready_for_stock(order):
    """Paid order cancelled for refund after a parcel that physically exists came back."""
    shipping = order.get('shipping') or {}
    followup = shipping.get('followup') or {}
    return (
        order.get('status') == 'cancelled'
        and (order.get('payment') or {}).get('status') == ('failed' if is_cod(order) else 'paid')
        and followup.get('action') == 'refund'
        and shipping.get('provider_status') in RESHIPPABLE
    )


def _apply(transaction, order_ref, record_ref, actor, action, selection, note):
    if action not in {'restock', 'no_restock'} or not isinstance(selection, list) or (action == 'restock') != bool(selection):
        raise ParcelError('invalid', 'Pilih keputusan stok dan jumlah barang yang sesuai.')
    snapshot = order_ref.get(transaction=transaction)
    if not snapshot.exists:
        raise ParcelError('not_found', 'Pesanan tidak ditemukan.')
    order = snapshot.to_dict() or {}
    record = record_ref.get(transaction=transaction).to_dict() or {}
    disposition = 'restocked' if action == 'restock' else 'no_restock'
    if record:
        if record.get('status') == disposition and record.get('selection') == selection and record.get('note') == note:
            return disposition
        raise ParcelError('not_ready', 'Keputusan stok paket ini sudah tercatat.')
    if not ready_for_stock(order):
        raise ParcelError('not_ready', 'Stok hanya dapat diputuskan untuk paket kembali dari pesanan yang dibatalkan untuk refund.')

    try:
        items = _selected_items(order, selection)
    except ReturnError as error:
        raise ParcelError('invalid', str(error)) from None
    products = {}
    for item in items:
        pid = item['product_id']
        if pid not in products:
            reference = db.collection('products').document(pid)
            variants = (reference.get(transaction=transaction).to_dict() or {}).get('variants')
            if not isinstance(variants, list) or not all(isinstance(value, dict) for value in variants):
                raise ParcelError('not_ready', 'Varian produk tidak tersedia. Periksa katalog.')
            products[pid] = (reference, variants)
        reference, variants = products[pid]
        try:
            products[pid] = (reference, with_restock(variants, item['sku'], item['quantity'], order_warehouse(order)))
        except ValueError:
            raise ParcelError('not_ready', 'SKU atau saldo stok berubah. Periksa katalog.') from None

    now = firestore.SERVER_TIMESTAMP
    for reference, variants in products.values():
        transaction.update(reference, {'variants': variants, 'updatedAt': now})
    transaction.create(record_ref, {
        'status': disposition, 'selection': selection, 'items': items, 'note': note,
        'recorded_by': actor, 'recordedAt': now,
    })
    transaction.update(order_ref, {'shipping.parcel_stock': disposition, 'updatedAt': now})
    return disposition


def record_parcel_stock(order_id, actor, action, selection, note):
    order_ref = db.collection('orders').document(order_id)
    return transact(_apply, order_ref, order_ref.collection('internal').document('parcel_return'),
                    actor, action, selection, note)
