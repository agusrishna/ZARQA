"""Store visits and the buying funnel, counted once per browser session a day.

The storefront sends small batches of events with a random session id kept
in the browser. Nothing personal is stored: no uid, IP or user agent.

zarqa_visit_sessions/{date}_{session}: what this session has already been
  counted for today (steps, products, source), so repeats add nothing.
zarqa_traffic_daily/{date}: sessions, product_views, cart_adds, checkouts
  (sessions reaching each step) and sources.{channel} for new sessions.
zarqa_traffic_daily/{date}/products/{productId}: views and cart_adds.
zarqa_traffic_daily/{date}.vitals.{device}.{metric}.b{n}: page speed samples
  counted per range, at most one per metric per session a day.

Dates are UTC like daily_stats, so paid orders can sit beside visits.
"""
import re
import time
from bisect import bisect_left
from datetime import datetime, timezone

STEPS = ('visit', 'product_view', 'add_to_cart', 'begin_checkout')
STEP_FIELD = {'visit': 'sessions', 'product_view': 'product_views', 'add_to_cart': 'cart_adds', 'begin_checkout': 'checkouts'}
CHANNELS = ('direct', 'search', 'social', 'marketplace', 'campaign', 'other')
SESSION_PATTERN = re.compile(r'^[A-Za-z0-9_-]{16,64}$')
PRODUCT_PATTERN = re.compile(r'^[A-Za-z0-9_-]{1,64}$')
MAX_EVENTS = 20
MAX_PRODUCTS_PER_SESSION = 40
SESSION_TTL_DAYS = 2
DEVICES = ('mobile', 'desktop')
# Upper limits of the ranges; the last range is open. Milliseconds, CLS has no
# unit. Keep in step with VITALS in lib/seller/vitals.ts.
VITAL_LIMITS = {
    'LCP': (1000, 1500, 2000, 2500, 3000, 4000, 6000, 10000),
    'INP': (50, 100, 150, 200, 300, 500, 1000),
    'CLS': (0.01, 0.05, 0.1, 0.15, 0.25, 0.5),
}
MAX_VITAL = 600_000

SEARCH = ('google.', 'bing.', 'yahoo.', 'duckduckgo.', 'yandex.', 'ecosia.')
SOCIAL = ('facebook.', 'instagram.', 'tiktok.', 't.co', 'twitter.', 'x.com', 'whatsapp.', 'wa.me', 'youtube.', 'pinterest.', 'line.me', 'threads.')
MARKETPLACE = ('shopee.', 'tokopedia.', 'lazada.', 'blibli.', 'bukalapak.')


class AnalyticsError(ValueError):
    pass


def channel(referrer_host, utm_source, own_host=None):
    """Where a session came from, from the referring host and utm_source."""
    if isinstance(utm_source, str) and utm_source.strip():
        source = utm_source.strip().lower()
        for name, hosts in (('search', SEARCH), ('social', SOCIAL), ('marketplace', MARKETPLACE)):
            if any(source.startswith(h.rstrip('.')) for h in hosts):
                return name
        return 'campaign'
    host = (referrer_host or '').strip().lower() if isinstance(referrer_host, str) else ''
    if not host or (own_host and host == own_host.lower()):
        return 'direct'
    host = host[4:] if host.startswith('www.') else host
    for name, hosts in (('search', SEARCH), ('social', SOCIAL), ('marketplace', MARKETPLACE)):
        if any(host.startswith(h) or ('.' + h) in ('.' + host) for h in hosts):
            return name
    return 'other'


def vital_key(event):
    """'mobile.LCP.b3' for a page speed sample, or AnalyticsError."""
    name, device, value = event.get('name'), event.get('device'), event.get('value')
    if name not in VITAL_LIMITS or device not in DEVICES:
        raise AnalyticsError('Ukuran kecepatan tidak dikenal')
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 <= value <= MAX_VITAL:
        raise AnalyticsError('Nilai kecepatan tidak valid')
    return f'{device}.{name}.b{bisect_left(VITAL_LIMITS[name], value)}'


