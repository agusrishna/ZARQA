import os
import uuid

import pytest

from services.stock_history import low_variants, reason, stock_changes


def product(*variants, active=True):
    return {'isActive': active, 'name': 'Gamis', 'variants': [
        {'sku': s, 'size': 'M', 'color': 'Hitam', 'stock': st, 'reserved': r} for s, st, r in variants]}


def test_reasons_from_deltas():
    assert reason(0, 2, False) == 'reserved'
    assert reason(0, -2, False) == 'released'
    assert reason(-2, -2, False) == 'sold'
    assert reason(3, 0, False) == 'restocked'
    assert reason(5, 0, True) == 'staff_edit'
    assert reason(-1, 1, False) == 'system'


def test_changes_list_only_moved_skus():
    before = product(('A', 5, 0), ('B', 4, 1), ('C', 2, 0))
    after = product(('A', 5, 2), ('B', 4, 1), ('D', 6, 0))
    entries = {e['sku']: e for e in stock_changes(before, after, by_staff=False)}
    assert set(entries) == {'A', 'D', 'C'}
    assert entries['A']['reason'] == 'reserved' and entries['A']['reservedAfter'] == 2
    assert entries['D']['reason'] == 'added' and entries['D']['stockBefore'] == 0
    assert entries['C']['reason'] == 'removed'
    # Unrelated writes record nothing.
    assert stock_changes(before, {**before, 'name': 'Baru'}, by_staff=True) == []


def test_low_stock_uses_available_units_and_active_products():
    p = product(('A', 5, 3), ('B', 10, 0), ('C', 1, 1))
    assert [(v['sku'], v['available']) for v in low_variants(p)] == [('C', 0), ('A', 2)]
    assert low_variants(product(('A', 1, 0), active=False)) == []


@pytest.mark.skipif(os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080'
                    or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa', reason='requires demo-zarqa Firestore emulator')
def test_history_is_idempotent_and_alert_follows_stock():
    import datetime
    from services.stock_history import ALERTS, purge_old_stock_history, record_stock_changes
    from shared.firestore_client import db
    assert db.project == 'demo-zarqa'
    pid = f'stock-{uuid.uuid4().hex[:8]}'
    db.collection('products').document(pid).set({'name': 'Gamis'})
    before, after = product(('A', 10, 0)), product(('A', 2, 0))
    assert record_stock_changes(pid, before, after, 'ev1', actor_uid='staff-1') == (1, True)
    assert record_stock_changes(pid, before, after, 'ev1', actor_uid='staff-1') == (0, True)
    entry = db.collection('products').document(pid).collection('stock_history').document('ev1-A').get().to_dict()
    assert entry['reason'] == 'staff_edit' and entry['actorUid'] == 'staff-1' and entry['stockAfter'] == 2
    alert = db.collection(ALERTS).document(pid).get().to_dict()
    assert alert['lowest'] == 2 and alert['variants'][0]['sku'] == 'A'
    # Restocked above the threshold: the alert goes away.
    assert record_stock_changes(pid, after, product(('A', 20, 0)), 'ev2') == (1, True)
    assert not db.collection(ALERTS).document(pid).get().exists
    future = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=181)
    purge_old_stock_history(now=future)
    assert not db.collection('products').document(pid).collection('stock_history').document('ev1-A').get().exists


def test_a_new_stock_count_labels_changes_and_credits_the_counter():
    from services.stock_history import counted_by
    before = {**product(('A', 10, 2), ('B', 5, 0)), 'lastStockCount': {'id': 'c1', 'by': 'old'}}
    after = {**product(('A', 8, 2), ('B', 5, 0)), 'lastStockCount': {'id': 'c2', 'by': 'wh-1'}}
    assert counted_by(before, after) == 'wh-1'
    assert counted_by(after, after) is None
    entries = stock_changes(before, after, by_staff=True, counted=True)
    assert [(e['sku'], e['reason'], e['stockAfter']) for e in entries] == [('A', 'count', 8)]


def test_threshold_is_clamped_to_a_sane_range():
    from services.stock_history import LOW_STOCK, clean_threshold
    assert clean_threshold(0) == 0 and clean_threshold(10) == 10 and clean_threshold(50) == 50
    for bad in (None, -1, 51, 2.5, '5', True):
        assert clean_threshold(bad) == LOW_STOCK


def test_sold_units_count_only_sales():
    from services.stock_history import sold_units
    entries = [
        {'sku': 'A', 'reason': 'sold', 'stockBefore': 5, 'stockAfter': 3},
        {'sku': 'A', 'reason': 'sold', 'stockBefore': 3, 'stockAfter': 2},
        {'sku': 'B', 'reason': 'restocked', 'stockBefore': 0, 'stockAfter': 9},
        {'sku': 'B', 'reason': 'sold', 'stockBefore': 2, 'stockAfter': 4},
        {'sku': 7, 'reason': 'sold', 'stockBefore': 2, 'stockAfter': 1},
    ]
    assert sold_units(entries) == {'A': 3}


