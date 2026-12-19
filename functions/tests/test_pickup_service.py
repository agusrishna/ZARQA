from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

import pytest


@pytest.mark.parametrize('failure', ['remote_timeout', 'final_write'])
def test_uncertain_provider_request_is_not_repeated(failure):
    db = Mock()
    ref = db.collection.return_value.document.return_value
    ref.id = "TEST-ORDER"
    spec = spec_from_file_location(
        'pickup_under_test', Path(__file__).parents[1] / 'services' / 'pickup_service.py',
    )
    service = module_from_spec(spec)
    with patch.dict('sys.modules', {
        'shared.firestore_client': SimpleNamespace(db=db),
        'shared.transactions': SimpleNamespace(transact=None),
        'services.shipment_sync': SimpleNamespace(
            EXCEPTION_STATES=set(), PROVIDER_STAGES={'confirmed': 'ready_to_ship'},
            RECOVERY_DELAY_SECONDS=3600, RECOVERY_FIELD='shipping.reconcile_due_at',
            TERMINAL={'delivered', 'cancelled'},
            shipment_patch=lambda *_: {'shipping.status': 'ready_to_ship', 'status': 'processing'},
        ),
    }):
        spec.loader.exec_module(service)

    order = {
        'status': 'paid',
        'payment': {'status': 'paid'},
        'shipping': {'status': 'pending', 'address': {'district_id': 'TEST', 'detail': 'Alamat uji'},
                     'customer_name': 'Pembeli', 'phone': '08123456789', 'courier': 'jne',
                     'courier_service': 'reg'},
        'items': [{'name': 'Produk uji', 'sku': 'SKU-1', 'quantity': 1,
                   'price_at_purchase': 50000, 'weight_grams': 200}],
    }
    ref.get.return_value.exists = True
    ref.get.return_value.to_dict.side_effect = lambda: order
    transaction = Mock()

    def record_update(reference, changes):
        assert reference == ref
        if failure == 'final_write' and changes.get('shipping.pickup_state') == 'booked':
            raise TimeoutError()
        for field, value in changes.items():
            if field.startswith('shipping.'):
                order['shipping'][field.split('.', 1)[1]] = value

    transaction.update.side_effect = record_update
    service.transact = lambda callback, *args: callback(transaction, *args)

    create = Mock(
        side_effect=TimeoutError() if failure == 'remote_timeout' else None,
        return_value={'biteship_order_id': 'provider-123', 'status': 'confirmed', 'waybill_number': ''},
    )
    with patch.object(service.biteship, 'IS_MOCK', True), patch.object(
        service.biteship, 'create_pickup', create,
    ):
        assert service.request_order_pickup('TEST-ORDER') == (None, 'review')
        if failure == 'final_write':
            assert order['shipping']['biteship_order_id'] == 'provider-123'
        else:
            assert 'biteship_order_id' not in order['shipping']
        assert order['shipping']['pickup_state'] == 'review'
        assert service.request_order_pickup('TEST-ORDER') == (None, 'review')
    assert create.call_count == 1
