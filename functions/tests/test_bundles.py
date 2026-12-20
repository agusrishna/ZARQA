from services.bundles import bundle_savings, valid_bundle


def b(bid, ids, saving):
    return {'id': bid, 'title': bid, 'productIds': ids, 'discountPerSet': saving}


def test_complete_sets_save_per_set():
    assert bundle_savings([b('x', ['A', 'B'], 10000)], {'A': 3, 'B': 2}) == (20000, [{'id': 'x', 'title': 'x', 'sets': 2, 'saving': 20000}])
    assert bundle_savings([b('x', ['A', 'B'], 10000)], {'A': 3}) == (0, [])


def test_units_count_once_largest_saving_first():
    bundles = [b('small', ['A', 'B'], 5000), b('big', ['A', 'C'], 15000)]
    total, applied = bundle_savings(bundles, {'A': 1, 'B': 1, 'C': 1})
    assert total == 15000 and [a['id'] for a in applied] == ['big']
    # Ties go by id so both sides pick the same bundle.
    total, applied = bundle_savings([b('z', ['A', 'B'], 5000), b('a', ['A', 'C'], 5000)], {'A': 1, 'B': 1, 'C': 1})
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
    from services.bundles import bundle_quantities
    lines = [{'productId': 'a', 'quantity': 2, 'flash_sale_id': 'fs'}, {'productId': 'a', 'quantity': 1},
             {'productId': 'b', 'quantity': 1}]
    assert bundle_quantities(lines) == {'a': 1, 'b': 1}


def test_voucher_is_refused_only_when_it_takes_goods_below_cost():
    from services.bundles import below_cost_with_voucher
    assert below_cost_with_voucher(100000, 0, 20000, 90000) is True
    assert below_cost_with_voucher(100000, 0, 10000, 90000) is False
    assert below_cost_with_voucher(100000, 20000, 0, 90000) is False  # no voucher: bundles are staff decisions
    assert below_cost_with_voucher(100000, 0, 50000, 0) is False  # no recorded cost
