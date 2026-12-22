from unittest.mock import MagicMock, patch

import pytest

from adapters import biteship
from services import pickup_service
from services.shipping_settings import auto_call_minutes, clean_settings, needs_point, offered_couriers

HOME = {'latitude': -6.2, 'longitude': 106.8}
SAVED = {'originAreaId': 'AREA', 'originLatitude': -6.24, 'originLongitude': 106.78, 'couriers': ['jne', 'gojek'],
         'services': ['gojek:instant', 'jne:reg'], 'codGroups': ['cargo'], 'autoCallInstant': 30}
PRICING = [{'courier_code': 'gojek', 'courier_service_code': 'instant'},
           {'courier_code': 'jne', 'courier_service_code': 'reg', 'available_for_cash_on_delivery': True},
           {'courier_code': 'jne', 'courier_service_code': 'jtr', 'available_for_cash_on_delivery': True}]


def rates(settings, point):
    response = MagicMock()
    response.json.return_value = {'pricing': PRICING}
    with patch.object(biteship, 'IS_MOCK', False), patch.object(biteship.requests, 'post', return_value=response) as post:
        found = biteship.get_rates('DEST', [], settings, point)
    return found, post.call_args.kwargs['json'] if post.call_args else None


def test_clean_drops_what_it_does_not_know():
    cleaned = clean_settings({**SAVED, 'services': ['jne:reg', 'ups:fast'], 'codGroups': ['x'], 'originLatitude': 51.0,
                              'autoCallInstant': 999, 'fastPaused': 'yes'})
    assert cleaned == {'originAreaId': 'AREA', 'couriers': ['jne', 'gojek'], 'services': ['jne:reg'], 'codGroups': []}


def test_only_chosen_services_and_cod_groups_reach_the_buyer():
    found, body = rates(clean_settings(SAVED), HOME)
    assert [(r['courier_code'], r.get('available_for_cash_on_delivery')) for r in found] == [('gojek', None), ('jne', False)]
    assert body['couriers'] == 'gojek,jne'
    assert (body['origin_latitude'], body['destination_longitude']) == (-6.24, 106.8)


def test_instant_couriers_need_both_points():
    settings = clean_settings(SAVED)
    found, body = rates(settings, None)
    assert body['couriers'] == 'jne' and 'origin_latitude' not in body
    assert needs_point(settings, None) and not needs_point(settings, HOME)
    assert offered_couriers(clean_settings({**SAVED, 'originLatitude': None}), False) == ['jne']
    assert not needs_point({'couriers': ['jne']}, None) and not needs_point(None, None)


def test_pause_hides_instant_and_never_falls_back_to_other_couriers():
    paused = clean_settings({**SAVED, 'fastPaused': True})
    assert [r['courier_code'] for r in rates(paused, HOME)[0]] == ['jne']
    assert not needs_point(paused, None)
    only_instant = clean_settings({**SAVED, 'services': ['gojek:instant'], 'fastPaused': True})
    assert rates(only_instant, HOME) == ([], None)


def test_auto_call_is_per_group():
    settings = clean_settings(SAVED)
    assert auto_call_minutes(settings, 'gojek', 'instant') == 30
    assert auto_call_minutes(settings, 'gojek', 'same_day') == 0
    assert auto_call_minutes(settings, 'jne', 'reg') == 0


def test_pickup_sends_both_points_or_refuses():
    order = {'payment': {'status': 'paid'}, 'shipping': {
        'customer_name': 'Ani', 'phone': '08', 'courier': 'gojek', 'courier_service': 'instant',
        'address': {'district_id': 'DEST', 'detail': 'Jl. Mawar', **HOME}},
        'items': [{'name': 'Gamis', 'sku': 'G-M', 'price_at_purchase': 100000, 'weight_grams': 500, 'quantity': 1}]}
    with patch.object(biteship, 'IS_MOCK', True):
        payload = biteship.prepare_pickup('ORD-1', order, clean_settings(SAVED))
        assert payload['origin_coordinate'] == {'latitude': -6.24, 'longitude': 106.78}
        assert payload['destination_coordinate'] == HOME
        del order['shipping']['address']['latitude']
        with pytest.raises(biteship.BiteshipError, match='titik lokasi'):
            biteship.prepare_pickup('ORD-1', order, clean_settings(SAVED))


def test_due_drivers_are_called_once_each():
    snapshots = [MagicMock(id='A'), MagicMock(id='B')]
    db = MagicMock()
    db.collection.return_value.where.return_value.order_by.return_value.limit.return_value.get.return_value = snapshots
    with patch.object(pickup_service, 'db', db), patch.object(
            pickup_service, 'request_order_pickup', side_effect=[({'orderId': 'A', 'created': True}, None), (None, 'not_ready')]) as call:
        assert pickup_service.call_due_drivers(now=1000) == 1
    assert [c.args[0] for c in call.call_args_list] == ['A', 'B']
    for snapshot in snapshots:
        assert list(snapshot.reference.update.call_args.args[0]) == ['shipping.auto_pickup_at']
