import datetime

from services.flash_sale import claim_patch, flash_price, promo_price, release_patch, unit_price, valid_flash

NOW = datetime.datetime(2026, 12, 20, 5, tzinfo=datetime.timezone.utc)
HOUR = datetime.timedelta(hours=1)


def product(**flash):
    base = {'id': 'f1', 'price': 80000, 'startsAt': NOW - HOUR, 'endsAt': NOW + HOUR, 'quota': 3, 'sold': 0}
    return {'price': 100000, 'flashSale': {**base, **flash}}


def test_price_applies_inside_window_and_quota():
    assert flash_price(product(), 2, 0, NOW) == (80000, 'f1')
    assert flash_price(product(sold=2), 1, 0, NOW) == (80000, 'f1')
    # Earlier lines of the same checkout count against the quota.
    assert flash_price(product(sold=1), 1, 2, NOW) == (100000, None)
    assert flash_price(product(), 4, 0, NOW) == (100000, None)


def test_window_edges_and_bad_shapes_fall_back():
    assert flash_price(product(startsAt=NOW), 1, 0, NOW) == (80000, 'f1')
    assert flash_price(product(endsAt=NOW), 1, 0, NOW) == (100000, None)
    assert flash_price(product(price=100000), 1, 0, NOW) == (100000, None)
    assert flash_price(product(quota=0), 1, 0, NOW) == (100000, None)
    assert valid_flash({'price': 100000, 'flashSale': {'price': 1}}) is None
    assert flash_price({'price': 100000}, 1, 0, NOW) == (100000, None)
    naive = product(startsAt=(NOW - HOUR).replace(tzinfo=None), endsAt=(NOW + HOUR).replace(tzinfo=None))
    assert flash_price(naive, 1, 0, NOW) == (80000, 'f1')


def test_release_only_returns_this_sale():
    items = [{'quantity': 2, 'flash_sale_id': 'f1'}, {'quantity': 1, 'flash_sale_id': 'old'}, {'quantity': 4}]
    assert release_patch(product(sold=3), items) == {'flashSale.sold': 1}
    assert release_patch(product(sold=1), items) == {'flashSale.sold': 0}
    assert release_patch(product(id='new'), items) == {}
    assert release_patch({'price': 1}, items) == {}


def by_variant(**flash):
    return product(quota=5, sold=1, variantPrices={'M': 70000, 'XL': 110000}, variantQuotas={'M': 2, 'XL': 3}, variantSold={'M': 1}, **flash)


def test_only_listed_variants_join_with_their_own_price_and_quota():
    m, xl, s = {'sku': 'M'}, {'sku': 'XL', 'price': 130000}, {'sku': 'S'}
    assert flash_price(by_variant(), 1, 0, NOW, m) == (70000, 'f1')
    assert flash_price(by_variant(), 2, 0, NOW, m) == (100000, None)
    # Another variant's units do not use up this one's quota, and its own price is the reference.
    assert flash_price(by_variant(), 3, 9, NOW, xl) == (110000, 'f1')
    assert flash_price(by_variant(), 1, 0, NOW, {'sku': 'XL'}) == (100000, None)
    assert flash_price(by_variant(), 1, 0, NOW, s) == (100000, None)
    assert flash_price(by_variant(endsAt=NOW), 1, 0, NOW, m) == (100000, None)


def test_variant_quota_is_claimed_and_returned_per_sku():
    assert claim_patch(by_variant(), {'M': 1, 'XL': 2}) == {'flashSale.sold': 4, 'flashSale.variantSold': {'M': 2, 'XL': 2}}
    assert claim_patch(product(), {'M': 1, 'S': 1}) == {'flashSale.sold': 2}
    items = [{'sku': 'M', 'quantity': 1, 'flash_sale_id': 'f1'}, {'sku': 'XL', 'quantity': 1}]
    assert release_patch(by_variant(), items) == {'flashSale.sold': 0, 'flashSale.variantSold': {'M': 0}}


def test_shop_discount_applies_to_listed_variants_in_its_window():
    promo = {'id': 'pd-12345', 'startsAt': NOW - HOUR, 'endsAt': NOW + HOUR, 'prices': {'M': 90000, 'S': 100000}}
    item = {'price': 100000, 'promo': promo}
    assert promo_price(item, NOW, {'sku': 'M'}) == (90000, 'pd-12345')
    assert promo_price(item, NOW, {'sku': 'S'}) is None  # not below the normal price
    assert promo_price(item, NOW, {'sku': 'L'}) is None
    assert promo_price({**item, 'promo': {**promo, 'endsAt': NOW}}, NOW, {'sku': 'M'}) is None
    assert promo_price({'price': 100000}, NOW, {'sku': 'M'}) is None


def test_variant_price_overrides_the_product_price():
    assert unit_price({'price': 168000}, {'sku': 'M', 'price': 194000}) == 194000
    assert unit_price({'price': 168000}, {'sku': 'S'}) == 168000
    assert unit_price({'price': 168000}) == 168000
    for bad in (0, -1, 1.5, '194000', None, True):
        assert unit_price({'price': 168000}, {'price': bad}) == 168000


def test_flash_price_applies_to_every_variant_and_falls_back_to_its_price():
    variant = {'sku': 'XXL', 'price': 120000}
    assert flash_price(product(), 1, 0, NOW, variant) == (80000, 'f1')
    assert flash_price(product(endsAt=NOW), 1, 0, NOW, variant) == (120000, None)
