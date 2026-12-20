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
