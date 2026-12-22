"""One conversation per buyer: staff inbox summary, buyer notice, reply times.

Messages live at zarqa_shop_chats/{buyerId}/messages and are append-only. Each
one updates order_chats/shop-{buyerId} for the staff inbox, and a staff reply
leaves an in-app notice for the buyer. Orders, products and vouchers appear in
the conversation as cards ({type, id}) on a message.

Conversations used to be kept per order, at orders/{orderId}/messages with a
summary at order_chats/{orderId}. Those messages stay where they are. The
buyer's summary lists the orders that came up in orderIds, so staff can search
by order number and both chat screens can show old messages in the same
conversation, and the old summaries are folded in with the
next message.
"""
import datetime

from google.api_core.exceptions import AlreadyExists
from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from services.buyer_notifications import muted_kinds
from services.chat_auto import WIB, auto_reply
from services.push import push_to_buyers
from services.staff_notifications import question_notice, write_staff_notices

PREVIEW_CHARS = 140
# Matches the marker buyer notice cleanup looks for.
NOTICE_SOURCE = 'zarqa_order'
# A question counts as answered when staff reply within this time.
ANSWER_WINDOW = datetime.timedelta(hours=12)


def preview(text):
    text = ' '.join(str(text or '').split())
    return text if len(text) <= PREVIEW_CHARS else text[:PREVIEW_CHARS - 1] + '…'


def merge_threads(threads):
    """One summary from the buyer's conversation and any older one per order."""
    threads = sorted(threads, key=lambda t: t.get('lastMessageAt') or datetime.datetime.min.replace(tzinfo=datetime.timezone.utc))
    merged = {}
    order_ids = []
    waits = []
    for thread in threads:
        merged.update(thread)
        order_ids += [i for i in [*(thread.get('orderIds') or []), thread.get('orderId')]
                      if isinstance(i, str) and not i.startswith('shop-')]
        if thread.get('awaitingReply'):
            waits.append(thread.get('waitingSince') or thread.get('lastMessageAt'))
    merged['orderIds'] = list(dict.fromkeys(order_ids))
    merged['awaitingReply'] = bool(waits)
    waits = [w for w in waits if w is not None]
    merged['waitingSince'] = min(waits) if waits else None
    return merged


def next_thread(current, message, needs_reply=True):
    """The summary after this message. needs_reply is False for a question an
    automatic answer has settled."""
    at = message.get('createdAt')
    buyer = message.get('sender') == 'buyer'
    thread = {**current, 'lastText': preview(message.get('text')), 'lastSender': message.get('sender'), 'lastMessageAt': at}
    if not buyer:
        return {**thread, 'awaitingReply': False, 'waitingSince': None, 'waitingCount': 0, 'lastStaffAt': at}
    if needs_reply:
        thread['waitingSince'] = current.get('waitingSince') or at
        thread['waitingCount'] = (current.get('waitingCount') or 0) + 1
        thread['awaitingReply'] = True
    return thread


def answer_stats(current, message):
    """(Jakarta date of the question, counters) when this reply ends a wait."""
    since, at = current.get('waitingSince'), message.get('createdAt')
    if message.get('sender') != 'staff' or since is None or at is None:
        return None
    in_time = at - since <= ANSWER_WINDOW
    return since.astimezone(WIB).date().isoformat(), {
        'asked': 1, 'answered': int(in_time), **({'seconds': max(0, int((at - since).total_seconds()))} if in_time else {})}


def reply_notice(room_id, message_id, message):
    if message.get('sender') != 'staff':
        return None
    return f'{room_id}-chat-{message_id}', {
        'orderId': room_id,
        'kind': 'chat',
        'title': 'Balasan dari ZARQA',
        'body': preview(message.get('text')),
        'link': '/chat/toko',
    }


def record_message(order_id, message_id, message):
    """A message from an app version that still keeps chats per order."""
    from shared.firestore_client import db

    order = db.collection('orders').document(order_id).get()
    user_id = (order.to_dict() or {}).get('userId') if order.exists else None
    if not isinstance(user_id, str) or not user_id:
        return False, False
    return _record(db, user_id, message_id, message, order_id)


