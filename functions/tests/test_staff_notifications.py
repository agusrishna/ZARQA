import os
import uuid

import pytest

from services.staff_notifications import order_staff_notices, question_notice


def ids(before, after, order_id='ORD-1'):
    return [notice_id for notice_id, _ in order_staff_notices(order_id, before, after)]


def test_paid_order_is_announced_once():
    assert ids({'payment': {'status': 'pending'}}, {'payment': {'status': 'paid'}}) == ['ORD-1-paid']
    assert ids({'payment': {'status': 'paid'}}, {'payment': {'status': 'paid'}, 'updatedAt': 2}) == []
    assert ids({'payment': {'status': 'pending'}}, {'payment': {'status': 'expired'}}) == []


def test_new_return_request_carries_the_reason():
    [(notice_id, fields)] = order_staff_notices('ORD-2', {}, {'return_request': {'status': 'submitted', 'reason': '  Ukuran   kekecilan '}})
    assert notice_id == 'ORD-2-return-submitted'
    assert fields == {'orderId': 'ORD-2', 'kind': 'return', 'title': 'Pengajuan retur baru',
                      'body': 'Pembeli mengajukan retur untuk pesanan ORD-2. Alasan: Ukuran kekecilan',
                      'link': '/seller/orders/ORD-2'}
    # Staff decisions on the return are not staff notices.
    assert ids({'return_request': {'status': 'submitted'}}, {'return_request': {'status': 'approved'}}) == []


def test_shipping_problems_by_attempt_and_not_normal_steps():
    assert ids({'shipping': {'provider_status': 'allocated'}}, {'shipping': {'provider_status': 'on_hold'}}) == ['ORD-1-ship0-on_hold']
    assert ids({'shipping': {'provider_status': 'confirmed'}}, {'shipping': {'provider_status': 'cancelled'}}) == ['ORD-1-ship0-cancelled']
    again = {'shipping': {'provider_status': 'returned', 'previous_shipments': [{}]}}
    assert ids({'shipping': {'provider_status': 'return_in_transit', 'previous_shipments': [{}]}}, again) == ['ORD-1-ship1-returned']
    assert ids({'shipping': {'provider_status': 'on_hold'}}, {'shipping': {'provider_status': 'on_hold'}}) == []
    assert ids({'shipping': {'provider_status': 'picked'}}, {'shipping': {'provider_status': 'dropping_off'}}) == []


def test_question_notice_previews_the_message():
    notice_id, fields = question_notice('ORD-3', 'm1', {'text': 'Kak,\n resi   mana?'})
    assert notice_id == 'ORD-3-ask-m1'
    assert fields['kind'] == 'chat' and fields['body'] == 'Kak, resi mana?' and fields['link'] == '/seller/orders/ORD-3'
    assert question_notice('ORD-3', 'm2', {'text': 'x' * 300})[1]['body'].endswith('…')


emulator = pytest.mark.skipif(os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080'
                              or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa', reason='requires demo-zarqa Firestore emulator')


@emulator
def test_staff_notices_are_idempotent_and_purged():
    import datetime
    from services.staff_notifications import COLLECTION, deliver_staff_order_notices, purge_old_staff_notices
    from shared.firestore_client import db
    assert db.project == 'demo-zarqa'

    order_id = f'STAFF-{uuid.uuid4().hex[:8]}'
    before, after = {'payment': {'status': 'pending'}}, {'payment': {'status': 'paid'}}
    assert deliver_staff_order_notices(order_id, before, after) == 1
    assert deliver_staff_order_notices(order_id, before, after) == 0
    doc = db.collection(COLLECTION).document(f'{order_id}-paid').get()
    assert doc.exists and doc.to_dict()['source'] == 'zarqa_staff'

    # Purge only removes notices past retention.
    future = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=91)
    assert db.collection(COLLECTION).document(f'{order_id}-paid').get().exists
    purge_old_staff_notices(now=future)
    assert not db.collection(COLLECTION).document(f'{order_id}-paid').get().exists


@emulator
def test_buyer_burst_is_one_staff_notice_until_staff_reply():
    from services.order_chat import record_message
    from services.staff_notifications import COLLECTION
    from shared.firestore_client import db

    order_id = f'ASK-{uuid.uuid4().hex[:8]}'
    room = f'shop-{order_id}-buyer'
    db.collection('orders').document(order_id).set({'userId': f'{order_id}-buyer'})
    import datetime
    base = datetime.datetime(2026, 12, 1, tzinfo=datetime.timezone.utc)

    def msg(sender, minutes, text='halo'):
        return {'sender': sender, 'text': text, 'createdAt': base + datetime.timedelta(minutes=minutes)}

    record_message(order_id, 'm1', msg('buyer', 1))
    record_message(order_id, 'm2', msg('buyer', 2))
    record_message(order_id, 'm3', msg('staff', 3))
    record_message(order_id, 'm4', msg('buyer', 4))
    notices = sorted(d.id for d in db.collection(COLLECTION).where('orderId', '==', room).get())
    assert notices == [f'{room}-ask-m1', f'{room}-ask-m4']
