"""Ask Midtrans before releasing an expired reservation.

A lost or late webhook must not cancel an order the buyer has paid for, and a
payment that can still be completed must not lose its stock. Anything that
does not clearly match an unpaid or a paid order is held for review.
"""
import logging
import time

import requests
from google.cloud import firestore

from adapters import midtrans
from services.webhook_ledger import PaymentMismatch, apply_webhook, expire_order
from shared.firestore_client import db

UNPAID_STATUSES = {'expire', 'cancel', 'deny', 'failure'}
# A held order keeps its stock and is checked again after this delay, so it
# does not crowd newer expired orders out of each scheduler run.
HOLD_RECHECK_SECONDS = 3600


def _hold(order_id: str, reason: str, status: str | None = None, now: float | None = None) -> str:
    record = {'orderId': order_id, 'reason': reason, 'checks': firestore.Increment(1),
              'updatedAt': firestore.SERVER_TIMESTAMP,
              # A case the owner closed opens again when the problem comes back.
              'resolution': firestore.DELETE_FIELD}
    if status:
        record['providerStatus'] = status
    db.collection('payment_reconciliation').document(order_id).set(record, merge=True)
    now = time.time() if now is None else now
    db.collection('orders').document(order_id).update({'reservation_expires_at': now + HOLD_RECHECK_SECONDS})
    return 'held:' + reason


def _provider_ids(order_id: str) -> tuple[str, str | None]:
    """The Midtrans order id of the current attempt, and of an attempt still being closed."""
    snapshot = db.collection('orders').document(order_id).get()
    order = snapshot.to_dict() if getattr(snapshot, 'exists', False) else None
    if not isinstance(order, dict):
        return order_id, None
    payment = order.get('payment') or {}
    closing = payment.get('closing_provider_order_id')
    return payment.get('provider_order_id') or order_id, closing if isinstance(closing, str) else None


def settle_expired_order(order_id: str) -> str:
    """Resolve one expired pending order. Returns what happened, for logs and tests."""
    if midtrans.IS_MOCK:
        expire_order(order_id)
        return 'released'
    provider, closing = _provider_ids(order_id)
    if closing:
        # An earlier attempt whose closing was not confirmed: it may have been paid.
        try:
            earlier = midtrans.order_payment_status(closing)
        except requests.RequestException as exc:
            logging.warning('Payment status lookup failed for %s: %s', closing, type(exc).__name__)
            return 'retry'
        if earlier and str(earlier.get('transaction_status', '')).lower() not in UNPAID_STATUSES:
            return _hold(order_id, 'earlier_attempt_' + str(earlier.get('transaction_status') or 'unknown'))
    try:
        verified = midtrans.order_payment_status(provider)
    except requests.RequestException as exc:
        # Try again on the next run rather than guessing either way.
        logging.warning('Payment status lookup failed for %s: %s', order_id, type(exc).__name__)
        return 'retry'
    if verified is None:
        expire_order(order_id)
        return 'released'
    if verified.get('order_id') != provider or not isinstance(verified.get('transaction_id'), str):
        return _hold(order_id, 'status_identity_mismatch')

    status = str(verified.get('transaction_status', '')).lower()
    fraud = str(verified.get('fraud_status', '')).lower()
    if status == 'settlement' or (status == 'capture' and fraud == 'accept'):
        try:
            apply_webhook(order_id, verified['transaction_id'], status, verified.get('gross_amount'),
                          *([provider] if provider != order_id else []))
        except PaymentMismatch as exc:
            return _hold(order_id, str(exc), status)
        return 'paid'
    if status in UNPAID_STATUSES:
        expire_order(order_id)
        return 'released'
    # pending, fraud challenge, authorize, refunds or anything new: keep the
    # stock and let a person decide.
    return _hold(order_id, 'payment_' + (status or 'unknown'), status)
