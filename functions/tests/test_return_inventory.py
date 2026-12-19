from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

import pytest

from services.stock_service import with_restock


class ReturnError(Exception):
    pass


def test_restock_preserves_reserved_and_other_skus():
    variants = [
        {'sku': 'A', 'stock': 4, 'reserved': 2, 'color': 'Putih'},
        {'sku': 'B', 'stock': 6, 'reserved': 3},
    ]
    assert with_restock(variants, 'A', 2) == [
        {'sku': 'A', 'stock': 6, 'reserved': 2, 'color': 'Putih'}, variants[1],
    ]
    assert variants[0]['stock'] == 4
    with pytest.raises(ValueError):
        with_restock(variants, 'MISSING', 1)


def test_no_restock_records_the_decision_without_writing_inventory():
    spec = spec_from_file_location(
        'return_inventory_under_test', Path(__file__).parents[1] / 'services' / 'return_inventory.py',
    )
    service = module_from_spec(spec)
    with patch.dict('sys.modules', {
        'services.returns_service': SimpleNamespace(ReturnError=ReturnError),
        'shared.firestore_client': SimpleNamespace(db=Mock()),
        'shared.transactions': SimpleNamespace(transact=None),
    }):
        spec.loader.exec_module(service)
    order, request, movement, transaction = Mock(), Mock(), Mock(), Mock()
    order.get.return_value.to_dict.return_value = {'return_request': {'status': 'inspected'}}
    request.get.return_value.to_dict.return_value = {
        'status': 'inspected', 'receivedAt': 1, 'inspectedAt': 2,
    }
    movement.get.return_value.to_dict.return_value = None

    assert service._apply(transaction, order, request, movement, 'owner',
                          'no_restock', [], 'Barang tidak layak dijual.') == 'no_restock'
    service.db.collection.assert_not_called()
    transaction.update.assert_called_once_with(request, {'stock_disposition': 'no_restock'})
    assert transaction.create.call_args.args[0] is movement
    assert transaction.create.call_args.args[1]['items'] == []
