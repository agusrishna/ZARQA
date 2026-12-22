"""Apply verified outbound tracking updates to the linked ZARQA order."""
import logging
import time

from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from adapters import biteship
from services.return_settings import DAY, load_return_settings
from shared.firestore_client import db
from shared.payment_state import can_ship
from shared.transactions import transact


PROVIDER_STAGES = {
    'confirmed': 'ready_to_ship',
    'scheduled': 'ready_to_ship',
    'allocated': 'ready_to_ship',
    'picking_up': 'ready_to_ship',
    'picked': 'picked_up',
    'in_transit': 'in_transit',
    'dropping_off': 'in_transit',
    'delivered': 'delivered',
    'cancelled': 'cancelled',
    'rejected': 'cancelled',
    'returned': 'cancelled',
    'disposed': 'cancelled',
}
EXCEPTION_STATES = {'on_hold', 'courier_not_found', 'return_in_transit'}
PROGRESS = {
    'pending': 0, 'ready_to_ship': 1, 'picked_up': 2, 'in_transit': 3, 'delivered': 4,
}
TERMINAL = {'delivered', 'cancelled'}
RECONCILE_INTERVAL_SECONDS = 30
RECOVERY_DELAY_SECONDS = 60 * 60
RECOVERY_BATCH_SIZE = 8
RECOVERY_FIELD = 'shipping.reconcile_due_at'
# Status changes ZARQA observed, newest last; enough for a buyer and staff view.
HISTORY_LIMIT = 20


class ConcurrentShipmentUpdate(Exception):
    """A fresh provider read is needed after another delivery changed the order."""


def _tracking_fields(order):
    shipping = order.get('shipping') or {}
    return tuple(shipping.get(key) for key in (
        'biteship_order_id', 'status', 'provider_status', 'waybill_number',
    ))


def shipment_patch(order, provider_status, waybill, now=None):
    if not can_ship(order):
        return {}
    _, current, previous_provider, previous_waybill = _tracking_fields(order)
    incoming = PROVIDER_STAGES.get(provider_status)
    if provider_status in EXCEPTION_STATES:
        incoming = current or 'pending'
        if current in TERMINAL:
            return {}
    elif incoming is None:
        return {}

    if current in TERMINAL and incoming != current:
        return {}
    if incoming in PROGRESS and PROGRESS[incoming] < PROGRESS.get(current, 0):
        return {}
    if previous_provider == 'return_in_transit' and incoming not in TERMINAL:
        if provider_status != 'return_in_transit':
            return {}

    updates = {}
    if incoming != current:
        updates['shipping.status'] = incoming
    if provider_status != previous_provider:
        updates['shipping.provider_status'] = provider_status
    if waybill and waybill != previous_waybill:
        updates['shipping.waybill_number'] = waybill
    at = time.time() if now is None else now
    entries = []
    # A replaced number makes a label that is already printed wrong.
    if previous_waybill and 'shipping.waybill_number' in updates:
        entries.append({'status': incoming, 'provider_status': 'waybill_changed', 'at': at})
    if 'shipping.status' in updates or 'shipping.provider_status' in updates:
        entries.append({'status': incoming, 'provider_status': provider_status, 'at': at})
    if entries:
        history = (order.get('shipping') or {}).get('history')
        history = history if isinstance(history, list) else []
        updates['shipping.history'] = [*history, *entries][-HISTORY_LIMIT:]
    if order.get('status') in {'paid', 'processing'}:
        if incoming in {'picked_up', 'in_transit', 'delivered'}:
            updates['status'] = 'shipped'
        elif incoming == 'ready_to_ship' and order.get('status') == 'paid':
            updates['status'] = 'processing'
    if order['payment']['status'] == 'cod':
        if updates.get('shipping.status') == 'delivered':
            # The courier hands over a COD parcel only against the money.
            updates.update({'payment.status': 'paid', 'payment.paid_at': firestore.SERVER_TIMESTAMP})
            if order.get('cod_failed_at'):
                updates['cod_failed_at'] = firestore.DELETE_FIELD
        elif (provider_status in {'return_in_transit', 'returned'} and updates
              and not order.get('cod_failed_at')):
            # Refused or nobody home: counts toward the buyer's COD limit.
            updates['cod_failed_at'] = at
    return updates


