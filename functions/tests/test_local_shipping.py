from unittest.mock import Mock, patch

from adapters import biteship
import os

import pytest


AREA = 'LOCAL-12345-contoh'


def test_simulated_destination_uses_local_rates():
    with patch.object(biteship, 'IS_MOCK', True), patch.object(biteship.requests, 'post') as post:
        assert biteship.get_rates(AREA, []) == biteship.MOCK_COURIERS
        post.assert_not_called()


def test_simulated_destination_cannot_reach_biteship():
    order = {'payment': {'status': 'paid'}, 'shipping': {'address': {'district_id': AREA}}}
    with patch.object(biteship, 'IS_MOCK', False), patch.object(biteship.requests, 'post') as post:
        with pytest.raises(biteship.BiteshipError, match='simulasi'):
            biteship.get_rates(AREA, [])
        with pytest.raises(biteship.BiteshipError, match='simulasi'):
            biteship.prepare_pickup('demo', order)
        post.assert_not_called()


def test_tracking_uses_authenticated_order_lookup():
    response = {
        'success': True, 'id': 'provider-123', 'status': 'delivered',
        'courier': {'waybill_id': 'RESI-1'},
    }
    with patch.object(biteship, 'IS_MOCK', False), patch.object(biteship.requests, 'get') as get:
        get.return_value.json.return_value = response
        assert biteship.retrieve_tracking_state('provider-123') == ('delivered', 'RESI-1')
        get.assert_called_once_with(
            f'{biteship.BASE_URL}/orders/provider-123',
            headers=biteship._headers(), timeout=8, allow_redirects=False,
        )
        response['id'] = 'other-order'
        with pytest.raises(biteship.BiteshipError):
            biteship.retrieve_tracking_state('provider-123')


def test_tracking_refuses_simulated_provider_id():
    with patch.object(biteship, 'IS_MOCK', False), patch.object(biteship.requests, 'get') as get:
        with pytest.raises(biteship.BiteshipError):
            biteship.retrieve_tracking_state('MOCK-BTS-demo')
        get.assert_not_called()


WAREHOUSE = {
    'BITESHIP_ORIGIN_CONTACT_NAME': 'Gudang Contoh',
    'BITESHIP_ORIGIN_CONTACT_PHONE': '081200000000',
    'BITESHIP_ORIGIN_ADDRESS': 'Alamat Uji 1',
    'BITESHIP_ORIGIN_DISTRICT_ID': 'ORIGIN-AREA',
}


def example_order():
    return {
        'payment': {'status': 'paid', 'snap_token': 'never-send'},
        'shipping': {'address': {'district_id': 'DESTINATION-AREA', 'detail': 'Alamat Uji 2'},
                     'customer_name': 'Pembeli Contoh', 'phone': '081200000001',
                     'courier': 'jne', 'courier_service': 'reg'},
        'items': [{'name': 'Kaos', 'sku': 'KAOS-M', 'quantity': 2,
                   'price_at_purchase': 75000, 'weight_grams': 275, 'productId': 'private'}],
    }


def test_pickup_creates_order_and_resi_in_one_post():
    with patch.dict(os.environ, WAREHOUSE), patch.object(biteship, 'IS_MOCK', False), patch.object(
        biteship.requests, 'post',
    ) as post:
        post.return_value.status_code = 201
        post.return_value.json.return_value = {
            'success': True, 'id': 'biteship-123', 'status': 'confirmed',
            'courier': {'waybill_id': 'RESI-001'},
        }
        payload = biteship.prepare_pickup('ORDER-ZARQA', example_order())
        assert biteship.create_pickup(payload) == {
            'biteship_order_id': 'biteship-123', 'status': 'confirmed', 'waybill_number': 'RESI-001',
        }
        post.assert_called_once_with(
            f'{biteship.BASE_URL}/orders',
            headers=biteship._headers(), timeout=10, allow_redirects=False, json={
                'origin_contact_name': 'Gudang Contoh', 'origin_contact_phone': '081200000000',
                'origin_address': 'Alamat Uji 1', 'origin_area_id': 'ORIGIN-AREA',
                'origin_collection_method': 'pickup', 'destination_contact_name': 'Pembeli Contoh',
                'destination_contact_phone': '081200000001', 'destination_address': 'Alamat Uji 2',
                'destination_area_id': 'DESTINATION-AREA', 'courier_company': 'jne',
                'courier_type': 'reg', 'delivery_type': 'now', 'reference_id': 'ORDER-ZARQA',
                'items': [{'name': 'Kaos', 'sku': 'KAOS-M', 'value': 75000, 'weight': 275, 'quantity': 2}],
            },
        )


