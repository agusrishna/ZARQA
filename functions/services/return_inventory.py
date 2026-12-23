"""Apply an explicit inventory decision for goods physically received and inspected."""
from collections import defaultdict

from google.cloud import firestore

from services.returns_service import ReturnError
from services.stock_service import with_restock
from services.warehouses import order_warehouse
from shared.firestore_client import db
from shared.transactions import transact


def _selected_items(order, selection, claimed=None):
    """`claimed` is what the buyer sent back; older returns covered the whole order."""
    original = order.get('items') or []
    returned = {line['index']: line['quantity'] for line in claimed or []}
    grouped = defaultdict(int)
    seen_indices = set()
    for item in selection:
        if not isinstance(item, dict):
            raise ReturnError('invalid_stock', 'Barang yang dipilih tidak valid.')
        index, qty = item.get('index'), item.get('quantity')
        if type(index) is not int or not 0 <= index < len(original) or index in seen_indices:
            raise ReturnError('invalid_stock', 'Barang yang dipilih tidak ada pada pesanan.')
        seen_indices.add(index)
        line = original[index]
        purchased = line.get('quantity')
        if type(purchased) is not int or type(qty) is not int or not 1 <= qty <= purchased:
            raise ReturnError('invalid_stock', 'Jumlah stok tidak boleh melebihi jumlah yang dibeli.')
        if claimed and qty > returned.get(index, 0):
            raise ReturnError('invalid_stock', 'Jumlah stok tidak boleh melebihi jumlah yang diretur.')
        pid, sku = line.get('productId'), line.get('sku')
        if not isinstance(pid, str) or not pid or '/' in pid or not isinstance(sku, str) or not sku:
            raise ReturnError('invalid_stock', 'Produk atau SKU pada pesanan tidak valid.')
        grouped[pid, sku] += qty
    return [{'product_id': pid, 'sku': sku, 'quantity': qty}
            for (pid, sku), qty in sorted(grouped.items())]


def _apply(transaction, order_ref, return_ref, movement_ref, actor, action, selection, note):
    if action not in {'restock', 'no_restock'} or not isinstance(selection, list) or (action == 'restock') != bool(selection):
        raise ReturnError('invalid_stock', 'Pilih keputusan stok dan jumlah barang yang sesuai.')
    order = order_ref.get(transaction=transaction).to_dict() or {}
    request = return_ref.get(transaction=transaction).to_dict() or {}
    movement = movement_ref.get(transaction=transaction).to_dict() or {}
    disposition = 'restocked' if action == 'restock' else 'no_restock'
    if movement:
        if (movement.get('status') == disposition and movement.get('selection') == selection
                and movement.get('note') == note):
            return disposition
        raise ReturnError('not_ready', 'Keputusan stok sudah tercatat.')
    status = request.get('status')
    if (
        not order or not request.get('receivedAt') or not request.get('inspectedAt')
        or status not in {'inspected', 'inspection_review', 'refund_drafted', 'closed_no_refund',
                          'refund_processing', 'refunded'}
        or (order.get('return_request') or {}).get('status') != status
        or request.get('stock_disposition')
    ):
        raise ReturnError('not_ready', 'Stok hanya dapat diputuskan setelah paket diterima dan diperiksa.')

    items = _selected_items(order, selection, request.get('items'))
    products = {}
    for item in items:
        pid = item['product_id']
        if pid not in products:
            reference = db.collection('products').document(pid)
            snapshot = reference.get(transaction=transaction)
            data = snapshot.to_dict() or {}
            variants = data.get('variants')
            if not isinstance(variants, list) or not all(isinstance(value, dict) for value in variants):
                raise ReturnError('not_ready', 'Varian produk tidak tersedia. Periksa katalog.')
            products[pid] = (reference, variants)
        reference, variants = products[pid]
        try:
            variants = with_restock(variants, item['sku'], item['quantity'], order_warehouse(order))
        except ValueError:
            raise ReturnError('not_ready', 'SKU atau saldo stok berubah. Periksa katalog.') from None
        products[pid] = (reference, variants)

    now = firestore.SERVER_TIMESTAMP
    for reference, variants in products.values():
        transaction.update(reference, {'variants': variants, 'updatedAt': now})
    transaction.create(movement_ref, {
        'status': disposition, 'selection': selection, 'items': items, 'note': note,
        'recorded_by': actor, 'recordedAt': now,
    })
    transaction.update(return_ref, {'stock_disposition': disposition})
    return disposition


def record_inventory(order_id, actor, action, selection, note):
    return_ref = db.collection('return_requests').document(order_id)
    return transact(
        _apply, db.collection('orders').document(order_id), return_ref,
        return_ref.collection('internal').document('inventory'), actor, action, selection, note,
    )
