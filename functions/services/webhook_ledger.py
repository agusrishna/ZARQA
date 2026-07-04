"""Applies a Midtrans payment notification to an order exactly once.

Idempotency has two layers: a `processed_webhooks/{transaction_id}` ledger
doc, and a check on the order's current `payment.status` — either one being
already-settled short-circuits the whole transaction, so replayed or
duplicate Midtrans notifications are safe no-ops.
"""
from google.cloud import firestore

from shared.firestore_client import db
from services.stock_service import with_permanent_deduction, with_reserved_delta

SETTLED_STATUSES = {'settlement', 'capture'}
TERMINAL_FAILURE_STATUSES = {'expire', 'cancel', 'deny'}
ALREADY_RESOLVED_STATUSES = {'paid', 'expired', 'failed', 'refunded'}


@firestore.transactional
def _apply(transaction, order_id: str, transaction_id: str, transaction_status: str) -> None:
    ledger_ref = db.collection('processed_webhooks').document(transaction_id)
    order_ref = db.collection('orders').document(order_id)

    ledger_snap = ledger_ref.get(transaction=transaction)
    order_snap = order_ref.get(transaction=transaction)

    if not order_snap.exists:
        return

    order_data = order_snap.to_dict()
    if ledger_snap.exists or order_data.get('payment', {}).get('status') in ALREADY_RESOLVED_STATUSES:
        return

    product_reads = []
    for item in order_data.get('items', []):
        product_ref = db.collection('products').document(item['productId'])
        product_reads.append((item, product_ref, product_ref.get(transaction=transaction)))

    now = firestore.SERVER_TIMESTAMP

    if transaction_status in SETTLED_STATUSES:
        for item, product_ref, product_snap in product_reads:
            if not product_snap.exists:
                continue
            variants = product_snap.to_dict().get('variants', [])
            transaction.update(product_ref, {
                'variants': with_permanent_deduction(variants, item['sku'], item['quantity']),
                'soldCount': firestore.Increment(item['quantity']),
            })
        transaction.update(order_ref, {
            'payment.status': 'paid',
            'payment.paid_at': now,
            'status': 'paid',
            'updatedAt': now,
        })
    elif transaction_status in TERMINAL_FAILURE_STATUSES:
        for item, product_ref, product_snap in product_reads:
            if not product_snap.exists:
                continue
            variants = product_snap.to_dict().get('variants', [])
            transaction.update(product_ref, {
                'variants': with_reserved_delta(variants, item['sku'], -item['quantity']),
            })
        transaction.update(order_ref, {
            'payment.status': 'expired' if transaction_status == 'expire' else 'failed',
            'status': 'cancelled',
            'updatedAt': now,
        })
    else:
        # Non-terminal status (e.g. "pending") — nothing to apply yet, and
        # deliberately not ledgered so a later terminal notification is
        # still processed.
        return

    transaction.set(ledger_ref, {
        'transactionId': transaction_id,
        'source': 'midtrans',
        'processedAt': now,
        'rawStatus': transaction_status,
    })


def apply_webhook(order_id: str, transaction_id: str, transaction_status: str) -> None:
    _apply(db.transaction(), order_id, transaction_id, transaction_status)
