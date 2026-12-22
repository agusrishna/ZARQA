"""Only run against a disposable local demo project. No external provider calls."""
import datetime
import os
import uuid

import pytest

if os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080' or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa':
    pytest.skip('requires demo-zarqa Firestore emulator', allow_module_level=True)
os.environ.update(MIDTRANS_SERVER_KEY='', BITESHIP_API_KEY='', FIREBASE_CONFIG='{"projectId":"demo-zarqa"}')
from adapters import biteship
from services.cod import cancellable
from services.pickup_service import request_order_pickup
from services.shipment_followup import FollowupError, never_collected, resolve_returned_shipment
from services.shipment_sync import sync_shipping_notice
from shared.firestore_client import db

assert db.project == 'demo-zarqa'


@pytest.fixture
def returned():
    def make(provider_status='returned', **overrides):
        ref = db.collection('orders').document(f'FOLLOW-{uuid.uuid4().hex[:10]}')
        provider_id = f'MOCK-BTS-{ref.id}'
        order = {
            'userId': 'buyer', 'status': 'shipped', 'payment': {'status': 'paid'},
            'financials': {'total': 110000, 'shipping_fee': 10000},
            'items': [{'productId': 'p', 'sku': 'S', 'name': 'Baju', 'quantity': 1,
                       'price_at_purchase': 100000, 'weight_grams': 600}],
            'shipping': {
                'courier': 'jne', 'courier_service': 'reg', 'customer_name': 'Demo', 'phone': '0812',
                'address': {'district_id': 'LOCAL-1', 'detail': 'Jalan Uji'},
                'status': 'cancelled', 'provider_status': provider_status,
                'biteship_order_id': provider_id, 'waybill_number': 'RESI-LAMA', 'pickup_state': 'booked',
                'history': [{'status': 'in_transit', 'provider_status': 'in_transit', 'at': 1},
                            {'status': 'cancelled', 'provider_status': provider_status, 'at': 2}],
            },
            **overrides,
        }
        ref.set(order)
        return ref, provider_id
    return make


def test_reship_reopens_pickup_with_a_new_carrier_reference(returned):
    ref, old_provider = returned()
    assert resolve_returned_shipment(ref.id, 'owner', 'reship', 'Alamat dikonfirmasi pembeli.', now=10) == 'reship'
    order = ref.get().to_dict()
    shipping = order['shipping']
    assert order['status'] == 'paid' and shipping['status'] == 'pending'
    for field in ('biteship_order_id', 'waybill_number', 'provider_status', 'pickup_state'):
        assert field not in shipping
    assert shipping['previous_shipments'] == [{
        'biteship_order_id': old_provider, 'waybill_number': 'RESI-LAMA',
        'provider_status': 'returned', 'closed_at': 10,
    }]
    assert shipping['history'][-1] == {'status': 'pending', 'provider_status': 'reship', 'at': 10}
    assert shipping['followup'] == {'action': 'reship', 'note': 'Alamat dikonfirmasi pembeli.',
                                    'by': 'owner', 'at': 10}

    # A retried call after success changes nothing.
    before = ref.get().update_time
    assert resolve_returned_shipment(ref.id, 'owner', 'reship', 'Alamat dikonfirmasi pembeli.') == 'reship'
    assert ref.get().update_time == before

    result, issue = request_order_pickup(ref.id)
    assert issue is None and result['created'] is True
    shipping = ref.get().to_dict()['shipping']
    assert shipping['biteship_order_id'] == f'MOCK-BTS-{ref.id}-R1'
    assert shipping['status'] == 'ready_to_ship'

    # Late news about the old shipment no longer reaches the order.
    sync_shipping_notice(old_provider, 'delivered', '', demo=True)
    assert ref.get().to_dict()['shipping']['status'] == 'ready_to_ship'


def test_refund_cancels_the_order_once(returned):
    ref, _ = returned('disposed')
    with pytest.raises(FollowupError) as error:
        resolve_returned_shipment(ref.id, 'owner', 'reship', 'Kirim lagi.')
    assert error.value.code == 'not_ready'
    assert resolve_returned_shipment(ref.id, 'owner', 'refund', 'Refund via transfer.', now=20) == 'refund'
    order = ref.get().to_dict()
    assert order['status'] == 'cancelled'
    assert order['payment']['status'] == 'paid'
    assert order['shipping']['followup']['action'] == 'refund'
    assert (order['refund']['status'], order['refund']['amount']) == ('queued', 110000)
    assert resolve_returned_shipment(ref.id, 'owner', 'refund', 'Refund via transfer.') == 'refund'
    with pytest.raises(FollowupError):
        resolve_returned_shipment(ref.id, 'owner', 'refund', 'Catatan lain.')


