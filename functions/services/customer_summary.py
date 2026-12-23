"""Per-buyer summary for the staff customer pages.

zarqa_customers/{uid} counts paid orders, money spent and return requests,
with the latest contact details from the buyer's own orders. Every order
change is counted once: a marker at zarqa_customers/{uid}/applied/{orderId}-{event}
is written in the same transaction as the increment.
"""
from google.cloud import firestore

COLLECTION = 'zarqa_customers'


def _get(data, *path):
    for key in path:
        data = data.get(key) if isinstance(data, dict) else None
    return data


def customer_events(before, after):
    """Which summary events this order write carries: 'paid', 'return'."""
    before, after = before or {}, after or {}
    events = []
    if _get(after, 'payment', 'status') == 'paid' and _get(before, 'payment', 'status') != 'paid':
        events.append('paid')
    # A declined offer puts the same request back under review; it is not another return.
    if _get(after, 'return_request', 'status') == 'submitted' and _get(before, 'return_request', 'status') not in ('submitted', 'offered'):
        events.append('return')
    return events


def contact(order):
    address = _get(order, 'shipping', 'address') or {}
    return {
        'name': str(_get(order, 'shipping', 'customer_name') or '')[:120],
        'phone': str(_get(order, 'shipping', 'phone') or '')[:40],
        'city': str(address.get('city') or '')[:80] if isinstance(address, dict) else '',
    }


def summary_update(event, order, paid_at):
    """The fields one event adds to the summary (merge write)."""
    if event == 'paid':
        total = _get(order, 'financials', 'total')
        total = total if isinstance(total, int) and total >= 0 else 0
        return {
            **contact(order),
            'paidOrders': firestore.Increment(1),
            'totalSpent': firestore.Increment(total),
            'lastPaidAt': paid_at,
            'lastOrderId': order.get('id') or '',
        }
    if event == 'return':
        return {'returns': firestore.Increment(1)}
    raise ValueError(event)


def apply_customer_events(order_id, before, after, db=None):
    """Returns how many events were newly counted."""
    events = customer_events(before, after)
    uid = (after or {}).get('userId')
    if not events or not isinstance(uid, str) or not uid:
        return 0
    if db is None:
        from shared.firestore_client import db as default_db
        db = default_db
    summary_ref = db.collection(COLLECTION).document(uid)
    counted = 0
    for event in events:
        marker = summary_ref.collection('applied').document(f'{order_id}-{event}')

        @firestore.transactional
        def apply(transaction):
            if marker.get(transaction=transaction).exists:
                return False
            current = summary_ref.get(transaction=transaction)
            paid_at = _get(after, 'payment', 'paid_at') or firestore.SERVER_TIMESTAMP
            fields = {**summary_update(event, {**after, 'id': order_id}, paid_at), 'uid': uid,
                      'updatedAt': firestore.SERVER_TIMESTAMP}
            existing = (current.to_dict() or {}) if current.exists else {}
            known = paid_at is not firestore.SERVER_TIMESTAMP
            if event == 'paid':
                first = existing.get('firstPaidAt')
                if first is None or (known and paid_at < first):
                    fields['firstPaidAt'] = paid_at
                last = existing.get('lastPaidAt')
                # Triggers can arrive out of order; keep the newest payment time.
                if last is not None and known and paid_at < last:
                    fields.pop('lastPaidAt')
                    for key in ('name', 'phone', 'city', 'lastOrderId'):
                        fields.pop(key)
            transaction.set(summary_ref, fields, merge=True)
            transaction.create(marker, {'createdAt': firestore.SERVER_TIMESTAMP})
            return True

        if apply(db.transaction()):
            counted += 1
    return counted


def backfill_customers(db=None, page=300):
    """Count orders made before summaries existed. Safe to rerun."""
    if db is None:
        from shared.firestore_client import db as default_db
        db = default_db
    counted, cursor = 0, None
    while True:
        query = db.collection('orders').order_by('createdAt').limit(page)
        if cursor is not None:
            query = query.start_after(cursor)
        docs = query.get()
        for doc in docs:
            order = doc.to_dict() or {}
            counted += apply_customer_events(doc.id, {}, order, db=db)
        if len(docs) < page:
            return counted
        cursor = docs[-1]
