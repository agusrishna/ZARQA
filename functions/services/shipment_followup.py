"""Staff follow-up for a shipment that ended without delivery."""
import time

from google.cloud import firestore

from services.cod import release_plan
from services.refunds import RefundError, new_refund
from services.shipment_sync import HISTORY_LIMIT, RECOVERY_FIELD
from shared.firestore_client import db
from shared.payment_state import can_ship
from shared.transactions import transact

# Provider states after which the package will not reach the buyer on this shipment.
RESHIPPABLE = {'returned', 'rejected', 'cancelled', 'courier_not_found'}
REFUNDABLE = RESHIPPABLE | {'disposed'}
MAX_RESHIPMENTS = 5


class FollowupError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def never_collected(shipping):
    """The courier never took this shipment, so the goods are still in the shop."""
    history = shipping.get('history')
    if shipping.get('provider_status') not in {'cancelled', 'rejected', 'courier_not_found'} or not isinstance(history, list):
        return False
    current = []
    for entry in history:
        current = [] if entry.get('provider_status') == 'reship' else [*current, entry]
    return bool(current) and all(entry.get('status') in {'ready_to_ship', 'cancelled', 'pending'} for entry in current)


def _same_request(followup, action, note):
    return isinstance(followup, dict) and followup.get('action') == action and followup.get('note') == note


def _resolve(transaction, ref, actor, action, note, now):
    snapshot = ref.get(transaction=transaction)
    if not snapshot.exists:
        raise FollowupError('not_found', 'Pesanan tidak ditemukan.')
    order = snapshot.to_dict() or {}
    shipping = order.get('shipping') or {}
    previous = shipping.get('previous_shipments')
    previous = previous if isinstance(previous, list) else []

    # A retried call after success must not reship twice or fail confusingly.
    last = shipping.get('followup')
    if action == 'refund' and order.get('status') == 'cancelled' and _same_request(last, action, note):
        return 'refund'
    if (action == 'reship' and shipping.get('status') == 'pending' and previous
            and _same_request(last, action, note)):
        return 'reship'

    provider_status = shipping.get('provider_status')
    if (
        not can_ship(order)
        or order.get('status') == 'completed'
        or (shipping.get('status') != 'cancelled' and provider_status != 'courier_not_found')
        or provider_status not in REFUNDABLE
        or shipping.get('pickup_state') == 'requesting'
    ):
        raise FollowupError('not_ready', 'Tindak lanjut hanya untuk kiriman yang kembali atau gagal.')

    followup = {'action': action, 'note': note, 'by': actor, 'at': now}
    if action == 'refund' and order['payment']['status'] == 'cod':
        # Nothing was paid, so nothing is owed. Goods return through the parcel stock decision.
        order['id'] = ref.id
        release_plan(transaction, order, False)()
        transaction.update(ref, {
            'status': 'cancelled',
            'payment.status': 'failed',
            'shipping.followup': followup,
            RECOVERY_FIELD: firestore.DELETE_FIELD,
            'updatedAt': firestore.SERVER_TIMESTAMP,
        })
        return 'refund'
    if action == 'refund':
        try:
            refund = new_refund(ref.id, order, (order.get('financials') or {}).get('total'), 'shipment', actor, now)
        except RefundError as error:
            raise FollowupError('not_ready', str(error)) from None
        transaction.update(ref, {
            'status': 'cancelled',
            'refund': refund,
            'shipping.followup': followup,
            RECOVERY_FIELD: firestore.DELETE_FIELD,
            'updatedAt': firestore.SERVER_TIMESTAMP,
        })
        return 'refund'

    if provider_status not in RESHIPPABLE:
        raise FollowupError('not_ready', 'Paket sudah dimusnahkan kurir. Pilih pembatalan dan refund.')
    if len(previous) >= MAX_RESHIPMENTS:
        raise FollowupError('not_ready', 'Batas pengiriman ulang tercapai. Pilih pembatalan dan refund.')
    history = shipping.get('history')
    history = history if isinstance(history, list) else []
    transaction.update(ref, {
        'status': 'paid',
        'shipping.status': 'pending',
        'shipping.previous_shipments': [*previous, {
            'biteship_order_id': shipping.get('biteship_order_id') or '',
            'waybill_number': shipping.get('waybill_number') or '',
            'provider_status': provider_status,
            'closed_at': now,
        }],
        'shipping.history': [*history[-(HISTORY_LIMIT - 1):],
                             {'status': 'pending', 'provider_status': 'reship', 'at': now}],
        'shipping.followup': followup,
        'shipping.biteship_order_id': firestore.DELETE_FIELD,
        'shipping.waybill_number': firestore.DELETE_FIELD,
        'shipping.provider_status': firestore.DELETE_FIELD,
        'shipping.pickup_state': firestore.DELETE_FIELD,
        'shipping.pickup_started_at': firestore.DELETE_FIELD,
        RECOVERY_FIELD: firestore.DELETE_FIELD,
        'updatedAt': firestore.SERVER_TIMESTAMP,
    })
    return 'reship'


def resolve_returned_shipment(order_id, actor, action, note, now=None):
    if action not in {'reship', 'refund'}:
        raise FollowupError('invalid', 'Tindak lanjut pengiriman tidak valid.')
    ref = db.collection('orders').document(order_id)
    return transact(_resolve, ref, actor, action, note, time.time() if now is None else now)
