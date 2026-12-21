"""Switching payment method and cancelling unpaid orders, with Firestore and Midtrans mocked."""
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

import pytest

ORDER = 'ORD-' + 'A' * 32


class NotYourOrder(LookupError):
    pass


@pytest.fixture
def svc():
    db = Mock()
    firestore = SimpleNamespace(DELETE_FIELD='DELETE', SERVER_TIMESTAMP='NOW', ArrayUnion=lambda v: ('UNION', v))
    provider = SimpleNamespace(IS_MOCK=False, order_payment_status=Mock(), expire_transaction=Mock(),
                               charge=Mock(return_value={'transaction_id': 'trx-new', 'order_id': 'x'}),
                               create_snap_transaction=Mock(return_value={'token': 'snap-1'}),
                               CORE_CHANNELS={'bca_va': {}, 'qris': {}})
    status = SimpleNamespace(NotYourOrder=NotYourOrder, apply_verified=Mock(),
                             enabled_payments=lambda c: None if c is None else ([c] if c in ('bca_va', 'qris', 'credit_card') else (_ for _ in ()).throw(ValueError('x'))),
                             instructions=lambda body: {'va_number': '1'})
    ledger = SimpleNamespace(cancel_by_buyer=Mock(),
                             provider_order_id=lambda o: (o.get('payment') or {}).get('provider_order_id') or o['id'])
    checkout = SimpleNamespace(order_result=lambda o: {'total': 100, 'customer_name': 'A B', 'phone': '1',
                                                      'reservation_expires_at': 10_000, 'order_items': []},
                               snap_items=lambda r: [])
    spec = spec_from_file_location('payment_attempts_under_test',
                                   Path(__file__).parents[1] / 'services' / 'payment_attempts.py')
    module = module_from_spec(spec)
    with patch.dict('sys.modules', {
        'google.cloud': SimpleNamespace(firestore=firestore),
        'shared.firestore_client': SimpleNamespace(db=db),
        'services.payment_status': status,
        'services.webhook_ledger': ledger,
        'services.checkout_service': checkout,
        'adapters': SimpleNamespace(midtrans=provider),
    }):
        spec.loader.exec_module(module)
    ref = db.collection.return_value.document.return_value
    return SimpleNamespace(module=module, ref=ref, provider=provider, status=status, ledger=ledger)


def order(svc, **payment):
    svc.ref.get.return_value.to_dict.return_value = {
        'userId': 'buyer', 'status': 'awaiting_payment', 'reservation_expires_at': 10_000,
        'payment': {'status': 'pending', 'channel': 'bca_va', **payment}}


def provider_says(svc, *statuses):
    svc.provider.order_payment_status.side_effect = [
        None if s is None else {'order_id': 'x', 'transaction_id': 'trx-' + s, 'transaction_status': s}
        for s in statuses]


def updates(svc):
    return [c.args[0] for c in svc.ref.update.call_args_list]


def test_provider_ids_round_trip(svc):
    assert svc.module.attempt_provider_id(ORDER, 1) == ORDER
    assert svc.module.attempt_provider_id(ORDER, 3) == ORDER + '-3'
    assert svc.module.split_provider_id(ORDER + '-3') == ORDER
    assert svc.module.split_provider_id(ORDER) == ORDER
    assert svc.module.split_provider_id('ZRQ-TEST-1') == 'ZRQ-TEST-1'


def test_order_without_a_bill_keeps_its_id(svc):
    order(svc)
    provider_says(svc, None)
    assert svc.module.change_method('buyer', ORDER, 'qris', now=0) == 'started'
    assert svc.provider.charge.call_args.args[:2] == (ORDER, 'qris')
    svc.provider.expire_transaction.assert_not_called()


def test_open_bill_is_closed_before_a_new_attempt(svc):
    order(svc)
    provider_says(svc, 'pending', 'pending', 'expire')
    assert svc.module.change_method('buyer', ORDER, 'qris', now=0) == 'started'
    first = updates(svc)[0]
    # The order moves to the new attempt before the old bill is closed.
    assert first['payment.provider_order_id'] == ORDER + '-2'
    assert first['payment.closing_provider_order_id'] == ORDER
    svc.provider.expire_transaction.assert_called_once_with(ORDER)
    assert svc.provider.charge.call_args.args[:2] == (ORDER + '-2', 'qris')


def test_bill_paid_while_switching_settles_instead(svc):
    order(svc)
    provider_says(svc, 'pending', 'pending', 'settlement')
    assert svc.module.change_method('buyer', ORDER, 'qris', now=0) == 'paid'
    svc.status.apply_verified.assert_called_once()
    svc.provider.charge.assert_not_called()


def test_bill_that_will_not_close_opens_nothing_new(svc):
    order(svc)
    provider_says(svc, 'pending', 'pending', 'pending')
    with pytest.raises(svc.module.PaymentActionError):
        svc.module.change_method('buyer', ORDER, 'qris', now=0)
    svc.provider.charge.assert_not_called()


def test_switch_refused_near_the_deadline_and_for_others(svc):
    order(svc)
    with pytest.raises(svc.module.PaymentActionError):
        svc.module.change_method('buyer', ORDER, 'qris', now=10_000 - 60)
    with pytest.raises(NotYourOrder):
        svc.module.change_method('someone', ORDER, 'qris', now=0)
    with pytest.raises(ValueError):
        svc.module.change_method('buyer', ORDER, 'bitcoin', now=0)
    svc.provider.order_payment_status.assert_not_called()


def test_card_uses_snap(svc):
    order(svc)
    provider_says(svc, None)
    svc.module.change_method('buyer', ORDER, 'credit_card', now=0)
    svc.provider.create_snap_transaction.assert_called_once()
    assert updates(svc)[-1]['payment.snap_token'] == 'snap-1'


def test_cancel_closes_the_bill_then_releases(svc):
    order(svc)
    provider_says(svc, 'pending', 'expire')
    assert svc.module.cancel_order('buyer', ORDER, 'change_address') == 'cancelled'
    svc.provider.expire_transaction.assert_called_once_with(ORDER)
    svc.ledger.cancel_by_buyer.assert_called_once_with(ORDER, 'change_address')


def test_cancel_of_a_paid_bill_marks_it_paid(svc):
    order(svc)
    provider_says(svc, 'settlement')
    assert svc.module.cancel_order('buyer', ORDER, 'other') == 'paid'
    svc.ledger.cancel_by_buyer.assert_not_called()
    assert updates(svc)[-1] == {'cancellation': 'DELETE'}


def test_cancel_needs_a_known_reason_and_an_unpaid_order(svc):
    order(svc)
    with pytest.raises(ValueError):
        svc.module.cancel_order('buyer', ORDER, 'because')
    svc.ref.get.return_value.to_dict.return_value['status'] = 'paid'
    with pytest.raises(svc.module.PaymentActionError):
        svc.module.cancel_order('buyer', ORDER, 'other')
