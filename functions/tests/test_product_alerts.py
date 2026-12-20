import datetime
import os
import uuid

import pytest

from services.product_alerts import available, price_drop, restocked_skus, rupiah, variant_label

emulator = pytest.mark.skipif(os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080'
                              or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa', reason='requires demo-zarqa Firestore emulator')


def test_restock_and_price_drop_detection():
    before = {'price': 200000, 'variants': [{'sku': 'A', 'stock': 2, 'reserved': 2}, {'sku': 'B', 'stock': 0, 'reserved': 0}, {'sku': 'C', 'stock': 3, 'reserved': 0}]}
    after = {'price': 180000, 'variants': [{'sku': 'A', 'stock': 2, 'reserved': 1}, {'sku': 'B', 'stock': 0, 'reserved': 0}, {'sku': 'C', 'stock': 5, 'reserved': 0}, {'sku': 'D', 'stock': 1, 'reserved': 0}]}
    assert restocked_skus(before, after) == ['A', 'D']
    assert price_drop(before, after) == (200000, 180000)
    assert price_drop(after, before) is None
    assert available({'stock': 'x'}) == 0
    assert rupiah(1250000) == 'Rp1.250.000'
    assert variant_label({'variants': [{'sku': 'A', 'color': 'Hitam', 'size': 'M'}]}, 'A') == 'Hitam M'


@emulator
def test_alerts_reach_waiting_buyers_once():
    from shared.firestore_client import db
    from services.product_alerts import deliver_product_alerts

    pid, uid, fan = f'pa-{uuid.uuid4().hex[:6]}', f'pa-u-{uuid.uuid4().hex[:6]}', f'pa-f-{uuid.uuid4().hex[:6]}'
    alert = db.document(f'users/{uid}/stock_alerts/{pid}__M')
    alert.set({'productId': pid, 'sku': 'M', 'createdAt': datetime.datetime(2026, 12, 1, tzinfo=datetime.timezone.utc)})
    db.document(f'users/{fan}/wishlist/{pid}').set({'productId': pid})
    db.document(f'teams/{fan}/wishlist/{pid}').set({'productId': pid})
    before = {'isActive': True, 'name': 'Gamis', 'price': 200000, 'variants': [{'sku': 'M', 'size': 'M', 'color': 'Hitam', 'stock': 0, 'reserved': 0}]}
    after = {**before, 'price': 150000, 'variants': [{'sku': 'M', 'size': 'M', 'color': 'Hitam', 'stock': 3, 'reserved': 0}]}
    try:
        assert deliver_product_alerts(db, pid, before, after) == 2
        assert not alert.get().exists
        assert deliver_product_alerts(db, pid, before, after) == 0
        inbox = [d.to_dict() for d in db.collection(f'users/{uid}/notifications').stream()]
        assert [n['title'] for n in inbox] == ['Ukuran tersedia lagi'] and inbox[0]['kind'] == 'product'
        assert [d.id for d in db.collection(f'users/{fan}/notifications').stream()] == [f'price-{pid}-150000']
    finally:
        for path in (f'users/{fan}/wishlist/{pid}', f'teams/{fan}/wishlist/{pid}'):
            db.document(path).delete()
        for user in (uid, fan):
            for d in db.collection(f'users/{user}/notifications').stream():
                d.reference.delete()