def _apply(transaction, reference, expected, provider_status, waybill):
    snapshot = reference.get(transaction=transaction)
    if not snapshot.exists:
        return False
    order = snapshot.to_dict()
    current = _tracking_fields(order)
    if current[0] != expected[0]:
        raise ConcurrentShipmentUpdate()
    updates = shipment_patch(order, provider_status, waybill)
    if not updates:
        return False
    if current != expected:
        raise ConcurrentShipmentUpdate()
    state = updates.get('shipping.status', current[1])
    updates[RECOVERY_FIELD] = (
        firestore.DELETE_FIELD if state in TERMINAL else time.time() + RECOVERY_DELAY_SECONDS
    )
    if updates.get('shipping.status') == 'delivered':
        delivered = time.time()
        updates['shipping.delivered_at'] = delivered
        updates['shipping.auto_complete_at'] = delivered + load_return_settings(db)['days'] * DAY
    transaction.update(reference, {**updates, 'updatedAt': firestore.SERVER_TIMESTAMP})
    return True


def _reserve_reconciliation(transaction, reference, now, scheduled):
    snapshot = reference.get(transaction=transaction)
    if not snapshot.exists:
        return None, 'not_linked'
    order = snapshot.to_dict()
    expected = _tracking_fields(order)
    shipping = order.get('shipping') or {}
    ready = can_ship(order)
    due = shipping.get('reconcile_due_at')
    if scheduled:
        if due is None or now < due:
            return None, 'not_due'
        if not ready or not expected[0] or expected[1] in TERMINAL:
            transaction.update(reference, {RECOVERY_FIELD: firestore.DELETE_FIELD})
            return None, 'not_ready'
    if not expected[0]:
        return None, 'not_linked'
    if not ready:
        return None, 'not_ready'
    if now < (shipping.get('reconcile_after') or 0):
        return None, 'cooldown'

    # Move the due time forward before HTTP so overlapping jobs and failed
    # lookups cannot immediately poll the same shipment again.
    next_due = firestore.DELETE_FIELD if expected[1] in TERMINAL else now + RECOVERY_DELAY_SECONDS
    transaction.update(reference, {
        'shipping.reconcile_after': now + RECONCILE_INTERVAL_SECONDS,
        RECOVERY_FIELD: next_due,
    })
    return expected, None


def reconcile_shipment(order_id, *, demo=False, scheduled=False):
    reference = db.collection('orders').document(order_id)
    expected, issue = transact(_reserve_reconciliation, reference, time.time(), scheduled)
    if issue:
        return issue

    provider_id = expected[0]
    if demo and isinstance(provider_id, str) and provider_id.startswith('MOCK-BTS-'):
        # Demo pickup has a deterministic provider response and never uses HTTP.
        status, waybill = 'confirmed', f'MOCKAWB{provider_id[-6:].upper()}'
    else:
        status, waybill = biteship.retrieve_tracking_state(provider_id)
    if status not in PROVIDER_STAGES and status not in EXCEPTION_STATES:
        raise biteship.BiteshipError('Status kurir belum didukung.')
    changed = transact(_apply, reference, expected, status, waybill)
    return 'updated' if changed else 'unchanged'


def recover_due_shipments(*, demo=False):
    due = (db.collection('orders')
           .where(filter=FieldFilter(RECOVERY_FIELD, '<=', time.time()))
           .order_by(RECOVERY_FIELD)
           .limit(RECOVERY_BATCH_SIZE))
    counts = {'checked': 0, 'updated': 0, 'skipped': 0, 'failed': 0}
    for snapshot in due.get():
        try:
            result = reconcile_shipment(snapshot.id, demo=demo, scheduled=True)
            if result in {'updated', 'unchanged'}:
                counts['checked'] += 1
                if result == 'updated':
                    counts['updated'] += 1
            else:
                counts['skipped'] += 1
        except ConcurrentShipmentUpdate:
            counts['skipped'] += 1
        except Exception as error:
            counts['failed'] += 1
            logging.warning('Scheduled tracking recovery failed for order %s (%s)',
                            snapshot.id, type(error).__name__)
    return counts


def sync_shipping_notice(provider_id, status, waybill, *, demo=False):
    matches = list(db.collection('orders').where(filter=FieldFilter(
        'shipping.biteship_order_id', '==', provider_id,
    )).limit(2).stream())
    if not matches:
        return
    if len(matches) != 1:
        raise ValueError('Shipment is linked to multiple orders.')

    snapshot = matches[0]
    order = snapshot.to_dict()
    expected = _tracking_fields(order)
    if not can_ship(order):
        return
    if status == expected[2] and (not waybill or waybill == expected[3]):
        return
    if not demo:
        status, waybill = biteship.retrieve_tracking_state(provider_id)

    transact(_apply, snapshot.reference, expected, status, waybill)
