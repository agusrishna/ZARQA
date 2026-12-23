"""Costs that write themselves: the courier's price at booking, and the gateway fee at payment.

Midtrans does not report its fee, so it is worked out from the rates the owner
enters in zarqa_settings/fees ({rates: {payment type: {flat, percent}}}, percent
in hundredths, 0.7% = 70). No rate, no entry. Entries have fixed ids, so a
repeated event never records a cost twice.
"""
import datetime
import logging

from google.api_core.exceptions import AlreadyExists, NotFound
from google.cloud import firestore

from services.chat_auto import WIB

ENTRIES = 'zarqa_finance_entries'
# The courier never took the parcel, so Biteship returns the money.
UNCHARGED = {'cancelled', 'rejected'}


def _create(db, entry_id, kind, amount, order_id, note, now):
    day = (now or datetime.datetime.now(datetime.timezone.utc)).astimezone(WIB).date().isoformat()
    try:
        db.collection(ENTRIES).document(entry_id).create({
            'kind': kind, 'date': day, 'amount': amount, 'orderId': order_id, 'note': note,
            'auto': True, 'createdBy': 'system', 'createdAt': firestore.SERVER_TIMESTAMP})
    except AlreadyExists:
        return False
    return True


def record_courier_cost(db, order_id, accepted, now=None):
    price, shipment = accepted.get('price'), accepted.get('biteship_order_id')
    if type(price) is not int or price <= 0 or not shipment:
        return False
    return _create(db, f'courier-{shipment}', 'courier', price, order_id, 'Otomatis dari Biteship saat jemput dipesan.', now)


def void_courier_cost(db, shipment):
    ref = db.collection(ENTRIES).document(f'courier-{shipment}')
    if (ref.get().to_dict() or {}).get('voidedAt') is not None:
        return
    try:
        ref.update({'voidedAt': firestore.SERVER_TIMESTAMP, 'voidedBy': 'system'})
    except NotFound:
        pass


def gateway_fee(settings, payment_type, total):
    """The fee for one payment from the owner's rates, rounded up; 0 without a rate."""
    rate = ((settings or {}).get('rates') or {}).get(payment_type) or {}
    flat, percent = rate.get('flat', 0), rate.get('percent', 0)
    if type(flat) is not int or type(percent) is not int or flat < 0 or percent < 0 or type(total) is not int or total <= 0:
        return 0
    return min(total, flat + (total * percent + 9999) // 10000)


def on_order_change(db, order_id, before, after):
    """From the order trigger: fee when paid, courier cost taken back when the shipment is refused."""
    paid = ((before.get('payment') or {}).get('status') != 'paid') and (after.get('payment') or {}).get('status') == 'paid'
    if paid:
        payment = after.get('payment') or {}
        kind = 'cod' if payment.get('method') == 'cod' else payment.get('payment_type')
        if isinstance(kind, str):
            settings = db.collection('zarqa_settings').document('fees').get().to_dict()
            fee = gateway_fee(settings, kind, (after.get('financials') or {}).get('total'))
            if fee:
                _create(db, f'fee-{order_id}', 'gateway_fee', fee, order_id, 'Otomatis menurut tarif yang kamu isi (perkiraan).', None)
    old, new = before.get('shipping') or {}, after.get('shipping') or {}
    status = new.get('provider_status')
    if status in UNCHARGED and status != old.get('provider_status') and new.get('biteship_order_id'):
        try:
            void_courier_cost(db, new['biteship_order_id'])
        except Exception:
            logging.exception('Courier cost of %s could not be taken back', order_id)
