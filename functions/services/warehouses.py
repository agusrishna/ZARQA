"""Extra warehouses, and which one an order ships from.

A variant's `stock` and `reserved` stay the only numbers that decide what can
be sold. `at` and `held` (by warehouse id) say how much of them sits in an
extra warehouse; the rest is in the main one. A wrong split can only send an
order to the wrong warehouse, never sell more than there is.
"""
import re
import time

from services.shipping_settings import clean_point

DOC = ('zarqa_settings', 'warehouses')
MAX_WAREHOUSES = 5
CACHE_SECONDS = 60
FIELDS = {'name': 40, 'originName': 80, 'originPhone': 20, 'originAddress': 300, 'originAreaId': 80, 'originAreaLabel': 160}
ORIGIN_KEYS = ('originName', 'originPhone', 'originAddress', 'originAreaId', 'originAreaLabel', 'originPoint')

_cache = {'at': 0.0, 'value': []}


def clean_warehouses(data):
    """The complete entries of the settings document; unusable ones are skipped."""
    listed = data.get('list') if isinstance(data, dict) else None
    out = []
    for entry in listed if isinstance(listed, list) else []:
        if not isinstance(entry, dict) or not re.fullmatch(r'[a-z0-9]{4,20}', str(entry.get('id'))):
            continue
        values = {key: entry.get(key).strip() for key, limit in FIELDS.items()
                  if isinstance(entry.get(key), str) and 0 < len(entry[key].strip()) <= limit}
        if len(values) != len(FIELDS) or any(w['id'] == entry['id'] for w in out):
            continue
        point = clean_point(entry)
        out.append({'id': entry['id'], **values, **({'originPoint': point} if point else {})})
    return out[:MAX_WAREHOUSES]


def load_warehouses(db, now=None):
    now = time.time() if now is None else now
    if now - _cache['at'] < CACHE_SECONDS:
        return _cache['value']
    value = clean_warehouses(db.collection(DOC[0]).document(DOC[1]).get().to_dict())
    _cache.update(at=now, value=value)
    return value


def _free(variant, warehouse_id):
    at = (variant.get('at') or {}).get(warehouse_id, 0)
    held = (variant.get('held') or {}).get(warehouse_id, 0)
    return max(0, min(at - held, variant['stock'] - variant['reserved']))


def pick_warehouse(lines, warehouses):
    """The extra warehouse for [(variant, quantity)], or None for the main one.

    Main first; else the first extra warehouse that holds the whole order.
    Orders are not split: with no single warehouse holding everything, the
    main one ships and staff move the goods there.
    """
    if not warehouses:
        return None
    if all(variant['stock'] - variant['reserved'] - sum(_free(variant, w['id']) for w in warehouses) >= quantity
           for variant, quantity in lines):
        return None
    return next((w for w in warehouses if all(_free(variant, w['id']) >= quantity for variant, quantity in lines)), None)


def origin_of(warehouse):
    """What an order keeps about the extra warehouse it ships from."""
    return dict(warehouse) if warehouse else None


def with_origin(settings, origin):
    """Shipping settings as seen from an extra warehouse; nothing of the main address is kept."""
    if not origin:
        return settings
    return {**{k: v for k, v in (settings or {}).items() if k not in ORIGIN_KEYS},
            **{k: origin[k] for k in ORIGIN_KEYS if k in origin}}


def order_warehouse(order):
    return (((order or {}).get('shipping') or {}).get('origin') or {}).get('id')
