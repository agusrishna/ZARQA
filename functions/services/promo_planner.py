"""Routine promotions: plan, owner check, run, measure, plan again.

Three rounds, as marketplaces run them: a daily flash sale with a quota, a
weekly shop discount, and each month the double date (1.1, 2.2, ...) and payday
(25 to 27). From 15.00 WIB the day before, the AI picks products and writes the
name at zarqa_promo_plans/{round}-{date}. This code, not the AI, sets every
price: never past the owner's largest discount, never under cost plus the
owner's margin. A product without a recorded cost is never offered.

zarqa_settings/ai_promo = {daily, weekly, monthly, auto, maxPercent, minMargin,
maxProducts, flashHour, flashHours, flashQuota}. With auto off a plan waits for
the owner; with it on the plan starts by itself.
"""
import datetime
import json
import logging
import secrets

from google.api_core.exceptions import AlreadyExists
from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from adapters import vertex
from services.ai_assist import AssistError, count_usage, rupiah
from services.chat_auto import WIB
from services.flash_sale import unit_price
from services.product_alerts import available

PLANS = 'zarqa_promo_plans'
KINDS = ('daily', 'weekly', 'monthly')
LABEL = {'daily': 'Flash sale harian', 'weekly': 'Diskon mingguan', 'monthly': 'Promo bulanan'}
DEFAULTS = {'daily': False, 'weekly': False, 'monthly': False, 'auto': False, 'maxPercent': 20, 'minMargin': 15,
            'maxProducts': 5, 'flashHour': 18, 'flashHours': 6, 'flashQuota': 5}
LIMITS = {'maxPercent': (5, 50), 'minMargin': (0, 100), 'maxProducts': (1, 10), 'flashHour': (0, 23), 'flashHours': (1, 24), 'flashQuota': (1, 100)}
PLAN_HOUR = 15
MIN_PERCENT = 5
MIN_STOCK = 3
PRICE_STEP = 500
MAX_PRODUCTS_READ = 1000
CANDIDATES = 40
REST_DAYS = 7  # A product sits out this long after a promotion, so rounds rotate.
HISTORY = 6
DAY = datetime.timedelta(days=1)

RULES = """Kamu menyusun promosi rutin untuk toko busana ZARQA. Pilih produk hanya dari KANDIDAT memakai nomornya.
Campurkan produk yang stoknya banyak tetapi lambat terjual dengan produk yang sudah laku. Pakai HASIL SEBELUMNYA: ulangi yang berhasil, ubah yang tidak.
Diskon tiap produk minimal 5 dan tidak boleh melebihi batasnya. Pilih diskon secukupnya, tidak harus sebesar batas.
"name" adalah nama promo untuk pembeli: bahasa Indonesia, paling panjang 40 karakter, tanpa angka diskon dan tanpa janji yang tidak ada di data.
"reason" menjelaskan pilihanmu kepada pemilik toko dalam satu atau dua kalimat. "why" satu alasan pendek per produk, hanya dari data yang ada."""

SCHEMA = {'type': 'OBJECT', 'required': ['name', 'reason', 'items'], 'properties': {
    'name': {'type': 'STRING'}, 'reason': {'type': 'STRING'},
    'items': {'type': 'ARRAY', 'items': {'type': 'OBJECT', 'required': ['no', 'percent', 'why'], 'properties': {
        'no': {'type': 'INTEGER'}, 'percent': {'type': 'INTEGER'}, 'why': {'type': 'STRING'}}}}}}


def clean_settings(data):
    data = data or {}
    settings = {key: data.get(key) is True for key in ('daily', 'weekly', 'monthly', 'auto')}
    for key, (low, high) in LIMITS.items():
        value = data.get(key)
        settings[key] = value if type(value) is int and low <= value <= high else DEFAULTS[key]
    return settings


def _midnight(day):
    return datetime.datetime(day.year, day.month, day.day, tzinfo=WIB)


