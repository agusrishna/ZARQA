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


def with_reserved_delta(variants: list[dict], sku: str, delta: int) -> list[dict]:
    """Adjusts `reserved` by delta (positive to hold stock at checkout,
    negative to release an expired/cancelled reservation)."""
    return [
        {**v, 'reserved': max(0, v['reserved'] + delta)} if v['sku'] == sku else v
        for v in variants
    ]


def with_permanent_deduction(variants: list[dict], sku: str, qty: int) -> list[dict]:
    """Called on payment settlement: stock and reserved both drop by qty,
    since the reservation is now a completed sale rather than a hold."""
    return [
        {**v, 'stock': max(0, v['stock'] - qty), 'reserved': max(0, v['reserved'] - qty)}
        if v['sku'] == sku else v
        for v in variants
    ]
