from services.preorder import order_preorder, preorder_days


def test_days_must_be_a_sane_integer():
    assert preorder_days({'preorderDays': 3}) == 3
    assert preorder_days({'preorderDays': 30}) == 30
    for value in (0, 2, 31, '7', 7.0, True, None):
        assert preorder_days({'preorderDays': value}) is None
    assert preorder_days(None) is None


def test_order_takes_the_longest_period():
    assert order_preorder([{'sku': 'a'}]) == {}
    assert order_preorder([{'sku': 'a'}, {'preorder_days': 7}, {'preorder_days': 14}]) == {'preorder': True, 'preorder_days': 14}
