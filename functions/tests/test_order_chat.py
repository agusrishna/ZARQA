import datetime
import os
import uuid

import pytest

from services.order_chat import preview, reply_notice, thread_update


def test_preview_flattens_and_truncates():
    assert preview('  Halo\n\nkak  ') == 'Halo kak'
    long = preview('x' * 500)
    assert len(long) == 140 and long.endswith('…')


def test_buyer_message_awaits_a_reply_and_sends_no_notice():
    message = {'sender': 'buyer', 'text': 'Ukuran M ada?', 'createdAt': 1}
    assert thread_update('O1', 'u1', message) == {
        'orderId': 'O1', 'userId': 'u1', 'lastText': 'Ukuran M ada?', 'lastSender': 'buyer',
        'lastMessageAt': 1, 'awaitingReply': True,
    }
    assert reply_notice('O1', 'm1', message) is None


def test_staff_reply_clears_waiting_and_notifies_buyer():
    message = {'sender': 'staff', 'text': 'Ada kak, dikirim besok.', 'createdAt': 2}
    assert thread_update('O1', 'u1', message)['awaitingReply'] is False
    assert reply_notice('O1', 'm2', message) == ('O1-chat-m2', {
        'orderId': 'O1', 'kind': 'chat', 'title': 'Balasan dari ZARQA',
        'body': 'Ada kak, dikirim besok.', 'link': '/orders/O1',
    })


@pytest.mark.skipif(os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080'
                    or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa', reason='requires demo-zarqa Firestore emulator')
def test_record_message_keeps_newest_and_notifies_once():
    from services.order_chat import record_message
    from shared.firestore_client import db

    order_id = f'CHAT-{uuid.uuid4().hex[:8]}'
    uid = f'buyer-{uuid.uuid4().hex[:8]}'
    db.collection('orders').document(order_id).set({'userId': uid})
    t1 = datetime.datetime(2026, 12, 20, 9, 0, tzinfo=datetime.timezone.utc)
    t2 = t1 + datetime.timedelta(minutes=5)

    reply = {'sender': 'staff', 'authorId': 'wh', 'text': 'Siap kak', 'createdAt': t2}
    assert record_message(order_id, 'm2', reply) == (True, True)
    # A retried trigger leaves one notice.
    assert record_message(order_id, 'm2', reply) == (True, False)
    # An older buyer message arriving late does not overwrite the summary.
    question = {'sender': 'buyer', 'authorId': uid, 'text': 'Kapan dikirim?', 'createdAt': t1}
    assert record_message(order_id, 'm1', question) == (False, False)

    thread = db.collection('order_chats').document(order_id).get().to_dict()
    assert thread['lastSender'] == 'staff' and thread['awaitingReply'] is False
    notices = db.collection('users').document(uid).collection('notifications').get()
    assert [n.id for n in notices] == [f'{order_id}-chat-m2']
    assert notices[0].get('source') == 'zarqa_order'


@pytest.mark.skipif(os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080'
                    or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa', reason='requires demo-zarqa Firestore emulator')
def test_record_message_ignores_unknown_order():
    from services.order_chat import record_message

    assert record_message(f'NOPE-{uuid.uuid4().hex[:8]}', 'm1', {'sender': 'buyer', 'text': 'x'}) == (False, False)


@pytest.mark.skipif(os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080'
                    or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa', reason='requires demo-zarqa Firestore emulator')
def test_muted_chat_updates_inbox_without_notice():
    from services.order_chat import record_message
    from shared.firestore_client import db

    order_id = f'CHAT-{uuid.uuid4().hex[:8]}'
    uid = f'buyer-{uuid.uuid4().hex[:8]}'
    db.collection('orders').document(order_id).set({'userId': uid})
    db.collection('users').document(uid).collection('preferences').document('notifications').set({'muted': ['chat']})
    reply = {'sender': 'staff', 'text': 'Siap', 'createdAt': datetime.datetime.now(datetime.timezone.utc)}
    assert record_message(order_id, 'm1', reply) == (True, False)
    assert db.collection('users').document(uid).collection('notifications').get() == []
