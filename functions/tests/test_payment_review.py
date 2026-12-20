"""Only run against a disposable local demo project. No external provider calls."""
import os
import time
import uuid
from inspect import unwrap
from types import SimpleNamespace
from unittest.mock import Mock

import pytest

if os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080' or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa':
    pytest.skip('requires demo-zarqa Firestore emulator', allow_module_level=True)
os.environ.update(MIDTRANS_SERVER_KEY='', BITESHIP_API_KEY='', FIREBASE_CONFIG='{"projectId":"demo-zarqa"}')
from services import checkout_service as checkout, payment_recovery, webhook_ledger as ledger
from services.payment_review import ReviewError, resolve_payment_review
from shared.firestore_client import db

assert db.project == 'demo-zarqa'
rate = {'courier_code': 'jne', 'courier_service_code': 'reg', 'price': 15000}
shipping = {'customer_name': 'Demo', 'phone': '0812', 'address': {'district_id': 'A'}}


@pytest.fixture
def held(monkeypatch):
    """An order the scheduler kept because Midtrans still said pending."""
    product = db.collection('products').document()
    product.set({'isActive': True, 'name': 'Baju', 'price': 100000, 'weight_grams': 600,
                 'variants': [{'sku': 'S', 'size': 'S', 'color': 'blue', 'stock': 1, 'reserved': 0}]})
    monkeypatch.setattr(checkout.biteship, 'get_rates', Mock(return_value=[rate]))
    code = uuid.uuid4().hex.upper()
    db.collection('vouchers').document(code).set({'isActive': True, 'discountType': 'fixed',
                                                   'discountValue': 1000, 'expiresAt': 4102444800000})
    order_id = checkout.run_checkout('u', [{'productId': product.id, 'quantity': 1, 'sku': 'S'}],
                                     shipping, rate, 'A', voucher_code=code)['order_id']
    db.collection('orders').document(order_id).update({'reservation_expires_at': 1})
    monkeypatch.setattr(payment_recovery.midtrans, 'IS_MOCK', False)
    monkeypatch.setattr(payment_recovery.midtrans, 'order_payment_status', lambda oid: {
        'order_id': oid, 'transaction_id': 'trx-' + oid, 'transaction_status': 'pending',
        'gross_amount': '114000.00'})
    assert payment_recovery.settle_expired_order(order_id) == 'held:payment_pending'
    return order_id, product, db.collection('vouchers').document(code)


def record(record_id):
    return db.collection('payment_reconciliation').document(record_id)


def variant(product):
    v = product.get().get('variants')[0]
    return v['stock'], v['reserved']


def test_release_cancels_held_order_and_returns_stock_once(held):
    order_id, product, voucher = held
    assert variant(product) == (1, 1)
    assert resolve_payment_review(order_id, 'owner', 'release', 'Dibatalkan di Midtrans.', now=5) == 'release'
    order = db.collection('orders').document(order_id).get()
    assert order.get('status') == 'cancelled'
    assert order.get('payment.status') == 'failed'
    assert variant(product) == (1, 0)
    assert voucher.get().get('reservedCount') == 0
    assert db.collection('processed_webhooks').document('owner-release-' + order_id).get().get('source') == 'owner'
    assert record(order_id).get().get('resolution') == {
        'action': 'release', 'note': 'Dibatalkan di Midtrans.', 'by': 'owner', 'at': 5}

    # A retry returns the same answer without touching stock again.
    assert resolve_payment_review(order_id, 'owner', 'release', 'Dibatalkan di Midtrans.') == 'release'
    assert variant(product) == (1, 0)
    with pytest.raises(ReviewError, match='sudah ditangani'):
        resolve_payment_review(order_id, 'owner', 'close', 'Lain.')


def test_close_waits_while_the_order_still_holds_stock(held):
    order_id, product, _ = held
    with pytest.raises(ReviewError) as error:
        resolve_payment_review(order_id, 'owner', 'close', 'Sudah dicek.')
    assert error.value.code == 'not_ready'
    assert 'resolution' not in record(order_id).get().to_dict()
    assert variant(product) == (1, 1)


