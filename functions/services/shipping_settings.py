"""Owner-set warehouse origin and enabled couriers.

zarqa_settings/shipping overrides the BITESHIP_ORIGIN_* environment and the
default courier list. Missing or invalid fields fall back to the
environment, so nothing changes until the owner saves settings.
"""
import time

DOC = ('zarqa_settings', 'shipping')
ALLOWED_COURIERS = ('jne', 'jnt', 'sicepat', 'anteraja', 'pos', 'tiki', 'ninja', 'lion', 'idexpress', 'sap',
                    'jntcargo', 'gojek', 'grab', 'lalamove', 'borzo')
# courier:service codes from https://biteship.com/en/docs/api/couriers/overview,
# grouped as the owner sees them. Mirrors lib/shipping/services.ts and the Firestore rules.
SERVICE_GROUPS = {
    'instant': ('gojek:instant', 'grab:instant', 'lalamove:motorcycle', 'borzo:instant_bike'),
    'sameday': ('gojek:same_day', 'grab:same_day', 'anteraja:same_day'),
    'nextday': ('jne:yes', 'sicepat:best', 'pos:next_day', 'tiki:ons', 'sap:ods'),
    'regular': ('anteraja:reg', 'idexpress:reg', 'jne:reg', 'jnt:ez', 'lion:reg_pack', 'ninja:standard',
                'pos:kilat_khusus', 'sap:reg', 'sicepat:reg', 'tiki:reg'),
    'cargo': ('idexpress:idtruck', 'jne:jtr', 'jntcargo:ft', 'lion:big_pack', 'pos:jumbo_ekonomi', 'sap:cargo',
              'sicepat:gokil', 'sicepat:halu', 'tiki:eko'),
}
GROUP_OF = {service: group for group, services in SERVICE_GROUPS.items() for service in services}
# On-demand couriers: Biteship prices and books them by coordinates, not by area.
ON_DEMAND = frozenset({'gojek', 'grab', 'lalamove', 'borzo'})
FAST_GROUPS = ('instant', 'sameday')
AUTO_CALL = {'instant': 'autoCallInstant', 'sameday': 'autoCallSameday'}
MAX_AUTO_CALL_MINUTES = 120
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
    services = data.get('services')
    if isinstance(services, list):
        picked = [service for service in GROUP_OF if service in services]
        if picked:
            out['services'] = picked
    groups = data.get('codGroups')
    if isinstance(groups, list):
        out['codGroups'] = [group for group in SERVICE_GROUPS if group in groups]
    if data.get('fastPaused') is True:
        out['fastPaused'] = True
    point = clean_point({'latitude': data.get('originLatitude'), 'longitude': data.get('originLongitude')})
    if point:
        out['originPoint'] = point
    for field in AUTO_CALL.values():
        if type(data.get(field)) is int and 0 < data[field] <= MAX_AUTO_CALL_MINUTES:
            out[field] = data[field]
    return out


def clean_point(value):
    """A coordinate inside Indonesia, or None."""
    if not isinstance(value, dict):
        return None
    latitude, longitude = value.get('latitude'), value.get('longitude')
    if any(type(number) not in (int, float) for number in (latitude, longitude)):
        return None
    if not (-11.5 <= latitude <= 6.5 and 94.5 <= longitude <= 141.5):
        return None
    return {'latitude': float(latitude), 'longitude': float(longitude)}


def service_group(courier, service):
    return GROUP_OF.get(f'{courier}:{service}')


def offered_couriers(settings, with_points):
    """Courier codes to price. Empty when the owner's choice leaves nothing for this address."""
    services = (settings or {}).get('services')
    if not services:
        codes = courier_codes(settings)
    else:
        codes = []
        for service in services:
            if settings.get('fastPaused') and GROUP_OF[service] in FAST_GROUPS:
                continue
            code = service.split(':')[0]
            if code not in codes:
                codes.append(code)
    return [code for code in codes if with_points or code not in ON_DEMAND]


def apply_choices(rates, settings):
    """Keep the services the owner switched on, and COD only in the groups that allow it."""
    settings = settings or {}
    services, cod_groups = settings.get('services'), settings.get('codGroups')
    kept = []
    for rate in rates:
        group = service_group(rate.get('courier_code'), rate.get('courier_service_code'))
        if services:
            if f"{rate.get('courier_code')}:{rate.get('courier_service_code')}" not in services:
                continue
            if settings.get('fastPaused') and group in FAST_GROUPS:
                continue
        if cod_groups is not None and group not in cod_groups and rate.get('available_for_cash_on_delivery'):
            rate = {**rate, 'available_for_cash_on_delivery': False}
        kept.append(rate)
    return kept


def auto_call_minutes(settings, courier, service):
    """Minutes after payment before the driver is called without staff, or 0."""
    field = AUTO_CALL.get(service_group(courier, service))
    return (settings or {}).get(field, 0) if field else 0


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


def needs_point(settings, point):
    """On-demand couriers are on offer, but this address has no coordinates to price them."""
    settings = settings or {}
    return bool(settings.get('originPoint') and not clean_point(point)
                and any(code in ON_DEMAND for code in offered_couriers(settings, True)))