def round_on(kind, day, settings):
    """(id, occasion, start, end) of the round that begins on this Jakarta date, or None."""
    start = _midnight(day)
    if kind == 'daily':
        start += datetime.timedelta(hours=settings['flashHour'])
        occasion, end = 'Flash sale harian', start + datetime.timedelta(hours=settings['flashHours'])
    elif kind == 'weekly' and day.weekday() == 0:
        occasion, end = 'Diskon mingguan', start + 7 * DAY
    elif kind == 'monthly' and day.day == day.month:
        occasion, end = f'Tanggal kembar {day.day}.{day.month}', start + DAY
    elif kind == 'monthly' and day.day == 25:
        occasion, end = 'Gajian', start + 3 * DAY
    else:
        return None
    return f'{kind}-{day.isoformat()}', occasion, start, end


def next_round(kind, now, settings):
    today = now.astimezone(WIB).date()
    return next(found for found in (round_on(kind, today + n * DAY, settings) for n in range(1, 63)) if found)


def floor_price(cost, settings):
    """The lowest price allowed, rounded up to the price step."""
    lowest = -(-cost * (100 + settings['minMargin']) // 100)
    return -(-lowest // PRICE_STEP) * PRICE_STEP


def promo_prices(product, cost, percent, settings):
    """{sku: price} for the variants that can take this discount without passing the floor."""
    prices = {}
    for variant in product.get('variants') or []:
        regular = unit_price(product, variant)
        if not isinstance(variant.get('sku'), str) or type(regular) is not int or available(variant) <= 0:
            continue
        # Rounding goes up, so a variant never gets more than the percentage.
        price = -(-regular * (100 - percent) // 100 // PRICE_STEP) * PRICE_STEP
        price = max(price, floor_price(cost, settings))
        if price * 100 <= regular * (100 - MIN_PERCENT):
            prices[variant['sku']] = price
    return prices


def allowed_percent(product, cost, settings):
    """The largest discount the best variant can take, 0 when none can take one."""
    best = 0
    for variant in product.get('variants') or []:
        regular = unit_price(product, variant)
        if type(regular) is int and regular > 0 and available(variant) > 0:
            best = max(best, (regular - floor_price(cost, settings)) * 100 // regular)
    best = min(best, settings['maxPercent'])
    return best if best >= MIN_PERCENT and promo_prices(product, cost, best, settings) else 0


def busy(product, start):
    """True when a flash sale or discount still runs at, or waits for, this time."""
    for field in ('flashSale', 'promo'):
        ends = (product.get(field) or {}).get('endsAt')
        if isinstance(ends, datetime.datetime) and ends > start:
            return True
    return False


def candidates(db, settings, start, now, resting):
    found = []
    for snapshot in db.collection('products').where(filter=FieldFilter('isActive', '==', True)).limit(MAX_PRODUCTS_READ).stream():
        product = snapshot.to_dict() or {}
        stock = sum(available(v) for v in product.get('variants') or [] if isinstance(v, dict))
        if stock >= MIN_STOCK and not busy(product, min(start, now)):
            found.append({'id': snapshot.id, 'product': product, 'stock': stock, 'sold': product.get('soldCount') or 0})
    fresh = [c for c in found if c['id'] not in resting]
    if len(fresh) >= settings['maxProducts']:
        found = fresh
    # Half slow sellers with stock to move, half best sellers.
    slow = sorted(found, key=lambda c: c['stock'] / (c['sold'] + 1), reverse=True)[:CANDIDATES // 2]
    best = sorted(found, key=lambda c: c['sold'], reverse=True)[:CANDIDATES // 2]
    picked = list({c['id']: c for c in [*slow, *best]}.values())
    costs = {}
    if picked:
        for doc in db.get_all([db.document(f"products/{c['id']}/costs/current") for c in picked]):
            costs[doc.reference.parent.parent.id] = (doc.to_dict() or {}).get('base_hpp')
    result = []
    for candidate in picked:
        cost = costs.get(candidate['id'])
        percent = allowed_percent(candidate['product'], cost, settings) if type(cost) is int and cost > 0 else 0
        if percent:
            result.append({**candidate, 'cost': cost, 'percent': percent})
    return result


def _prompt(occasion, settings, options, history):
    lines = [f"PROMO\n{occasion}. Pilih paling banyak {settings['maxProducts']} produk.", '\nKANDIDAT']
    lines += [f"{n}. {str(c['product'].get('name'))[:80]} | {c['product'].get('category') or '-'} | {rupiah(unit_price(c['product']) or 0)} | "
              f"stok {c['stock']} | terjual {c['sold']} | batas diskon {c['percent']}%" for n, c in enumerate(options, 1)]
    lines.append('\nHASIL SEBELUMNYA')
    lines += history or ['Belum ada.']
    return '\n'.join(lines)


def _by_rule(occasion, options, settings):
    """Used when the AI gives nothing usable, so a round is never missed."""
    ranked = sorted(options, key=lambda c: c['stock'] / (c['sold'] + 1), reverse=True)[:settings['maxProducts']]
    return {'name': occasion, 'reason': 'AI tidak menjawab, jadi produk dipilih dari stok terbanyak yang lambat terjual.', 'source': 'rule',
            'items': [(c, max(MIN_PERCENT, c['percent'] // 2), f"Stok {c['stock']}, terjual {c['sold']}.") for c in ranked]}


def choose(occasion, settings, options, history, generate):
    try:
        if vertex.IS_MOCK and generate is vertex.generate:
            raise vertex.AiError('emulator')
        answer = json.loads(generate(RULES, _prompt(occasion, settings, options, history), schema=SCHEMA, max_tokens=1500))
        items, used = [], set()
        for item in answer['items']:
            number, percent = item.get('no'), item.get('percent')
            if type(number) is not int or type(percent) is not int or not 1 <= number <= len(options) or number in used:
                continue
            used.add(number)
            option = options[number - 1]
            items.append((option, min(max(percent, MIN_PERCENT), option['percent']), ' '.join(str(item.get('why') or '').split())[:160]))
        name = ' '.join(str(answer['name']).split())[:60]
        if not items or not name:
            raise vertex.AiError('empty')
        return {'name': name, 'reason': ' '.join(str(answer['reason']).split())[:300], 'source': 'ai', 'items': items[:settings['maxProducts']]}
    except (vertex.AiError, ValueError, KeyError, TypeError, AttributeError) as exc:
        logging.warning('Promotion plan without AI: %s', type(exc).__name__)
        return _by_rule(occasion, options, settings)


def _recent(db, now):
    return [doc.to_dict() or {} for doc in db.collection(PLANS).where(filter=FieldFilter('startsAt', '>=', now - 40 * DAY))
            .order_by('startsAt', direction=firestore.Query.DESCENDING).limit(60).get()]


def build_plan(db, kind, found, settings, now, generate=vertex.generate):
    plan_id, occasion, start, end = found
    recent = _recent(db, now)
    ran = [plan for plan in recent if plan.get('status') == 'live']
    resting = {item['productId'] for plan in recent if plan.get('status') in ('live', 'draft') and plan['endsAt'] > now - REST_DAYS * DAY for item in plan.get('items') or []}
    history = [f"{plan.get('occasion')} \"{plan.get('name')}\": " + ', '.join(
        f"{item.get('name')} diskon {item.get('percent')}% terjual {item.get('units', 0)}" for item in plan.get('items') or [])
        for plan in ran if plan.get('measured') and plan.get('kind') == kind][:HISTORY]
    options = candidates(db, settings, start, now, resting)
    if not options:
        raise AssistError('Belum ada produk yang bisa dipromosikan. Produk butuh stok, HPP, dan margin yang cukup.')
    allowed = count_usage(db, now)
    chosen = choose(occasion, settings, options, history, generate) if allowed else _by_rule(occasion, options, settings)
    items = []
    for option, percent, why in chosen['items']:
        prices = promo_prices(option['product'], option['cost'], percent, settings)
        if prices:
            items.append({'productId': option['id'], 'name': str(option['product'].get('name'))[:120], 'image': next(iter(option['product'].get('images') or []), ''),
                          'percent': percent, 'why': why, 'prices': prices,
                          'regular': {v['sku']: unit_price(option['product'], v) for v in option['product']['variants'] if v.get('sku') in prices}})
    if not items:
        raise AssistError('Belum ada produk yang bisa dipromosikan dengan batas diskon sekarang.')
    return {'kind': kind, 'occasion': occasion, 'name': chosen['name'], 'reason': chosen['reason'], 'source': chosen['source'], 'status': 'draft',
            'startsAt': start, 'endsAt': end, 'items': items, 'createdAt': firestore.SERVER_TIMESTAMP}


def apply_plan(db, plan_id, now, by, skip=()):
    """Puts the plan's prices on its products, all in one transaction. Returns how many products."""
    settings = clean_settings(db.collection('zarqa_settings').document('ai_promo').get().to_dict())
    ref = db.collection(PLANS).document(plan_id)

    def run(transaction):
        plan = ref.get(transaction=transaction).to_dict() or {}
        if plan.get('status') != 'draft':
            raise AssistError('Rancangan ini sudah diputuskan.')
        if plan['endsAt'] <= now:
            raise AssistError('Waktu promo ini sudah lewat.')
        start, promo_id = max(plan['startsAt'], now), f"ai-{plan_id}-{secrets.token_hex(3)}"
        wanted = [item for item in plan['items'] if item['productId'] not in skip]
        writes, kept = [], []
        for item in wanted:
            product_ref = db.collection('products').document(item['productId'])
            product = product_ref.get(transaction=transaction).to_dict() or {}
            cost = (product_ref.collection('costs').document('current').get(transaction=transaction).to_dict() or {}).get('base_hpp')
            # Price, cost, stock and other promotions may have changed since the plan was made.
            if not product.get('isActive') or busy(product, now) or type(cost) is not int or cost <= 0:
                continue
            prices = promo_prices(product, cost, min(item['percent'], settings['maxPercent']), settings)
            prices = {sku: price for sku, price in prices.items() if sku in item['prices']}
            if not prices:
                continue
            if plan['kind'] == 'daily':
                left = {v['sku']: available(v) for v in product['variants'] if v.get('sku') in prices}
                quotas = {sku: min(left[sku], settings['flashQuota']) for sku in prices}
                change = {'flashSale': {'id': promo_id, 'price': min(prices.values()), 'quota': sum(quotas.values()), 'sold': 0, 'startsAt': start,
                                        'endsAt': plan['endsAt'], 'variantPrices': prices, 'variantQuotas': quotas, 'variantSold': {}}}
            else:
                change = {'promo': {'id': promo_id, 'name': plan['name'], 'startsAt': start, 'endsAt': plan['endsAt'], 'prices': prices}}
            writes.append((product_ref, {**change, 'updatedAt': firestore.SERVER_TIMESTAMP}))
            kept.append({**item, 'prices': prices, 'soldBefore': product.get('soldCount') or 0})
        if not writes:
            raise AssistError('Tidak ada produk yang masih bisa dipromosikan. Buat rancangan baru.')
        for product_ref, change in writes:
            transaction.update(product_ref, change)
        transaction.update(ref, {'status': 'live', 'startsAt': start, 'items': kept, 'promoId': promo_id, 'decidedBy': by,
                                 'decidedAt': firestore.SERVER_TIMESTAMP})
        return len(kept)

    from shared.transactions import transact
    return transact(run)


def dismiss_plan(db, plan_id, by):
    ref = db.collection(PLANS).document(plan_id)

    def run(transaction):
        if (ref.get(transaction=transaction).to_dict() or {}).get('status') != 'draft':
            raise AssistError('Rancangan ini sudah diputuskan.')
        transaction.update(ref, {'status': 'dismissed', 'decidedBy': by, 'decidedAt': firestore.SERVER_TIMESTAMP})

    from shared.transactions import transact
    transact(run)


def plan_now(db, kind, now=None, generate=vertex.generate):
    """The owner asks for the next round early, or for another draft of it."""
    now = now or datetime.datetime.now(datetime.timezone.utc)
    settings = clean_settings(db.collection('zarqa_settings').document('ai_promo').get().to_dict())
    found = next_round(kind, now, settings)
    ref = db.collection(PLANS).document(found[0])
    plan = build_plan(db, kind, found, settings, now, generate)

    def run(transaction):
        if (ref.get(transaction=transaction).to_dict() or {}).get('status') == 'live':
            raise AssistError('Promo untuk putaran berikutnya sudah dijadwalkan.')
        transaction.set(ref, plan)

    from shared.transactions import transact
    transact(run)
    return found[0]


def measure_finished(db, now):
    """Writes what each product sold while its promotion ran; the next plan reads it."""
    done = 0
    for snapshot in db.collection(PLANS).where(filter=FieldFilter('endsAt', '>=', now - 7 * DAY)).where(filter=FieldFilter('endsAt', '<=', now)).get():
        plan = snapshot.to_dict() or {}
        if plan.get('status') != 'live' or plan.get('measured'):
            continue
        items = []
        for item in plan['items']:
            sold = (db.collection('products').document(item['productId']).get().to_dict() or {}).get('soldCount') or 0
            items.append({**item, 'units': max(0, sold - item.get('soldBefore', 0))})
        snapshot.reference.update({'items': items, 'measured': True})
        done += 1
    return done


def run_promo_rounds(db, now=None, generate=vertex.generate):
    """Hourly: measure what ended, then plan what starts tomorrow."""
    now = now or datetime.datetime.now(datetime.timezone.utc)
    results = {'measured': measure_finished(db, now)}
    settings = clean_settings(db.collection('zarqa_settings').document('ai_promo').get().to_dict())
    local = now.astimezone(WIB)
    if local.hour < PLAN_HOUR:
        return results
    for kind in KINDS:
        found = round_on(kind, local.date() + DAY, settings) if settings[kind] else None
        if not found or db.collection(PLANS).document(found[0]).get().exists:
            continue
        plan_id = found[0]
        try:
            plan = build_plan(db, kind, found, settings, now, generate)
            db.collection(PLANS).document(plan_id).create(plan)
            if settings['auto']:
                apply_plan(db, plan_id, now, 'auto')
        except AlreadyExists:
            continue
        except AssistError as exc:
            # Kept, so the owner sees why and the round is not tried every hour.
            db.collection(PLANS).document(plan_id).set({
                'kind': kind, 'occasion': found[1], 'name': found[1], 'reason': str(exc), 'source': 'rule', 'status': 'skipped',
                'startsAt': found[2], 'endsAt': found[3], 'items': [], 'createdAt': firestore.SERVER_TIMESTAMP})
            results[kind] = 'skipped'
            continue
        except Exception:
            logging.exception('Promotion round %s failed and will be tried again', plan_id)
            results[kind] = 'error'
            continue
        results[kind] = 'live' if settings['auto'] else 'draft'
        title = 'Promo otomatis sudah dijadwalkan' if settings['auto'] else 'Rancangan promo menunggu persetujuan'
        from services.staff_notifications import write_staff_notices
        write_staff_notices(db, [(f'promo-{plan_id}', {'kind': 'promo', 'title': title, 'link': '/seller/promo-ai',
            'body': f"{found[1]}: {plan['name']}, {len(plan['items'])} produk, mulai {found[2]:%d/%m %H.%M} WIB."})])
    return results
