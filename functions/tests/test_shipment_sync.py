from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

import pytest

from adapters import biteship


@pytest.fixture(scope='module')
def sync():
    spec = spec_from_file_location(
        'shipment_sync_under_test', Path(__file__).parents[1] / 'services' / 'shipment_sync.py',
    )
    module = module_from_spec(spec)
    with patch.dict('sys.modules', {
        'shared.firestore_client': SimpleNamespace(db=Mock()),
        'shared.transactions': SimpleNamespace(transact=Mock()),
    }):
        spec.loader.exec_module(module)
    return module


def paid_order(**shipping):
    return {'payment': {'status': 'paid'}, 'status': 'processing',
            'shipping': {'biteship_order_id': 'bts-1', 'status': 'ready_to_ship',
                         'provider_status': 'confirmed', **shipping}}


@pytest.mark.parametrize('raw, expected', [
    ('inTransit', 'in_transit'),
    ('pickingUp', 'picking_up'),
    ('droppingOff', 'dropping_off'),
    ('returnInTransit', 'return_in_transit'),
    ('onHold', 'on_hold'),
    ('courierNotFound', 'courier_not_found'),
    ('in_transit', 'in_transit'),
    (' Delivered ', 'delivered'),
    ('return-in-transit', 'return_in_transit'),
    (None, ''),
    (42, ''),
])
def test_both_documented_status_spellings_match(raw, expected):
    assert biteship.normalize_status(raw) == expected


def test_every_documented_status_is_understood(sync):
    documented = ['confirmed', 'allocated', 'pickingUp', 'picked', 'inTransit', 'droppingOff',
                  'returnInTransit', 'onHold', 'delivered', 'rejected', 'courierNotFound',
                  'returned', 'cancelled', 'disposed']
    for status in map(biteship.normalize_status, documented):
        assert status in sync.PROVIDER_STAGES or status in sync.EXCEPTION_STATES, status


def test_tracking_lookup_normalizes_status():
    response = {'success': True, 'id': 'bts-1', 'status': 'inTransit', 'courier': {'waybill_id': 'RESI-1'}}
    with patch.object(biteship, 'IS_MOCK', False), patch.object(biteship.requests, 'get') as get:
        get.return_value.json.return_value = response
        assert biteship.retrieve_tracking_state('bts-1') == ('in_transit', 'RESI-1')


def test_status_change_is_added_to_history(sync):
    order = paid_order(history=[{'status': 'ready_to_ship', 'provider_status': 'confirmed', 'at': 100}])
    updates = sync.shipment_patch(order, 'in_transit', 'RESI-1', now=200)
    assert updates['shipping.status'] == 'in_transit'
    assert updates['shipping.history'] == [
        {'status': 'ready_to_ship', 'provider_status': 'confirmed', 'at': 100},
        {'status': 'in_transit', 'provider_status': 'in_transit', 'at': 200},
    ]


def test_exception_keeps_stage_but_is_recorded(sync):
    updates = sync.shipment_patch(paid_order(status='in_transit', provider_status='in_transit'),
                                  'return_in_transit', '', now=300)
    assert 'shipping.status' not in updates
    assert updates['shipping.history'] == [
        {'status': 'in_transit', 'provider_status': 'return_in_transit', 'at': 300}]


def test_first_waybill_adds_no_history(sync):
    updates = sync.shipment_patch(paid_order(), 'confirmed', 'RESI-2', now=400)
    assert updates == {'shipping.waybill_number': 'RESI-2'}


def test_replaced_waybill_is_recorded(sync):
    changed = {'status': 'ready_to_ship', 'provider_status': 'waybill_changed', 'at': 400}
    updates = sync.shipment_patch(paid_order(waybill_number='RESI-1'), 'confirmed', 'RESI-2', now=400)
    assert updates == {'shipping.waybill_number': 'RESI-2', 'shipping.history': [changed]}
    updates = sync.shipment_patch(paid_order(waybill_number='RESI-1'), 'allocated', 'RESI-2', now=400)
    assert updates['shipping.history'] == [changed, {**changed, 'provider_status': 'allocated'}]


def test_history_keeps_the_latest_entries(sync):
    old = [{'status': 'in_transit', 'provider_status': 'on_hold' if i % 2 else 'in_transit', 'at': i}
           for i in range(sync.HISTORY_LIMIT)]
    updates = sync.shipment_patch(paid_order(status='in_transit', provider_status='on_hold', history=old),
                                  'delivered', '', now=999)
    history = updates['shipping.history']
    assert len(history) == sync.HISTORY_LIMIT
    assert history[0] == old[1] and history[-1]['at'] == 999


def test_corrupt_history_is_replaced(sync):
    updates = sync.shipment_patch(paid_order(history='rusak'), 'picked', '', now=5)
    assert updates['shipping.history'] == [{'status': 'picked_up', 'provider_status': 'picked', 'at': 5}]
