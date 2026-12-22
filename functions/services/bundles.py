"""Bundle savings: buy one of each product in a bundle, save a fixed amount.

zarqa_bundles/{id} = {title, productIds (2-4), discountPerSet, isActive}.
Each complete set in the cart saves discountPerSet. Bundles are applied
from the largest saving down (then by id), and a cart unit counts toward one
bundle only. `skus` {productId: [sku]} may limit which variants count; a
product without an entry takes part with every variant.

kind 'addon' is an add-on deal instead: productIds[0] is the main product, and
each main unit unlocks up to maxAddons units of the other products at
addonPrices {productId: {sku: price}}. Add-on deals run after the bundles, by
id, and spend the largest savings first.

lib/product/bundles.ts runs the same steps for the total the buyer sees.
"""
MAX_ACTIVE = 50
MAX_ADDON_PRODUCTS = 10
MAX_ADDONS = 20
# Shown when flash sale units would have completed a bundle.
FLASH_NOT_IN_BUNDLES = 'Barang flash sale tidak dihitung untuk paket hemat.'


def _ids(data, most):
    ids = data.get('productIds')
    ok = (isinstance(ids, list) and 2 <= len(ids) <= most and all(isinstance(i, str) and i for i in ids)
          and len(set(ids)) == len(ids))
    return ids if ok else None


def valid_bundle(bundle_id, data):
    if not isinstance(data, dict) or data.get('isActive') is not True:
        return None
    base = {'id': bundle_id, 'title': str(data.get('title') or '')}
    if data.get('kind') == 'addon':
        ids, prices, most = _ids(data, 1 + MAX_ADDON_PRODUCTS), data.get('addonPrices'), data.get('maxAddons')
        if not ids or not isinstance(prices, dict) or type(most) is not int or not 1 <= most <= MAX_ADDONS:
            return None
        clean = {pid: {sku: price for sku, price in prices[pid].items() if type(price) is int and price > 0}
                 for pid in ids[1:] if isinstance(prices.get(pid), dict)}
        return {**base, 'kind': 'addon', 'productIds': ids, 'addonPrices': clean, 'maxAddons': most} if clean else None
    ids, saving, skus = _ids(data, 4), data.get('discountPerSet'), data.get('skus')
    if not ids or type(saving) is not int or saving <= 0:
        return None
    if skus is not None and not (isinstance(skus, dict) and all(isinstance(v, list) for v in skus.values())):
        return None
    return {**base, 'productIds': ids, 'discountPerSet': saving, **({'skus': skus} if skus else {})}


def bundle_lines(order_items):
    """The lines that may count toward bundles. Flash sale units are already
    discounted, so they do not also earn bundle savings."""
    return [{'productId': line['productId'], 'sku': line['sku'], 'quantity': line['quantity'], 'price': line['price_at_purchase']}
            for line in order_items if not line.get('flash_sale_id')]


def below_cost_with_voucher(subtotal, bundle_discount, voucher_discount, hpp_total):
    """True when a voucher would take the goods below what they cost us.

    Flash prices and bundles are set by staff who see costs; a voucher is
    applied on top without knowing the cart, so it is the promo refused.
    Products without a recorded cost (hpp_total 0) never trigger this.
    """
    return voucher_discount > 0 and hpp_total > 0 and subtotal - bundle_discount - voucher_discount < hpp_total


def bundle_savings(bundles, lines):
    """(total saving, [{id, title, sets, saving}]) for lines [{productId, sku, quantity, price}]."""
    left, price = {}, {}
    for line in lines:
        key = line['productId'], line['sku']
        left[key] = left.get(key, 0) + line['quantity']
        price[key] = line['price']
    keys = sorted(left)

    def pool(bundle, pid):
        only = (bundle.get('skus') or {}).get(pid)
        return [key for key in keys if key[0] == pid and (only is None or key[1] in only)]

    def take(pool_keys, units):
        for key in pool_keys:
            used = min(units, left[key])
            left[key] -= used
            units -= used

    applied, total = [], 0
    for bundle in sorted((b for b in bundles if b.get('kind') != 'addon'), key=lambda b: (-b['discountPerSet'], b['id'])):
        pools = [pool(bundle, pid) for pid in bundle['productIds']]
        sets = min(sum(left[key] for key in keys_) for keys_ in pools)
        if sets <= 0:
            continue
        for keys_ in pools:
            take(keys_, sets)
        saving = sets * bundle['discountPerSet']
        total += saving
        applied.append({'id': bundle['id'], 'title': bundle['title'], 'sets': sets, 'saving': saving})
    for bundle in sorted((b for b in bundles if b.get('kind') == 'addon'), key=lambda b: b['id']):
        mains = pool(bundle, bundle['productIds'][0])
        room = sum(left[key] for key in mains) * bundle['maxAddons']
        offers = sorted((-(price[key] - bundle['addonPrices'][key[0]][key[1]]), key) for key in keys
                        if key[1] in bundle['addonPrices'].get(key[0], {}))
        units = saving = 0
        for loss, key in offers:
            used = min(left[key], room - units)
            if loss >= 0 or used <= 0:
                continue
            left[key] -= used
            units += used
            saving -= loss * used
        if units:
            # The main units that unlocked these add-ons are spent.
            take(mains, -(-units // bundle['maxAddons']))
            total += saving
            applied.append({'id': bundle['id'], 'title': bundle['title'], 'sets': units, 'saving': saving})
    return total, applied


def active_bundles(db, transaction=None):
    from google.cloud.firestore_v1.base_query import FieldFilter
    query = db.collection('zarqa_bundles').where(filter=FieldFilter('isActive', '==', True)).limit(MAX_ACTIVE)
    docs = query.get(transaction=transaction) if transaction is not None else query.get()
    return [b for b in (valid_bundle(d.id, d.to_dict()) for d in docs) if b]
