"""Pure helpers for transforming a product's `variants` array. Callers are
responsible for reading/writing within a Firestore transaction — these
functions never touch Firestore themselves, so the same logic works whether
it is staged inside checkout_payment, midtrans_webhook, or a scheduled
cleanup job.
"""


class InsufficientStockError(Exception):
    def __init__(self, sku: str):
        super().__init__(f'Insufficient stock for SKU {sku}')
        self.sku = sku


def find_variant(variants: list[dict], sku: str) -> dict | None:
    return next((v for v in variants if v['sku'] == sku), None)


def available(variant: dict) -> int:
    return variant['stock'] - variant['reserved']


def _split(variant: dict, field: str, warehouse: str | None, delta: int) -> dict:
    """The same change in an extra warehouse's share (see services/warehouses.py)."""
    if not warehouse:
        return {}
    shares = variant.get(field) or {}
    return {field: {**shares, warehouse: max(0, shares.get(warehouse, 0) + delta)}}


def with_reserved_delta(variants: list[dict], sku: str, delta: int, warehouse: str | None = None) -> list[dict]:
    """Adjusts `reserved` by delta (positive to hold stock at checkout,
    negative to release an expired/cancelled reservation)."""
    return [
        {**v, 'reserved': max(0, v['reserved'] + delta), **_split(v, 'held', warehouse, delta)}
        if v['sku'] == sku else v
        for v in variants
    ]


def with_permanent_deduction(variants: list[dict], sku: str, qty: int, warehouse: str | None = None) -> list[dict]:
    """Called on payment settlement: stock and reserved both drop by qty,
    since the reservation is now a completed sale rather than a hold."""
    return [
        {**v, 'stock': max(0, v['stock'] - qty), 'reserved': max(0, v['reserved'] - qty),
         **_split(v, 'at', warehouse, -qty), **_split(v, 'held', warehouse, -qty)}
        if v['sku'] == sku else v
        for v in variants
    ]


def with_restock(variants: list[dict], sku: str, qty: int, warehouse: str | None = None) -> list[dict]:
    """Add sellable units to the original SKU and preserve reservations."""
    matches = [variant for variant in variants if variant.get('sku') == sku]
    if len(matches) != 1 or type(qty) is not int or qty <= 0:
        raise ValueError('Invalid restock target.')
    stock, reserved = matches[0].get('stock'), matches[0].get('reserved')
    if type(stock) is not int or type(reserved) is not int or not 0 <= reserved <= stock:
        raise ValueError('Invalid existing stock.')
    return [{**variant, 'stock': stock + qty, **_split(variant, 'at', warehouse, qty)} if variant is matches[0] else variant
            for variant in variants]
