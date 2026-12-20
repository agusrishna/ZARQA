"""Staff inbox summary and buyer notice for order messages.

Messages live at orders/{orderId}/messages and are append-only. Each new
message updates order_chats/{orderId} for the staff inbox, and a staff reply
leaves an in-app notice for the buyer.
"""
from google.api_core.exceptions import AlreadyExists
from google.cloud import firestore

from services.buyer_notifications import muted_kinds

PREVIEW_CHARS = 140
# Matches the marker buyer notice cleanup looks for.
NOTICE_SOURCE = 'zarqa_order'


def preview(text):
    text = ' '.join(str(text or '').split())
    return text if len(text) <= PREVIEW_CHARS else text[:PREVIEW_CHARS - 1] + '…'


def thread_update(order_id, user_id, message):
    sender = message.get('sender')
    return {
        'orderId': order_id,
        'userId': user_id,
        'lastText': preview(message.get('text')),
        'lastSender': sender,
        'lastMessageAt': message.get('createdAt'),
        'awaitingReply': sender == 'buyer',
    }


def reply_notice(order_id, message_id, message):
    if message.get('sender') != 'staff':
        return None
    return f'{order_id}-chat-{message_id}', {
        'orderId': order_id,
        'kind': 'chat',
        'title': 'Balasan dari ZARQA',
        'body': preview(message.get('text')),
        'link': f'/orders/{order_id}',
    }


def _is_newer(current, created_at):
    last = (current or {}).get('lastMessageAt')
    return last is None or created_at is None or created_at >= last


def record_message(order_id, message_id, message):
    """Returns (thread_updated, notice_created)."""
    from shared.firestore_client import db

    order = db.collection('orders').document(order_id).get()
    user_id = (order.to_dict() or {}).get('userId') if order.exists else None
    if not isinstance(user_id, str) or not user_id:
        return False, False

    thread_ref = db.collection('order_chats').document(order_id)

    @firestore.transactional
    def update(transaction):
        current = thread_ref.get(transaction=transaction)
        # Triggers can arrive out of order; keep the newest message.
        if not _is_newer(current.to_dict() if current.exists else None, message.get('createdAt')):
            return False
        transaction.set(thread_ref, thread_update(order_id, user_id, message))
        return True

    updated = update(db.transaction())

    notice = reply_notice(order_id, message_id, message)
    created = False
    if notice and 'chat' not in muted_kinds(db, user_id):
        notice_id, fields = notice
        try:
            (db.collection('users').document(user_id).collection('notifications').document(notice_id)
             .create({**fields, 'source': NOTICE_SOURCE, 'read': False, 'createdAt': firestore.SERVER_TIMESTAMP}))
            created = True
        except AlreadyExists:
            pass
    return updated, created