def test_pickup_keeps_provider_id_when_resi_is_pending():
    with patch.dict(os.environ, WAREHOUSE), patch.object(biteship, 'IS_MOCK', False), patch.object(
        biteship.requests, 'post',
    ) as post:
        post.return_value.status_code = 200
        post.return_value.json.return_value = {
            'success': True, 'id': 'biteship-123', 'status': 'confirmed', 'courier': None,
        }
        payload = biteship.prepare_pickup('ORDER-ZARQA', example_order())
        assert biteship.create_pickup(payload) == {
            'biteship_order_id': 'biteship-123', 'status': 'confirmed', 'waybill_number': '',
        }


@pytest.mark.parametrize('invalid', ['weight', 'drop_off', 'warehouse'])
def test_pickup_requires_verified_package_and_pickup_data(invalid):
    order = example_order()
    warehouse = WAREHOUSE.copy()
    if invalid == 'weight':
        del order['items'][0]['weight_grams']
    elif invalid == 'drop_off':
        order['shipping']['available_collection_method'] = ['drop_off']
    else:
        warehouse['BITESHIP_ORIGIN_ADDRESS'] = ''
    with patch.dict(os.environ, warehouse), patch.object(biteship, 'IS_MOCK', False), patch.object(
        biteship.requests, 'post',
    ) as post:
        with pytest.raises(biteship.BiteshipError):
            biteship.prepare_pickup('ORDER-ZARQA', order)
        post.assert_not_called()


LABEL_URL = 'https://files.biteship.com/shipping/example.pdf?signature=demo'


def test_shipping_label_uses_only_the_selected_carrier_order():
    with patch.object(biteship, 'IS_MOCK', False), patch.object(biteship.requests, 'get') as get:
        get.return_value.status_code = 200
        get.return_value.json.return_value = {
            'success': True,
            'shipping_label': {'order_id': 'carrier-1', 'paper_size': '10x15cm', 'file_url': LABEL_URL},
        }
        assert biteship.retrieve_shipping_label('carrier-1', '10x15cm') == LABEL_URL
        get.assert_called_once_with(
            f'{biteship.BASE_URL}/orders/carrier-1/shipping_labels',
            headers=biteship._headers(), timeout=8, allow_redirects=False,
            params={'paper_size': '10x15cm', 'shipping_fee_shown': 'false',
                    'insurance_fee_shown': 'false', 'items_shown': 'false'},
        )


@pytest.mark.parametrize('field,value', [
    ('order_id', 'other-order'),
    ('paper_size', 'a4'),
    ('file_url', 'http://files.biteship.com/example.pdf'),
    ('file_url', 'https://user@files.biteship.com/example.pdf'),
])
def test_shipping_label_rejects_an_unusable_provider_response(field, value):
    with patch.object(biteship, 'IS_MOCK', False), patch.object(biteship.requests, 'get') as get:
        label = {'order_id': 'carrier-1', 'paper_size': '10x15cm', 'file_url': LABEL_URL}
        label[field] = value
        get.return_value.status_code = 200
        get.return_value.json.return_value = {'success': True, 'shipping_label': label}
        with pytest.raises(biteship.BiteshipError):
            biteship.retrieve_shipping_label('carrier-1', '10x15cm')


def test_shipping_label_reports_the_plan_requirement():
    with patch.object(biteship, 'IS_MOCK', False), patch.object(biteship.requests, 'get') as get:
        get.return_value.status_code = 422
        get.return_value.json.return_value = {'success': False, 'code': 42200002}
        with pytest.raises(biteship.BiteshipLabelPlanError):
            biteship.retrieve_shipping_label('carrier-1', '10x15cm')


