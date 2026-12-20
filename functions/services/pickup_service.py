"""Persist pickup ownership before making any external shipping request."""
import logging
import time

from google.cloud import firestore

from adapters import biteship
from services.shipment_sync import (
    EXCEPTION_STATES, PROVIDER_STAGES, RECOVERY_DELAY_SECONDS, RECOVERY_FIELD, TERMINAL, shipment_patch,
)
from shared.firestore_client import db
from shared.transactions import transact
from services.shipping_settings import load_shipping_settings


def _claim(transaction, ref):
    snapshot = ref.get(transaction=transaction)
    if not snapshot.exists:
        return None, None
    order = snapshot.to_dict()
    shipping = order.get('shipping') or {}
    if order.get('payment', {}).get('status') != 'paid' or order.get('status') == 'cancelled':
        return None, None

    state = shipping.get('pickup_state')
    if state in {'requesting', 'review'}:
        return None, state
    if shipping.get('biteship_order_id'):
        if state == 'booked' or shipping.get('status') in {
            'ready_to_ship', 'picked_up', 'in_transit', 'delivered',
        }:
            return {'waybill_number': shipping.get('waybill_number') or '', 'created': False}, None
        return None, 'review'
    if state == 'booked':
        return None, 'review'

    if order.get('status') != 'paid' or shipping.get('status') != 'pending':
        return None, 'not_ready'

    try:
        settings = load_shipping_settings(db=db)
        payload = biteship.prepare_pickup(ref.id, order, *([settings] if settings else []))
    except biteship.BiteshipError:
        return None, 'invalid_pickup_data'

    transaction.update(ref, {
        'shipping.pickup_state': 'requesting',
        'shipping.pickup_started_at': firestore.SERVER_TIMESTAMP,
        'updatedAt': firestore.SERVER_TIMESTAMP,
    })
    return payload, None


def _finish(transaction, ref, accepted):
    order = ref.get(transaction=transaction).to_dict() or {}
    shipping = order.get('shipping') or {}
    provider_id = accepted['biteship_order_id']
    if shipping.get('pickup_state') != 'requesting' or shipping.get('biteship_order_id'):
        raise RuntimeError('Pickup claim changed before completion.')

    provider_status = accepted['status']
    waybill = accepted['waybill_number']
    known = provider_status in PROVIDER_STAGES or provider_status in EXCEPTION_STATES
    updates = shipment_patch(order, provider_status, waybill) if known else {}
    eligible = order.get('payment', {}).get('status') == 'paid' and order.get('status') != 'cancelled'
    if eligible and waybill and not shipping.get('waybill_number'):
        updates.setdefault('shipping.waybill_number', waybill)
    state = updates.get('shipping.status', shipping.get('status'))
    booking = 'booked' if known and eligible else 'review'
    transaction.update(ref, {
        **updates,
        'shipping.pickup_state': booking,
        'shipping.biteship_order_id': provider_id,
        RECOVERY_FIELD: (time.time() + RECOVERY_DELAY_SECONDS
                         if eligible and state not in TERMINAL else firestore.DELETE_FIELD),
        'updatedAt': firestore.SERVER_TIMESTAMP,
    })
    return updates.get('shipping.waybill_number', shipping.get('waybill_number') or ''), booking


def _mark_for_review(transaction, ref, accepted):
    order = ref.get(transaction=transaction).to_dict() or {}
    if (order.get('shipping') or {}).get('pickup_state') == 'requesting':
        fields = {'shipping.pickup_state': 'review', 'updatedAt': firestore.SERVER_TIMESTAMP}
        if accepted and not (order.get('shipping') or {}).get('biteship_order_id'):
            fields['shipping.biteship_order_id'] = accepted['biteship_order_id']
            fields[RECOVERY_FIELD] = time.time() + RECOVERY_DELAY_SECONDS
        transaction.update(ref, fields)


def request_order_pickup(order_id):
    ref = db.collection('orders').document(order_id)
    payload, issue = transact(_claim, ref)
    if payload is None or issue:
        return None, issue
    if 'created' in payload:
        return {'orderId': order_id, **payload}, None

    # The single carrier POST stays outside Firestore's retryable transactions.
    accepted = None
    try:
        accepted = biteship.create_pickup(payload)
        stored_waybill, booking = transact(_finish, ref, accepted)
        if booking == 'review':
            return None, 'review'
    except Exception as error:
        # A timeout can mean the courier accepted the request. Preserve the claim.
        logging.warning('Pickup requires review. Order %s, error %s', order_id, type(error).__name__)
        try:
            transact(_mark_for_review, ref, accepted)
        except Exception:
            logging.error('Could not record pickup review for %s. Existing claim retained.', order_id)
        return None, 'review'

    return {'orderId': order_id, 'waybill_number': stored_waybill, 'created': True}, None
