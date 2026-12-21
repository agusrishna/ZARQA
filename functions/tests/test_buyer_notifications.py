import os
import uuid

import pytest

from services.buyer_notifications import order_notices


def ids(before, after, order_id='ORD-1'):
    return [notice_id for notice_id, _ in order_notices(order_id, before, after)]


def test_payment_paid_and_closed():
    assert ids({'payment': {'status': 'pending'}}, {'payment': {'status': 'paid'}}) == ['ORD-1-paid']
    assert ids({'payment': {'status': 'pending'}}, {'payment': {'status': 'expired'}}) == ['ORD-1-payment-closed']
    assert ids({'payment': {'status': 'pending'}}, {'payment': {'status': 'failed'}}) == ['ORD-1-payment-closed']
    # Unrelated writes, and a paid order staying paid, say nothing.
    assert ids({'payment': {'status': 'paid'}}, {'payment': {'status': 'paid'}, 'updatedAt': 1}) == []
    assert ids({'payment': {'status': 'pending'}}, {'payment': {'status': 'pending'}}) == []


def test_shipment_steps_are_numbered_by_attempt():
    before = {'shipping': {'status': 'ready_to_ship'}}
    assert ids(before, {'shipping': {'status': 'picked_up'}}) == ['ORD-1-ship0-picked_up']
    assert ids({'shipping': {'status': 'picked_up'}}, {'shipping': {'status': 'in_transit'}}) == ['ORD-1-ship0-in_transit']
    again = {'shipping': {'status': 'delivered', 'previous_shipments': [{}]}}
    assert ids({'shipping': {'status': 'in_transit', 'previous_shipments': [{}]}}, again) == ['ORD-1-ship1-delivered']
    # Internal steps are not announced.
    assert ids({'shipping': {'status': 'pending'}}, {'shipping': {'status': 'ready_to_ship'}}) == []


def test_shipment_followups():
    reship = {'shipping': {'status': 'pending', 'previous_shipments': [{}],
                           'followup': {'action': 'reship', 'note': 'x'}}}
    assert ids({'shipping': {'status': 'cancelled'}}, reship) == ['ORD-1-reship1']
    refund = {'status': 'cancelled', 'shipping': {'status': 'cancelled', 'followup': {'action': 'refund', 'note': 'y'}}}
    assert ids({'shipping': {'status': 'cancelled'}}, refund) == ['ORD-1-shipment-refund']
    assert ids(refund, refund) == []


def test_return_decisions_but_not_the_buyers_own_request():
    assert ids({}, {'return_request': {'status': 'submitted'}}) == []
    for status in ('approved', 'declined', 'received', 'refund_drafted', 'closed_no_refund'):
        before = {'return_request': {'status': 'submitted'}}
        assert ids(before, {'return_request': {'status': status}}) == [f'ORD-1-return-{status}']
    assert ids({'return_request': {'status': 'received'}}, {'return_request': {'status': 'inspection_review'}}) == []


def test_notice_fields_link_to_the_order():
    [(_, fields)] = order_notices('ORD-9', {'payment': {'status': 'pending'}}, {'payment': {'status': 'paid'}})
    assert fields == {'orderId': 'ORD-9', 'kind': 'payment', 'title': 'Pembayaran diterima',
                      'body': 'Pembayaran pesanan ORD-9 sudah kami terima.', 'link': '/orders/ORD-9'}


@pytest.mark.skipif(os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080'
                    or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa', reason='requires demo-zarqa Firestore emulator')
def test_delivery_is_idempotent_per_change():
    from services.buyer_notifications import deliver_order_notices
    from shared.firestore_client import db
    assert db.project == 'demo-zarqa'
    uid = f'buyer-{uuid.uuid4().hex[:8]}'
    before, after = {'payment': {'status': 'pending'}}, {'userId': uid, 'payment': {'status': 'paid'}}
    assert deliver_order_notices('ORD-X', before, after) == 1
    assert deliver_order_notices('ORD-X', before, after) == 0
    inbox = db.collection('users').document(uid).collection('notifications')
    docs = list(inbox.stream())
    assert [d.id for d in docs] == ['ORD-X-paid']
    assert docs[0].get('read') is False
    assert deliver_order_notices('ORD-X', before, {'payment': {'status': 'paid'}}) == 0


@pytest.mark.skipif(os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080'
                    or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa', reason='requires demo-zarqa Firestore emulator')
def test_purge_deletes_only_old_zarqa_notices():
    import datetime

    from services.buyer_notifications import NOTICE_SOURCE, purge_old_notices
    from shared.firestore_client import db

    now = datetime.datetime(2026, 12, 20, tzinfo=datetime.timezone.utc)
    old = now - datetime.timedelta(days=91)
    recent = now - datetime.timedelta(days=89)
    uid = f'purge-{uuid.uuid4().hex[:8]}'
    inbox = db.collection('users').document(uid).collection('notifications')
    inbox.document('old-1').set({'source': NOTICE_SOURCE, 'createdAt': old})
    inbox.document('old-2').set({'source': NOTICE_SOURCE, 'createdAt': old})
    inbox.document('recent').set({'source': NOTICE_SOURCE, 'createdAt': recent})
    # Another app's notice in the same place, and a ZARQA-looking one elsewhere.
    inbox.document('other-app').set({'source': 'other', 'createdAt': old})
    elsewhere = db.collection('teams').document(uid).collection('notifications').document('x')
    elsewhere.set({'source': NOTICE_SOURCE, 'createdAt': old})

    try:
        assert purge_old_notices(now=now, batch_size=1, max_batches=5) >= 2
        assert sorted(d.id for d in inbox.get()) == ['other-app', 'recent']
        assert elsewhere.get().exists
    finally:
        # Left behind, these old notices would use up later runs' purge batches.
        elsewhere.delete()
        for doc in inbox.get():
            doc.reference.delete()


@pytest.mark.skipif(os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080'
                    or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa', reason='requires demo-zarqa Firestore emulator')
def test_muted_kinds_are_skipped():
    from services.buyer_notifications import deliver_order_notices, muted_kinds
    from shared.firestore_client import db

    uid = f'mute-{uuid.uuid4().hex[:8]}'
    order_id = f'MUTE-{uuid.uuid4().hex[:8]}'
    prefs = db.collection('users').document(uid).collection('preferences').document('notifications')
    assert muted_kinds(db, uid) == set()
    prefs.set({'muted': ['payment', 'nonsense']})
    assert muted_kinds(db, uid) == {'payment'}

    before = {'userId': uid, 'payment': {'status': 'pending'}, 'shipping': {'status': 'pending'}}
    paid = {**before, 'payment': {'status': 'paid'}}
    assert deliver_order_notices(order_id, before, paid) == 0
    shipped = {**paid, 'shipping': {'status': 'picked_up'}}
    assert deliver_order_notices(order_id, paid, shipped) == 1
    ids = [d.id for d in db.collection('users').document(uid).collection('notifications').get()]
    assert ids == [f'{order_id}-ship0-picked_up']


def test_buyer_cancel_gets_its_own_notice():
    from services.buyer_notifications import order_notices
    after = {'payment': {'status': 'failed'}, 'cancellation': {'by': 'buyer', 'reason': 'other'}}
    [(notice_id, fields)] = order_notices('ORD-1', {'payment': {'status': 'pending'}}, after)
    assert notice_id == 'ORD-1-payment-closed' and 'kamu batalkan' in fields['body']
