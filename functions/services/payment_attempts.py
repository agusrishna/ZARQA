"""Pay an order without leaving ZARQA, switch its payment method, or cancel it unpaid.

Midtrans never reuses an order id, so each payment method the buyer picks
after the first live transaction becomes a new attempt, ``<order id>-<n>``.
An attempt is closed at Midtrans (and read back as closed) before the next
one opens, so the buyer can never hold two payable bills for one order. A
closed attempt can no longer cancel the order: only the current one can.
"""
import re
import time

from google.cloud import firestore

from adapters import midtrans
from services.checkout_service import order_result, snap_items
from services.cod import CodError, cancel_cod
from services.payment_status import NotYourOrder, apply_verified, enabled_payments, instructions
from services.webhook_ledger import cancel_by_buyer, provider_order_id
from shared.firestore_client import db

# A new bill needs this long before the stock reservation ends.
MIN_PAYMENT_MINUTES = 15
MAX_ATTEMPTS = 6
PAID = {'settlement', 'capture'}
CLOSED = {'expire', 'cancel', 'deny', 'failure'}
CANCEL_REASONS = {
    'change_address': 'Ingin mengubah alamat pengiriman',
    'change_items': 'Ingin mengubah pesanan (ukuran, warna, jumlah)',
    'change_payment': 'Ingin mengganti metode pembayaran',
    'voucher': 'Ingin memakai voucher',
    'not_needed': 'Tidak jadi membeli',
    'other': 'Lainnya',
}
_PROVIDER_ID = re.compile(r'(.+)-(\d{1,2})')


class PaymentActionError(Exception):
    """A refusal the buyer can read."""


def attempt_provider_id(order_id: str, attempt: int) -> str:
    return order_id if attempt <= 1 else f'{order_id}-{attempt}'


def split_provider_id(provider_id: str) -> str:
    """ZARQA's order id for a Midtrans order id."""
    match = _PROVIDER_ID.fullmatch(provider_id)
    if match and match.group(1).startswith('ORD-'):
        return match.group(1)
    return provider_id


def _customer(result: dict) -> dict:
    first, _, last = result['customer_name'].partition(' ')
    return {'first_name': first, 'last_name': last, 'phone': result['phone']}


def start_payment(order_id: str, channel: str | None, result: dict, provider_id: str | None = None) -> dict:
    """Open a bill for the order on the chosen channel. Returns the Snap token for cards."""
    provider_id = provider_id or order_id
    common = {
        'payment.snap_rejected': firestore.DELETE_FIELD,
        'payment.snap_error': firestore.DELETE_FIELD,
        **({'payment.channel': channel} if channel else {}),
    }
    ref = db.collection('orders').document(order_id)
    if channel in midtrans.CORE_CHANNELS:
        body = midtrans.charge(provider_id, channel, result['total'], snap_items(result), _customer(result),
                               result['reservation_expires_at'])
        ref.update({**common,
                    'payment.instructions': instructions(body),
                    'payment.instructions_transaction_id': body.get('transaction_id'),
                    'payment.snap_token': firestore.DELETE_FIELD})
        return {'snap_token': None}
    snap = midtrans.create_snap_transaction(
        order_id=provider_id, gross_amount=result['total'], item_details=snap_items(result),
        customer_details=_customer(result), reservation_expires_at=result.get('reservation_expires_at'),
        enabled_payments=enabled_payments(channel),
    )
    ref.update({**common, 'payment.snap_token': snap['token']})
    return {'snap_token': snap['token']}


def _provider_status(provider_id: str) -> dict | None:
    if midtrans.IS_MOCK:
        return None
    return midtrans.order_payment_status(provider_id)


def _close(order_id: str, provider_id: str) -> str:
    """Make sure an attempt can no longer be paid. Returns 'none', 'closed' or 'paid'."""
    verified = _provider_status(provider_id)
    if verified is None:
        return 'none'
    status = str(verified.get('transaction_status', '')).lower()
    if status == 'pending':
        midtrans.expire_transaction(provider_id)
        verified = _provider_status(provider_id) or {}
        status = str(verified.get('transaction_status', '')).lower()
    if status in PAID:
        apply_verified(order_id, verified['transaction_id'], verified, provider_id)
        return 'paid'
    if status in CLOSED:
        return 'closed'
    raise PaymentActionError('Pembayaran sebelumnya belum bisa ditutup. Coba lagi beberapa saat lagi.')


