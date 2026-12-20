import datetime
import os
import uuid
from types import SimpleNamespace

import pytest

from services.audit_log import entry_for_write, event_actor, field_changes


def test_actor_is_only_a_signed_in_user():
    assert event_actor(SimpleNamespace(auth_type='app_user', auth_id='u1')) == 'u1'
    assert event_actor(SimpleNamespace(auth_type='service_account', auth_id='sa@x')) is None
    assert event_actor(SimpleNamespace(auth_type='unauthenticated', auth_id=None)) is None
    assert event_actor(SimpleNamespace()) is None


def test_changes_skip_noise_and_summarise_stock():
    before = {'name': 'Gamis', 'price': 100000, 'updatedAt': 1, 'soldCount': 2,
              'variants': [{'sku': 'A', 'stock': 5, 'reserved': 0}, {'sku': 'B', 'stock': 2, 'reserved': 1}]}
    after = {'name': 'Gamis', 'price': 90000, 'updatedAt': 2, 'soldCount': 3, 'isActive': False,
             'variants': [{'sku': 'A', 'stock': 5, 'reserved': 3}, {'sku': 'B', 'stock': 4, 'reserved': 1}]}
    assert field_changes(before, after) == [
        {'field': 'isActive', 'before': '—', 'after': 'False'},
        {'field': 'price', 'before': '100000', 'after': '90000'},
        {'field': 'stok B', 'before': '2', 'after': '4'},
    ]


def test_values_are_short_and_readable():
    when = datetime.datetime(2026, 12, 20, 3, 0, tzinfo=datetime.timezone.utc)
    [change] = field_changes({'endsAt': None}, {'endsAt': when})
    assert change['after'] == '2026-12-20 10:00 WIB'
    [change] = field_changes({'description': 'a'}, {'description': 'x' * 200})
    assert len(change['after']) == 80 and change['after'].endswith('…')


def test_entries_for_create_update_delete():
    assert entry_for_write('product', 'p1', {}, {'name': 'Kemeja'}, 'u1')['action'] == 'created'
    assert entry_for_write('voucher', 'HEMAT', {'code': 'HEMAT'}, {}, 'u1')['summary'] == 'HEMAT'
    # A write that only moves ignored fields is not worth an entry.
    assert entry_for_write('product', 'p1', {'name': 'K', 'updatedAt': 1}, {'name': 'K', 'updatedAt': 2}, 'u1') is None
    entry = entry_for_write('storefront', 'home', {'title': 'A'}, {'title': 'B'}, 'u1')
    assert entry['summary'] == 'B' and entry['changes'] == [{'field': 'title', 'before': 'A', 'after': 'B'}]


@pytest.mark.skipif(os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080'
                    or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa', reason='requires demo-zarqa Firestore emulator')
def test_entries_are_idempotent_and_purged():
    from services.audit_log import COLLECTION, purge_old_audit, record_action, record_entry
    from shared.firestore_client import db
    assert db.project == 'demo-zarqa'
    entry_id = f'ev-{uuid.uuid4().hex[:8]}'
    entry = entry_for_write('product', 'p1', {}, {'name': 'Kemeja'}, 'u1')
    assert record_entry(entry_id, entry) is True
    assert record_entry(entry_id, entry) is False
    assert record_action('owner-1', 'role_changed', 'user', 'u2', 'Peran jadi warehouse_manager', {'role': 'warehouse_manager'})
    stored = db.collection(COLLECTION).document(entry_id).get().to_dict()
    assert stored['actorUid'] == 'u1' and stored['source'] == 'zarqa_audit'
    purge_old_audit(now=datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=366))
    assert not db.collection(COLLECTION).document(entry_id).get().exists
