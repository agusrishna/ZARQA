"""Shop limits on units of one product: per order, and per buyer across orders.

Pure helpers, no Firestore access. The per-buyer cap counts the buyer's
orders that were not cancelled, so a cancelled or expired order frees its
units again.
"""

MAX_PER_ORDER_LIMIT = 99
# Orders read per product when counting what a buyer already bought.
BUYER_ORDERS_SCANNED = 200


class PurchaseLimitError(ValueError):
    pass


def purchase_limit(product):
    """The cap, or None when unset or invalid."""
    value = product.get('maxPerOrder')
    return value if type(value) is int and 1 <= value <= MAX_PER_ORDER_LIMIT else None


def minimum_units(product):
    """The least units per order; 1 when unset or invalid."""
    value = product.get('minPerOrder')
    return value if type(value) is int and 1 <= value <= MAX_PER_ORDER_LIMIT else 1


def buyer_limit(product):
    """The per-buyer cap, or None when unset or invalid."""
    value = product.get('maxPerBuyer')
    return value if type(value) is int and 1 <= value <= MAX_PER_ORDER_LIMIT else None


def units_bought(orders, product_id):
    """Units of a product in the buyer's orders that were not cancelled."""
    units = 0
    for order in orders:
        if (order or {}).get('status') == 'cancelled':
            continue
        for item in (order or {}).get('items') or []:
            if not isinstance(item, dict):
                continue
            quantity = item.get('quantity')
            if item.get('productId') == product_id and type(quantity) is int and quantity > 0:
                units += quantity
    return units


def check_buyer_limits(items, products, bought):
    """Raises PurchaseLimitError when earlier orders plus this one pass a product's per-buyer cap.

    bought maps product id to units in the buyer's earlier orders.
    """
    totals = {}
    for item in items:
        totals[item['productId']] = totals.get(item['productId'], 0) + item['quantity']
    for pid, units in totals.items():
        product = products.get(pid) or {}
        cap = buyer_limit(product)
        if cap is None:
            continue
        before = bought.get(pid, 0)
        if before + units > cap:
            name = str(product.get('name') or 'produk ini')[:60]
            if before >= cap:
                raise PurchaseLimitError(f'Anda sudah mencapai batas {cap} barang per pembeli untuk {name}.')
            raise PurchaseLimitError(
                f'Maksimal {cap} barang per pembeli untuk {name}. Anda masih bisa membeli {cap - before}.')


def check_purchase_limits(items, products):
    """Raises PurchaseLimitError when a product's units, all variants together, pass its cap or miss its minimum."""
    totals = {}
    for item in items:
        totals[item['productId']] = totals.get(item['productId'], 0) + item['quantity']
    for pid, units in totals.items():
        product = products.get(pid) or {}
        cap = purchase_limit(product)
        if cap is not None and units > cap:
            name = str(product.get('name') or 'produk ini')[:60]
            raise PurchaseLimitError(f'Maksimal {cap} barang per pesanan untuk {name}. Kurangi jumlahnya.')
        least = minimum_units(product)
        if units < least:
            name = str(product.get('name') or 'produk ini')[:60]
            raise PurchaseLimitError(f'Minimal {least} barang per pesanan untuk {name}. Tambah jumlahnya.')
