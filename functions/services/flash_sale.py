"""Scheduled flash sale prices on a product.

products/{id}.flashSale = {id, price, startsAt, endsAt, quota, sold}. The
price applies while now is inside [startsAt, endsAt), it is below the
regular price, and the order still fits in the quota. Checkout claims quota
with the stock reservation; a released reservation gives it back.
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
    if not (type(price) is int and type(regular) is int and 0 < price < regular):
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


def flash_price(product, quantity, claimed, now, variant=None):
    """(unit price, flash id or None) for `quantity` more units after `claimed` in this checkout.

    The flash price sits below the product price, which is the lowest variant
    price, so it is a discount on every variant.
    """
    flash = valid_flash(product)
    if flash and flash['startsAt'] <= now < flash['endsAt'] and flash['sold'] + claimed + quantity <= flash['quota']:
        return flash['price'], flash['id']
    return unit_price(product, variant), None


def released_sold(product, items):
    """The flashSale.sold value after giving back these order items, or None if unchanged."""
    flash = product.get('flashSale')
    if not isinstance(flash, dict) or type(flash.get('sold')) is not int:
        return None
    back = sum(item.get('quantity', 0) for item in items if item.get('flash_sale_id') == flash.get('id'))
    return max(0, flash['sold'] - back) if back else None
