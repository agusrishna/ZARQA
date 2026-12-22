"""Owner announcements to buyers who opted in.

A buyer opts in at users/{uid}/preferences/promotions {zarqaPromotions:
true}; turning it off stops the next broadcast. The owner writes
zarqa_broadcasts/{id} as "queued"; the trigger here claims it, refuses it
when another broadcast was sent in the last 24 hours, and otherwise adds one
in-app notice per opted-in buyer. Notice ids are fixed per broadcast, so a
retried trigger adds nothing twice. Notices carry the ZARQA source so the
normal 90-day cleanup removes them.
"""
import datetime

from google.api_core.exceptions import AlreadyExists
from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from services.buyer_notifications import NOTICE_SOURCE
from services.push import push_to_buyers

MIN_GAP = datetime.timedelta(hours=24)
PAGE = 300
MAX_RECIPIENTS = 20_000
STATE = ('zarqa_settings', 'broadcast_state')


def audience_uid(reference):
    """The buyer uid for users/{uid}/preferences/promotions, else None."""
    parent = reference.parent
    owner = parent.parent if parent is not None else None
    if reference.id != 'promotions' or parent.id != 'preferences' or owner is None or owner.parent.id != 'users':
        return None
    return owner.id


def claim(db, broadcast_id, now):
    """Marks the broadcast as sending, or rejected inside the 24-hour gap.

    Returns the broadcast fields to send, or None when there is nothing to do.
    """
    ref = db.collection('zarqa_broadcasts').document(broadcast_id)
    state_ref = db.collection(STATE[0]).document(STATE[1])

    @firestore.transactional
    def run(transaction):
        snap = ref.get(transaction=transaction)
        state = state_ref.get(transaction=transaction)
        data = snap.to_dict() if snap.exists else None
        if not data or data.get('status') != 'queued':
            return None
        last = (state.to_dict() or {}).get('lastSentAt') if state.exists else None
        if last is not None and now - last < MIN_GAP:
            transaction.update(ref, {'status': 'rejected', 'reason': 'Siaran berikutnya baru bisa dikirim 24 jam setelah siaran terakhir.'})
            return None
        transaction.update(ref, {'status': 'sending', 'startedAt': now})
        transaction.set(state_ref, {'lastSentAt': now, 'lastBroadcastId': broadcast_id}, merge=True)
        return data

    return run(db.transaction())


def notice_for(broadcast_id, data):
    link = data.get('link') or '/notifications'
    return {'orderId': '', 'kind': 'promo', 'title': data['title'], 'body': data['body'], 'link': link,
            'broadcastId': broadcast_id, 'source': NOTICE_SOURCE, 'read': False, 'createdAt': firestore.SERVER_TIMESTAMP}


def send_broadcast(db, broadcast_id, now=None):
    now = now or datetime.datetime.now(datetime.timezone.utc)
    data = claim(db, broadcast_id, now)
    if not data:
        return 0
    notice = notice_for(broadcast_id, data)
    sent, cursor, reached = 0, None, []
    while sent < MAX_RECIPIENTS:
        query = (db.collection_group('preferences').where(filter=FieldFilter('zarqaPromotions', '==', True))
                 .order_by('__name__').limit(PAGE))
        if cursor is not None:
            query = query.start_after(cursor)
        docs = list(query.stream())
        for doc in docs:
            uid = audience_uid(doc.reference)
            if not uid:
                continue
            try:
                db.collection('users').document(uid).collection('notifications').document(f'broadcast-{broadcast_id}').create(notice)
                sent += 1
                reached.append(uid)
            except AlreadyExists:
                pass
        if len(docs) < PAGE:
            break
        cursor = docs[-1]
    db.collection('zarqa_broadcasts').document(broadcast_id).update(
        {'status': 'sent', 'recipients': sent, 'sentAt': firestore.SERVER_TIMESTAMP})
    push_to_buyers(db, reached, [(f'broadcast-{broadcast_id}', notice)])
    return sent