def test_only_bestsellers_that_just_ran_low_notify_staff():
    from services.stock_history import BESTSELLER_UNITS, bestseller_notices, newly_low
    before = [{'sku': 'A', 'size': 'M', 'color': 'Hitam', 'available': 2}]
    after = before + [{'sku': 'B', 'size': 'L', 'color': 'Navy', 'available': 1},
                      {'sku': 'C', 'size': 'S', 'color': '', 'available': 0}]
    fresh = newly_low(before, after)
    assert [v['sku'] for v in fresh] == ['B', 'C']
    notices = bestseller_notices('p9', 'Gamis', 'ev7', fresh, {'B': BESTSELLER_UNITS, 'C': BESTSELLER_UNITS - 1})
    assert [n[0] for n in notices] == ['stock-p9-B-ev7']
    fields = notices[0][1]
    assert fields['kind'] == 'stock' and fields['link'] == '/seller/products/p9/edit'
    assert 'Gamis Navy L tersisa 1 unit' in fields['body']


@pytest.mark.skipif(os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080'
                    or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa', reason='requires demo-zarqa Firestore emulator')
def test_threshold_sales_and_bestseller_notice():
    import datetime
    from google.cloud import firestore
    from services import stock_history
    from services.stock_history import ALERTS, record_stock_changes, refresh_low_stock
    from shared.firestore_client import db
    assert db.project == 'demo-zarqa'
    settings = db.collection('zarqa_settings').document('stock')
    pid = f'stock-{uuid.uuid4().hex[:8]}'
    ref = db.collection('products').document(pid)
    try:
        settings.set({'lowStock': 5, 'updatedAt': firestore.SERVER_TIMESTAMP})
        stock_history._threshold_cache.update(value=None, at=0.0)
        recent = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=2)
        old = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=40)
        history = ref.collection('stock_history')
        history.document('s1-A').set({'sku': 'A', 'reason': 'sold', 'stockBefore': 12, 'stockAfter': 9, 'createdAt': recent})
        history.document('s0-A').set({'sku': 'A', 'reason': 'sold', 'stockBefore': 30, 'stockAfter': 12, 'createdAt': old})
        before, after = product(('A', 9, 0), ('B', 9, 0)), product(('A', 5, 0), ('B', 9, 0))
        ref.set(after)
        # 5 left is low under the owner's threshold of 5, not under the default 3.
        assert record_stock_changes(pid, before, after, 'ev1')[1] is True
        alert = db.collection(ALERTS).document(pid).get().to_dict()
        assert alert['variants'][0]['sku'] == 'A' and alert['sales30'] == {'A': 3} and alert['sold30'] == 3
        notice = db.collection('zarqa_staff_notices').document(f'stock-{pid}-A-ev1').get().to_dict()
        assert notice['kind'] == 'stock' and notice['productId'] == pid
        # A later sale keeps the counted sales without recounting.
        later = product(('A', 4, 0), ('B', 9, 0))
        ref.set(later)
        record_stock_changes(pid, after, later, 'ev2')
        assert db.collection(ALERTS).document(pid).get().to_dict()['sales30'] == {'A': 3}
        # Lowering the threshold below what is left clears the alert on refresh.
        settings.set({'lowStock': 2, 'updatedAt': firestore.SERVER_TIMESTAMP})
        # Scan every product, however many earlier tests left in a shared emulator.
        refresh_low_stock(db, limit=100000)
        assert not db.collection(ALERTS).document(pid).get().exists
    finally:
        settings.delete()
        stock_history._threshold_cache.update(value=None, at=0.0)
        db.collection('zarqa_staff_notices').document(f'stock-{pid}-A-ev1').delete()
        db.collection(ALERTS).document(pid).delete()
        for doc in ref.collection('stock_history').list_documents():
            doc.delete()
        ref.delete()


def test_refresh_keeps_alerts_of_products_it_did_not_scan():
    from unittest.mock import MagicMock
    from services import stock_history

    def doc(doc_id, data=None):
        d = MagicMock()
        d.id, d.reference = doc_id, MagicMock()
        d.to_dict.return_value = data or {}
        return d
    alerts = [doc('scanned-ok'), doc('unscanned')]
    products = [doc('scanned-ok', product(('A', 9, 0))), doc('other', product(('A', 9, 0)))]
    db = MagicMock()
    db.collection.side_effect = lambda name: MagicMock(**{
        'limit.return_value.get.return_value': alerts,
        'where.return_value.limit.return_value.get.return_value': products,
        'document.return_value.get.return_value.exists': False,
    })
    assert stock_history.refresh_low_stock(db, limit=2) == 0
    # Scanned and not low: its alert goes. Scan was cut short: the other alert stays.
    alerts[0].reference.delete.assert_called_once()
    alerts[1].reference.delete.assert_not_called()