def bulk_response(status='pending'):
    return {
        'success': True,
        'bulk_label': {'id': 'batch-123', 'status': status, 'order_ids': ['carrier-1', 'carrier-2'],
                       'settings': {'paper_size': 'a4'}, 'file_url': None, 'processed_count': 0},
    }


def test_bulk_label_posts_a_batch_and_accepts_existing_provider_job():
    with patch.object(biteship, 'IS_MOCK', False), patch.object(biteship.requests, 'post') as post:
        post.return_value.status_code = 202
        post.return_value.json.return_value = bulk_response()
        assert biteship.create_bulk_labels(['carrier-1', 'carrier-2'], 'a4') == {
            'id': 'batch-123', 'status': 'pending',
        }
        post.assert_called_once_with(
            f'{biteship.BASE_URL}/bulk_shipping_labels',
            headers=biteship._headers(), timeout=8, allow_redirects=False,
            json={'order_ids': ['carrier-1', 'carrier-2'],
                  'settings': {'paper_size': 'a4', 'items_shown': False,
                               'shipping_fee_shown': False, 'insurance_fee_shown': False}},
        )
        post.return_value.status_code = 200
        assert biteship.create_bulk_labels(['carrier-1', 'carrier-2'], 'a4')['id'] == 'batch-123'


def test_bulk_label_reports_partial_pdf_without_leaking_provider_error():
    with patch.object(biteship, 'IS_MOCK', False), patch.object(biteship.requests, 'get') as get:
        data = bulk_response('completed')
        data['bulk_label'].update(file_url=LABEL_URL, processed_count=1, error_message='internal detail')
        get.return_value.status_code = 200
        get.return_value.json.return_value = data
        assert biteship.retrieve_bulk_labels('batch-123', ['carrier-1', 'carrier-2'], 'a4') == {
            'id': 'batch-123', 'status': 'completed', 'url': LABEL_URL, 'count': 1, 'partial': True,
        }
        get.assert_called_once_with(
            f'{biteship.BASE_URL}/bulk_shipping_labels/batch-123',
            headers=biteship._headers(), timeout=8, allow_redirects=False,
        )
        data['bulk_label']['order_ids'] = ['other-order']
        with pytest.raises(biteship.BiteshipError):
            biteship.retrieve_bulk_labels('batch-123', ['carrier-1', 'carrier-2'], 'a4')


AREA_RESPONSE = {
    'success': True,
    'areas': [
        {
            'id': 'IDNP6IDNC148IDND843IDZ12250', 'name': 'Pesanggrahan, Jakarta Selatan, DKI Jakarta. 12250',
            'country_name': 'Indonesia', 'country_code': 'ID',
            'administrative_division_level_1_name': 'DKI Jakarta', 'administrative_division_level_1_type': 'province',
            'administrative_division_level_2_name': 'Jakarta Selatan', 'administrative_division_level_2_type': 'city',
            'administrative_division_level_3_name': 'Pesanggrahan', 'administrative_division_level_3_type': 'district',
            'postal_code': 12250,
        },
        {'name': 'Area tanpa ID'},
    ],
}


@pytest.fixture(autouse=False)
def empty_area_cache():
    biteship._AREA_CACHE.clear()
    yield
    biteship._AREA_CACHE.clear()


def test_simulated_area_search_stays_local():
    with patch.object(biteship, 'IS_MOCK', True), patch.object(biteship.requests, 'get') as get:
        assert [a['id'] for a in biteship.search_areas('taman')] == ['LOCAL-01234-taman']
        assert [a['id'] for a in biteship.search_areas('  Kota   Contoh ')] == [
            'LOCAL-01234-taman', 'LOCAL-56789-kebun']
        assert [a['id'] for a in biteship.search_areas('56789')] == ['LOCAL-56789-kebun']
        assert biteship.search_areas('tidak ada') == []
        get.assert_not_called()


