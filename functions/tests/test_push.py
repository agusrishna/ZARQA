import os
import uuid

import pytest

from services.push import DEVICES, _push, forget_devices, push_to_buyers, push_to_staff

emulator = pytest.mark.skipif(os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080'
                              or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa', reason='requires demo-zarqa Firestore emulator')
NOTICE = ('A1-paid', {'title': 'Pembayaran diterima', 'body': 'Pesanan A1', 'link': '/orders/A1', 'kind': 'payment'})


class Device:
    def __init__(self, token):
        self.id, self.token, self.reference, self.deleted = token, token, self, 0

    def get(self, _):
        return self.token

    def delete(self):
        self.deleted += 1


def test_a_dead_token_is_dropped_once_and_others_still_get_it():
    from firebase_admin import messaging
    dead, busy, fine = Device('dead'), Device('busy'), Device('fine')
    errors = {'dead': messaging.UnregisteredError('gone'), 'busy': RuntimeError('later'), 'fine': None}
    sent = _push([dead, busy, fine], [NOTICE, NOTICE], lambda messages: [errors[m['token']] for m in messages])
    assert sent == 2 and (dead.deleted, busy.deleted, fine.deleted) == (1, 0, 0)


def test_large_sends_are_split():
    sizes = []

    def transport(messages):
        sizes.append(len(messages))
        return [None] * len(messages)
    assert _push([Device(str(i)) for i in range(1100)], [NOTICE], transport) == 1100
    assert sizes == [500, 500, 100]


def test_a_failure_never_reaches_the_caller():
    assert push_to_buyers(None, ['u1'], [NOTICE]) == 0
    assert push_to_staff(None, [NOTICE]) == 0


@emulator
def test_only_the_right_devices_get_a_notice():
    from shared.firestore_client import db
    mark = uuid.uuid4().hex[:8]
    buyer, other = f'pb-{mark}', f'po-{mark}'
    rows = {'buyer': (buyer, False), 'buyer2': (buyer, False), 'as-staff': (buyer, True), 'other': (other, False)}
    for name, (uid, staff) in rows.items():
        db.collection(DEVICES).document(f'{mark}-{name}').set({'uid': uid, 'token': f'{mark}-{name}', 'staff': staff})
    got = []

    def transport(messages):
        got.extend(m for m in messages if m['token'].startswith(mark))
        return [None] * len(messages)
    try:
        assert push_to_buyers(db, [buyer, buyer], [NOTICE], transport) == 2
        assert {m['token'] for m in got} == {f'{mark}-buyer', f'{mark}-buyer2'}
        assert got[0]['data'] == {'id': 'A1-paid', 'title': 'Pembayaran diterima', 'body': 'Pesanan A1', 'link': '/orders/A1'}
        got.clear()
        push_to_staff(db, [NOTICE], transport)
        assert [m['token'] for m in got] == [f'{mark}-as-staff']
        assert forget_devices(db, buyer) == 3
        assert push_to_buyers(db, [buyer], [NOTICE], transport) == 0
    finally:
        for uid in (buyer, other):
            forget_devices(db, uid)
