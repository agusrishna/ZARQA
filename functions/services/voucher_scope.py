"""Which goods a voucher counts.

vouchers/{code}.scope is an optional list of {productId, skus?}. Without it a
voucher counts the whole cart. With it, only the listed products count, or
only the listed SKUs of a product. The minimum spend and the discount then
both use those goods. lib/vouchers/scope.ts mirrors this for the buyer's total.
"""


def in_scope(voucher, item):
    scope = voucher.get('scope')
    if scope is None:
        return True
    if not isinstance(scope, list):
        return False
    return any(isinstance(entry, dict) and entry.get('productId') == item['productId']
               and (entry.get('skus') is None or (isinstance(entry['skus'], list) and item['sku'] in entry['skus']))
               for entry in scope)


def scoped_base(voucher, order_items, bundle_discount):
    """Goods total the voucher counts, less its share of the bundle savings."""
    total = sum(i['price_at_purchase'] * i['quantity'] for i in order_items)
    goods = sum(i['price_at_purchase'] * i['quantity'] for i in order_items if in_scope(voucher, i))
    # Rounded up, so a voucher never counts money the bundle already took off.
    return goods - (-(-bundle_discount * goods // total)) if goods else 0
