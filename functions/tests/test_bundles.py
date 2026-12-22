from services.bundles import bundle_savings, valid_bundle


def b(bid, ids, saving):
    return {'id': bid, 'title': bid, 'productIds': ids, 'discountPerSet': saving}


def q(**units):
    return [{'productId': pid, 'sku': 'S', 'quantity': n, 'price': 50000} for pid, n in units.items()]


def line(pid, sku, n, price):
    return {'productId': pid, 'sku': sku, 'quantity': n, 'price': price}


def test_complete_sets_save_per_set():
    assert bundle_savings([b('x', ['A', 'B'], 10000)], q(A=3, B=2)) == (20000, [{'id': 'x', 'title': 'x', 'sets': 2, 'saving': 20000}])
    assert bundle_savings([b('x', ['A', 'B'], 10000)], q(A=3)) == (0, [])


def test_units_count_once_largest_saving_first():
    bundles = [b('small', ['A', 'B'], 5000), b('big', ['A', 'C'], 15000)]
    total, applied = bundle_savings(bundles, q(A=1, B=1, C=1))
    assert total == 15000 and [a['id'] for a in applied] == ['big']
    # Ties go by id so both sides pick the same bundle.
    total, applied = bundle_savings([b('z', ['A', 'B'], 5000), b('a', ['A', 'C'], 5000)], q(A=1, B=1, C=1))
    assert [a['id'] for a in applied] == ['a']


def test_only_active_well_formed_bundles_count():
    ok = {'isActive': True, 'productIds': ['A', 'B'], 'discountPerSet': 1000, 'title': 'Paket'}
    assert valid_bundle('x', ok)['discountPerSet'] == 1000
    assert valid_bundle('x', {**ok, 'isActive': False}) is None
    assert valid_bundle('x', {**ok, 'productIds': ['A']}) is None
    assert valid_bundle('x', {**ok, 'productIds': ['A', 'A']}) is None
    assert valid_bundle('x', {**ok, 'discountPerSet': 0}) is None
    assert valid_bundle('x', {**ok, 'productIds': ['A', 'B', 'C', 'D', 'E']}) is None


def test_flash_sale_units_are_left_out_of_bundles():
    from services.bundles import bundle_lines
    lines = [{'productId': 'a', 'sku': 'S', 'quantity': 2, 'price_at_purchase': 1, 'flash_sale_id': 'fs'},
             {'productId': 'a', 'sku': 'M', 'quantity': 1, 'price_at_purchase': 5}]
    assert bundle_lines(lines) == [line('a', 'M', 1, 5)]


def test_a_set_may_count_only_some_variants():
    deal = {**b('x', ['A', 'B'], 10000), 'skus': {'A': ['M']}}
    assert bundle_savings([deal], [line('A', 'S', 2, 1), line('B', 'K', 2, 1)])[0] == 0
    assert bundle_savings([deal], [line('A', 'S', 2, 1), line('A', 'M', 1, 1), line('B', 'K', 2, 1)])[0] == 10000


ADDON = {'isActive': True, 'kind': 'addon', 'title': 'Kombo', 'productIds': ['A', 'B', 'C'], 'maxAddons': 2,
         'addonPrices': {'B': {'K': 30000}, 'C': {'R': 10000}}}


def test_each_main_unit_unlocks_add_ons_largest_saving_first():
    deal = valid_bundle('k', ADDON)
    # Room for two: both C units save 15000, B saves only 5000 and waits.
    lines = [line('A', 'S', 1, 100000), line('B', 'K', 1, 35000), line('C', 'R', 2, 25000)]
    assert bundle_savings([deal], lines) == (30000, [{'id': 'k', 'title': 'Kombo', 'sets': 2, 'saving': 30000}])
    assert bundle_savings([deal], lines[1:]) == (0, [])
    assert bundle_savings([deal], [line('A', 'S', 1, 100000), line('B', 'X', 1, 35000)])[0] == 0
    assert bundle_savings([deal], [line('A', 'S', 1, 100000), line('B', 'K', 1, 30000)])[0] == 0


def test_sets_run_before_add_ons_and_units_count_once():
    deals = [valid_bundle('k', ADDON), b('x', ['A', 'B'], 1000)]
    total, applied = bundle_savings(deals, [line('A', 'S', 1, 100000), line('B', 'K', 1, 35000), line('C', 'R', 1, 25000)])
    assert total == 1000 and [a['id'] for a in applied] == ['x']


def test_malformed_add_on_deals_are_ignored():
    for bad in ({'maxAddons': 0}, {'maxAddons': 21}, {'addonPrices': {}}, {'addonPrices': {'A': {'S': 1}}}, {'productIds': ['A']}):
        assert valid_bundle('k', {**ADDON, **bad}) is None


def test_voucher_is_refused_only_when_it_takes_goods_below_cost():
    from services.bundles import below_cost_with_voucher
    assert below_cost_with_voucher(100000, 0, 20000, 90000) is True
    assert below_cost_with_voucher(100000, 0, 10000, 90000) is False
    assert below_cost_with_voucher(100000, 20000, 0, 90000) is False  # no voucher: bundles are staff decisions
    assert below_cost_with_voucher(100000, 0, 50000, 0) is False  # no recorded cost
