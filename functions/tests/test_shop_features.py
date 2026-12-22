"""Scheduled publishing, questions before buying, and parcel sizes."""
import datetime
import os
import uuid

import pytest

emulator = pytest.mark.skipif(os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080'
                              or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa',
                              reason='requires demo-zarqa Firestore emulator')
SIZE = {'length': 30, 'width': 20, 'height': 5}


@emulator
def test_only_due_products_go_live():
    from services.product_schedule import publish_due_products
    from shared.firestore_client import db

    now = datetime.datetime(2026, 12, 22, 9, 0, tzinfo=datetime.timezone.utc)
    ids = {key: f'sched-{key}-{uuid.uuid4().hex[:8]}' for key in ('due', 'later', 'plain')}
    base = {'isActive': False, 'name': 'Gamis'}
    db.collection('products').document(ids['due']).set({**base, 'publishAt': now - datetime.timedelta(minutes=1)})
    db.collection('products').document(ids['later']).set({**base, 'publishAt': now + datetime.timedelta(hours=1)})
    db.collection('products').document(ids['plain']).set(base)
    try:
        assert publish_due_products(db, now) == 1
        read = {key: db.collection('products').document(pid).get().to_dict() for key, pid in ids.items()}
        assert read['due']['isActive'] is True and 'publishAt' not in read['due']
        assert read['later']['isActive'] is False and read['plain']['isActive'] is False
        assert publish_due_products(db, now) == 0
    finally:
        for pid in ids.values():
            db.collection('products').document(pid).delete()


@emulator
def test_shop_question_reaches_inbox_staff_and_buyer():
    from services.order_chat import record_shop_message
    from shared.firestore_client import db

    uid = f'buyer-{uuid.uuid4().hex[:8]}'
    db.collection('users').document(uid).set({'displayName': ' Ani '})
    t1 = datetime.datetime(2026, 12, 22, 9, 0, tzinfo=datetime.timezone.utc)
    ask = {'sender': 'buyer', 'authorId': uid, 'text': 'Ukuran L ada?', 'createdAt': t1}
    assert record_shop_message(uid, 'm1', ask) == (True, False)
    room = f'shop-{uid}'
    thread = db.collection('order_chats').document(room).get().to_dict()
    assert (thread['orderId'], thread['userId'], thread['buyerName'], thread['awaitingReply']) == (room, uid, 'Ani', True)
    assert db.collection('zarqa_staff_notices').document(f'{room}-ask-m1').get().get('link') == f'/seller/messages/{room}'

    reply = {'sender': 'staff', 'authorId': 's', 'text': 'Ada kak', 'createdAt': t1 + datetime.timedelta(minutes=1)}
    assert record_shop_message(uid, 'm2', reply) == (True, True)
    notice = db.collection('users').document(uid).collection('notifications').document(f'{room}-chat-m2').get()
    assert notice.get('link') == f'/chat/{room}'


@emulator
def test_parcel_size_reaches_the_quote_and_the_order():
    from services.checkout_service import dimensions_of, package

    product = {'name': 'Gamis', 'price': 100000, 'weight_grams': 500, 'dimensions_cm': SIZE}
    assert package(product, {'sku': 'S'}, 2) == {'name': 'Gamis', 'value': 100000, 'weight': 500, 'quantity': 2, **SIZE}
    for bad in (None, {'length': 30}, {**SIZE, 'height': 0}, {**SIZE, 'width': 201}, {**SIZE, 'width': 1.5}, {**SIZE, 'width': True}):
        assert dimensions_of({'dimensions_cm': bad}) == {}


def test_parcel_size_reaches_the_pickup():
    from unittest.mock import patch
    from adapters import biteship

    order = {'payment': {'status': 'paid'}, 'shipping': {
        'customer_name': 'Ani', 'phone': '08', 'courier': 'jne', 'courier_service': 'reg',
        'address': {'district_id': 'DEST', 'detail': 'Jl. Mawar'}},
        'items': [{'name': 'Gamis', 'sku': 'G-M', 'price_at_purchase': 100000, 'weight_grams': 500, 'quantity': 1,
                   'dimensions_cm': SIZE},
                  {'name': 'Kerudung', 'sku': 'K', 'price_at_purchase': 50000, 'weight_grams': 100, 'quantity': 1}]}
    with patch.object(biteship, 'IS_MOCK', True):
        first, second = biteship.prepare_pickup('ORD-1', order)['items']
    assert {k: first[k] for k in SIZE} == SIZE and 'length' not in second