def _load(uid: str, order_id: str) -> tuple:
    ref = db.collection('orders').document(order_id)
    order = ref.get().to_dict()
    if not order or order.get('userId') != uid:
        raise NotYourOrder(order_id)
    order['id'] = order_id
    if order.get('status') != 'awaiting_payment' or order['payment'].get('status') != 'pending':
        raise PaymentActionError('Pesanan ini sudah tidak menunggu pembayaran.')
    return ref, order


def _finish_closing(ref, order: dict) -> str | None:
    """Close an earlier attempt a previous switch could not confirm closed."""
    closing = order['payment'].get('closing_provider_order_id')
    if not closing:
        return None
    if _close(order['id'], closing) == 'paid':
        return 'paid'
    ref.update({'payment.closing_provider_order_id': firestore.DELETE_FIELD})
    return None


def change_method(uid: str, order_id: str, channel, now: float | None = None) -> str:
    """Switch an unpaid order to another channel. Returns 'started' or 'paid'."""
    enabled_payments(channel)
    if not channel:
        raise ValueError('Metode pembayaran tidak dikenal')
    ref, order = _load(uid, order_id)
    if order['payment'].get('method') == 'cod':
        raise PaymentActionError('Metode pesanan COD tidak bisa diganti. Batalkan lalu pesan ulang.')
    now = time.time() if now is None else now
    if order.get('reservation_expires_at', 0) - now < MIN_PAYMENT_MINUTES * 60:
        raise PaymentActionError('Waktu pembayaran hampir habis, jadi metode tidak bisa diganti lagi.')
    if _finish_closing(ref, order) == 'paid':
        return 'paid'
    payment = order['payment']
    current = provider_order_id(order)
    verified = _provider_status(current)
    status = str((verified or {}).get('transaction_status', '')).lower()
    if status in PAID:
        apply_verified(order_id, verified['transaction_id'], verified, current)
        return 'paid'
    if verified is None:
        target = current
    else:
        attempt = int(payment.get('attempt') or 1) + 1
        if attempt > MAX_ATTEMPTS:
            raise PaymentActionError('Metode pembayaran sudah terlalu sering diganti. Hubungi tim ZARQA.')
        target = attempt_provider_id(order_id, attempt)
        # Move to the new attempt first, so the closing notice of the old one
        # cannot cancel the order.
        patch = {'payment.attempt': attempt, 'payment.provider_order_id': target,
                 'payment.previous_provider_order_ids': firestore.ArrayUnion([current]),
                 'payment.instructions': firestore.DELETE_FIELD,
                 'payment.snap_token': firestore.DELETE_FIELD,
                 'updatedAt': firestore.SERVER_TIMESTAMP}
        if status not in CLOSED:
            patch['payment.closing_provider_order_id'] = current
        ref.update(patch)
        if status not in CLOSED:
            order['payment']['closing_provider_order_id'] = current
            if _finish_closing(ref, order) == 'paid':
                return 'paid'
    start_payment(order_id, channel, order_result(order), target)
    return 'started'


def cancel_order(uid: str, order_id: str, reason) -> str:
    """Cancel an unpaid order for the buyer. Returns 'cancelled' or 'paid'."""
    if reason not in CANCEL_REASONS:
        raise ValueError('Pilih alasan pembatalan')
    current = db.collection('orders').document(order_id).get().to_dict() or {}
    if current.get('userId') == uid and (current.get('payment') or {}).get('status') == 'cod':
        try:
            return cancel_cod(order_id, 'buyer', reason, uid)
        except CodError as error:
            raise PaymentActionError(str(error)) from None
    ref, order = _load(uid, order_id)
    if _finish_closing(ref, order) == 'paid':
        return 'paid'
    # Kept even if Midtrans's closing notice cancels the order first.
    ref.update({'cancellation': {'by': 'buyer', 'reason': reason, 'at': firestore.SERVER_TIMESTAMP}})
    if _close(order_id, provider_order_id(order)) == 'paid':
        ref.update({'cancellation': firestore.DELETE_FIELD})
        return 'paid'
    cancel_by_buyer(order_id, reason)
    return 'cancelled'
