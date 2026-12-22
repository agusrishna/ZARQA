from services.voucher_scope import in_scope, scoped_base

ITEMS = [{'productId': 'A', 'sku': 'M', 'quantity': 1, 'price_at_purchase': 100000},
         {'productId': 'A', 'sku': 'S', 'quantity': 1, 'price_at_purchase': 90000},
         {'productId': 'B', 'sku': 'K', 'quantity': 2, 'price_at_purchase': 50000}]


def test_without_scope_the_whole_cart_counts():
    assert scoped_base({}, ITEMS, 20000) == 270000


def test_scope_counts_products_or_only_their_variants():
    assert scoped_base({'scope': [{'productId': 'A'}]}, ITEMS, 0) == 190000
    assert scoped_base({'scope': [{'productId': 'A', 'skus': ['M']}]}, ITEMS, 0) == 100000
    assert scoped_base({'scope': [{'productId': 'A', 'skus': ['M']}, {'productId': 'B'}]}, ITEMS, 0) == 200000
    assert scoped_base({'scope': [{'productId': 'Z'}]}, ITEMS, 0) == 0


def test_bundle_savings_are_shared_and_rounded_against_the_voucher():
    # 20000 * 100000 / 290000 = 6896.55, rounded up.
    assert scoped_base({'scope': [{'productId': 'A', 'skus': ['M']}]}, ITEMS, 20000) == 100000 - 6897


def test_a_broken_scope_counts_nothing():
    for scope in ([], 'A', [None], [{'productId': 'A', 'skus': 'M'}]):
        assert not in_scope({'scope': scope}, ITEMS[0])