def test_order_without_a_courier_can_be_closed(returned):
    ref, _ = returned('courier_not_found')
    ref.update({'shipping.status': 'ready_to_ship',
                'shipping.history': [{'status': 'ready_to_ship', 'provider_status': 'courier_not_found', 'at': 1}]})
    assert never_collected(ref.get().to_dict()['shipping'])
    assert resolve_returned_shipment(ref.id, 'owner', 'reship', 'Cari kurir lain.') == 'reship'
    assert ref.get().to_dict()['shipping']['status'] == 'pending'


def test_goods_a_courier_took_are_not_assumed_in_the_shop():
    taken = {'status': 'in_transit', 'provider_status': 'in_transit'}
    lost = {'status': 'cancelled', 'provider_status': 'cancelled'}
    assert not never_collected({'provider_status': 'cancelled', 'history': [taken, lost]})
    assert never_collected({'provider_status': 'cancelled', 'history': [taken, {'status': 'pending', 'provider_status': 'reship'}, lost]})
    assert not never_collected({'provider_status': 'returned', 'history': [lost]})


@pytest.mark.parametrize('provider_status, overrides', [
    ('return_in_transit', {}),
    ('returned', {'status': 'completed'}),
    ('returned', {'payment': {'status': 'refunded'}}),
])
def test_followup_waits_for_a_final_failed_shipment(returned, provider_status, overrides):
    ref, _ = returned(provider_status, **overrides)
    if provider_status == 'return_in_transit':
        ref.update({'shipping.status': 'in_transit'})
    for action in ('reship', 'refund'):
        with pytest.raises(FollowupError) as error:
            resolve_returned_shipment(ref.id, 'owner', action, 'Catatan.')
        assert error.value.code == 'not_ready'


def test_reshipment_limit(returned):
    ref, _ = returned()
    ref.update({'shipping.previous_shipments': [{'biteship_order_id': f'X{i}'} for i in range(5)]})
    with pytest.raises(FollowupError):
        resolve_returned_shipment(ref.id, 'owner', 'reship', 'Kirim lagi.')


def test_unknown_order_and_action(returned):
    with pytest.raises(FollowupError) as error:
        resolve_returned_shipment('TIDAK-ADA', 'owner', 'refund', 'Catatan.')
    assert error.value.code == 'not_found'
    with pytest.raises(FollowupError) as error:
        resolve_returned_shipment('TIDAK-ADA', 'owner', 'hapus', 'Catatan.')
    assert error.value.code == 'invalid'


def waiting_cod(returned, **shipping):
    ref, _ = returned('confirmed')
    ref.set({**ref.get().to_dict(), 'status': 'paid', 'payment': {'status': 'cod', 'method': 'cod'}, 'shipping': {
        'status': 'pending', 'customer_name': 'Pembeli', 'phone': '081200000000', 'courier': 'jne', 'courier_service': 'reg',
        'address': {'district_id': 'LOCAL-1', 'detail': 'Jl. Contoh'}, **shipping}})
    return ref


def test_refused_pickup_frees_the_order(returned, monkeypatch):
    ref = waiting_cod(returned)

    def refuse(_payload):
        raise biteship.PickupRefused(40002028)
    monkeypatch.setattr(biteship, 'create_pickup', refuse)
    assert request_order_pickup(ref.id) == (None, 'refused_40002028')
    order = ref.get().to_dict()
    assert order['shipping']['pickup_error'] == 40002028 and 'pickup_state' not in order['shipping']
    assert cancellable(order)

    monkeypatch.undo()
    assert request_order_pickup(ref.id)[0]['created']
    assert 'pickup_error' not in ref.get().to_dict()['shipping']


def test_unanswered_pickup_may_be_asked_again_after_a_minute(returned):
    now = datetime.datetime.now(datetime.timezone.utc)
    ref = waiting_cod(returned, pickup_state='review', pickup_started_at=now)
    assert request_order_pickup(ref.id) == (None, 'review')
    ref.update({'shipping.pickup_started_at': now - datetime.timedelta(minutes=2)})
    assert request_order_pickup(ref.id)[0]['created']
    ref = waiting_cod(returned, pickup_state='review', pickup_started_at=now - datetime.timedelta(minutes=2), biteship_order_id='bs-1')
    assert request_order_pickup(ref.id) == (None, 'review')
