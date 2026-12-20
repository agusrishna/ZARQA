"""Stock history per SKU and low-stock alerts.

Every product write that changes a variant's stock or reserved units adds
products/{id}/stock_history/{eventId}-{sku}, with who made the change when
a staff member did. zarqa_stock_alerts/{productId} lists the active
variants with LOW_STOCK units or fewer available, and is removed when
none are left.
"""
import datetime

from google.api_core.exceptions import AlreadyExists
from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

HISTORY_SOURCE = 'zarqa_stock'
ALERTS = 'zarqa_stock_alerts'
LOW_STOCK = 3
RETENTION_DAYS = 180
PURGE_BATCH = 400
PURGE_MAX_BATCHES = 10


def _variants(product):
    variants = (product or {}).get('variants')
    out = {}
    for v in variants if isinstance(variants, list) else []:
        if isinstance(v, dict) and isinstance(v.get('sku'), str) and type(v.get('stock')) is int and type(v.get('reserved')) is int:
            out[v['sku']] = v
    return out


def reason(d_stock, d_reserved, by_staff):
    """A short label for one variant change."""
    if by_staff:
        return 'staff_edit'
    if d_stock == 0 and d_reserved > 0:
        return 'reserved'
    if d_stock == 0 and d_reserved < 0:
        return 'released'
    if d_stock < 0 and d_stock == d_reserved:
        return 'sold'
    if d_stock > 0 and d_reserved == 0:
        return 'restocked'
    return 'system'


def counted_by(before, after):
    """The counter's uid when this write applied a new stock count, else None."""
    count = (after or {}).get('lastStockCount')
    if not isinstance(count, dict) or count.get('id') == ((before or {}).get('lastStockCount') or {}).get('id'):
        return None
    return count.get('by') if isinstance(count.get('by'), str) else ''


def stock_changes(before, after, by_staff, counted=False):
    """One entry per SKU whose stock or reserved units changed (or that is new)."""
    old, new = _variants(before), _variants(after)
    entries = []
    for sku, v in new.items():
        prev = old.get(sku)
        stock_before = prev['stock'] if prev else 0
        reserved_before = prev['reserved'] if prev else 0
        d_stock, d_reserved = v['stock'] - stock_before, v['reserved'] - reserved_before
        if prev and not d_stock and not d_reserved:
            continue
        entries.append({
            'sku': sku, 'size': str(v.get('size') or ''), 'color': str(v.get('color') or ''),
            'stockBefore': stock_before, 'stockAfter': v['stock'],
            'reservedBefore': reserved_before, 'reservedAfter': v['reserved'],
            'reason': 'added' if not prev else 'count' if counted and d_stock else reason(d_stock, d_reserved, by_staff),
        })
    for sku, v in old.items():
        if sku not in new:
            entries.append({'sku': sku, 'size': str(v.get('size') or ''), 'color': str(v.get('color') or ''),
                            'stockBefore': v['stock'], 'stockAfter': 0, 'reservedBefore': v['reserved'],
                            'reservedAfter': 0, 'reason': 'removed'})
    return entries


def low_variants(product, threshold=LOW_STOCK):
    if not (product or {}).get('isActive'):
        return []
    low = []
    for sku, v in _variants(product).items():
        available = v['stock'] - v['reserved']
        if available <= threshold:
            low.append({'sku': sku, 'size': str(v.get('size') or ''), 'color': str(v.get('color') or ''),
                        'available': max(0, available)})
    return sorted(low, key=lambda item: (item['available'], item['sku']))


def record_stock_changes(product_id, before, after, event_id, actor_uid=None):
    """Returns (history entries written, alert changed)."""
    from shared.firestore_client import db

    counter = counted_by(before, after)
    if counter is not None:
        # Counts are applied by a callable, so the counter comes from the product, not the write.
        actor_uid = counter or actor_uid
    entries = stock_changes(before, after, by_staff=bool(actor_uid), counted=counter is not None)
    written = 0
    history = db.collection('products').document(product_id).collection('stock_history')
    for entry in entries:
        try:
            history.document(f'{event_id}-{entry["sku"]}'[:1500]).create({
                **entry, 'source': HISTORY_SOURCE, 'actorUid': actor_uid,
                'createdAt': firestore.SERVER_TIMESTAMP,
            })
            written += 1
        except AlreadyExists:
            pass

    low_before, low_after = low_variants(before), low_variants(after)
    if low_before == low_after and (after or {}).get('name') == (before or {}).get('name'):
        return written, False
    alert = db.collection(ALERTS).document(product_id)
    if low_after:
        alert.set({'productId': product_id, 'name': str((after or {}).get('name') or ''), 'variants': low_after,
                   'lowest': low_after[0]['available'], 'updatedAt': firestore.SERVER_TIMESTAMP})
    else:
        alert.delete()
    return written, True


def remove_stock_alert(product_id):
    from shared.firestore_client import db
    db.collection(ALERTS).document(product_id).delete()


def _is_history(reference):
    parts = reference.path.split('/')
    return len(parts) == 4 and parts[0] == 'products' and parts[2] == 'stock_history'


def purge_old_stock_history(now=None, retention_days=RETENTION_DAYS, batch_size=PURGE_BATCH,
                            max_batches=PURGE_MAX_BATCHES):
    from shared.firestore_client import db

    now = now or datetime.datetime.now(datetime.timezone.utc)
    cutoff = now - datetime.timedelta(days=retention_days)
    deleted, cursor = 0, None
    for _ in range(max_batches):
        query = (db.collection_group('stock_history')
                 .where(filter=FieldFilter('source', '==', HISTORY_SOURCE))
                 .where(filter=FieldFilter('createdAt', '<', cutoff))
                 .order_by('createdAt'))
        if cursor is not None:
            query = query.start_after(cursor)
        stale = query.limit(batch_size).get()
        if not stale:
            break
        targets = [doc.reference for doc in stale if _is_history(doc.reference)]
        if targets:
            batch = db.batch()
            for reference in targets:
                batch.delete(reference)
            batch.commit()
            deleted += len(targets)
        if len(stale) < batch_size:
            break
        cursor = stale[-1]
    return deleted
