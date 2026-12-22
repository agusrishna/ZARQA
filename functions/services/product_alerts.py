"""Buyer notices when a wanted size is back or a favourite gets cheaper.

Restock: the buyer leaves users/{uid}/stock_alerts/{productId}__{sku}. When
that variant's available stock (stock - reserved) goes from 0 to above 0,
each waiting buyer gets one notice and the alert is removed.
Price drop: when a product's price goes down, buyers with it in
users/{uid}/wishlist get one notice per new price.
Both use notice kind "product", which buyers can mute, and fixed notice ids
so a retried trigger adds nothing twice.
"""
from google.api_core.exceptions import AlreadyExists
from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from services.push import push_to_buyers
from services.buyer_notifications import NOTICE_SOURCE, muted_kinds

KIND = 'product'
MAX_RECIPIENTS = 2000


def available(variant):
    stock, reserved = variant.get('stock', 0), variant.get('reserved', 0)
    if type(stock) is not int or type(reserved) is not int:
        return 0
    return max(0, stock - reserved)


def restocked_skus(before, after):
    """SKUs whose available stock went from zero to above zero."""
    was = {v.get('sku'): available(v) for v in (before.get('variants') or []) if isinstance(v, dict)}
    return [v['sku'] for v in (after.get('variants') or [])
            if isinstance(v, dict) and isinstance(v.get('sku'), str) and available(v) > 0 and was.get(v['sku'], 0) == 0]


def price_drop(before, after):
    """(old, new) when the price went down, else None."""
    old, new = before.get('price'), after.get('price')
    if type(old) is int and type(new) is int and 0 < new < old:
        return old, new
    return None


def variant_label(after, sku):
    variant = next((v for v in after.get('variants') or [] if isinstance(v, dict) and v.get('sku') == sku), {})
    return ' '.join(str(x) for x in (variant.get('color'), variant.get('size')) if x)


def rupiah(value):
    return 'Rp' + f'{value:,}'.replace(',', '.')


def _buyer(reference, collection, doc_id):
    """uid for users/{uid}/{collection}/{doc_id}; other apps' paths are skipped."""
    parent = reference.parent
    owner = parent.parent
    if reference.id != doc_id or parent.id != collection or owner is None or owner.parent.id != 'users':
        return None
    return owner.id


def _notify(db, uid, notice_id, fields):
    if KIND in muted_kinds(db, uid):
        return False
    try:
        db.collection('users').document(uid).collection('notifications').document(notice_id).create(
            {**fields, 'orderId': '', 'kind': KIND, 'source': NOTICE_SOURCE, 'read': False, 'createdAt': firestore.SERVER_TIMESTAMP})
        push_to_buyers(db, [uid], [(notice_id, fields)])
        return True
    except AlreadyExists:
        return False


def deliver_product_alerts(db, product_id, before, after):
    if not after.get('isActive'):
        return 0
    name = str(after.get('name') or 'Produk')
    sent = 0
    for sku in restocked_skus(before, after):
        alert_id = f'{product_id}__{sku}'
        docs = (db.collection_group('stock_alerts').where(filter=FieldFilter('productId', '==', product_id))
                .limit(MAX_RECIPIENTS).stream())
        for doc in docs:
            uid = _buyer(doc.reference, 'stock_alerts', alert_id)
            if not uid:
                continue
            created = doc.to_dict().get('createdAt')
            stamp = int(created.timestamp()) if hasattr(created, 'timestamp') else 0
            label = variant_label(after, sku)
            if _notify(db, uid, f'restock-{alert_id}-{stamp}', {
                'title': 'Ukuran tersedia lagi',
                'body': f'{name}{" " + label if label else ""} tersedia lagi. Stok terbatas.',
                'link': f'/product/{product_id}',
            }):
                sent += 1
            doc.reference.delete()
    drop = price_drop(before, after)
    if drop:
        old, new = drop
        docs = (db.collection_group('wishlist').where(filter=FieldFilter('productId', '==', product_id))
                .limit(MAX_RECIPIENTS).stream())
        for doc in docs:
            uid = _buyer(doc.reference, 'wishlist', product_id)
            if uid and _notify(db, uid, f'price-{product_id}-{new}', {
                'title': 'Harga favorit turun',
                'body': f'{name} sekarang {rupiah(new)} (sebelumnya {rupiah(old)}).',
                'link': f'/product/{product_id}',
            }):
                sent += 1
    return sent
