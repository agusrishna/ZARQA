"""One atomic stock transition per order, including scheduler expiry."""
import time
from decimal import Decimal, InvalidOperation

from google.cloud import firestore
from shared.firestore_client import db
from services.loyalty import stage_refund
from shared.transactions import transact
from services.flash_sale import release_patch
from services.stock_service import find_variant, with_permanent_deduction, with_reserved_delta
from services.warehouses import order_warehouse

SETTLED_STATUSES = {'settlement', 'capture'}
TERMINAL_FAILURE_STATUSES = {'expire', 'cancel', 'deny'}


class PaymentMismatch(ValueError):
    pass


def provider_order_id(order: dict) -> str:
    """The Midtrans order id of the order's current payment attempt."""
    return (order.get('payment') or {}).get('provider_order_id') or order['id']


def known_provider_ids(order: dict) -> set:
    payment = order.get('payment') or {}
    return {provider_order_id(order), *payment.get('previous_provider_order_ids', [])}


def _apply(transaction, order_id, transaction_id, status, amount, scheduled, manual=False,
           provider_id=None, source=None, extra=None):
    order_ref = db.collection('orders').document(order_id)
    order = order_ref.get(transaction=transaction).to_dict()
    if not order:
        raise PaymentMismatch('Unknown order')
    paid = status in SETTLED_STATUSES
    if provider_id is not None:
        order.setdefault('id', order_id)
        if provider_id not in known_provider_ids(order):
            raise PaymentMismatch('Unknown payment attempt')
        # A closed earlier attempt must not cancel an order that is being paid
        # another way; only the current attempt can end it unpaid.
        if not paid and provider_id != provider_order_id(order):
            return
    if scheduled:
        if not manual and order.get('reservation_expires_at', float('inf')) > time.time():
            return
    else:
        try:
            if Decimal(str(amount)) != order['financials']['total']:
                raise PaymentMismatch('Amount mismatch')
        except InvalidOperation as exc:
            raise PaymentMismatch('Invalid amount') from exc
    if not paid and status not in TERMINAL_FAILURE_STATUSES:
        return
    ledger = db.collection('processed_webhooks').document(transaction_id)
    event = ledger.get(transaction=transaction).to_dict()
    if event and event.get('orderId', order_id) != order_id:
        raise PaymentMismatch('Transaction already assigned')
    current = order['payment']['status']
    if current != 'pending' or event:
        if paid and current != 'paid' and source != 'cod':
            transaction.set(db.collection('payment_reconciliation').document(transaction_id), {
                'orderId': order_id, 'reason': 'late_payment', 'status': current,
                'updatedAt': firestore.SERVER_TIMESTAMP, 'resolution': firestore.DELETE_FIELD,
            }, merge=True)
        return

    voucher_refs = []
    for code in filter(None, (order.get('voucherCode'), order.get('shippingVoucherCode'))):
        voucher_ref = db.collection('vouchers').document(code)
        voucher = voucher_ref.get(transaction=transaction).to_dict() or {}
        reserved = voucher.get('reservedCount')
        redeemed = voucher.get('redeemedCount', 0)
        if type(reserved) is not int or reserved < 1 or type(redeemed) is not int or redeemed < 0:
            raise ValueError('Inconsistent voucher reservation')
        voucher_refs.append(voucher_ref)

    changes = {}
    flash_back = {}
    for item in order['items']:
        pid, sku, qty = item['productId'], item['sku'], item['quantity']
        if pid not in changes:
            ref = db.collection('products').document(pid)
            product = ref.get(transaction=transaction).to_dict() or {}
            changes[pid] = ref, product.get('variants', []), 0
            if not paid:
                # A released reservation gives its flash sale quota back.
                flash_back[pid] = release_patch(product, [i for i in order['items'] if i['productId'] == pid])
        ref, variants, count = changes[pid]
        variant = find_variant(variants, sku)
        if not variant or not 0 < qty <= variant['reserved'] <= variant['stock']:
            raise ValueError('Inconsistent reservation')
        updated = (with_permanent_deduction(variants, sku, qty, order_warehouse(order)) if paid
                   else with_reserved_delta(variants, sku, -qty, order_warehouse(order)))
        changes[pid] = ref, updated, count + qty

    now = firestore.SERVER_TIMESTAMP
    for pid, (ref, variants, count) in changes.items():
        patch = {'variants': variants}
        patch.update(flash_back.get(pid, {}))
        if paid:
            patch['soldCount'] = firestore.Increment(count)
        transaction.update(ref, patch)
    for voucher_ref in voucher_refs:
        voucher_patch = {'reservedCount': firestore.Increment(-1)}
        if paid:
            voucher_patch['redeemedCount'] = firestore.Increment(1)
        transaction.update(voucher_ref, voucher_patch)
    if not paid:
        stage_refund(db, transaction, order)
    patch = {'updatedAt': now, 'status': 'paid' if paid else 'cancelled',
             'payment.status': 'paid' if paid else ('expired' if status == 'expire' else 'failed')}
    if not scheduled:
        patch['payment.transaction_id'] = transaction_id
    if paid:
        patch['payment.paid_at'] = now
        minutes = (order.get('shipping') or {}).get('auto_call_minutes')
        if type(minutes) is int and minutes > 0 and not order.get('preorder'):
            patch['shipping.auto_pickup_at'] = time.time() + minutes * 60
    if extra:
        patch.update(extra)
    transaction.update(order_ref, patch)
    transaction.set(ledger, {'transactionId': transaction_id, 'orderId': order_id,
                             'source': source or ('owner' if manual else ('scheduler' if scheduled else 'midtrans')),
                             'processedAt': now, 'rawStatus': status})


