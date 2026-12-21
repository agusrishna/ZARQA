from datetime import datetime
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

import pytest
import requests

from adapters import midtrans

ORDER = 'ZRQ-TEST-1'


class PaymentMismatch(ValueError):
    pass


@pytest.fixture
def recovery():
    db = Mock()
    ledger = SimpleNamespace(PaymentMismatch=PaymentMismatch, apply_webhook=Mock(), expire_order=Mock())
    provider = SimpleNamespace(IS_MOCK=False, order_payment_status=Mock())
    spec = spec_from_file_location(
        'payment_recovery_under_test', Path(__file__).parents[1] / 'services' / 'payment_recovery.py',
    )
    service = module_from_spec(spec)
    with patch.dict('sys.modules', {
        'shared.firestore_client': SimpleNamespace(db=db),
        'services.webhook_ledger': ledger,
        'adapters': SimpleNamespace(midtrans=provider),
    }):
        spec.loader.exec_module(service)
    return SimpleNamespace(service=service, db=db, ledger=ledger, provider=provider)


def status(transaction_status, **extra):
    return {'order_id': ORDER, 'transaction_id': 'trx-1', 'transaction_status': transaction_status,
            'gross_amount': '215000.00', **extra}


def held(r):
    hold = r.db.collection.return_value.document.return_value
    return hold.set.call_args, hold.update.call_args


def test_mock_mode_keeps_local_expiry(recovery):
    recovery.provider.IS_MOCK = True
    assert recovery.service.settle_expired_order(ORDER) == 'released'
    recovery.ledger.expire_order.assert_called_once_with(ORDER)
    recovery.provider.order_payment_status.assert_not_called()


def test_no_provider_transaction_releases_stock(recovery):
    recovery.provider.order_payment_status.return_value = None
    assert recovery.service.settle_expired_order(ORDER) == 'released'
    recovery.ledger.expire_order.assert_called_once_with(ORDER)


@pytest.mark.parametrize('provider_status', ['expire', 'cancel', 'deny', 'failure', 'EXPIRE'])
def test_unpaid_provider_status_releases_stock(recovery, provider_status):
    recovery.provider.order_payment_status.return_value = status(provider_status)
    assert recovery.service.settle_expired_order(ORDER) == 'released'
    recovery.ledger.expire_order.assert_called_once_with(ORDER)
    recovery.ledger.apply_webhook.assert_not_called()


@pytest.mark.parametrize('paid', [status('settlement'), status('capture', fraud_status='accept')])
def test_missed_payment_is_applied_instead_of_cancelled(recovery, paid):
    recovery.provider.order_payment_status.return_value = paid
    assert recovery.service.settle_expired_order(ORDER) == 'paid'
    recovery.ledger.apply_webhook.assert_called_once_with(
        ORDER, 'trx-1', paid['transaction_status'], '215000.00')
    recovery.ledger.expire_order.assert_not_called()


@pytest.mark.parametrize('provider_status, fraud, reason', [
    ('pending', None, 'payment_pending'),
    ('capture', 'challenge', 'payment_capture'),
    ('authorize', None, 'payment_authorize'),
    ('refund', None, 'payment_refund'),
    ('', None, 'payment_unknown'),
])
def test_unclear_status_keeps_stock_and_rechecks_later(recovery, provider_status, fraud, reason):
    extra = {'fraud_status': fraud} if fraud else {}
    recovery.provider.order_payment_status.return_value = status(provider_status, **extra)
    with patch.object(recovery.service.time, 'time', return_value=1000):
        assert recovery.service.settle_expired_order(ORDER) == 'held:' + reason
    recovery.ledger.expire_order.assert_not_called()
    recovery.ledger.apply_webhook.assert_not_called()
    record, order_patch = held(recovery)
    assert record.args[0]['reason'] == reason
    assert record.kwargs == {'merge': True}
    assert order_patch.args[0] == {'reservation_expires_at': 1000 + recovery.service.HOLD_RECHECK_SECONDS}


def test_amount_mismatch_is_held(recovery):
    recovery.provider.order_payment_status.return_value = status('settlement')
    recovery.ledger.apply_webhook.side_effect = PaymentMismatch('Amount mismatch')
    assert recovery.service.settle_expired_order(ORDER) == 'held:Amount mismatch'
    recovery.ledger.expire_order.assert_not_called()


@pytest.mark.parametrize('body', [status('settlement', order_id='OTHER'), {'order_id': ORDER, 'transaction_status': 'settlement'}])
def test_status_for_another_order_is_held(recovery, body):
    recovery.provider.order_payment_status.return_value = body
    assert recovery.service.settle_expired_order(ORDER) == 'held:status_identity_mismatch'
    recovery.ledger.apply_webhook.assert_not_called()
    recovery.ledger.expire_order.assert_not_called()


def test_provider_outage_changes_nothing(recovery):
    recovery.provider.order_payment_status.side_effect = requests.ConnectionError()
    assert recovery.service.settle_expired_order(ORDER) == 'retry'
    recovery.ledger.expire_order.assert_not_called()
    ref = recovery.db.collection.return_value.document.return_value
    ref.update.assert_not_called()
    ref.set.assert_not_called()


def test_snap_expiry_closes_payment_before_reservation_ends():
    now = datetime.fromisoformat('2026-12-20T03:00:00+00:00').timestamp()
    assert midtrans.snap_expiry(now + 24 * 3600, now=now) == {
        'start_time': '2026-12-20 10:00:00 +0700', 'unit': 'minute', 'duration': 24 * 60 - 10,
    }
    with pytest.raises(ValueError):
        midtrans.snap_expiry(now + 10 * 60, now=now)


def test_snap_request_carries_expiry():
    with patch.object(midtrans, 'IS_MOCK', False), patch.object(midtrans.requests, 'post') as post:
        post.return_value.status_code = 200
        post.return_value.json.return_value = {'token': 't'}
        midtrans.create_snap_transaction('ZRQ-1', 1000, [], {}, reservation_expires_at=10_000_000_000)
        expiry = post.call_args.kwargs['json']['expiry']
        assert expiry['unit'] == 'minute' and expiry['duration'] > 0


@pytest.mark.parametrize('code, body, expected', [
    (404, {'status_code': '404'}, None),
    (200, {'status_code': '404', 'status_message': "Transaction doesn't exist."}, None),
    (200, {'status_code': '200', 'order_id': ORDER}, {'status_code': '200', 'order_id': ORDER}),
])
def test_order_status_lookup(code, body, expected):
    with patch.object(midtrans.requests, 'get') as get:
        get.return_value.status_code = code
        get.return_value.json.return_value = body
        assert midtrans.order_payment_status(ORDER) == expected
        assert get.call_args.args[0] == f'https://{midtrans.STATUS_HOST}/v2/{ORDER}/status'
        assert get.call_args.kwargs['allow_redirects'] is False


def test_order_status_lookup_raises_on_server_error():
    with patch.object(midtrans.requests, 'get') as get:
        get.return_value.status_code = 500
        get.return_value.raise_for_status.side_effect = requests.HTTPError('500')
        with pytest.raises(requests.HTTPError):
            midtrans.order_payment_status(ORDER)
