import datetime
import json
import os
import uuid

import pytest

from services.ai_assist import AssistError
from services.chat_auto import WIB
from services.promo_planner import (DEFAULTS, PLANS, _by_rule, allowed_percent, apply_plan, choose, clean_settings, dismiss_plan, next_round,
                                    plan_now, promo_prices, round_on, run_promo_rounds)

emulator = pytest.mark.skipif(os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080'
                              or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa', reason='requires demo-zarqa Firestore emulator')
S = clean_settings({})


def wib(*parts):
    return datetime.datetime(*parts, tzinfo=WIB)


def product(price=100000, stock=10, **extra):
    return {'name': 'Gamis', 'price': price, 'isActive': True, 'soldCount': 2, 'images': [], 'variants': [
        {'sku': 'M', 'stock': stock, 'reserved': 0}, {'sku': 'XL', 'price': 130000, 'stock': stock, 'reserved': 0}, {'sku': 'S', 'stock': 0, 'reserved': 0}], **extra}


def test_settings_are_off_and_bounded_by_default():
    assert clean_settings(None) == DEFAULTS
    assert clean_settings({'daily': 1, 'maxPercent': 95, 'minMargin': True, 'maxProducts': 3}) == {**DEFAULTS, 'maxProducts': 3}


def test_rounds_follow_the_calendar():
    assert round_on('daily', datetime.date(2026, 12, 24), S)[2:] == (wib(2026, 12, 24, 18), wib(2026, 12, 25))
    assert round_on('weekly', datetime.date(2026, 12, 28), S)[2:] == (wib(2026, 12, 28), wib(2027, 1, 4))
    assert round_on('weekly', datetime.date(2026, 12, 29), S) is None
    assert round_on('monthly', datetime.date(2027, 1, 1), S)[1:] == ('Tanggal kembar 1.1', wib(2027, 1, 1), wib(2027, 1, 2))
    assert round_on('monthly', datetime.date(2026, 12, 25), S)[1:] == ('Gajian', wib(2026, 12, 25), wib(2026, 12, 28))
    assert next_round('monthly', wib(2026, 12, 25, 9), S)[0] == 'monthly-2027-01-01'
    # Late evening in UTC is already the next day in Jakarta.
    assert next_round('daily', datetime.datetime(2026, 12, 23, 18, tzinfo=datetime.timezone.utc), S)[0] == 'daily-2026-12-25'


@pytest.mark.parametrize('cost', [1000, 50000, 69000, 80000, 86000, 95000, 120000])
@pytest.mark.parametrize('percent', [5, 12, 20, 50])
def test_no_price_ever_passes_the_owner_limits(cost, percent):
    for sku, price in promo_prices(product(), cost, percent, S).items():
        regular = 130000 if sku == 'XL' else 100000
        assert price * 100 >= cost * 115 and price * 100 >= regular * (100 - percent) and price * 100 <= regular * 95 and price % 500 == 0


def test_only_variants_with_room_and_stock_join():
    assert promo_prices(product(), 50000, 20, S) == {'M': 80000, 'XL': 104000}
    assert promo_prices(product(), 90000, 20, S) == {'XL': 104000}
    assert allowed_percent(product(), 50000, S) == 20 and allowed_percent(product(), 125000, S) == 0


def option(name, stock, sold, percent=20):
    return {'id': name, 'product': product(name=name), 'stock': stock, 'sold': sold, 'cost': 50000, 'percent': percent}


def test_ai_choices_are_checked_and_a_bad_answer_falls_back():
    options = [option('A', 10, 0, 12), option('B', 5, 9)]
    prompts = []

    def model(*_, **__):
        return json.dumps({'name': ' Gajian  Hemat ', 'reason': 'r', 'items': [
            {'no': 1, 'percent': 90, 'why': 'stok'}, {'no': 1, 'percent': 5, 'why': 'dobel'}, {'no': 7, 'percent': 5, 'why': 'tidak ada'}, {'no': 2, 'percent': 1, 'why': 'laku'}]})
    got = choose('Gajian', S, options, [], model)
    assert (got['name'], got['source'], [(o['id'], p) for o, p, _ in got['items']]) == ('Gajian Hemat', 'ai', [('A', 12), ('B', 5)])
    for bad in ('bukan json', '{}', '[]', '{"name":"x","reason":"y","items":[]}', '{"name":"x","reason":"y","items":[1]}'):
        assert choose('Gajian', S, options, [], lambda *_, bad=bad, **__: bad) == _by_rule('Gajian', options, S)
    choose('Gajian', S, options, ['lama'], lambda rules, prompt, **_: prompts.append(prompt) or '{}')
    assert '1. A' in prompts[0] and 'batas diskon 12%' in prompts[0] and 'lama' in prompts[0] and '50000' not in prompts[0] and '50.000' not in prompts[0]


@pytest.fixture
def shop():
    from shared.firestore_client import db
    mark = uuid.uuid4().hex[:6]
    hidden = [d.reference for d in db.collection('products').where('isActive', '==', True).get()]
    for ref in hidden:
        ref.update({'isActive': False})
    ids = {name: f'pp-{mark}-{name}' for name in ('a', 'b', 'nocost', 'thin')}
    for name, pid in ids.items():
        db.document(f'products/{pid}').set(product(name=name))
        if name != 'nocost':
            db.document(f'products/{pid}/costs/current').set({'base_hpp': 125000 if name == 'thin' else 50000})
    clear = [d.reference for d in db.collection(PLANS).get()]
    for ref in clear:
        ref.delete()
    yield db, ids
    for pid in ids.values():
        db.recursive_delete(db.document(f'products/{pid}'))
    for ref in hidden:
        ref.update({'isActive': True})
    for doc in db.collection(PLANS).get():
        db.document(f'zarqa_staff_notices/promo-{doc.id}').delete()
        doc.reference.delete()
    db.document('zarqa_settings/ai_promo').delete()


def model(*_, **__):
    return json.dumps({'name': 'Malam Hemat', 'reason': 'r', 'items': [{'no': 1, 'percent': 20, 'why': 'w'}, {'no': 2, 'percent': 10, 'why': 'w'}]})


@emulator
def test_a_round_from_draft_to_result(shop):
    db, ids = shop
    settings = db.document('zarqa_settings/ai_promo')
    now = wib(2026, 12, 23, 15)
    assert run_promo_rounds(db, now, model) == {'measured': 0}
    settings.set({'daily': True})
    assert run_promo_rounds(db, wib(2026, 12, 23, 14), model) == {'measured': 0}
    assert run_promo_rounds(db, now, model)['daily'] == 'draft'
    assert 'daily' not in run_promo_rounds(db, now, model)
    plan_id = 'daily-2026-12-24'
    ref = db.document(f'{PLANS}/{plan_id}')
    plan = ref.get().to_dict()
    # No cost, or no room above it: never offered.
    assert {i['productId'] for i in plan['items']} == {ids['a'], ids['b']}
    assert db.document(f'zarqa_staff_notices/promo-{plan_id}').get().to_dict()['link'] == '/seller/promo-ai'
    assert 'flashSale' not in db.document(f"products/{ids['a']}").get().to_dict()

    # The cost of one went up after the draft, so only the other starts.
    db.document(f"products/{ids['b']}/costs/current").set({'base_hpp': 128000})
    assert apply_plan(db, plan_id, now, 'owner') == 1
    flash = db.document(f"products/{ids['a']}").get().to_dict()['flashSale']
    assert flash['startsAt'] == wib(2026, 12, 24, 18) and flash['variantQuotas'] == {'M': 5, 'XL': 5} and flash['quota'] == 10
    assert min(flash['variantPrices'].values()) == flash['price'] and len(flash['id']) <= 40
    from services.flash_sale import flash_price
    saved = db.document(f"products/{ids['a']}").get().to_dict()
    assert flash_price(saved, 1, 0, wib(2026, 12, 24, 19), saved['variants'][0]) == (flash['variantPrices']['M'], flash['id'])
    with pytest.raises(AssistError, match='sudah diputuskan'):
        apply_plan(db, plan_id, now, 'owner')
    with pytest.raises(AssistError, match='sudah dijadwalkan'):
        db.document(f"products/{ids['b']}/costs/current").set({'base_hpp': 50000})
        plan_now(db, 'daily', now, model)

    db.document(f"products/{ids['a']}").update({'soldCount': 6})
    settings.set({'daily': False})
    assert run_promo_rounds(db, wib(2026, 12, 25, 1), model) == {'measured': 1}
    assert run_promo_rounds(db, wib(2026, 12, 25, 2), model) == {'measured': 0}
    assert ref.get().to_dict()['items'][0]['units'] == 4


@emulator
def test_automatic_weekly_discount_and_a_round_without_products(shop):
    db, ids = shop
    db.document('zarqa_settings/ai_promo').set({'weekly': True, 'auto': True})
    sunday = wib(2026, 12, 27, 16)
    assert run_promo_rounds(db, sunday, model)['weekly'] == 'live'
    promo = db.document(f"products/{ids['a']}").get().to_dict()['promo']
    assert (promo['name'], promo['startsAt'], promo['endsAt']) == ('Malam Hemat', wib(2026, 12, 28), wib(2027, 1, 4))
    # Every product is taken now, so the next round says why it did not run.
    db.document('zarqa_settings/ai_promo').set({'monthly': True, 'auto': True})
    assert run_promo_rounds(db, wib(2026, 12, 31, 16), model)['monthly'] == 'skipped'
    assert 'Belum ada produk' in db.document(f'{PLANS}/monthly-2027-01-01').get().to_dict()['reason']


@emulator
def test_owner_can_leave_products_out_or_refuse(shop):
    db, ids = shop
    now = wib(2026, 12, 23, 9)
    plan_id = plan_now(db, 'weekly', now, model)
    assert plan_id == 'weekly-2026-12-28'
    assert apply_plan(db, plan_id, now, 'owner', [ids['a']]) == 1
    assert 'promo' not in db.document(f"products/{ids['a']}").get().to_dict()
    other = plan_now(db, 'daily', now, model)
    dismiss_plan(db, other, 'owner')
    with pytest.raises(AssistError):
        apply_plan(db, other, now, 'owner')
    again = plan_now(db, 'daily', now, model)
    with pytest.raises(AssistError, match='sudah lewat'):
        apply_plan(db, again, wib(2026, 12, 26), 'owner')
