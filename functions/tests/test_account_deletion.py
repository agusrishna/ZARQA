"""Account deletion against the Firestore emulator; Auth and Storage are replaced."""
import os
import time
import types
import uuid

import pytest

if os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080' or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa':
    pytest.skip('requires demo-zarqa Firestore emulator', allow_module_level=True)
os.environ.setdefault('FIREBASE_CONFIG', '{"projectId":"demo-zarqa"}')

from services import account_deletion as deletion
from shared.firestore_client import db

assert db.project == 'demo-zarqa'


@pytest.fixture
def buyer(monkeypatch):
    uid = f'buyer-{uuid.uuid4().hex[:10]}'
    state = types.SimpleNamespace(uid=uid, deleted=[], photos=[], claims={}, storage_down=False)
    monkeypatch.setattr(deletion, '_login', lambda _uid: types.SimpleNamespace(custom_claims=state.claims))
    monkeypatch.setattr(deletion.admin_auth, 'delete_user', state.deleted.append)

    def photos(target):
        if state.storage_down:
            raise RuntimeError('storage')
        state.photos.append(target)
    monkeypatch.setattr(deletion, '_delete_photos', photos)

    user = db.collection('users').document(uid)
    user.set({'uid': uid, 'email': 'x@zarqa.test', 'addresses': [{'detail': 'Jl. Contoh'}]})
    user.collection('notifications').document('n').set({'title': 'x'})
    for name in ('carts', 'zarqa_shop_chats', 'zarqa_customers', 'zarqa_loyalty'):
        db.collection(name).document(uid).set({'x': 1})
    db.collection('zarqa_shop_chats').document(uid).collection('messages').document('m').set({'text': 'halo'})
    db.collection('zarqa_loyalty').document(uid).collection('ledger').document('l').set({'delta': 1})
    ask(uid)
    return state


def ask(uid):
    db.collection(deletion.REQUESTS).document(uid).set({'status': 'pending'})


def request(uid):
    return db.collection(deletion.REQUESTS).document(uid).get().to_dict()


def order(uid, status='completed', **extra):
    ref = db.collection('orders').document(f'DEL-{uuid.uuid4().hex[:10]}')
    ref.set({
        'userId': uid, 'status': status, 'productIds': [f'p-{ref.id}'], 'financials': {'total': 120000},
        'shipping': {'customer_name': 'Pembeli Contoh', 'phone': '081200000000',
                     'address': {'city': 'Kota Contoh', 'detail': 'Jl. Contoh', 'latitude': -6.2, 'longitude': 106.8}},
        **extra,
    })
    ref.collection('messages').document('m').set({'text': 'halo'})
    db.collection('order_chats').document(ref.id).set({'userId': uid})
    db.collection('order_chats').document(f'shop-{uid}').set({'userId': uid})
    return ref


def test_removes_personal_data_and_keeps_the_books(buyer):
    ref = order(buyer.uid)
    review = db.collection('products').document(f'p-{ref.id}').collection('reviews').document(f'{ref.id}_p-{ref.id}')
    review.set({'userId': buyer.uid, 'userName': 'Pembeli Contoh', 'rating': 5, 'text': 'Bagus'})
    returned = db.collection('return_requests').document(ref.id)
    returned.set({'reason': 'Ukuran', 'photos': ['a'], 'status': 'refunded'})
    other = order('someone-else')

    assert deletion.delete_account(buyer.uid) == 'done'

    kept = ref.get().to_dict()
    assert kept['financials']['total'] == 120000
    assert kept['userId'].startswith('deleted-')
    assert kept['shipping'] == {'customer_name': 'Akun dihapus', 'phone': '', 'address': {'city': 'Kota Contoh', 'detail': ''}}
    assert not ref.collection('messages').get()
    assert not db.collection('order_chats').document(ref.id).get().exists
    assert not db.collection('order_chats').document(f'shop-{buyer.uid}').get().exists
    assert review.get().to_dict() == {'userId': kept['userId'], 'userName': 'Pembeli ZARQA', 'rating': 5, 'text': 'Bagus'}
    assert returned.get().to_dict() == {'reason': '', 'photos': [], 'status': 'refunded'}
    for name in ('users', 'carts', 'zarqa_shop_chats', 'zarqa_customers', 'zarqa_loyalty'):
        doc = db.collection(name).document(buyer.uid)
        assert not doc.get().exists and not list(doc.collections())
    assert buyer.deleted == [buyer.uid] and buyer.photos == [buyer.uid]
    assert other.get().to_dict()['shipping']['phone'] == '081200000000'
    assert set(request(buyer.uid)) == {'status', 'updatedAt'}
    assert deletion.delete_account(buyer.uid) is None