@pytest.mark.parametrize('query', [None, '', 'ab', '1234', 'x' * 61, 'taman<script>', 'taman;kebun', 42])
def test_area_search_rejects_short_or_unsafe_input(query):
    with patch.object(biteship, 'IS_MOCK', False), patch.object(biteship.requests, 'get') as get:
        with pytest.raises(biteship.BiteshipError):
            biteship.search_areas(query)
        get.assert_not_called()


def test_live_area_search_maps_fields_and_uses_documented_request(empty_area_cache):
    with patch.object(biteship, 'IS_MOCK', False), patch.object(biteship.requests, 'get') as get:
        get.return_value.json.return_value = AREA_RESPONSE
        assert biteship.search_areas(' Pesanggrahan ', now=1000) == [{
            'id': 'IDNP6IDNC148IDND843IDZ12250', 'name': 'Pesanggrahan, Jakarta Selatan, DKI Jakarta. 12250',
            'province': 'DKI Jakarta', 'city': 'Jakarta Selatan', 'district': 'Pesanggrahan', 'postal_code': '12250',
        }]
        get.assert_called_once_with(
            f'{biteship.BASE_URL}/maps/areas', headers=biteship._headers(),
            params={'countries': 'ID', 'input': 'Pesanggrahan', 'type': 'single'},
            timeout=8, allow_redirects=False,
        )


def test_live_area_search_reuses_recent_results_to_save_quota(empty_area_cache):
    with patch.object(biteship, 'IS_MOCK', False), patch.object(biteship.requests, 'get') as get:
        get.return_value.json.return_value = AREA_RESPONSE
        biteship.search_areas('Pesanggrahan', now=1000)
        biteship.search_areas('pesanggrahan', now=1000 + 60)
        assert get.call_count == 1
        biteship.search_areas('Pesanggrahan', now=1000 + biteship.AREA_CACHE_TTL_SECONDS + 1)
        assert get.call_count == 2


def test_live_area_search_does_not_cache_failures(empty_area_cache):
    with patch.object(biteship, 'IS_MOCK', False), patch.object(biteship.requests, 'get') as get:
        get.return_value.raise_for_status.side_effect = biteship.requests.HTTPError('422')
        with pytest.raises(biteship.requests.HTTPError):
            biteship.search_areas('Pesanggrahan', now=1000)
        assert biteship._AREA_CACHE == {}


def answer(status, body):
    return Mock(status_code=status, json=Mock(return_value=body),
                raise_for_status=Mock(side_effect=biteship.requests.HTTPError()))


def ask(response):
    with patch.dict(os.environ, WAREHOUSE), patch.object(biteship, 'IS_MOCK', False), patch.object(
        biteship.requests, 'post', return_value=response,
    ):
        return biteship.create_pickup(biteship.prepare_pickup('ORDER-ZARQA', example_order()))


@pytest.mark.parametrize('code', [40002028, '40002070', 42200002])
def test_clear_refusal_is_told_apart(code):
    with pytest.raises(biteship.PickupRefused) as refused:
        ask(answer(400, {'success': False, 'error': 'x', 'code': code}))
    assert refused.value.code == int(code)


@pytest.mark.parametrize('body', [
    {'success': False, 'code': 40002041}, {'success': False, 'code': 40009003}, {'success': False}, {'code': 40002028}, [],
])
def test_unclear_refusal_stays_unclear(body):
    with pytest.raises(biteship.requests.HTTPError):
        ask(answer(400, body))


def test_repeated_reference_returns_the_earlier_shipment():
    body = {'success': False, 'code': 40002060, 'details': {'order_id': 'bs-1', 'reference_id': 'ORDER-ZARQA'}}
    with patch.object(biteship, 'retrieve_tracking_state', return_value=('confirmed', 'RESI-1')) as read:
        assert ask(answer(400, body)) == {
            'biteship_order_id': 'bs-1', 'status': 'confirmed', 'waybill_number': 'RESI-1',
        }
    read.assert_called_once_with('bs-1')
    body['details']['reference_id'] = 'ORDER-LAIN'
    with pytest.raises(biteship.requests.HTTPError):
        ask(answer(400, body))
