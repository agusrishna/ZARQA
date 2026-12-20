"""Bundle savings: buy one of each product in a bundle, save a fixed amount.

zarqa_bundles/{id} = {title, productIds (2-4), discountPerSet, isActive}.
Each complete set in the cart saves discountPerSet. Bundles are applied
from the largest saving down (then by id), and a cart unit counts toward one
bundle only. lib/product/bundles.ts runs the same steps for the total the
buyer sees.
"""
MAX_ACTIVE = 50
# Shown when flash sale units would have completed a bundle.
FLASH_NOT_IN_BUNDLES = 'Barang flash sale tidak dihitung untuk paket hemat.'


def valid_bundle(bundle_id, data):
    if not isinstance(data, dict) or data.get('isActive') is not True:
        return None
    ids, saving = data.get('productIds'), data.get('discountPerSet')
    if not (isinstance(ids, list) and 2 <= len(ids) <= 4 and len(set(ids)) == len(ids)
            and all(isinstance(i, str) and i for i in ids)):
        return None
    if type(saving) is not int or saving <= 0:
        return None
    return {'id': bundle_id, 'title': str(data.get('title') or ''), 'productIds': ids, 'discountPerSet': saving}


def bundle_quantities(order_items):
    """{productId: units} that may count toward bundles. Flash sale units are
    already discounted, so they do not also earn bundle savings."""
    out = {}
    for line in order_items:
        if line.get('flash_sale_id'):
            continue
        out[line['productId']] = out.get(line['productId'], 0) + line['quantity']
    return out


def below_cost_with_voucher(subtotal, bundle_discount, voucher_discount, hpp_total):
    """True when a voucher would take the goods below what they cost us.

    Flash prices and bundles are set by staff who see costs; a voucher is
    applied on top without knowing the cart, so it is the promo refused.
    Products without a recorded cost (hpp_total 0) never trigger this.
    """
    return voucher_discount > 0 and hpp_total > 0 and subtotal - bundle_discount - voucher_discount < hpp_total


def bundle_savings(bundles, quantities):
    """(total saving, [{id, title, sets, saving}]) for product quantities {productId: qty}."""
    left = dict(quantities)
    applied, total = [], 0
    for bundle in sorted(bundles, key=lambda b: (-b['discountPerSet'], b['id'])):
        sets = min(left.get(pid, 0) for pid in bundle['productIds'])
        if sets <= 0:
            continue
        for pid in bundle['productIds']:
            left[pid] -= sets
        saving = sets * bundle['discountPerSet']
        total += saving
        applied.append({'id': bundle['id'], 'title': bundle['title'], 'sets': sets, 'saving': saving})
    return total, applied


def active_bundles(db, transaction=None):
    from google.cloud.firestore_v1.base_query import FieldFilter
    query = db.collection('zarqa_bundles').where(filter=FieldFilter('isActive', '==', True)).limit(MAX_ACTIVE)
    docs = query.get(transaction=transaction) if transaction is not None else query.get()
    return [b for b in (valid_bundle(d.id, d.to_dict()) for d in docs) if b]