@pytest.mark.parametrize('fields, reason', [
    ({'status': 'awaiting_payment'}, 'order'),
    ({'status': 'shipped'}, 'order'),
    ({'refund': {'status': 'manual'}}, 'refund'),
    ({'status': None}, 'order'),
    ({'return_request': {'status': 'submitted'}}, 'return'),
    ({'return_request': {'status': 'refund_processing'}}, 'return'),
    ({'status': 'cancelled', 'payment': {'status': 'paid'}}, 'refund'),
])
def test_waits_for_running_orders(buyer, fields, reason):
    ref = order(buyer.uid, **fields)
    assert deletion.delete_account(buyer.uid) == 'blocked'
    assert request(buyer.uid)['reason'] == reason
    assert ref.get().to_dict()['userId'] == buyer.uid
    assert db.collection('users').document(buyer.uid).get().exists and not buyer.deleted


def test_waits_for_the_return_window(buyer):
    ref = order(buyer.uid)
    ref.update({'shipping.delivered_at': time.time() - 86400})
    assert deletion.delete_account(buyer.uid) == 'blocked'
    assert request(buyer.uid)['reason'] == 'return_window'
    ref.update({'shipping.delivered_at': time.time() - 40 * 86400})
    ask(buyer.uid)
    assert deletion.delete_account(buyer.uid) == 'done'


def test_waits_for_a_payment_under_review(buyer):
    ref = order(buyer.uid, status='cancelled', payment={'status': 'expired'})
    record = db.collection('payment_reconciliation').document(f'trx-{ref.id}')
    record.set({'orderId': ref.id, 'reason': 'late_payment'})
    assert deletion.delete_account(buyer.uid) == 'blocked'
    assert request(buyer.uid)['reason'] == 'payment'
    record.update({'resolution': {'action': 'close'}})
    ask(buyer.uid)
    assert deletion.delete_account(buyer.uid) == 'done'


def test_deleting_does_not_lift_a_cod_pause(buyer):
    for _ in range(2):
        order(buyer.uid, status='cancelled', payment={'status': 'failed'}, cod_failed_at=time.time() - 86400)
    assert deletion.delete_account(buyer.uid) == 'blocked'
    assert request(buyer.uid)['reason'] == 'cod'


def test_refunded_cancellation_is_settled(buyer):
    order(buyer.uid, status='cancelled', payment={'status': 'paid'}, refund={'status': 'sent'})
    assert deletion.delete_account(buyer.uid) == 'done'


def test_checkout_is_closed_while_waiting(buyer):
    assert deletion.deletion_requested(buyer.uid)
    db.collection(deletion.REQUESTS).document(buyer.uid).set({'status': 'blocked'})
    assert not deletion.deletion_requested(buyer.uid)


def test_staff_accounts_are_refused(buyer):
    db.collection('users').document(buyer.uid).update({'roles': ['finance']})
    assert deletion.delete_account(buyer.uid) == 'blocked'
    assert request(buyer.uid)['reason'] == 'staff' and not buyer.deleted


def test_staff_claim_without_profile_role_is_refused(buyer):
    buyer.claims = {'zarqa_roles': ['owner']}
    assert deletion.delete_account(buyer.uid) == 'blocked'


def test_withdrawn_request_changes_nothing(buyer):
    db.collection(deletion.REQUESTS).document(buyer.uid).delete()
    assert deletion.delete_account(buyer.uid) is None
    assert db.collection('users').document(buyer.uid).get().exists


def test_photos_are_retried(buyer):
    buyer.storage_down = True
    assert deletion.delete_account(buyer.uid) == 'photos'
    assert not db.collection('users').document(buyer.uid).get().exists
    buyer.storage_down = False
    assert deletion.delete_account(buyer.uid) == 'done'
    assert buyer.photos == [buyer.uid]


def test_login_survives_in_the_shared_project(buyer, monkeypatch):
    monkeypatch.setattr(deletion, 'is_staging', True)
    # Functions there may not read logins at all.
    monkeypatch.setattr(deletion, '_login', lambda _uid: pytest.fail('login was read'))
    assert deletion.delete_account(buyer.uid) == 'done'
    assert not buyer.deleted
