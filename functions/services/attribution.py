"""Promotion attribution: which source, campaign and voucher led to a paid order.

The storefront keeps the last non-direct touch (utm parameters or referring
host) for 30 days and sends it with checkout. It is cleaned here and stored
on the order once. When the order is paid, stats_service adds it to
zarqa_attribution_daily/{date}: orders and revenue per channel, campaign
and voucher. Orders without a touch count as channel "direct".
"""
import re

CHANNELS = ('direct', 'search', 'social', 'marketplace', 'campaign', 'other')
SEARCH = ('google.', 'bing.', 'yahoo.', 'duckduckgo.', 'yandex.', 'ecosia.')
SOCIAL = ('facebook.', 'instagram.', 'tiktok.', 't.co', 'twitter.', 'x.com', 'whatsapp.', 'wa.me', 'youtube.', 'pinterest.', 'line.me', 'threads.')
SOCIAL_SHORT = ('ig', 'fb', 'tt', 'wa', 'yt')
MARKETPLACE = ('shopee.', 'tokopedia.', 'lazada.', 'blibli.', 'bukalapak.')
KEY = re.compile(r'[^a-z0-9_-]+')
HOST = re.compile(r'^[a-z0-9.-]{1,253}$')
MAX_TOUCH_AGE_MS = 30 * 86400 * 1000


def _match(value, hosts):
    return any(value.startswith(h) or ('.' + h) in ('.' + value) for h in hosts)


def channel(referrer_host, utm_source, utm_medium=''):
    source = (utm_source or '').strip().lower()
    medium = (utm_medium or '').strip().lower()
    if source in SOCIAL_SHORT:
        return 'social'
    if source:
        for name, hosts in (('search', SEARCH), ('social', SOCIAL), ('marketplace', MARKETPLACE)):
            if any(source.startswith(h.rstrip('.')) for h in hosts):
                return name
        if medium in ('social', 'social-media', 'paid_social'):
            return 'social'
        return 'campaign'
    host = (referrer_host or '').strip().lower()
    if not host:
        return 'direct'
    host = host[4:] if host.startswith('www.') else host
    for name, hosts in (('search', SEARCH), ('social', SOCIAL), ('marketplace', MARKETPLACE)):
        if _match(host, hosts):
            return name
    return 'other'


def key(value, limit=40):
    """A safe Firestore map key: lower-case letters, digits, - and _."""
    cleaned = KEY.sub('-', str(value or '').strip().lower()).strip('-')
    return cleaned[:limit]


def _text(data, name, limit):
    value = data.get(name)
    return value[:limit].strip() if isinstance(value, str) else ''


def clean_attribution(data, now_ms):
    """The stored form of a client touch, or None when there is nothing usable."""
    if not isinstance(data, dict):
        return None
    referrer = _text(data, 'referrer', 253).lower()
    source, medium, campaign = _text(data, 'utmSource', 60), _text(data, 'utmMedium', 60), _text(data, 'utmCampaign', 80)
    at = data.get('at')
    if type(at) is not int or not now_ms - MAX_TOUCH_AGE_MS <= at <= now_ms + 60_000:
        return None
    if referrer and not HOST.match(referrer):
        referrer = ''
    ch = channel(referrer, source, medium)
    if ch == 'direct':
        return None
    out = {'channel': ch, 'touchedAt': at}
    if source:
        out['source'] = key(source, 60)
    if medium:
        out['medium'] = key(medium, 60)
    if key(campaign):
        out['campaign'] = key(campaign)
    if referrer:
        out['referrer'] = referrer
    return out


def record_order_attribution(db, order_id, data, now_ms):
    """Stores the touch on the order unless one is already there (retries)."""
    cleaned = clean_attribution(data, now_ms)
    if not cleaned:
        return None
    ref = db.collection('orders').document(order_id)
    snap = ref.get()
    if not snap.exists or 'attribution' in (snap.to_dict() or {}):
        return None
    ref.update({'attribution': cleaned})
    return cleaned


def attribution_increments(order, total, increment):
    """Nested increments for zarqa_attribution_daily from a paid order."""
    touch = order.get('attribution') if isinstance(order.get('attribution'), dict) else {}
    ch = touch.get('channel') if touch.get('channel') in CHANNELS else 'direct'

    def cell():
        return {'orders': increment(1), 'revenue': increment(total)}

    out = {'channels': {ch: cell()}, 'orders': increment(1), 'revenue': increment(total)}
    if touch.get('campaign'):
        out['campaigns'] = {touch['campaign']: cell()}
    vouchers = [v for v in (key(order.get(f), 40) for f in ('voucherCode', 'shippingVoucherCode')) if v]
    if vouchers:
        out['vouchers'] = {voucher: cell() for voucher in vouchers}
    return out
