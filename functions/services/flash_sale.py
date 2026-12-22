"""Scheduled flash sale prices on a product.

products/{id}.flashSale = {id, price, startsAt, endsAt, quota, sold}. The
price applies while now is inside [startsAt, endsAt), it is below the
regular price, and the order still fits in the quota. Checkout claims quota
with the stock reservation; a released reservation gives it back.

A sale may instead be set per variant, with variantPrices {sku: price},
variantQuotas {sku: units} and variantSold {sku: units}. Only the listed SKUs
take part, each against its own regular price and its own quota; price, quota
and sold are then the lowest price and the totals.

products/{id}.promo = {id, name, startsAt, endsAt, prices {sku: price}} is a
scheduled shop discount per variant without a quota. A live flash price wins.
"""
import datetime

FIELDS = {'id', 'price', 'startsAt', 'endsAt', 'quota', 'sold'}


def _aware(value):
    if isinstance(value, datetime.datetime):
        return value if value.tzinfo else value.replace(tzinfo=datetime.timezone.utc)
    return None


def valid_flash(product):
    flash = product.get('flashSale')
    if not isinstance(flash, dict) or not FIELDS <= set(flash):
        return None
    price, regular = flash.get('price'), product.get('price')
    quota, sold = flash.get('quota'), flash.get('sold')
    starts, ends = _aware(flash.get('startsAt')), _aware(flash.get('endsAt'))
    # Per variant, each price is checked against that variant's own price.
    if not (type(price) is int and type(regular) is int and price > 0
            and (price < regular or isinstance(flash.get('variantPrices'), dict))):
        return None
    if not (type(quota) is int and type(sold) is int and quota > 0 and sold >= 0):
        return None
    if not (isinstance(flash.get('id'), str) and starts and ends and starts < ends):
        return None
    return {**flash, 'startsAt': starts, 'endsAt': ends}


def unit_price(product, variant=None):
    """A variant's own price, or the product price when it has none.

    products/{id}.price is the lowest price of the product; a variant may set a
    higher `price` of its own (for example larger sizes).
    """
    own = (variant or {}).get('price')
    if type(own) is int and own > 0:
        return own
    return product.get('price')


def _count(value):
    return value if type(value) is int and value >= 0 else 0


def flash_price(product, quantity, claimed, now, variant=None):
    """(unit price, flash id or None) for `quantity` more units after `claimed` in this checkout.

    `claimed` counts the product's units in earlier lines. A per-variant sale
    has one quota per SKU, and a checkout holds each SKU once.
    """
    regular = unit_price(product, variant)
    flash = valid_flash(product)
    if not flash or not flash['startsAt'] <= now < flash['endsAt']:
        return regular, None
    prices = flash.get('variantPrices')
    if isinstance(prices, dict):
        sku = (variant or {}).get('sku')
        price = prices.get(sku)
        quota, sold = _count((flash.get('variantQuotas') or {}).get(sku)), _count((flash.get('variantSold') or {}).get(sku))
        if type(price) is int and 0 < price < regular and sold + quantity <= quota:
            return price, flash['id']
    elif flash['sold'] + claimed + quantity <= flash['quota']:
        return flash['price'], flash['id']
    return regular, None


def promo_price(product, now, variant=None):
    """(unit price, promo id) of a live shop discount on this variant, or None."""
    promo = product.get('promo')
    if not isinstance(promo, dict) or not isinstance(promo.get('id'), str) or not isinstance(promo.get('prices'), dict):
        return None
    starts, ends = _aware(promo.get('startsAt')), _aware(promo.get('endsAt'))
    price = promo['prices'].get((variant or {}).get('sku'))
    if not (starts and ends and starts <= now < ends) or type(price) is not int or not 0 < price < unit_price(product, variant):
        return None
    return price, promo['id']


def claim_patch(product, claims):
    """Product fields that count `claims` {sku: units} as sold in the live sale."""
    flash = product['flashSale']
    patch = {'flashSale.sold': _count(flash.get('sold')) + sum(claims.values())}
    if isinstance(flash.get('variantPrices'), dict):
        sold = flash.get('variantSold') or {}
        patch['flashSale.variantSold'] = {**sold, **{sku: _count(sold.get(sku)) + units for sku, units in claims.items()}}
    return patch


def release_patch(product, items):
    """Product fields that give these order items' quota back, {} if unchanged."""
    flash = product.get('flashSale')
    if not isinstance(flash, dict) or type(flash.get('sold')) is not int:
        return {}
    back = {}
    for item in items:
        if item.get('flash_sale_id') == flash.get('id'):
            back[item.get('sku')] = back.get(item.get('sku'), 0) + item.get('quantity', 0)
    if not sum(back.values()):
        return {}
    patch = {'flashSale.sold': max(0, flash['sold'] - sum(back.values()))}
    if isinstance(flash.get('variantPrices'), dict):
        sold = flash.get('variantSold') or {}
        patch['flashSale.variantSold'] = {**sold, **{sku: max(0, _count(sold.get(sku)) - units) for sku, units in back.items()}}
    return patch
