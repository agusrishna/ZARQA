"""Pre-order products: made after payment, shipped within the days the shop set.

Pure helpers, no Firestore access. An order ships as one parcel, so its period
is the longest of its items. Mirrors lib/product/preorder.ts.
"""

MIN_DAYS = 3
MAX_DAYS = 30


def preorder_days(product):
    """Days to ship, or None when the product is ready to ship or the value is invalid."""
    value = (product or {}).get('preorderDays')
    return value if type(value) is int and MIN_DAYS <= value <= MAX_DAYS else None


def order_preorder(order_items):
    """Order fields for a cart with a pre-order item; empty when everything is ready."""
    days = [item['preorder_days'] for item in order_items if item.get('preorder_days')]
    return {'preorder': True, 'preorder_days': max(days)} if days else {}
