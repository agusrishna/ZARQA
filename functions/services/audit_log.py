"""Owner-only audit log of staff actions.

zarqa_audit/{id} records who changed what: staff writes to products, HPP,
vouchers and the storefront (from triggers with auth context, so Functions'
own writes such as stock reservations are left out) and staff actions done
through callables (roles, returns, payment reviews, shipment follow-ups).
"""
import datetime
import logging

from google.api_core.exceptions import AlreadyExists
from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

COLLECTION = 'zarqa_audit'
AUDIT_SOURCE = 'zarqa_audit'
RETENTION_DAYS = 365
VALUE_CHARS = 80
MAX_CHANGES = 20
PURGE_BATCH = 400
PURGE_MAX_BATCHES = 10

# Fields that move on their own or say nothing to a reader.
IGNORED = {'updatedAt', 'createdAt', 'soldCount', 'ratingAvg', 'ratingCount', 'reservedCount', 'redeemedCount', 'id', 'slug'}


def event_actor(event):
    """The signed-in user behind a client write; None for Functions and other services."""
    auth_type, auth_id = getattr(event, 'auth_type', None), getattr(event, 'auth_id', None)
    return auth_id if auth_id and auth_type not in ('service_account', 'system', 'api_key', 'unauthenticated') else None


def _short(value):
    if isinstance(value, datetime.datetime):
        text = value.astimezone(datetime.timezone(datetime.timedelta(hours=7))).strftime('%Y-%m-%d %H:%M WIB')
    elif isinstance(value, (dict, list)):
        text = f'{len(value)} item' if isinstance(value, list) else ', '.join(sorted(value))
    elif value is None:
        text = '—'
    else:
        text = str(value)
    return text if len(text) <= VALUE_CHARS else text[:VALUE_CHARS - 1] + '…'


def _variant_stock(data):
    variants = (data or {}).get('variants')
    return {v.get('sku'): v.get('stock') for v in variants if isinstance(v, dict)} if isinstance(variants, list) else {}


def field_changes(before, after):
    """[{field, before, after}] for fields a person would care about."""
    before, after = before or {}, after or {}
    changes = []
    for key in sorted(set(before) | set(after)):
        if key in IGNORED or key == 'variants' or before.get(key) == after.get(key):
            continue
        changes.append({'field': key, 'before': _short(before.get(key)), 'after': _short(after.get(key))})
    old, new = _variant_stock(before), _variant_stock(after)
    for sku in sorted(set(old) | set(new), key=str):
        if old.get(sku) != new.get(sku):
            changes.append({'field': f'stok {sku}', 'before': _short(old.get(sku)), 'after': _short(new.get(sku))})
    return changes[:MAX_CHANGES]


def write_action(before, after):
    if not before and after:
        return 'created'
    if before and not after:
        return 'deleted'
    return 'updated'


def entry_for_write(target_type, target_id, before, after, actor):
    """The audit entry for one staff document write, or None when nothing worth noting changed."""
    action = write_action(before, after)
    changes = field_changes(before, after) if action == 'updated' else []
    if action == 'updated' and not changes:
        return None
    name = (after or before or {}).get('name') or (after or before or {}).get('title') or target_id
    return {'actorUid': actor, 'action': action, 'targetType': target_type, 'targetId': target_id,
            'summary': _short(name), 'changes': changes}


def record_entry(entry_id, entry):
    if not entry:
        return False
    from shared.firestore_client import db
    try:
        db.collection(COLLECTION).document(entry_id[:1500]).create(
            {**entry, 'source': AUDIT_SOURCE, 'createdAt': firestore.SERVER_TIMESTAMP})
        return True
    except AlreadyExists:
        return False


def record_write(event, target_type, target_id):
    """For triggers: audit a staff write; Functions' own writes are skipped."""
    actor = event_actor(event)
    if not actor:
        return False
    before = (event.data.before.to_dict() if event.data and event.data.before else None) or {}
    after = (event.data.after.to_dict() if event.data and event.data.after else None) or {}
    return record_entry(event.id, entry_for_write(target_type, target_id, before, after, actor))


def record_action(actor, action, target_type, target_id, summary, details=None):
    """For callables, after the action succeeded. Never fails the action."""
    try:
        from shared.firestore_client import db
        db.collection(COLLECTION).add({
            'actorUid': actor, 'action': action, 'targetType': target_type, 'targetId': str(target_id),
            'summary': _short(summary),
            'changes': [{'field': k, 'before': '', 'after': _short(v)} for k, v in (details or {}).items()][:MAX_CHANGES],
            'source': AUDIT_SOURCE, 'createdAt': firestore.SERVER_TIMESTAMP,
        })
        return True
    except Exception:
        logging.exception('Audit entry failed for %s %s', action, target_id)
        return False


def purge_old_audit(now=None, retention_days=RETENTION_DAYS, batch_size=PURGE_BATCH, max_batches=PURGE_MAX_BATCHES):
    from shared.firestore_client import db

    now = now or datetime.datetime.now(datetime.timezone.utc)
    cutoff = now - datetime.timedelta(days=retention_days)
    deleted = 0
    for _ in range(max_batches):
        stale = (db.collection(COLLECTION).where(filter=FieldFilter('createdAt', '<', cutoff))
                 .order_by('createdAt').limit(batch_size).get())
        if not stale:
            break
        batch = db.batch()
        for doc in stale:
            batch.delete(doc.reference)
        batch.commit()
        deleted += len(stale)
        if len(stale) < batch_size:
            break
    return deleted