def parse_events(data):
    """(session_id, [(step, productId|None)], source fields) or AnalyticsError."""
    if not isinstance(data, dict):
        raise AnalyticsError('Data kunjungan tidak valid')
    session = data.get('session')
    if not isinstance(session, str) or not SESSION_PATTERN.match(session):
        raise AnalyticsError('Sesi tidak valid')
    events = data.get('events')
    if not isinstance(events, list) or not 1 <= len(events) <= MAX_EVENTS:
        raise AnalyticsError('Daftar kejadian tidak valid')
    parsed = []
    for event in events:
        if isinstance(event, dict) and event.get('type') == 'vital':
            parsed.append(('vital', vital_key(event)))
            continue
        if not isinstance(event, dict) or event.get('type') not in STEPS:
            raise AnalyticsError('Kejadian tidak dikenal')
        pid = event.get('productId')
        if pid is not None and (not isinstance(pid, str) or not PRODUCT_PATTERN.match(pid)):
            raise AnalyticsError('Produk tidak valid')
        parsed.append((event['type'], pid if event['type'] in ('product_view', 'add_to_cart') else None))
    referrer = data.get('referrer') if isinstance(data.get('referrer'), str) else ''
    utm = data.get('utmSource') if isinstance(data.get('utmSource'), str) else ''
    return session, parsed, {'referrer': referrer[:253], 'utm': utm[:60]}


def plan_counts(seen, events, source):
    """What to add given what the session was already counted for.

    seen = {'steps': [...], 'products': {'view': [...], 'cart': [...]}}.
    Returns (daily increments, {productId: {field: n}}, new seen).
    """
    steps = set(seen.get('steps') or [])
    viewed = list((seen.get('products') or {}).get('view') or [])
    carted = list((seen.get('products') or {}).get('cart') or [])
    vitals = list(seen.get('vitals') or [])
    daily, products = {}, {}
    # Any event means the session visited; deeper steps imply the visit too.
    for step, pid in [('visit', None)] + events:
        if step == 'vital':
            name = pid.split('.')[1]
            if name not in vitals:
                vitals.append(name)
                daily[f'vitals.{pid}'] = 1
            continue
        if step not in steps:
            steps.add(step)
            daily[STEP_FIELD[step]] = daily.get(STEP_FIELD[step], 0) + 1
            if step == 'visit':
                daily[f'sources.{source}'] = 1
        if pid and step == 'product_view' and pid not in viewed and len(viewed) < MAX_PRODUCTS_PER_SESSION:
            viewed.append(pid)
            products.setdefault(pid, {})['views'] = 1
        if pid and step == 'add_to_cart' and pid not in carted and len(carted) < MAX_PRODUCTS_PER_SESSION:
            carted.append(pid)
            products.setdefault(pid, {})['cart_adds'] = 1
    new_seen = {'steps': [s for s in STEPS if s in steps], 'products': {'view': viewed, 'cart': carted}}
    if vitals:
        new_seen['vitals'] = vitals
    return daily, products, new_seen


def utc_date(now=None):
    return datetime.fromtimestamp(time.time() if now is None else now, timezone.utc).strftime('%Y-%m-%d')


def record_events(db, data, own_host=None, now=None):
    """Applies one batch in a transaction. Returns the number of counters changed."""
    from google.cloud import firestore

    session, events, source_fields = parse_events(data)
    now = time.time() if now is None else now
    date = utc_date(now)
    source = channel(source_fields['referrer'], source_fields['utm'], own_host)
    session_ref = db.collection('zarqa_visit_sessions').document(f'{date}_{session}')
    day_ref = db.collection('zarqa_traffic_daily').document(date)

    @firestore.transactional
    def apply(transaction):
        snap = session_ref.get(transaction=transaction)
        seen = snap.to_dict() if snap.exists else {}
        daily, products, new_seen = plan_counts(seen, events, seen.get('source') or source)
        if not daily and not products:
            return 0
        transaction.set(session_ref, {**new_seen, 'source': seen.get('source') or source, 'date': date,
                                      'expiresAt': datetime.fromtimestamp(now + SESSION_TTL_DAYS * 86400, timezone.utc)})
        if daily:
            increments = {}
            for field, n in daily.items():
                *parents, leaf = field.split('.')
                target = increments
                for parent in parents:
                    target = target.setdefault(parent, {})
                target[leaf] = firestore.Increment(n)
            transaction.set(day_ref, {**increments, 'date': date}, merge=True)
        for pid, fields in products.items():
            transaction.set(day_ref.collection('products').document(pid),
                            {**{k: firestore.Increment(v) for k, v in fields.items()}, 'date': date, 'productId': pid}, merge=True)
        return len(daily) + len(products)

    return apply(db.transaction())
