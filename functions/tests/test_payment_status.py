from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

import pytest

ORDER = 'ORD-TEST-1'


class PaymentMismatch(ValueError):
    pass


@pytest.fixture
def svc():
    db = Mock()
    ledger = SimpleNamespace(PaymentMismatch=PaymentMismatch, apply_webhook=Mock(), record_instructions=Mock(),
                             provider_order_id=lambda o: (o.get('payment') or {}).get('provider_order_id') or o['id'])
    provider = SimpleNamespace(IS_MOCK=False, order_payment_status=Mock())
    spec = spec_from_file_location('payment_status_under_test',
                                   Path(__file__).parents[1] / 'services' / 'payment_status.py')
    module = module_from_spec(spec)
    with patch.dict('sys.modules', {
        'shared.firestore_client': SimpleNamespace(db=db),
        'services.webhook_ledger': ledger,
        'adapters': SimpleNamespace(midtrans=provider),
    }):
        spec.loader.exec_module(module)
    return SimpleNamespace(module=module, db=db, ledger=ledger, provider=provider)


def order(svc, **payment):
    ref = svc.db.collection.return_value.document.return_value
    ref.get.return_value.to_dict.return_value = {
        'userId': 'buyer', 'payment': {'status': 'pending', **payment}}
    return ref


def status(transaction_status, **extra):
    return {'order_id': ORDER, 'transaction_id': 'trx-1', 'transaction_status': transaction_status,
            'gross_amount': '203000.00', **extra}


def test_channel_maps_to_one_snap_method(svc):
    assert svc.module.enabled_payments('bca_va') == ['bca_va']
    assert svc.module.enabled_payments('mandiri_bill') == ['echannel']
    assert svc.module.enabled_payments(None) is None
    for bad in ('bitcoin', 3, ['bca_va']):
        with pytest.raises(ValueError):
            svc.module.enabled_payments(bad)


def test_instructions_keep_only_payment_details(svc):
    got = svc.module.instructions(status('pending', payment_type='bank_transfer',
                                         va_numbers=[{'bank': 'bca', 'va_number': '12345678901'}],
                                         expiry_time='2026-12-22 10:18:55', customer_details={'x': 1}))
    assert got == {'payment_type': 'bank_transfer', 'bank': 'bca', 'va_number': '12345678901',
                   'expiry_time': '2026-12-22 10:18:55'}
    assert svc.module.instructions({'permata_va_number': '8562000', 'bill_key': '<b>'}) == {
        'bank': 'permata', 'va_number': '8562000'}


def test_pending_status_records_instructions(svc):
    svc.module.apply_verified(ORDER, 'trx-1', status('pending', bill_key='123', biller_code='70012'))
    svc.ledger.record_instructions.assert_called_once_with(
        ORDER, 'trx-1', {'bill_key': '123', 'biller_code': '70012'}, ORDER)
    svc.ledger.apply_webhook.assert_not_called()


def test_settlement_applies_payment(svc):
    svc.module.apply_verified(ORDER, 'trx-1', status('settlement'))
    svc.ledger.apply_webhook.assert_called_once_with(ORDER, 'trx-1', 'settlement', '203000.00', ORDER)


@pytest.mark.parametrize('verified', [
    status('settlement', order_id='OTHER'),
    status('capture', fraud_status='challenge'),
])
def test_suspicious_status_goes_to_review(svc, verified):
    with pytest.raises(PaymentMismatch):
        svc.module.apply_verified(ORDER, 'trx-1', verified)
    svc.ledger.apply_webhook.assert_not_called()


def test_refresh_settles_a_paid_order_without_the_webhook(svc):
    order(svc)
    svc.provider.order_payment_status.return_value = status('settlement')
    assert svc.module.refresh('buyer', ORDER, now=100.0) == 'settlement'
    svc.ledger.apply_webhook.assert_called_once()


def test_refresh_refuses_another_buyers_order(svc):
    order(svc)
    with pytest.raises(svc.module.NotYourOrder):
        svc.module.refresh('someone-else', ORDER)
    svc.provider.order_payment_status.assert_not_called()


def test_refresh_is_throttled_and_skips_settled_orders(svc):
    order(svc, checked_at=98.0)
    assert svc.module.refresh('buyer', ORDER, now=100.0) == 'throttled'
    order(svc, status='paid')
    assert svc.module.refresh('buyer', ORDER, now=100.0) == 'paid'
    svc.provider.order_payment_status.assert_not_called()


def test_refresh_before_the_buyer_opens_snap(svc):
    order(svc)
    svc.provider.order_payment_status.return_value = None
    assert svc.module.refresh('buyer', ORDER, now=100.0) == 'not_started'


def test_instructions_keep_qr_and_safe_app_links(svc):
    got = svc.module.instructions(status('pending', payment_type='gopay', qr_string='00020101021226',
                                         actions=[{'name': 'generate-qr-code', 'url': 'https://api.sandbox.midtrans.com/qr'},
                                                  {'name': 'deeplink-redirect', 'url': 'gojek://gopay/merchanttransfer?t=1'}]))
    assert got['qr_string'] == '00020101021226' and got['deeplink'] == 'gojek://gopay/merchanttransfer?t=1'
    bad = svc.module.instructions(status('pending', actions=[{'name': 'deeplink-redirect', 'url': 'javascript:alert(1)'}]))
    assert 'deeplink' not in bad


def test_refresh_asks_about_the_current_attempt(svc):
    order(svc, provider_order_id=ORDER + '-2')
    svc.provider.order_payment_status.return_value = {**status('settlement'), 'order_id': ORDER + '-2'}
    assert svc.module.refresh('buyer', ORDER, now=100) == 'settlement'
    svc.provider.order_payment_status.assert_called_once_with(ORDER + '-2')
    svc.ledger.apply_webhook.assert_called_once_with(ORDER, 'trx-1', 'settlement', '203000.00', ORDER + '-2')
