from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

import pytest

from services.stock_service import with_restock


class ReturnError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def _load_service():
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
    return service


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
    service = _load_service()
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


def test_duplicate_order_line_cannot_be_restocked_twice():
    service = _load_service()
    order = {'items': [{'productId': 'p1', 'sku': 'A', 'quantity': 1}]}
    with pytest.raises(ReturnError) as error:
        service._selected_items(order, [{'index': 0, 'quantity': 1}, {'index': 0, 'quantity': 1}])
    assert error.value.code == 'invalid_stock'


def test_only_the_returned_units_go_back_on_sale():
    service = _load_service()
    order = {'items': [{'productId': 'p1', 'sku': 'A', 'quantity': 3}, {'productId': 'p2', 'sku': 'B', 'quantity': 1}]}
    claimed = [{'index': 0, 'quantity': 1}]
    assert service._selected_items(order, [{'index': 0, 'quantity': 1}], claimed) == [
        {'product_id': 'p1', 'sku': 'A', 'quantity': 1}]
    for selection in ([{'index': 0, 'quantity': 2}], [{'index': 1, 'quantity': 1}]):
        with pytest.raises(ReturnError) as error:
            service._selected_items(order, selection, claimed)
        assert error.value.code == 'invalid_stock'
    # A return from before buyers picked items covers the whole order.
    assert service._selected_items(order, [{'index': 0, 'quantity': 3}], None)


@pytest.mark.parametrize('action,selection', [
    ('no_restock', [{'index': 0, 'quantity': 1}]),
    ('restock', []),
    ('unknown', []),
])
def test_invalid_action_selection_cannot_write_inventory(action, selection):
    service = _load_service()
    transaction = Mock()
    with pytest.raises(ReturnError) as error:
        service._apply(transaction, Mock(), Mock(), Mock(), 'owner', action, selection, 'Catatan')
    assert error.value.code == 'invalid_stock'
    transaction.update.assert_not_called()