def record_shop_message(buyer_id, message_id, message):
    from shared.firestore_client import db

    # Functions wrote it as part of recording the buyer's message.
    if message.get('auto'):
        return False, False
    return _record(db, buyer_id, message_id, message)


def _buyer_name(db, user_id):
    name = (db.collection('users').document(user_id).get().to_dict() or {}).get('displayName')
    if not isinstance(name, str) or not name.strip():
        orders = db.collection('orders').where(filter=FieldFilter('userId', '==', user_id)).limit(1).get()
        name = ((orders[0].to_dict() or {}).get('shipping') or {}).get('customer_name') if orders else None
    return name.strip()[:80] if isinstance(name, str) and name.strip() else None


def _record(db, user_id, message_id, message, order_id=None):
    """Returns (thread_updated, notice_created).

    A buyer message that starts a wait (the thread was not already waiting on
    staff) also leaves one staff notice, so a burst of questions is one notice.
    """
    room_id = f'shop-{user_id}'
    threads = db.collection('order_chats')
    thread_ref = threads.document(room_id)
    name = _buyer_name(db, user_id)
    settings = db.collection('zarqa_settings').document('chat').get().to_dict() or {}

    @firestore.transactional
    def update(transaction):
        found = threads.where(filter=FieldFilter('userId', '==', user_id)).get(transaction=transaction)
        current = merge_threads([d.to_dict() for d in found])
        # A retried trigger must not count the message twice.
        if current.get('lastMessageId') == message_id:
            return True, current.get('startedWaitId') == message_id
        card = message.get('card') or {}
        about = order_id or (card.get('id') if card.get('type') == 'order' else None)
        order_ids = list(dict.fromkeys([*current['orderIds'], *([about] if about else [])]))
        # Triggers can arrive out of order; keep the newest message, but still
        # note the order, or its messages would never show in the conversation.
        last, at = current.get('lastMessageAt'), message.get('createdAt')
        if last is not None and at is not None and at < last:
            if order_ids != current['orderIds']:
                transaction.set(thread_ref, {**current, 'orderId': room_id, 'userId': user_id, 'orderIds': order_ids})
                for old in found:
                    if old.id != room_id:
                        transaction.delete(old.reference)
            return False, False

        reply = auto_reply(settings, message, current) if message.get('sender') == 'buyer' and at is not None else None
        thread = next_thread(current, message, needs_reply=not reply or reply[0] != 'faq')
        starts_wait = thread['awaitingReply'] and not current['awaitingReply']
        thread.update({'orderId': room_id, 'userId': user_id, 'lastMessageId': message_id, 'orderIds': order_ids})
        if starts_wait:
            thread['startedWaitId'] = message_id
        if name:
            thread['buyerName'] = name
        if reply:
            kind, text = reply
            thread['autoAt'] = {**(current.get('autoAt') or {}), kind: at}
            # The id and time follow from the question, so a retry writes the same reply.
            transaction.set(db.collection('zarqa_shop_chats').document(user_id).collection('messages').document(f'auto-{message_id}'), {
                'sender': 'staff', 'authorId': 'auto', 'auto': kind, 'text': text, 'createdAt': at + datetime.timedelta(milliseconds=1)})
        transaction.set(thread_ref, thread)
        for old in found:
            if old.id != room_id:
                transaction.delete(old.reference)
        stats = answer_stats(current, message)
        if stats:
            day, counts = stats
            transaction.set(db.collection('zarqa_chat_daily').document(day),
                            {'date': day, **{key: firestore.Increment(value) for key, value in counts.items()}}, merge=True)
        return True, starts_wait

    updated, starts_wait = update(db.transaction())
    if starts_wait:
        write_staff_notices(db, [question_notice(room_id, message_id, message)])

    notice = reply_notice(room_id, message_id, message)
    created = False
    if notice and 'chat' not in muted_kinds(db, user_id):
        notice_id, fields = notice
        try:
            (db.collection('users').document(user_id).collection('notifications').document(notice_id)
             .create({**fields, 'source': NOTICE_SOURCE, 'read': False, 'createdAt': firestore.SERVER_TIMESTAMP}))
            created = True
            push_to_buyers(db, [user_id], [notice])
        except AlreadyExists:
            pass
    return updated, created
