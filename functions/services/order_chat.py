"""Staff inbox summary and buyer notice for order messages.

Messages live at orders/{orderId}/messages and are append-only. Each new
message updates order_chats/{orderId} for the staff inbox, and a staff reply
leaves an in-app notice for the buyer.

Questions that are not about an order live at zarqa_shop_chats/{buyerId}/messages
and use the room id shop-{buyerId} in order_chats, notices and links.
"""
from google.api_core.exceptions import AlreadyExists
from google.cloud import firestore

from services.buyer_notifications import muted_kinds
from services.staff_notifications import question_notice, write_staff_notices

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
        'link': f'/chat/{order_id}',
    }


def _is_newer(current, created_at):
    last = (current or {}).get('lastMessageAt')
    return last is None or created_at is None or created_at >= last


def record_message(order_id, message_id, message):
    from shared.firestore_client import db

    order = db.collection('orders').document(order_id).get()
    user_id = (order.to_dict() or {}).get('userId') if order.exists else None
    if not isinstance(user_id, str) or not user_id:
        return False, False
    return _record(db, order_id, user_id, message_id, message)


def record_shop_message(buyer_id, message_id, message):
    from shared.firestore_client import db

    # There is no order to read the name from, so the inbox entry carries it.
    name = (db.collection('users').document(buyer_id).get().to_dict() or {}).get('displayName')
    extra = {'buyerName': name.strip()[:80]} if isinstance(name, str) and name.strip() else {}
    return _record(db, f'shop-{buyer_id}', buyer_id, message_id, message, extra)


def _record(db, order_id, user_id, message_id, message, extra=None):
    """Returns (thread_updated, notice_created).

    A buyer message that starts a wait (the thread was not already waiting on
    staff) also leaves one staff notice, so a burst of questions is one notice.
    """
    thread_ref = db.collection('order_chats').document(order_id)

    @firestore.transactional
    def update(transaction):
        current = thread_ref.get(transaction=transaction)
        # Triggers can arrive out of order; keep the newest message.
        previous = current.to_dict() if current.exists else None
        if not _is_newer(previous, message.get('createdAt')):
            return False, False
        transaction.set(thread_ref, {**thread_update(order_id, user_id, message), **(extra or {})})
        starts_wait = message.get('sender') == 'buyer' and not (previous or {}).get('awaitingReply')
        return True, starts_wait

    updated, starts_wait = update(db.transaction())
    if starts_wait:
        write_staff_notices(db, [question_notice(order_id, message_id, message)])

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