def _settle(*args):
    # Orders for one product queue here when they are paid together. Keep trying
    # as long as checkout does, so a payment does not wait for the provider to resend it.
    return transact(_apply, *args, attempts=8)


def _record_instructions(transaction, order_id, transaction_id, details, provider_id=None):
    ref = db.collection('orders').document(order_id)
    order = ref.get(transaction=transaction).to_dict()
    if not order or order['payment']['status'] != 'pending':
        return
    order.setdefault('id', order_id)
    if provider_id is not None and provider_id != provider_order_id(order):
        return
    payment = order['payment']
    if payment.get('instructions_transaction_id') == transaction_id:
        # The Status API leaves out the QR and app links the charge gave.
        details = {**(payment.get('instructions') or {}), **details}
    transaction.update(ref, {'payment.instructions': details,
                             'payment.instructions_transaction_id': transaction_id,
                             'updatedAt': firestore.SERVER_TIMESTAMP})


def record_instructions(order_id, transaction_id, details, provider_id=None):
    """Keep how to pay a pending order; never touches a settled or cancelled one."""
    if details:
        transact(_record_instructions, order_id, transaction_id, details, provider_id)


def apply_webhook(order_id, transaction_id, transaction_status, gross_amount, provider_id=None):
    _settle(order_id, transaction_id,
            transaction_status, gross_amount, False, False, provider_id)


def confirm_cod_order(order_id):
    """Sell a COD order's goods now; the money comes with the delivery."""
    _settle(order_id, 'cod-' + order_id, 'settlement', None, True, True, None, 'cod', {
        'payment.status': 'cod', 'payment.confirmed_at': firestore.SERVER_TIMESTAMP,
        'payment.paid_at': firestore.DELETE_FIELD, 'reservation_expires_at': firestore.DELETE_FIELD})


def cancel_by_buyer(order_id, reason):
    """Release an unpaid order the buyer cancelled. A paid or closed order is left as it is."""
    _settle(order_id, 'buyer-cancel-' + order_id, 'cancel', None, True, True,
            None, 'buyer', {'cancellation': {'by': 'buyer', 'reason': reason, 'at': firestore.SERVER_TIMESTAMP}})


def expire_order(order_id):
    _settle(order_id, 'expiry-' + order_id,
            'expire', None, True)
