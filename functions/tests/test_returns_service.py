from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

import pytest


@pytest.fixture
def service():
    spec = spec_from_file_location(
        'return_under_test', Path(__file__).parents[1] / 'services' / 'returns_service.py',
    )
    module = module_from_spec(spec)
    with patch.dict('sys.modules', {
        'shared.firestore_client': SimpleNamespace(db=None),
        'shared.transactions': SimpleNamespace(transact=None),
    }):
        spec.loader.exec_module(module)
    return module


def fixture_docs(status):
    order = Mock()
    order.get.return_value.to_dict.return_value = {
        'userId': 'buyer', 'payment': {'status': 'paid'}, 'status': 'completed',
        'return_request': {'status': status},
    }
    request = Mock()
    request.get.return_value.to_dict.return_value = {'status': status}
    return order, request


def test_inspection_with_findings_remains_in_review(service):
    transaction = Mock()
    order, request = fixture_docs('received')
    result = service._advance(transaction, order, request, 'warehouse', 'inspect', {
        'result': 'needs_review', 'note': 'Barang berbeda dari pengajuan.',
    })
    assert result == 'inspection_review'
    records = [call.args for call in transaction.update.call_args_list]
    assert records[0][0] is request
    assert records[0][1]['inspected_by'] == 'warehouse'
    assert records[1][0] is order
    assert set(records[1][1]) == {
        'return_request.status', 'return_request.inspection_note', 'updatedAt',
    }


@pytest.mark.parametrize('stage', ['approved', 'return_shipped'])
def test_inspection_cannot_skip_physical_receipt(service, stage):
    order, request = fixture_docs(stage)
    transaction = Mock()
    with pytest.raises(service.ReturnError, match='setelah paket diterima'):
        service._advance(transaction, order, request, 'warehouse', 'inspect', {
            'result': 'checked', 'note': 'Pemeriksaan selesai.',
        })
    transaction.update.assert_not_called()


def test_customer_cannot_record_waybill_for_another_order(service):
    order, request = fixture_docs('approved')
    transaction = Mock()
    with pytest.raises(service.ReturnError) as error:
        service._advance(transaction, order, request, 'different-buyer', 'ship', {
            'courier': 'JNE', 'waybill': 'RESI-1',
        })
    assert error.value.code == 'not_found'
    transaction.update.assert_not_called()


@pytest.mark.parametrize('amount', [True, 0, 300001])
def test_refund_draft_rejects_amounts_outside_paid_total(service, amount):
    order, request = fixture_docs('inspected')
    order.get.return_value.to_dict.return_value['financials'] = {'total': 300000}
    draft = Mock()
    draft.get.return_value.to_dict.return_value = None
    transaction = Mock()
    with pytest.raises(service.ReturnError) as error:
        service._resolve(transaction, order, request, draft, 'owner', 'draft', {
            'amount': amount, 'note': 'Keterangan.',
        })
    assert error.value.code == 'invalid_amount'
    transaction.set.assert_not_called()
    transaction.update.assert_not_called()


def test_stale_version_cannot_withdraw_a_newer_refund_draft(service):
    order, request = fixture_docs('refund_drafted')
    draft = Mock()
    draft.get.return_value.to_dict.return_value = {
        'status': 'draft', 'previous_status': 'inspected', 'revision': 2,
    }
    transaction = Mock()
    with pytest.raises(service.ReturnError, match='Draf sudah berubah'):
        service._resolve(transaction, order, request, draft, 'owner', 'withdraw', {'revision': 1})
    transaction.update.assert_not_called()


def docs(status, **request_extra):
    order = Mock()
    order.get.return_value.to_dict.return_value = {
        'userId': 'buyer', 'payment': {'status': 'paid'}, 'status': 'completed', 'items': [{'price_at_purchase': 100000, 'quantity': 2}],
        'financials': {'total': 215000, 'shipping_fee': 15000}, 'return_request': {'status': status},
    }
    request = Mock()
    request.get.return_value.to_dict.return_value = {'status': status, 'items': [{'index': 0, 'quantity': 1}], 'reason_code': 'size', **request_extra}
    return order, request


