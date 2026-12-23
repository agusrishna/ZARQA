"""Scheduled steps that nobody should have to remember."""
import logging
import time

from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from services.refunds import process_due_refunds, try_refund
from services.return_settings import DAY, load_return_settings
from services.returns_service import CLOSED_STATES, ReturnError, advance_return, review_return
from shared.firestore_client import db
from shared.transactions import transact

BATCH = 100
AUTO_APPROVE_NOTE = 'Disetujui otomatis karena toko belum menanggapi. Kirim barang kembali untuk diperiksa.'

AUTO_CHECK_NOTE = 'Barang sudah diterima toko dan refund diproses otomatis.'


def _complete(transaction, ref, now):
    order = ref.get(transaction=transaction).to_dict() or {}
    shipping = order.get('shipping') or {}
    due = shipping.get('auto_complete_at')
    if due is None or due > now:
        return False
    if order.get('status') != 'shipped' or shipping.get('status') != 'delivered':
        transaction.update(ref, {'shipping.auto_complete_at': firestore.DELETE_FIELD})
        return False
    open_return = (order.get('return_request') or {}).get('status')
    if open_return and open_return not in CLOSED_STATES:
        transaction.update(ref, {'shipping.auto_complete_at': now + DAY})
        return False
    transaction.update(ref, {'status': 'completed', 'completed_by': 'system',
                             'shipping.auto_complete_at': firestore.DELETE_FIELD,
                             'updatedAt': firestore.SERVER_TIMESTAMP})
    return True


def complete_delivered_orders(now):
    due = (db.collection('orders').where(filter=FieldFilter('shipping.auto_complete_at', '<=', now))
           .order_by('shipping.auto_complete_at').limit(BATCH))
    return sum(transact(_complete, snapshot.reference, now) for snapshot in due.get())


def approve_unanswered_returns(now):
    due = (db.collection('return_requests').where(filter=FieldFilter('respond_due_at', '<=', now))
           .order_by('respond_due_at').limit(BATCH))
    approved = 0
    for snapshot in due.get():
        try:
            review_return(snapshot.id, 'system', 'approved', AUTO_APPROVE_NOTE)
            approved += 1
        except ReturnError as error:
            # Answered a moment ago, or the order changed: leave it to staff.
            logging.warning('Automatic return approval skipped for %s: %s', snapshot.id, error)
            snapshot.reference.update({'respond_due_at': firestore.DELETE_FIELD})
    return approved


def lapse_unanswered_offers(now):
    due = (db.collection('return_requests').where(filter=FieldFilter('offer_due_at', '<=', now))
           .order_by('offer_due_at').limit(BATCH))
    lapsed = 0
    for snapshot in due.get():
        try:
            advance_return(snapshot.id, 'system', 'lapse_offer', {'respond_days': load_return_settings(db)['autoApproveDays']})
            lapsed += 1
        except ReturnError as error:
            logging.warning('Offer lapse skipped for %s: %s', snapshot.id, error)
            snapshot.reference.update({'offer_due_at': firestore.DELETE_FIELD})
    return lapsed


def finish_unchecked_returns(now):
    """The shop has the goods but recorded no inspection in time: the buyer gets the refund."""
    due = (db.collection('return_requests').where(filter=FieldFilter('inspect_due_at', '<=', now))
           .order_by('inspect_due_at').limit(BATCH))
    finished = 0
    for snapshot in due.get():
        try:
            advance_return(snapshot.id, 'system', 'inspect', {'result': 'checked', 'note': AUTO_CHECK_NOTE})
            try_refund(snapshot.id)
            finished += 1
        except ReturnError as error:
            logging.warning('Automatic return check skipped for %s: %s', snapshot.id, error)
            snapshot.reference.update({'inspect_due_at': firestore.DELETE_FIELD})
    return finished


def run_order_automation(now=None):
    now = time.time() if now is None else now
    results = {}
    for name, step in (('refunds', process_due_refunds), ('completed', complete_delivered_orders),
                       ('approved', approve_unanswered_returns), ('offers', lapse_unanswered_offers),
                       ('checked', finish_unchecked_returns)):
        try:
            results[name] = step(now)
        except Exception:
            logging.exception('Order automation step %s failed', name)
    return {name: value for name, value in results.items() if value}
