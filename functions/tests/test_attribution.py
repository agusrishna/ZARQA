from services.attribution import attribution_increments, channel, clean_attribution, key

NOW = 1_900_000_000_000


def test_channels():
    assert channel('', '') == 'direct'
    assert channel('www.google.co.id', '') == 'search'
    assert channel('lm.facebook.com', '') == 'social'
    assert channel('', 'instagram', 'story') == 'social'
    assert channel('', 'newsletter', 'social') == 'social'
    assert channel('', 'newsletter', 'email') == 'campaign'
    assert channel('shopee.co.id', '') == 'marketplace'
    assert channel('blog.contoh.id', '') == 'other'


def test_clean_keeps_safe_fields_and_drops_direct_or_stale():
    touch = {'utmSource': 'IG', 'utmMedium': 'Story', 'utmCampaign': 'Lebaran 2027!', 'referrer': 'l.instagram.com', 'at': NOW - 1000}
    assert clean_attribution(touch, NOW) == {'channel': 'social', 'touchedAt': NOW - 1000, 'source': 'ig', 'medium': 'story',
                                             'campaign': 'lebaran-2027', 'referrer': 'l.instagram.com'}
    assert clean_attribution({'at': NOW}, NOW) is None
    assert clean_attribution({**touch, 'at': NOW - 31 * 86400 * 1000}, NOW) is None
    assert clean_attribution({**touch, 'at': 'soon'}, NOW) is None
    assert clean_attribution('x', NOW) is None
    assert key('  A.B/C  ') == 'a-b-c'


def test_increments_by_channel_campaign_and_voucher():
    inc = lambda n: ('inc', n)
    order = {'attribution': {'channel': 'social', 'campaign': 'lebaran'}, 'voucherCode': 'HEMAT10'}
    assert attribution_increments(order, 150000, inc) == {
        'orders': ('inc', 1), 'revenue': ('inc', 150000),
        'channels': {'social': {'orders': ('inc', 1), 'revenue': ('inc', 150000)}},
        'campaigns': {'lebaran': {'orders': ('inc', 1), 'revenue': ('inc', 150000)}},
        'vouchers': {'hemat10': {'orders': ('inc', 1), 'revenue': ('inc', 150000)}},
    }
    assert list(attribution_increments({}, 1, inc)['channels']) == ['direct']
    assert list(attribution_increments({'attribution': {'channel': 'evil'}}, 1, inc)['channels']) == ['direct']
