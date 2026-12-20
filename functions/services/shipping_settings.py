"""Owner-set warehouse origin and enabled couriers.

zarqa_settings/shipping overrides the BITESHIP_ORIGIN_* environment and the
default courier list. Missing or invalid fields fall back to the
environment, so nothing changes until the owner saves settings.
"""
import time

DOC = ('zarqa_settings', 'shipping')
ALLOWED_COURIERS = ('jne', 'jnt', 'sicepat', 'anteraja', 'pos', 'tiki', 'ninja', 'lion', 'idexpress', 'sap')
DEFAULT_COURIERS = ('jne', 'jnt', 'sicepat')
CACHE_SECONDS = 60
TEXT_LIMITS = {'originName': 80, 'originPhone': 20, 'originAddress': 300, 'originAreaId': 80}

_cache = {'at': 0.0, 'value': {}}


def clean_settings(data):
    """The usable part of a settings document."""
    if not isinstance(data, dict):
        return {}
    out = {}
    for field, limit in TEXT_LIMITS.items():
        value = data.get(field)
        if isinstance(value, str) and 0 < len(value.strip()) <= limit:
            out[field] = value.strip()
    couriers = data.get('couriers')
    if isinstance(couriers, list):
        picked = [c for c in ALLOWED_COURIERS if c in couriers]
        if picked:
            out['couriers'] = picked
    return out


def load_shipping_settings(db=None, now=None):
    """Cached for a minute per instance. Returns {} when nothing is set."""
    now = time.time() if now is None else now
    if now - _cache['at'] < CACHE_SECONDS:
        return _cache['value']
    if db is None:
        from shared.firestore_client import db as default_db
        db = default_db
    snapshot = db.collection(DOC[0]).document(DOC[1]).get()
    value = clean_settings(snapshot.to_dict() if snapshot.exists else None)
    _cache.update(at=now, value=value)
    return value


def courier_codes(settings):
    return list((settings or {}).get('couriers') or DEFAULT_COURIERS)
