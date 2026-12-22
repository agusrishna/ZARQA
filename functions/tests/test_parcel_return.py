"""Only run against a disposable local demo project. No external provider calls."""
import os
import uuid

import pytest

if os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080' or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa':
    pytest.skip('requires demo-zarqa Firestore emulator', allow_module_level=True)
os.environ.update(MIDTRANS_SERVER_KEY='', BITESHIP_API_KEY='', FIREBASE_CONFIG='{"projectId":"demo-zarqa"}')
from services.parcel_return import ParcelError, ready_for_stock, record_parcel_stock
from services.shipment_followup import resolve_returned_shipment
from shared.firestore_client import db

assert db.project == 'demo-zarqa'


@pytest.fixture
def parcel():
    product = db.collection('products').document(f'parcel-{uuid.uuid4().hex[:8]}')
    product.set({'isActive': True, 'name': 'Gamis', 'price': 100000,
                 'variants': [{'sku': 'S', 'size': 'S', 'color': 'Hitam', 'stock': 3, 'reserved': 1},
                              {'sku': 'M', 'size': 'M', 'color': 'Hitam', 'stock': 0, 'reserved': 0}]})

    def make(provider_status='returned'):
        ref = db.collection('orders').document(f'PARCEL-{uuid.uuid4().hex[:10]}')
        ref.set({
            'userId': 'buyer', 'status': 'shipped', 'payment': {'status': 'paid'},
            'items': [{'productId': product.id, 'sku': 'S', 'name': 'Gamis', 'quantity': 2, 'price_at_purchase': 100000},
                      {'productId': product.id, 'sku': 'M', 'name': 'Gamis', 'quantity': 1, 'price_at_purchase': 100000}],
            'financials': {'total': 300000, 'shipping_fee': 0},
            'shipping': {'status': 'cancelled', 'provider_status': provider_status, 'pickup_state': 'booked',
                         'biteship_order_id': 'MOCK', 'history': []},
        })
        return ref
    yield product, make
    product.delete()


def stock(product):
    return [(v['sku'], v['stock'], v['reserved']) for v in product.get().get('variants')]


def test_returned_parcel_restocks_chosen_units_once(parcel):
    product, make = parcel
    ref = make()
    with pytest.raises(ParcelError, match='dibatalkan untuk refund'):
        record_parcel_stock(ref.id, 'wh', 'restock', [{'index': 0, 'quantity': 2}], 'Paket utuh.')
    resolve_returned_shipment(ref.id, 'owner', 'refund', 'Pembeli minta refund.')
    selection = [{'index': 0, 'quantity': 2}, {'index': 1, 'quantity': 1}]
    assert record_parcel_stock(ref.id, 'wh', 'restock', selection, 'Paket utuh.') == 'restocked'
    assert stock(product) == [('S', 5, 1), ('M', 1, 0)]
    # The same call again changes nothing; a different one is refused.
    assert record_parcel_stock(ref.id, 'wh', 'restock', selection, 'Paket utuh.') == 'restocked'
    assert stock(product) == [('S', 5, 1), ('M', 1, 0)]
    with pytest.raises(ParcelError, match='sudah tercatat'):
        record_parcel_stock(ref.id, 'wh', 'no_restock', [], 'Rusak.')
    order = ref.get().to_dict()
    assert order['shipping']['parcel_stock'] == 'restocked'
    record = ref.collection('internal').document('parcel_return').get().to_dict()
    assert record['items'] == [{'product_id': product.id, 'sku': 'M', 'quantity': 1},
                               {'product_id': product.id, 'sku': 'S', 'quantity': 2}]


def test_damaged_parcel_and_bad_selections(parcel):
    product, make = parcel
    ref = make()
    resolve_returned_shipment(ref.id, 'owner', 'refund', 'Refund.')
    with pytest.raises(ParcelError, match='melebihi'):
        record_parcel_stock(ref.id, 'wh', 'restock', [{'index': 0, 'quantity': 3}], 'x')
    with pytest.raises(ParcelError, match='sesuai'):
        record_parcel_stock(ref.id, 'wh', 'restock', [], 'x')
    assert record_parcel_stock(ref.id, 'wh', 'no_restock', [], 'Paket basah.') == 'no_restock'
    assert stock(product) == [('S', 3, 1), ('M', 0, 0)]


def test_disposed_parcel_has_nothing_to_restock(parcel):
    _, make = parcel
    ref = make('disposed')
    resolve_returned_shipment(ref.id, 'owner', 'refund', 'Paket dimusnahkan kurir.')
    assert not ready_for_stock(ref.get().to_dict())
    with pytest.raises(ParcelError):
        record_parcel_stock(ref.id, 'wh', 'no_restock', [], 'x')
    with pytest.raises(ParcelError, match='tidak ditemukan'):
        record_parcel_stock('TIDAK-ADA', 'wh', 'no_restock', [], 'x')
