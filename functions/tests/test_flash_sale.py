import datetime

from services.flash_sale import flash_price, released_sold, unit_price, valid_flash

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
    assert released_sold(product(sold=3), items) == 1
    assert released_sold(product(sold=1), items) == 0
    assert released_sold(product(id='new'), items) is None
    assert released_sold({'price': 1}, items) is None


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
