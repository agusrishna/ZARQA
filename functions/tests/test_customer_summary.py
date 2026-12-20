import datetime
import os
import uuid

import pytest
from google.cloud import firestore

from services.customer_summary import contact, customer_events, summary_update


def test_events_fire_on_transitions_only():
    assert customer_events({'payment': {'status': 'pending'}}, {'payment': {'status': 'paid'}}) == ['paid']
    assert customer_events({'payment': {'status': 'paid'}}, {'payment': {'status': 'paid'}}) == []
    assert customer_events({}, {'return_request': {'status': 'submitted'}}) == ['return']
    assert customer_events({'return_request': {'status': 'submitted'}}, {'return_request': {'status': 'approved'}}) == []
    # A backfill reads a paid order with a return in one pass.
    assert customer_events({}, {'payment': {'status': 'paid'}, 'return_request': {'status': 'submitted'}}) == ['paid', 'return']


def test_contact_is_bounded_and_tolerates_missing_address():
    order = {'shipping': {'customer_name': 'A' * 200, 'phone': '0812', 'address': {'city': 'Bandung'}}}
    assert contact(order) == {'name': 'A' * 120, 'phone': '0812', 'city': 'Bandung'}
    assert contact({}) == {'name': '', 'phone': '', 'city': ''}


def test_paid_update_counts_total_and_ignores_bad_amounts():
    fields = summary_update('paid', {'id': 'O1', 'financials': {'total': 150000}}, 'T')
    assert isinstance(fields['paidOrders'], firestore.Increment) and fields['lastPaidAt'] == 'T' and fields['lastOrderId'] == 'O1'
    assert fields['totalSpent'].value == 150000
    assert summary_update('paid', {'financials': {'total': -5}}, 'T')['totalSpent'].value == 0
    assert summary_update('return', {}, 'T')['returns'].value == 1


@pytest.mark.skipif(os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080'
                    or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa', reason='requires demo-zarqa Firestore emulator')
def test_summary_counts_each_order_once():
    from services.customer_summary import COLLECTION, apply_customer_events
    from shared.firestore_client import db
    assert db.project == 'demo-zarqa'
    uid = f'cust-{uuid.uuid4().hex[:8]}'
    t1 = datetime.datetime(2026, 12, 1, tzinfo=datetime.timezone.utc)
    t2 = datetime.datetime(2026, 12, 5, tzinfo=datetime.timezone.utc)

    def paid(total, at, name):
        return {'userId': uid, 'payment': {'status': 'paid', 'paid_at': at}, 'financials': {'total': total},
                'shipping': {'customer_name': name, 'phone': '08', 'address': {'city': 'Bogor'}}}

    pending = {'payment': {'status': 'pending'}}
    assert apply_customer_events('O2', pending, paid(200000, t2, 'Baru')) == 1
    assert apply_customer_events('O2', pending, paid(200000, t2, 'Baru')) == 0
    # An older payment arriving late keeps the newest contact and time.
    assert apply_customer_events('O1', pending, paid(100000, t1, 'Lama')) == 1
    assert apply_customer_events('O1', {}, {**paid(100000, t1, 'Lama'), 'return_request': {'status': 'submitted'}}) == 1
    data = db.collection(COLLECTION).document(uid).get().to_dict()
    assert data['paidOrders'] == 2 and data['totalSpent'] == 300000 and data['returns'] == 1
    assert data['name'] == 'Baru' and data['lastOrderId'] == 'O2'
    assert data['lastPaidAt'] == t2 and data['firstPaidAt'] == t1
