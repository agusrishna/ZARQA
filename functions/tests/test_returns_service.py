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
