import datetime
import os
import uuid

import pytest

from services.chat_auto import auto_reply, is_open
from services.order_chat import answer_stats, merge_threads, next_thread, preview, reply_notice

T1 = datetime.datetime(2026, 12, 21, 9, 0, tzinfo=datetime.timezone.utc)  # Monday 16.00 WIB
MINUTE = datetime.timedelta(minutes=1)
HOUR = datetime.timedelta(hours=1)
SETTINGS = {'welcomeOn': True, 'welcomeText': 'Halo kak', 'awayOn': True, 'awayText': 'Toko tutup', 'days': [1, 2, 3, 4, 5],
            'open': 480, 'close': 1020, 'faqOn': True, 'faq': [{'q': 'Bisa COD?', 'a': 'Bisa kak.'}]}
emulator = pytest.mark.skipif(os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080'
                              or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa', reason='requires demo-zarqa Firestore emulator')


def buyer(text='Ukuran M ada?', at=T1, **extra):
    return {'sender': 'buyer', 'text': text, 'createdAt': at, **extra}


def staff(at=T1, text='Ada kak'):
    return {'sender': 'staff', 'authorId': 's', 'text': text, 'createdAt': at}


def test_preview_flattens_and_truncates():
    assert preview('  Halo\n\nkak  ') == 'Halo kak'
    long = preview('x' * 500)
    assert len(long) == 140 and long.endswith('…')


def test_a_wait_runs_from_the_first_question_to_the_reply():
    first = next_thread({}, buyer())
    second = next_thread(first, buyer('Halo?', T1 + MINUTE))
    assert (second['awaitingReply'], second['waitingSince'], second['waitingCount'], second['lastText']) == (True, T1, 2, 'Halo?')
    done = next_thread(second, staff(T1 + HOUR))
    assert (done['awaitingReply'], done['waitingSince'], done['waitingCount']) == (False, None, 0)
    # An automatic answer settles a question without ending an earlier wait.
    assert not next_thread({}, buyer(), needs_reply=False).get('awaitingReply')
    assert next_thread(first, buyer(), needs_reply=False)['waitingCount'] == 1


def test_reply_time_is_counted_on_the_day_of_the_question():
    waiting = {'waitingSince': datetime.datetime(2026, 12, 21, 18, 0, tzinfo=datetime.timezone.utc)}
    at = waiting['waitingSince']
    assert answer_stats(waiting, staff(at + HOUR)) == ('2026-12-22', {'asked': 1, 'answered': 1, 'seconds': 3600})
    assert answer_stats(waiting, staff(at + 13 * HOUR)) == ('2026-12-22', {'asked': 1, 'answered': 0})
    assert answer_stats({}, staff()) is None
    assert answer_stats(waiting, buyer(at=at + HOUR)) is None


def test_old_order_conversations_become_one():
    merged = merge_threads([
        {'orderId': 'O2', 'lastText': 'baru', 'lastMessageAt': T1 + HOUR, 'awaitingReply': False},
        {'orderId': 'O1', 'lastText': 'lama', 'lastMessageAt': T1, 'awaitingReply': True},
    ])
    assert (merged['lastText'], merged['orderIds'], merged['awaitingReply'], merged['waitingSince']) == ('baru', ['O1', 'O2'], True, T1)
    assert merge_threads([])['orderIds'] == []


def test_opening_hours_use_jakarta_time():
    assert is_open(SETTINGS, T1)
    assert not is_open(SETTINGS, T1 + HOUR)  # 17.00 is closing time
    assert not is_open(SETTINGS, T1 - datetime.timedelta(days=1))  # Sunday
    assert is_open({}, T1)


def test_automatic_replies_do_not_repeat():
    assert auto_reply(SETTINGS, buyer(), {}) == ('welcome', 'Halo kak')
    assert auto_reply(SETTINGS, buyer(), {'autoAt': {'welcome': T1 - HOUR}}) is None
    assert auto_reply(SETTINGS, buyer(), {'autoAt': {'welcome': T1 - 25 * HOUR}}) == ('welcome', 'Halo kak')
    # Staff are already in the conversation.
    assert auto_reply(SETTINGS, buyer(), {'lastStaffAt': T1 - HOUR}) is None
    late = buyer(at=T1 + 3 * HOUR)
    assert auto_reply(SETTINGS, late, {'lastStaffAt': T1}) == ('away', 'Toko tutup')
    assert auto_reply(SETTINGS, late, {'autoAt': {'away': T1 + 2 * HOUR}}) is None
    assert auto_reply({**SETTINGS, 'awayOn': False}, late, {}) is None
    assert auto_reply({}, buyer(), {}) is None


def test_a_shop_question_is_answered_every_time():
    assert auto_reply(SETTINGS, buyer(' Bisa COD? '), {'autoAt': {'faq': T1}}) == ('faq', 'Bisa kak.')
    assert auto_reply({**SETTINGS, 'faqOn': False}, buyer('Bisa COD?'), {}) == ('welcome', 'Halo kak')
    assert auto_reply(SETTINGS, buyer('Bisa COD?', card={'type': 'product', 'id': 'p'}), {})[0] == 'welcome'


def test_staff_reply_notifies_buyer():
    assert reply_notice('shop-u1', 'm1', buyer()) is None
    assert reply_notice('shop-u1', 'm2', staff()) == ('shop-u1-chat-m2', {
        'orderId': 'shop-u1', 'kind': 'chat', 'title': 'Balasan dari ZARQA', 'body': 'Ada kak', 'link': '/chat/toko'})


def _buyer_with_order():
    from shared.firestore_client import db
    order_id, uid = f'CHAT-{uuid.uuid4().hex[:8]}', f'buyer-{uuid.uuid4().hex[:8]}'
    db.collection('orders').document(order_id).set({'userId': uid, 'shipping': {'customer_name': 'Siti'}})
    return db, order_id, uid


@emulator
def test_order_and_shop_messages_share_one_thread():
    from services.order_chat import record_message, record_shop_message

    db, order_id, uid = _buyer_with_order()
    # A summary from before conversations were joined.
    db.collection('order_chats').document(order_id).set({
        'orderId': order_id, 'userId': uid, 'lastText': 'Kapan dikirim?', 'lastSender': 'buyer', 'lastMessageAt': T1, 'awaitingReply': True})
    assert record_shop_message(uid, 'm2', staff(T1 + HOUR)) == (True, True)
    # A retried trigger leaves one notice and counts once.
    assert record_shop_message(uid, 'm2', staff(T1 + HOUR)) == (True, False)
    # An older message arriving late does not overwrite the summary.
    assert record_message(order_id, 'm1', buyer(at=T1)) == (False, False)

    threads = db.collection('order_chats').where('userId', '==', uid).get()
    assert [t.id for t in threads] == [f'shop-{uid}']
    thread = threads[0].to_dict()
    assert (thread['orderIds'], thread['awaitingReply'], thread['buyerName']) == ([order_id], False, 'Siti')
    notices = db.collection('users').document(uid).collection('notifications').get()
    assert [n.id for n in notices] == [f'shop-{uid}-chat-m2'] and notices[0].get('source') == 'zarqa_order'
    # An app version that still writes to the order lands in the same place.
    assert record_message(order_id, 'm3', buyer('Oke', T1 + 2 * HOUR)) == (True, False)
    assert db.collection('order_chats').document(f'shop-{uid}').get().get('lastText') == 'Oke'


@emulator
def test_a_late_message_still_brings_its_order():
    from services.order_chat import record_message, record_shop_message

    db, order_id, uid = _buyer_with_order()
    record_shop_message(uid, 'new', buyer('Baru', T1 + HOUR))
    assert record_message(order_id, 'old', buyer('Lama', T1)) == (False, False)
    thread = db.collection('order_chats').document(f'shop-{uid}').get().to_dict()
    assert (thread['orderIds'], thread['lastText'], thread['waitingCount']) == ([order_id], 'Baru', 1)


@emulator
def test_automatic_reply_is_written_once_and_keeps_the_wait():
    from services.order_chat import record_shop_message

    db, _, uid = _buyer_with_order()
    settings = db.collection('zarqa_settings').document('chat')
    settings.set(SETTINGS)
    try:
        for _ in range(2):
            assert record_shop_message(uid, 'm1', buyer()) == (True, False)
        record_shop_message(uid, 'm2', buyer('Bisa COD?', T1 + MINUTE))
    finally:
        settings.delete()
    messages = {d.id: d.to_dict() for d in db.collection('zarqa_shop_chats').document(uid).collection('messages').get()}
    assert {key: (m['auto'], m['text']) for key, m in messages.items()} == {
        'auto-m1': ('welcome', 'Halo kak'), 'auto-m2': ('faq', 'Bisa kak.')}
    assert record_shop_message(uid, 'auto-m1', messages['auto-m1']) == (False, False)
    thread = db.collection('order_chats').document(f'shop-{uid}').get().to_dict()
    assert (thread['awaitingReply'], thread['waitingCount'], thread['waitingSince']) == (True, 1, T1)


@emulator
def test_record_message_ignores_unknown_order():
    from services.order_chat import record_message

    assert record_message(f'NOPE-{uuid.uuid4().hex[:8]}', 'm1', {'sender': 'buyer', 'text': 'x'}) == (False, False)


@emulator
def test_muted_chat_updates_inbox_without_notice():
    from services.order_chat import record_message

    db, order_id, uid = _buyer_with_order()
    db.collection('users').document(uid).collection('preferences').document('notifications').set({'muted': ['chat']})
    assert record_message(order_id, 'm1', staff(datetime.datetime.now(datetime.timezone.utc))) == (True, False)
    assert db.collection('users').document(uid).collection('notifications').get() == []
