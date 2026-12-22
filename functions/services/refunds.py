"""Send money back to the buyer, at most once per order.

order.refund is the single record: `queued` is waiting for Midtrans, `manual`
needs a bank transfer by staff, `sent` is done. It is written in the same
transaction as the staff decision that owes the money; Midtrans is called only
afterwards, and the scheduler repeats it until it is settled.

A lost answer must not pay twice. Every attempt first reads the transaction
from Midtrans, then repeats the same refund_key, which Midtrans refuses to run
a second time (406).
"""
import datetime
import logging
import os
import time
from decimal import Decimal, InvalidOperation

import requests
from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from adapters import midtrans
from services.return_settings import load_return_settings
from shared.firestore_client import db
from shared.payment_state import is_cod
from shared.transactions import transact

# https://docs.midtrans.com/reference/refund-transaction: bank transfer and
# convenience store payments cannot be refunded through the API.
API_REFUNDABLE = {'credit_card', 'gopay', 'shopeepay', 'qris', 'dana', 'ovo', 'kredivo', 'akulaku'}
CLAIM_SECONDS = 5 * 60
RETRY_SECONDS = 60 * 60
# Refusals such as a low balance or a closed night window may pass; after this
# staff decide. Midtrans accepts a repeated refund_key for seven days.
GIVE_UP_SECONDS = 3 * 24 * 60 * 60
KEY_SECONDS = 6 * 24 * 60 * 60
BATCH = 20
JAKARTA = datetime.timezone(datetime.timedelta(hours=7))


class RefundError(Exception):
    pass


def refund_key(order_id, attempt=1):
    return f'{order_id}-R{attempt}'


def new_refund(order_id, order, amount, source, actor, now):
    """The record to write with the decision. Refuses a second refund for the order."""
    if (order.get('payment') or {}).get('status') != 'paid':
        raise RefundError('Refund hanya untuk pesanan yang sudah dibayar.')
    if order.get('refund'):
        raise RefundError('Refund untuk pesanan ini sudah tercatat.')
    total = (order.get('financials') or {}).get('total')
    if type(total) is not int or type(amount) is not int or not 1 <= amount <= total:
        raise RefundError('Nominal refund harus positif dan tidak melebihi total pembayaran.')
    return {'status': 'queued', 'amount': amount, 'source': source, 'requested_by': actor,
            'requested_at': now, 'key': refund_key(order_id), 'round': 1, 'attempts': 0, 'due_at': now}


def _claim(transaction, ref, now):
    order = ref.get(transaction=transaction).to_dict() or {}
    refund = order.get('refund') or {}
    if refund.get('status') != 'queued' or refund.get('due_at', now + 1) > now:
        return None
    # Other runs stay away while this one waits for Midtrans.
    transaction.update(ref, {'refund.due_at': now + CLAIM_SECONDS, 'refund.attempts': firestore.Increment(1)})
    return order


def _set_open(transaction, ref, key, changes):
    refund = (ref.get(transaction=transaction).to_dict() or {}).get('refund') or {}
    if refund.get('status') != 'queued' or refund.get('key') != key:
        return
    transaction.update(ref, {**{f'refund.{name}': value for name, value in changes.items()},
                             'updatedAt': firestore.SERVER_TIMESTAMP})


def _mark_sent(transaction, order_id, method, reference, actor, only_manual, now):
    order_ref = db.collection('orders').document(order_id)
    order = order_ref.get(transaction=transaction).to_dict() or {}
    refund = order.get('refund') or {}
    if refund.get('status') == 'sent':
        return False
    if refund.get('status') != 'manual' and (only_manual or refund.get('status') != 'queued'):
        raise RefundError('Refund ini tidak menunggu transfer manual.')
    stamp = firestore.SERVER_TIMESTAMP
    patch = {'refund.status': 'sent', 'refund.sent_at': now, 'refund.method': method,
             'refund.reference': reference, 'refund.sent_by': actor,
             'refund.due_at': firestore.DELETE_FIELD, 'updatedAt': stamp}
    if refund.get('source') == 'return':
        patch['return_request.status'] = 'refunded'
        transaction.update(db.collection('return_requests').document(order_id),
                           {'status': 'refunded', 'refundedAt': stamp})
    transaction.update(order_ref, patch)
    # The account number has done its job.
    transaction.delete(order_ref.collection('refund_account').document('account'))
    if order.get('status') != 'cancelled':
        # A cancelled order is already taken off the sales total in full.
        transaction.set(db.collection('zarqa_finance_entries').document(f'refund-{order_id}'), {
            'kind': 'refund', 'date': datetime.datetime.fromtimestamp(now, JAKARTA).strftime('%Y-%m-%d'),
            'amount': refund['amount'], 'orderId': order_id, 'note': 'Tercatat otomatis dari refund retur.',
            'method': method, 'createdBy': actor, 'createdAt': stamp,
        })
    return True


def _money(value):
    try:
        return Decimal(str(value))
    except InvalidOperation:
        return Decimal(0)


def already_refunded(refund, verified):
    """Whether Midtrans itself reports this refund, or one made in its dashboard, as done."""
    if str(verified.get('transaction_status', '')).lower() not in ('refund', 'partial_refund'):
        return False
    listed = verified.get('refunds')
    if isinstance(listed, list) and any(
            isinstance(item, dict) and item.get('refund_key') == refund.get('key') for item in listed):
        return True
    return (verified['transaction_status'] == 'refund'
            or _money(verified.get('refund_amount', 0)) >= refund['amount'])


