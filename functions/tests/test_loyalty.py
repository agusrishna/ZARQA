from services.loyalty import clean_settings, earned_points, goods_paid, redeem_limit

ON = clean_settings({'enabled': True})


def test_settings_defaults_and_limits():
    assert clean_settings(None) == {'enabled': False, 'earnPer': 1000, 'pointValue': 1, 'maxRedeemPercent': 50, 'expiryMonths': 12}
    assert clean_settings({'enabled': True, 'earnPer': 5, 'pointValue': 100, 'maxRedeemPercent': 101})['earnPer'] == 1000
    assert clean_settings({'pointValue': 100})['pointValue'] == 100


def test_redeem_limit_caps_by_balance_and_percent():
    assert redeem_limit(10_000, 200_000, ON) == 10_000
    assert redeem_limit(500_000, 200_000, ON) == 100_000
    assert redeem_limit(500_000, 200_000, {**ON, 'pointValue': 10}) == 10_000
    assert redeem_limit(10_000, 200_000, clean_settings(None)) == 0


def test_earning_excludes_shipping_and_is_off_by_default():
    order = {'financials': {'subtotal': 200_000, 'shipping_fee': 15_000, 'discount': 20_000, 'total': 195_000}}
    assert goods_paid(order) == 180_000
    assert earned_points(180_000, ON) == 180
    assert earned_points(180_000, clean_settings(None)) == 0


def test_points_are_refused_only_below_recorded_cost():
    from services.loyalty import points_below_cost
    assert points_below_cost(100000, 20000, 90000) is True
    assert points_below_cost(100000, 10000, 90000) is False
    assert points_below_cost(100000, 0, 150000) is False
    assert points_below_cost(100000, 50000, 0) is False