@pytest.mark.parametrize('amount', [None, 0, 100000, 200000])
def test_an_offer_must_be_less_than_the_full_return_amount(service, amount):
    order, request = docs('submitted')
    with pytest.raises(service.ReturnError, match='lebih kecil'):
        service._review(Mock(), order, request, 'staff', 'offered', 'n', amount)


def test_an_offer_is_made_once_and_waits_for_the_buyer(service):
    order, request = docs('submitted')
    transaction = Mock()
    assert service._review(transaction, order, request, 'staff', 'offered', 'Simpan barangnya', 40000) == 'offered'
    saved = transaction.update.call_args_list[0].args[1]
    assert saved['offer'] == {'amount': 40000, 'note': 'Simpan barangnya'} and saved['offer_due_at'] > 0 and 'refund_amount' not in saved
    order, request = docs('submitted', offer={'amount': 40000})
    with pytest.raises(service.ReturnError, match='sekali'):
        service._review(Mock(), order, request, 'staff', 'offered', 'n', 30000)


def test_only_the_buyer_accepts_and_gets_the_offered_amount(service):
    order, request = docs('offered', offer={'amount': 40000, 'note': 'n'})
    with pytest.raises(service.ReturnError):
        service._advance(Mock(), order, request, 'other', 'accept_offer', {})
    with patch.object(service, '_start_refund') as refund:
        assert service._advance(Mock(), order, request, 'buyer', 'accept_offer', {}) == 'refund_processing'
    assert refund.call_args.args[3] == 40000


@pytest.mark.parametrize('action,actor', [('decline_offer', 'buyer'), ('lapse_offer', 'system')])
def test_a_refused_or_ignored_offer_goes_back_to_review(service, action, actor):
    order, request = docs('offered', offer={'amount': 40000, 'note': 'n'})
    transaction = Mock()
    with patch.object(service, '_start_refund') as refund:
        assert service._advance(transaction, order, request, actor, action, {'respond_days': 2}) == 'submitted'
    refund.assert_not_called()
    saved = transaction.update.call_args_list[0].args[1]
    assert saved['offer']['declined'] and saved['respond_due_at'] > 0


def test_one_appeal_in_time_after_a_refusal(service):
    from datetime import datetime, timedelta, timezone
    now = datetime.now(timezone.utc)
    ask = {'note': 'Mohon dicek lagi', 'photos': []}
    order, request = docs('declined', reviewedAt=now)
    assert service._advance(Mock(), order, request, 'buyer', 'appeal', ask) == 'appealed'
    for extra in ({'reviewedAt': now - timedelta(days=4)}, {'reviewedAt': now, 'appeal': {'result': 'rejected'}}):
        order, request = docs('declined', **extra)
        with pytest.raises(service.ReturnError):
            service._advance(Mock(), order, request, 'buyer', 'appeal', ask)


@pytest.mark.parametrize('origin,reason,expected', [('declined', 'size', 'approved'), ('declined', 'not_received', 'refund_processing'),
                                                   ('closed_no_refund', 'size', 'refund_processing')])
def test_a_granted_appeal_asks_for_the_goods_only_when_they_are_still_out(service, origin, reason, expected):
    order, request = docs('appealed', appeal={'note': 'n', 'from': origin}, reason_code=reason)
    with patch.object(service, '_start_refund') as refund:
        assert service._resolve(Mock(), order, request, Mock(), 'owner', 'appeal_grant', {'amount': 100000, 'note': 'ok'}) == expected
    assert refund.called == (expected == 'refund_processing')


def test_a_rejected_appeal_restores_the_refusal(service):
    order, request = docs('appealed', appeal={'note': 'n', 'from': 'declined'})
    assert service._resolve(Mock(), order, request, Mock(), 'owner', 'appeal_reject', {'note': 'Tetap ditolak'}) == 'declined'