def settle_from_provider(order_id, verified, now=None):
    """Close the refund when a status read from Midtrans shows it went through."""
    refund = (db.collection('orders').document(order_id).get().to_dict() or {}).get('refund') or {}
    if refund.get('status') not in ('queued', 'manual') or not already_refunded(refund, verified):
        return False
    return transact(_mark_sent, order_id, 'midtrans', refund['key'], 'system', False,
                    time.time() if now is None else now)


def process_refund(order_id, now=None):
    """One attempt. Returns what happened, for logs and tests."""
    now = time.time() if now is None else now
    ref = db.collection('orders').document(order_id)
    order = transact(_claim, ref, now)
    if not order:
        return 'not_due'
    refund, payment = order['refund'], order.get('payment') or {}
    key, amount = refund['key'], refund['amount']

    def later(seconds=RETRY_SECONDS, **note):
        transact(_set_open, ref, key, {'due_at': now + seconds, **note})
        return 'retry'

    def manual(reason, **note):
        transact(_set_open, ref, key, {'status': 'manual', 'manual_reason': reason,
                                       'due_at': firestore.DELETE_FIELD, **note})
        return 'manual:' + reason

    if is_cod(order):
        # The courier collected cash; Midtrans has nothing to give back.
        return manual('unsupported')
    if not refund.get('forced') and not load_return_settings(db)['autoRefund']:
        return manual('disabled')
    if midtrans.IS_MOCK:
        if os.getenv('FUNCTIONS_EMULATOR') != 'true':
            return later()
        transact(_mark_sent, order_id, 'midtrans', key, 'system', False, now)
        return 'sent'
    transaction_id = payment.get('transaction_id')
    if not isinstance(transaction_id, str) or not transaction_id:
        return manual('unsupported')
    try:
        verified = midtrans.transaction_status(transaction_id)
        if (verified.get('transaction_id') != transaction_id
                or _money(verified.get('gross_amount')) != order['financials']['total']):
            return manual('mismatch')
        if already_refunded(refund, verified):
            transact(_mark_sent, order_id, 'midtrans', key, 'system', False, now)
            return 'sent'
        if verified.get('payment_type') not in API_REFUNDABLE:
            return manual('unsupported')
        given_up = now - refund['requested_at'] > GIVE_UP_SECONDS
        status = str(verified.get('transaction_status', '')).lower()
        if status not in ('settlement', 'partial_refund'):
            # A card payment is refundable once it settles, usually the next day.
            return manual('rejected') if given_up or status != 'capture' else later()
        result = midtrans.refund(transaction_id, key, amount, f'Refund pesanan {order_id}')
    except requests.RequestException as exc:
        # The refund may or may not have gone through: the next attempt asks first.
        logging.warning('Refund attempt for %s got no answer: %s', order_id, type(exc).__name__)
        return later()
    code = str(result.get('status_code', ''))
    if code == '200' and result.get('transaction_status') in ('refund', 'partial_refund'):
        transact(_mark_sent, order_id, 'midtrans', key, 'system', False, now)
        return 'sent'
    logging.warning('Midtrans refused refund for %s: %s %s', order_id, code, '; '.join(result.get('messages') or []))
    if code == '414' or (given_up and code != '406'):
        return manual('rejected', provider_code=code)
    return later(provider_code=code)


def try_refund(order_id):
    """Right after the decision. A failure here is picked up by the scheduler."""
    try:
        return process_refund(order_id)
    except Exception:
        logging.exception('Refund attempt failed for %s', order_id)
        return 'error'


def confirm_manual(order_id, actor, reference, now=None):
    transact(_mark_sent, order_id, 'transfer', reference, actor, True, time.time() if now is None else now)
    return 'sent'


def _reopen(transaction, ref, order_id, now):
    refund = (ref.get(transaction=transaction).to_dict() or {}).get('refund') or {}
    if refund.get('status') == 'queued':
        return
    if refund.get('status') != 'manual':
        raise RefundError('Refund ini tidak bisa dicoba lagi.')
    patch = {'refund.status': 'queued', 'refund.due_at': now, 'refund.forced': True,
             'refund.manual_reason': firestore.DELETE_FIELD, 'updatedAt': firestore.SERVER_TIMESTAMP}
    if now - refund['requested_at'] > KEY_SECONDS:
        attempt = refund.get('round', 1) + 1
        patch.update({'refund.round': attempt, 'refund.key': refund_key(order_id, attempt),
                      'refund.requested_at': now})
    transaction.update(ref, patch)


def retry_refund(order_id, now=None):
    now = time.time() if now is None else now
    transact(_reopen, db.collection('orders').document(order_id), order_id, now)
    return try_refund(order_id)


def process_due_refunds(now=None):
    now = time.time() if now is None else now
    due = (db.collection('orders').where(filter=FieldFilter('refund.due_at', '<=', now))
           .order_by('refund.due_at').limit(BATCH))
    outcomes = {}
    for snapshot in due.get():
        outcome = try_refund(snapshot.id)
        outcomes[outcome] = outcomes.get(outcome, 0) + 1
    return outcomes
