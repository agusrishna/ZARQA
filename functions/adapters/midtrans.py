"""Midtrans Snap API adapter. Falls back to mock responses when
MIDTRANS_SERVER_KEY is unset. Real-call shapes match
https://docs.midtrans.com/reference/snap-api-overview.
"""
import base64
import hashlib
import hmac
import re
import time
from datetime import datetime, timedelta, timezone

import requests

from shared.config import MIDTRANS_IS_PRODUCTION, MIDTRANS_SERVER_KEY, MIDTRANS_SIGNATURE_SECRET_KEY

SNAP_URL = (
    'https://app.midtrans.com/snap/v1/transactions'
    if MIDTRANS_IS_PRODUCTION
    else 'https://app.sandbox.midtrans.com/snap/v1/transactions'
)
IS_MOCK = not MIDTRANS_SERVER_KEY


class SnapRejected(Exception):
    """Midtrans answered a Snap request with 4xx: no transaction was created."""

    def __init__(self, status: int, messages: list[str]):
        super().__init__(f'Snap rejected ({status}): ' + '; '.join(messages))
        self.status = status
        self.messages = messages


def _error_messages(resp) -> list[str]:
    """Why Midtrans refused: Snap sends error_messages, Core API status_message, the
    gateway (bad key, or a key without permission for the product) only error."""
    try:
        body = resp.json()
    except ValueError:
        return []
    if not isinstance(body, dict):
        return []
    raw = []
    for field in ('error_messages', 'validation_messages', 'status_message', 'error'):
        value = body.get(field)
        raw += value if isinstance(value, list) else [value] if isinstance(value, str) else []
    return [re.sub(r'[^\x20-\x7e]', '', str(m))[:160] for m in raw[:3]]
STATUS_HOST = 'api.midtrans.com' if MIDTRANS_IS_PRODUCTION else 'api.sandbox.midtrans.com'
# Snap closes this long before the stock reservation ends, so a payment
# cannot arrive after the scheduler has released the items.
SNAP_EXPIRY_MARGIN_MINUTES = 10
JAKARTA = timezone(timedelta(hours=7))


