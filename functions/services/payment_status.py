"""Payment channel choice and the buyer's own payment status check.

The buyer picks a channel at checkout and Snap opens on that channel only.
While a payment is pending the order keeps the provider's instructions (VA
number, bill key, store code) so the order page can show them. The buyer can
ask the server to check Midtrans, so a late or lost notification does not
leave a paid order waiting.
"""
import re
import time

from adapters import midtrans
from services.webhook_ledger import PaymentMismatch, apply_webhook, record_instructions
from shared.firestore_client import db

# Channel names the web sends, mapped to Snap's enabled_payments values.
CHANNELS = {
    'bca_va': ['bca_va'],
    'bni_va': ['bni_va'],
    'bri_va': ['bri_va'],
    'mandiri_bill': ['echannel'],
    'permata_va': ['permata_va'],
    'qris': ['other_qris'],
    'gopay': ['gopay'],
    'shopeepay': ['shopeepay'],
    'credit_card': ['credit_card'],
    'indomaret': ['indomaret'],
    'alfamart': ['alfamart'],
}
# A buyer reloading the order page asks Midtrans at most this often.
CHECK_INTERVAL_SECONDS = 5
_TEXT = re.compile(r'[A-Za-z0-9 _:.-]{1,64}')


def enabled_payments(channel) -> list[str] | None:
    """Snap's enabled_payments for a channel; None keeps every method."""
    if channel is None:
        return None
    if not isinstance(channel, str) or channel not in CHANNELS:
        raise ValueError('Metode pembayaran tidak dikenal')
    return CHANNELS[channel]


def instructions(status: dict) -> dict:
    """The parts of a Midtrans status the buyer needs to pay, as plain short strings."""
    out = {}

    def put(key, value):
        if isinstance(value, (str, int)) and not isinstance(value, bool) and _TEXT.fullmatch(str(value)):
            out[key] = str(value)

    put('payment_type', status.get('payment_type'))
    vas = status.get('va_numbers')
    if isinstance(vas, list) and vas and isinstance(vas[0], dict):
        put('bank', vas[0].get('bank'))
        put('va_number', vas[0].get('va_number'))
    if status.get('permata_va_number'):
        out['bank'] = 'permata'
        put('va_number', status.get('permata_va_number'))
    for key in ('bill_key', 'biller_code', 'payment_code', 'store', 'expiry_time'):
        put(key, status.get(key))
    return out


def apply_verified(order_id: str, transaction_id: str, verified: dict) -> str:
    """Apply a status read from Midtrans itself. Raises PaymentMismatch for review."""
    if verified.get('order_id') != order_id or verified.get('transaction_id') != transaction_id:
        raise PaymentMismatch('Identity mismatch')
    status = verified['transaction_status']
    if status in ('capture', 'settlement') and (
            verified.get('fraud_status', 'accept' if status == 'settlement' else None) != 'accept'):
        raise PaymentMismatch('Review fraud status')
    if status == 'pending':
        record_instructions(order_id, transaction_id, instructions(verified))
    else:
        apply_webhook(order_id, transaction_id, status, verified['gross_amount'])
    return status


class NotYourOrder(LookupError):
    pass


def refresh(uid: str, order_id: str, now: float | None = None) -> str:
    """Check Midtrans for one of the buyer's pending orders. Returns what was found."""
    ref = db.collection('orders').document(order_id)
    order = ref.get().to_dict()
    if not order or order.get('userId') != uid:
        raise NotYourOrder(order_id)
    payment = order.get('payment') or {}
    if payment.get('status') != 'pending' or midtrans.IS_MOCK:
        return str(payment.get('status'))
    now = time.time() if now is None else now
    checked = payment.get('checked_at')
    if isinstance(checked, (int, float)) and now - checked < CHECK_INTERVAL_SECONDS:
        return 'throttled'
    ref.update({'payment.checked_at': now})
    verified = midtrans.order_payment_status(order_id)
    if verified is None:
        return 'not_started'
    transaction_id = verified.get('transaction_id')
    if not isinstance(transaction_id, str):
        raise PaymentMismatch('Identity mismatch')
    return apply_verified(order_id, transaction_id, verified)
