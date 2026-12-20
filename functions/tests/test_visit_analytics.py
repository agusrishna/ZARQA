import pytest

from services.visit_analytics import AnalyticsError, channel, parse_events, plan_counts

SESSION = 'abcdefghijklmnop1234'


def test_channels_from_referrer_and_utm():
    assert channel('', '') == 'direct'
    assert channel('zarqa.id', '', own_host='zarqa.id') == 'direct'
    assert channel('www.google.com', '') == 'search'
    assert channel('l.instagram.com', '') == 'social'
    assert channel('shopee.co.id', '') == 'marketplace'
    assert channel('blog.contoh.com', '') == 'other'
    assert channel('www.google.com', 'tiktok') == 'social'
    assert channel('', 'newsletter-desember') == 'campaign'


def test_parse_rejects_bad_input():
    assert parse_events({'session': SESSION, 'events': [{'type': 'visit'}]})[1] == [('visit', None)]
    for bad in ({'session': 'short', 'events': [{'type': 'visit'}]},
                {'session': SESSION, 'events': []},
                {'session': SESSION, 'events': [{'type': 'purchase'}]},
                {'session': SESSION, 'events': [{'type': 'product_view', 'productId': 'a/b'}]},
                {'session': SESSION, 'events': [{'type': 'visit'}] * 21}):
        with pytest.raises(AnalyticsError):
            parse_events(bad)


def test_each_step_and_product_counts_once_per_session():
    daily, products, seen = plan_counts({}, [('product_view', 'P1'), ('product_view', 'P1'), ('add_to_cart', 'P1')], 'search')
    assert daily == {'sessions': 1, 'sources.search': 1, 'product_views': 1, 'cart_adds': 1}
    assert products == {'P1': {'views': 1, 'cart_adds': 1}}
    daily, products, seen = plan_counts(seen, [('product_view', 'P1'), ('product_view', 'P2'), ('begin_checkout', None)], 'search')
    assert daily == {'checkouts': 1}
    assert products == {'P2': {'views': 1}}
    assert seen['steps'] == ['visit', 'product_view', 'add_to_cart', 'begin_checkout']
    assert plan_counts(seen, [('visit', None)], 'search')[:2] == ({}, {})


def test_products_per_session_are_capped():
    seen = {'steps': ['visit', 'product_view'], 'products': {'view': [f'P{i}' for i in range(40)], 'cart': []}}
    assert plan_counts(seen, [('product_view', 'NEW')], 'direct')[1] == {}
