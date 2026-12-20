"""Stock history per SKU and low-stock alerts.

Every product write that changes a variant's stock or reserved units adds
products/{id}/stock_history/{eventId}-{sku}, with who made the change when
a staff member did. zarqa_stock_alerts/{productId} lists the active
variants with the low-stock threshold or fewer units available, and is
removed when none are left. The owner sets the threshold in
zarqa_settings/stock (LOW_STOCK until then). Each alert keeps units sold
per SKU over the last SALES_DAYS days, counted when a variant first runs
low and refreshed daily, so the report can rank what sells.
"""
import datetime
import time

from google.api_core.exceptions import AlreadyExists
from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

HISTORY_SOURCE = 'zarqa_stock'
ALERTS = 'zarqa_stock_alerts'
LOW_STOCK = 3
MAX_LOW_STOCK = 50
SALES_DAYS = 30
SALES_SCAN_LIMIT = 1000
# A variant that sold at least this many units in SALES_DAYS tells staff when it runs low.
BESTSELLER_UNITS = 3
SETTINGS_DOC = ('zarqa_settings', 'stock')
STAFF_NOTICES = 'zarqa_staff_notices'
REFRESH_LIMIT = 2000
_THRESHOLD_TTL = 300
_threshold_cache = {'value': None, 'at': 0.0}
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


def clean_threshold(value):
    """The owner's threshold, or LOW_STOCK when unset or invalid."""
    return value if type(value) is int and 0 <= value <= MAX_LOW_STOCK else LOW_STOCK


def read_threshold(db, now=None):
    """The current threshold, cached for a few minutes per instance."""
    now = time.monotonic() if now is None else now
    if _threshold_cache['value'] is not None and now - _threshold_cache['at'] < _THRESHOLD_TTL:
        return _threshold_cache['value']
    snapshot = db.collection(SETTINGS_DOC[0]).document(SETTINGS_DOC[1]).get()
    value = clean_threshold((snapshot.to_dict() or {}).get('lowStock') if snapshot.exists else None)
    _threshold_cache.update(value=value, at=now)
    return value


def sold_units(entries):
    """Units sold per SKU from stock history entries."""
    sold = {}
    for entry in entries:
        if entry.get('reason') != 'sold':
            continue
        units = entry.get('stockBefore', 0) - entry.get('stockAfter', 0)
        if type(units) is int and units > 0 and isinstance(entry.get('sku'), str):
            sold[entry['sku']] = sold.get(entry['sku'], 0) + units
    return sold


def recent_sales(db, product_id, now=None):
    now = now or datetime.datetime.now(datetime.timezone.utc)
    cutoff = now - datetime.timedelta(days=SALES_DAYS)
    docs = (db.collection('products').document(product_id).collection('stock_history')
            .where(filter=FieldFilter('createdAt', '>=', cutoff)).limit(SALES_SCAN_LIMIT).get())
    return sold_units(doc.to_dict() or {} for doc in docs)


def newly_low(low_before, low_after):
    """SKUs that ran low in this write."""
    was_low = {v['sku'] for v in low_before}
    return [v for v in low_after if v['sku'] not in was_low]


def bestseller_notices(product_id, name, event_id, variants, sales):
    """Staff notices for variants that sell well and just ran low, as (notice_id, fields)."""
    notices = []
    for v in variants:
        units = sales.get(v['sku'], 0)
        if units < BESTSELLER_UNITS:
            continue
        label = ' '.join(part for part in (v.get('color'), v.get('size')) if part) or v['sku']
        product_name = name or product_id
        notices.append((f'stock-{product_id}-{v["sku"]}-{event_id}'[:1500], {
            'productId': product_id, 'kind': 'stock', 'title': 'Varian laris hampir habis',
            'body': f'{product_name} {label} tersisa {v["available"]} unit; terjual {units} dalam {SALES_DAYS} hari.',
            'link': f'/seller/products/{product_id}/edit',
        }))
    return notices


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

    threshold = read_threshold(db)
    low_before, low_after = low_variants(before, threshold), low_variants(after, threshold)
    if low_before == low_after and (after or {}).get('name') == (before or {}).get('name'):
        return written, False
    fresh = newly_low(low_before, low_after)
    # Sales are counted only when a variant first runs low; the daily refresh keeps them current.
    sales = recent_sales(db, product_id) if fresh else None
    sync_alert(db, product_id, after, low_after, sales)
    if fresh:
        _write_notices(db, bestseller_notices(product_id, str((after or {}).get('name') or ''), event_id, fresh, sales))
    return written, True


def sync_alert(db, product_id, product, low, sales=None):
    alert = db.collection(ALERTS).document(product_id)
    if not low:
        alert.delete()
        return
    fields = {'productId': product_id, 'name': str((product or {}).get('name') or ''), 'variants': low,
              'lowest': low[0]['available'], 'updatedAt': firestore.SERVER_TIMESTAMP}
    if sales is not None:
        fields['sales30'] = {v['sku']: sales.get(v['sku'], 0) for v in low}
        fields['sold30'] = sum(fields['sales30'].values())
    # Merge keeps the last sales counts when this write did not recount them.
    alert.set(fields, merge=True)


def _write_notices(db, notices):
    for notice_id, fields in notices:
        try:
            db.collection(STAFF_NOTICES).document(notice_id).create(
                {**fields, 'source': 'zarqa_staff', 'createdAt': firestore.SERVER_TIMESTAMP})
        except AlreadyExists:
            pass


def refresh_low_stock(db, limit=REFRESH_LIMIT):
    """Recompute every alert with the current threshold and fresh sales. Returns alerts kept."""
    _threshold_cache.update(value=None, at=0.0)
    threshold = read_threshold(db)
    alerts = {alert.id: alert.reference for alert in db.collection(ALERTS).limit(limit).get()}
    products = db.collection('products').where(filter=FieldFilter('isActive', '==', True)).limit(limit).get()
    kept, scanned = 0, set()
    for doc in products:
        scanned.add(doc.id)
        low = low_variants(doc.to_dict() or {}, threshold)
        if low:
            sync_alert(db, doc.id, doc.to_dict(), low, recent_sales(db, doc.id))
            kept += 1
        elif doc.id in alerts:
            alerts[doc.id].delete()
    if len(products) < limit:
        # Every active product was scanned: the rest are inactive or deleted.
        for product_id, reference in alerts.items():
            if product_id not in scanned:
                reference.delete()
    return kept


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