def test_a_new_hold_reopens_a_closed_case(held, monkeypatch):
    order_id, product, _ = held
    # Midtrans later settles the payment, so the case can be closed.
    db.collection('orders').document(order_id).update({'reservation_expires_at': 1})
    monkeypatch.setattr(payment_recovery.midtrans, 'order_payment_status', lambda oid: {
        'order_id': oid, 'transaction_id': 'trx-' + oid, 'transaction_status': 'settlement',
        'gross_amount': '114000.00'})
    assert payment_recovery.settle_expired_order(order_id) == 'paid'
    assert resolve_payment_review(order_id, 'owner', 'close', 'Lunas setelah dicek.') == 'close'
    assert record(order_id).get().get('resolution.action') == 'close'

    payment_recovery._hold(order_id, 'payment_refund', 'refund', now=time.time())
    assert 'resolution' not in record(order_id).get().to_dict()


def test_close_records_a_late_payment_without_changing_the_order():
    order_id = f'REVIEW-{uuid.uuid4().hex[:10]}'
    db.collection('orders').document(order_id).set({'status': 'cancelled', 'payment': {'status': 'expired'}})
    record('trx-late').set({'orderId': order_id, 'reason': 'late_payment', 'status': 'expired'})
    with pytest.raises(ReviewError, match='masih ditahan'):
        resolve_payment_review('trx-late', 'owner', 'release', 'Coba.')
    assert resolve_payment_review('trx-late', 'owner', 'close', 'Refund penuh di Midtrans.', now=7) == 'close'
    assert db.collection('orders').document(order_id).get().get('status') == 'cancelled'
    record('trx-late').delete()


def test_another_late_payment_reopens_the_case():
    order_id = f'REVIEW-{uuid.uuid4().hex[:10]}'
    trx = 'trx-' + order_id
    db.collection('orders').document(order_id).set({'status': 'cancelled', 'payment': {'status': 'expired'},
                                                   'financials': {'total': 114000}})
    record(trx).set({'orderId': order_id, 'reason': 'late_payment',
                     'resolution': {'action': 'close', 'note': 'x', 'by': 'owner', 'at': 1}})
    ledger.apply_webhook(order_id, trx, 'settlement', 114000)
    late = record(trx).get().to_dict()
    assert late['reason'] == 'late_payment' and 'resolution' not in late


def test_unknown_record_and_action():
    with pytest.raises(ReviewError) as missing:
        resolve_payment_review(f'NOPE-{uuid.uuid4().hex[:8]}', 'owner', 'close', 'x')
    assert missing.value.code == 'not_found'
    with pytest.raises(ReviewError) as invalid:
        resolve_payment_review('anything', 'owner', 'refund', 'x')
    assert invalid.value.code == 'invalid'


def test_callable_allows_finance_role_and_needs_a_note(monkeypatch):
    import main
    calls = []
    monkeypatch.setattr(main, 'resolve_payment_review', lambda *args: calls.append(args) or 'close')
    monkeypatch.setattr(main, 'require_role', lambda req, roles: (_ for _ in ()).throw(
        main.https_fn.HttpsError(main.https_fn.FunctionsErrorCode.PERMISSION_DENIED, 'no'))
        if roles != {'finance'} else 'finance-uid')
    request = lambda data: SimpleNamespace(auth=SimpleNamespace(uid='finance-uid'), data=data)
    fn = unwrap(main.resolve_payment_reconciliation)
    for bad in ({'recordId': 'a/b', 'note': 'x'}, {'recordId': 'a', 'note': '  '},
                {'recordId': 'a', 'note': 'x' * 1001}):
        with pytest.raises(main.https_fn.HttpsError):
            fn(request({**bad, 'action': 'close'}))
    assert fn(request({'recordId': 'abc', 'action': 'close', 'note': ' cek '})) == {'result': 'close'}
    assert calls == [('abc', 'finance-uid', 'close', 'cek')]
