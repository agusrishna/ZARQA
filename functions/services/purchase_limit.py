"""Owner cap on units of one product per order. Pure helpers, no Firestore access."""

MAX_PER_ORDER_LIMIT = 99


class PurchaseLimitError(ValueError):
    pass


def purchase_limit(product):
    """The cap, or None when unset or invalid."""
    value = product.get('maxPerOrder')
    return value if type(value) is int and 1 <= value <= MAX_PER_ORDER_LIMIT else None


def check_purchase_limits(items, products):
    """Raises PurchaseLimitError when the units of a product, all variants together, pass its cap."""
    totals = {}
    for item in items:
        totals[item['productId']] = totals.get(item['productId'], 0) + item['quantity']
    for pid, units in totals.items():
        product = products.get(pid) or {}
        cap = purchase_limit(product)
        if cap is not None and units > cap:
            name = str(product.get('name') or 'produk ini')[:60]
            raise PurchaseLimitError(f'Maksimal {cap} barang per pesanan untuk {name}. Kurangi jumlahnya.')
