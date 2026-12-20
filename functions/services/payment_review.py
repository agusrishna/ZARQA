"""The owner's decision on a payment that needed a person.

ZARQA does not move money here. Refunds and cancellations at Midtrans stay in
the Midtrans dashboard; this records what the owner decided and, for an order
whose stock is still held, gives the stock back.
"""
import time

from google.cloud import firestore

from services.webhook_ledger import _apply
from shared.firestore_client import db
from shared.transactions import transact

ACTIONS = {'close', 'release'}


class ReviewError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def _is_hold(record_id, record):
    """A held order: the scheduler kept its stock because Midtrans was not final."""
    return record.get('orderId') == record_id and str(record.get('reason', '')).startswith(('payment_', 'status_'))


def _resolve(transaction, record_ref, actor, action, note, now):
    snapshot = record_ref.get(transaction=transaction)
    if not snapshot.exists:
        raise ReviewError('not_found', 'Catatan rekonsiliasi tidak ditemukan.')
    record = snapshot.to_dict() or {}

    resolution = record.get('resolution')
    if isinstance(resolution, dict):
        # A retried call after success returns the same answer.
        if resolution.get('action') == action and resolution.get('note') == note:
            return action
        raise ReviewError('resolved', 'Catatan ini sudah ditangani.')

    order_id = record.get('orderId')
    order = None
    if isinstance(order_id, str) and order_id:
        order_snapshot = db.collection('orders').document(order_id).get(transaction=transaction)
        order = order_snapshot.to_dict() if order_snapshot.exists else None
    held = _is_hold(record_ref.id, record) and bool(order) and order.get('payment', {}).get('status') == 'pending'

    if action == 'release':
        if not held:
            raise ReviewError('not_ready', 'Hanya pesanan yang masih ditahan yang bisa dibatalkan di sini.')
        # Same stock and voucher transition as an expired reservation.
        _apply(transaction, order_id, 'owner-release-' + order_id, 'cancel', None, True, manual=True)
    elif held:
        raise ReviewError('not_ready', 'Pesanan masih menahan stok. Tunggu status Midtrans atau batalkan pesanan.')

    transaction.update(record_ref, {
        'resolution': {'action': action, 'note': note, 'by': actor, 'at': now},
        'updatedAt': firestore.SERVER_TIMESTAMP,
    })
    return action


def resolve_payment_review(record_id, actor, action, note, now=None):
    if action not in ACTIONS:
        raise ReviewError('invalid', 'Tindakan tidak dikenal.')
    ref = db.collection('payment_reconciliation').document(record_id)
    return transact(_resolve, ref, actor, action, note, time.time() if now is None else now)
