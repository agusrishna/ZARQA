"""One in-app reminder for a cart left untouched for a day.

carts/{uid} is written by the buyer with updatedAt in milliseconds. A cart
with items whose last change is between one and three days old gets one
notice per version of the cart (its updatedAt), so a retried or overlapping
run adds nothing twice and a changed cart can be reminded again later.
Only uids with a ZARQA profile are considered, and the buyer can mute the
"cart" kind.
"""
import time

from google.api_core.exceptions import AlreadyExists
from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from services.push import push_to_buyers
from services.buyer_notifications import NOTICE_SOURCE, muted_kinds

KIND = 'cart'
IDLE_MS = 24 * 3600 * 1000
WINDOW_MS = 72 * 3600 * 1000
MAX_PER_RUN = 300


def cart_reminder(cart, now_ms):
    """(notice id suffix, title, body) for a cart due a reminder, else None."""
    updated = cart.get('updatedAt')
    items = cart.get('items')
    if type(updated) is not int or not isinstance(items, list):
        return None
    if not now_ms - WINDOW_MS <= updated <= now_ms - IDLE_MS:
        return None
    lines = [item for item in items if isinstance(item, dict) and type(item.get('quantity')) is int and item['quantity'] > 0]
    if not lines:
        return None
    units = sum(item['quantity'] for item in lines)
    first = str(lines[0].get('name') or 'Produk')[:60]
    others = len(lines) - 1
    body = f'{first} masih menunggu di keranjang' + (f' bersama {others} produk lain.' if others else '.')
    body += ' Stok bisa berubah, selesaikan pesanan Anda.'
    return f'cart-{updated}', f'{units} barang di keranjang', body


def send_cart_reminders(db, now_ms=None, limit=MAX_PER_RUN):
    now_ms = int(time.time() * 1000) if now_ms is None else now_ms
    query = (db.collection('carts')
             .where(filter=FieldFilter('updatedAt', '>=', now_ms - WINDOW_MS))
             .where(filter=FieldFilter('updatedAt', '<=', now_ms - IDLE_MS))
             .limit(limit))
    sent = 0
    for doc in query.stream():
        due = cart_reminder(doc.to_dict() or {}, now_ms)
        if not due:
            continue
        uid = doc.id
        if not db.collection('users').document(uid).get().exists or KIND in muted_kinds(db, uid):
            continue
        notice_id, title, body = due
        try:
            db.collection('users').document(uid).collection('notifications').document(notice_id).create({
                'orderId': '', 'kind': KIND, 'source': NOTICE_SOURCE, 'title': title, 'body': body,
                'link': '/cart', 'read': False, 'createdAt': firestore.SERVER_TIMESTAMP,
            })
            sent += 1
            push_to_buyers(db, [uid], [(notice_id, {'title': title, 'body': body, 'link': '/cart'})])
        except AlreadyExists:
            pass
    return sent