def snap_expiry(reservation_expires_at: float, now: float | None = None) -> dict:
    now = time.time() if now is None else now
    minutes = int((reservation_expires_at - now) // 60) - SNAP_EXPIRY_MARGIN_MINUTES
    if minutes < 1:
        raise ValueError('Reservation ends before payment can start')
    return {
        'start_time': datetime.fromtimestamp(now, JAKARTA).strftime('%Y-%m-%d %H:%M:%S +0700'),
        'unit': 'minute',
        'duration': minutes,
    }


def _auth_header() -> dict:
    token = base64.b64encode(f'{MIDTRANS_SERVER_KEY}:'.encode()).decode()
    # Core API also answers 403 when the server key has no Core API permission
    # (Midtrans dashboard, Settings > Access Keys).
    return {'Authorization': f'Basic {token}', 'Content-Type': 'application/json', 'Accept': 'application/json'}


def create_snap_transaction(order_id: str, gross_amount: int, item_details: list[dict], customer_details: dict,
                            reservation_expires_at: float | None = None,
                            enabled_payments: list[str] | None = None) -> dict:
    if IS_MOCK:
        return {
            'token': f'MOCK-SNAP-{order_id}',
            'redirect_url': f'https://mock.midtrans.local/snap/{order_id}',
        }

    payload = {
        'transaction_details': {'order_id': order_id, 'gross_amount': gross_amount},
        'item_details': item_details,
        'customer_details': customer_details,
    }
    if reservation_expires_at is not None:
        payload['expiry'] = snap_expiry(reservation_expires_at)
    if enabled_payments:
        # Snap opens straight on the channel the buyer chose at checkout.
        payload['enabled_payments'] = enabled_payments
    resp = requests.post(SNAP_URL, headers=_auth_header(), json=payload, timeout=10)
    if 400 <= resp.status_code < 500:
        raise SnapRejected(resp.status_code, _error_messages(resp))
    resp.raise_for_status()
    return resp.json()


# Core API payloads for each channel the buyer can pay without leaving ZARQA.
# Cards keep Snap, which runs the 3-D Secure check.
CORE_CHANNELS = {
    'bca_va': {'payment_type': 'bank_transfer', 'bank_transfer': {'bank': 'bca'}},
    'bni_va': {'payment_type': 'bank_transfer', 'bank_transfer': {'bank': 'bni'}},
    'bri_va': {'payment_type': 'bank_transfer', 'bank_transfer': {'bank': 'bri'}},
    'permata_va': {'payment_type': 'bank_transfer', 'bank_transfer': {'bank': 'permata'}},
    'mandiri_bill': {'payment_type': 'echannel', 'echannel': {'bill_info1': 'Pembayaran:', 'bill_info2': 'ZARQA'}},
    'qris': {'payment_type': 'qris', 'qris': {'acquirer': 'gopay'}},
    'gopay': {'payment_type': 'gopay'},
    'shopeepay': {'payment_type': 'shopeepay'},
    'indomaret': {'payment_type': 'cstore', 'cstore': {'store': 'indomaret', 'message': 'ZARQA'}},
    'alfamart': {'payment_type': 'cstore', 'cstore': {'store': 'alfamart', 'alfamart_free_text_1': 'ZARQA'}},
}
CHARGE_URL = f'https://{STATUS_HOST}/v2/charge'


def core_expiry(reservation_expires_at: float, now: float | None = None) -> dict:
    snap = snap_expiry(reservation_expires_at, now)
    return {'order_time': snap['start_time'], 'expiry_duration': snap['duration'], 'unit': 'minute'}


def charge(order_id: str, channel: str, gross_amount: int, item_details: list[dict], customer_details: dict,
           reservation_expires_at: float) -> dict:
    """Create a Core API transaction. Raises SnapRejected when Midtrans refuses it outright."""
    if channel not in CORE_CHANNELS:
        raise ValueError('Channel needs Snap')
    if IS_MOCK:
        return {'order_id': order_id, 'transaction_id': f'MOCK-{order_id}', 'transaction_status': 'pending',
                'payment_type': CORE_CHANNELS[channel]['payment_type'],
                'va_numbers': [{'bank': 'bca', 'va_number': '12345678901'}]}
    payload = {
        **CORE_CHANNELS[channel],
        'transaction_details': {'order_id': order_id, 'gross_amount': gross_amount},
        'item_details': item_details,
        'customer_details': customer_details,
        'custom_expiry': core_expiry(reservation_expires_at),
    }
    resp = requests.post(CHARGE_URL, headers=_auth_header(), json=payload, timeout=15)
    if 400 <= resp.status_code < 500:
        raise SnapRejected(resp.status_code, _error_messages(resp))
    resp.raise_for_status()
    body = resp.json()
    # Core API also reports refusals in the body with HTTP 200.
    code = str(body.get('status_code', ''))
    if code.startswith('4'):
        raise SnapRejected(int(code), _error_messages(resp))
    if code not in ('200', '201') or body.get('order_id') != order_id:
        raise requests.HTTPError(f'Unexpected charge response {code}')
    return body


def expire_transaction(order_id: str) -> None:
    """Close a pending transaction so its VA, QR or code can no longer be paid."""
    if IS_MOCK:
        return
    resp = requests.post(f'https://{STATUS_HOST}/v2/{order_id}/expire', headers=_auth_header(), timeout=10)
    if resp.status_code >= 500:
        resp.raise_for_status()
    # The caller reads the status afterwards, so a refusal (already paid or
    # already closed) is decided there, not here.


def refund(transaction_id: str, refund_key: str, amount: int, reason: str) -> dict:
    """Ask for a refund. Returns Midtrans' answer, refusals included; raises when there is none."""
    resp = requests.post(f'https://{STATUS_HOST}/v2/{transaction_id}/refund', headers=_auth_header(),
                         json={'refund_key': refund_key, 'amount': amount, 'reason': reason[:255]}, timeout=20)
    if resp.status_code >= 500:
        resp.raise_for_status()
    messages = _error_messages(resp)
    if resp.status_code >= 400:
        return {'status_code': str(resp.status_code), 'messages': messages}
    body = resp.json()
    return {**body, 'messages': messages}


def verify_signature(order_id: str, status_code: str, gross_amount: str, signature_key: str) -> bool:
    if IS_MOCK:
        return True

    # Existing Midtrans integrations may still share the old server key and
    # signature secret. New keys use a separate Signature Secret Key.
    secret = MIDTRANS_SIGNATURE_SECRET_KEY or MIDTRANS_SERVER_KEY
    expected = hashlib.sha512(f'{order_id}{status_code}{gross_amount}{secret}'.encode()).hexdigest()
    # Constant-time comparison: `==` on strings short-circuits at the first
    # differing byte, leaking how much of the expected signature matched via
    # response timing. hmac.compare_digest is timing-safe.
    return hmac.compare_digest(expected, signature_key)


def transaction_status(transaction_id: str) -> dict:
    resp = requests.get(f'https://{STATUS_HOST}/v2/{transaction_id}/status', headers=_auth_header(), timeout=10)
    resp.raise_for_status()
    return resp.json()


def order_payment_status(order_id: str) -> dict | None:
    """Midtrans status for an order, or None when no transaction exists for it."""
    resp = requests.get(f'https://{STATUS_HOST}/v2/{order_id}/status', headers=_auth_header(),
                        timeout=8, allow_redirects=False)
    if resp.status_code == 404:
        return None
    resp.raise_for_status()
    body = resp.json()
    # The Status API may also report a missing transaction in the body.
    if str(body.get('status_code')) == '404':
        return None
    return body
