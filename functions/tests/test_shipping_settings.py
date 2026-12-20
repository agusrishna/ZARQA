from unittest.mock import MagicMock, patch

import pytest

from adapters import biteship
from services import shipping_settings
from services.shipping_settings import clean_settings, courier_codes, load_shipping_settings


def test_clean_keeps_valid_fields_and_known_couriers_in_order():
    data = {'originName': ' Gudang ZARQA ', 'originPhone': '', 'originAddress': 'x' * 301,
            'originAreaId': 'IDNP6', 'couriers': ['sicepat', 'unknown', 'jne'], 'extra': 1}
    assert clean_settings(data) == {'originName': 'Gudang ZARQA', 'originAreaId': 'IDNP6', 'couriers': ['jne', 'sicepat']}
    assert clean_settings({'couriers': ['nope']}) == {}
    assert clean_settings(None) == {}
    assert courier_codes({}) == ['jne', 'jnt', 'sicepat']


def test_settings_are_cached_for_a_minute():
    shipping_settings._cache.update(at=0.0, value={})
    db = MagicMock()
    snap = db.collection.return_value.document.return_value.get.return_value
    snap.exists, snap.to_dict.return_value = True, {'couriers': ['jne']}
    assert load_shipping_settings(db=db, now=1000) == {'couriers': ['jne']}
    snap.to_dict.return_value = {'couriers': ['jnt']}
    assert load_shipping_settings(db=db, now=1030) == {'couriers': ['jne']}
    assert load_shipping_settings(db=db, now=1061) == {'couriers': ['jnt']}
    shipping_settings._cache.update(at=0.0, value={})


def test_mock_rates_follow_enabled_couriers():
    with patch.object(biteship, 'IS_MOCK', True):
        assert [c['courier_code'] for c in biteship.get_rates('A', [], {'couriers': ['jnt']})] == ['jnt']
        assert biteship.get_rates('A', [], {}) == biteship.MOCK_COURIERS


def test_real_rates_use_saved_origin_and_couriers():
    response = MagicMock()
    response.json.return_value = {'pricing': [{'courier_code': 'anteraja'}]}
    with patch.object(biteship, 'IS_MOCK', False), patch.object(biteship, 'BITESHIP_ORIGIN_DISTRICT_ID', 'ENV-AREA'), \
            patch.object(biteship.requests, 'post', return_value=response) as post:
        biteship.get_rates('DEST', [], {'originAreaId': 'SAVED-AREA', 'couriers': ['jne', 'anteraja']})
        body = post.call_args.kwargs['json']
        assert body['origin_area_id'] == 'SAVED-AREA' and body['couriers'] == 'jne,anteraja'
        biteship.get_rates('DEST', [])
        body = post.call_args.kwargs['json']
        assert body['origin_area_id'] == 'ENV-AREA' and body['couriers'] == 'jne,jnt,sicepat'
        with pytest.raises(biteship.BiteshipError, match='simulasi'):
            biteship.get_rates('DEST', [], {'originAreaId': 'LOCAL-1'})


def test_pickup_payload_prefers_saved_origin():
    order = {'payment': {'status': 'paid'}, 'shipping': {
        'customer_name': 'Ani', 'phone': '08', 'courier': 'jne', 'courier_service': 'reg',
        'address': {'district_id': 'DEST', 'detail': 'Jl. Mawar'}},
        'items': [{'name': 'Gamis', 'sku': 'G-M', 'price_at_purchase': 100000, 'weight_grams': 500, 'quantity': 1}]}
    with patch.object(biteship, 'IS_MOCK', True):
        payload = biteship.prepare_pickup('ORD-1', order, {'originName': 'Gudang Bogor', 'originAddress': 'Jl. Raya 1'})
    assert payload['origin_contact_name'] == 'Gudang Bogor' and payload['origin_address'] == 'Jl. Raya 1'
    assert payload['origin_contact_phone'] == '081234567890'
