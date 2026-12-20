import os
import uuid

import pytest

from services.cart_reminders import IDLE_MS, cart_reminder

NOW = 1_900_000_000_000
DAY = 24 * 3600 * 1000
emulator = pytest.mark.skipif(os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080'
                              or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa', reason='requires demo-zarqa Firestore emulator')


def item(name='Gamis', quantity=1):
    return {'productId': 'p', 'sku': 'S', 'name': name, 'quantity': quantity}


def test_reminder_window_and_wording():
    due = cart_reminder({'updatedAt': NOW - DAY - 1, 'items': [item(quantity=2), item('Kerudung')]}, NOW)
    assert due == (f'cart-{NOW - DAY - 1}', '3 barang di keranjang',
                   'Gamis masih menunggu di keranjang bersama 1 produk lain. Stok bisa berubah, selesaikan pesanan Anda.')
    assert cart_reminder({'updatedAt': NOW - IDLE_MS + 1, 'items': [item()]}, NOW) is None
    assert cart_reminder({'updatedAt': NOW - 4 * DAY, 'items': [item()]}, NOW) is None
    assert cart_reminder({'updatedAt': NOW - 2 * DAY, 'items': []}, NOW) is None
    assert cart_reminder({'updatedAt': str(NOW), 'items': [item()]}, NOW) is None
    assert cart_reminder({'updatedAt': NOW - 2 * DAY, 'items': [item(quantity=0)]}, NOW) is None


@emulator
def test_one_reminder_per_cart_version_for_zarqa_buyers_only():
    from shared.firestore_client import db
    from services.cart_reminders import send_cart_reminders
    buyer, muted, stranger = (f'cart-{tag}-{uuid.uuid4().hex[:6]}' for tag in ('b', 'm', 's'))
    now = NOW + int(uuid.uuid4().int % 1000)
    for uid in (buyer, muted):
        db.document(f'users/{uid}').set({'uid': uid, 'email': f'{uid}@zarqa.test'})
    db.document(f'users/{muted}/preferences/notifications').set({'muted': ['cart']})
    for uid in (buyer, muted, stranger):
        db.document(f'carts/{uid}').set({'items': [item()], 'updatedAt': now - DAY - 5})
    try:
        send_cart_reminders(db, now_ms=now)
        assert send_cart_reminders(db, now_ms=now + 60_000) == 0
        notices = [d.to_dict() for d in db.collection(f'users/{buyer}/notifications').stream()]
        assert [(n['kind'], n['link']) for n in notices] == [('cart', '/cart')]
        assert list(db.collection(f'users/{muted}/notifications').stream()) == []
        assert list(db.collection(f'users/{stranger}/notifications').stream()) == []
    finally:
        for uid in (buyer, muted, stranger):
            db.document(f'carts/{uid}').delete()
            for d in db.collection(f'users/{uid}/notifications').stream():
                d.reference.delete()
        db.document(f'users/{muted}/preferences/notifications').delete()
        for uid in (buyer, muted):
            db.document(f'users/{uid}').delete()
