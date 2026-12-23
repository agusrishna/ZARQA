import datetime
import hmac
import time
import logging
import os
import re
from urllib.parse import urlparse
import secrets
from google.cloud.firestore_v1.base_query import FieldFilter

from firebase_functions import firestore_fn, https_fn, options, scheduler_fn
from firebase_admin import auth as admin_auth
from google.cloud import firestore

from shared.auth_guard import require_role
from shared.role_claim import STAFF_ROLES, assign_zarqa_roles, validate_roles, ROLES_CLAIM
from shared.config import BITESHIP_WEBHOOK_SECRET, PRODUCTION_PROVIDER_SECRETS, STAGING_PROVIDER_SECRETS
from shared.firestore_client import database_id, db, is_production, is_staging
from services.broadcasts import send_broadcast
from services.product_alerts import deliver_product_alerts
from services.loyalty import earn_for_order, expire_inactive, take_back_for_refund
from services.cart_reminders import send_cart_reminders
from services.attribution import record_order_attribution
from services.visit_analytics import AnalyticsError, record_events
from adapters import biteship, midtrans, vertex
from services.checkout_timing import CheckoutTiming
from services.checkout_service import CheckoutError, ShippingQuoteChangedError, run_checkout, shipment_items, choose_origin
from services.stock_service import InsufficientStockError
from services.stats_service import apply_paid_order_stats
from services.review_service import apply_review_created
from services.return_inventory import record_inventory
from services.returns_service import BUYER_STEPS, ReturnError, advance_return, clean_appeal, clean_claim, request_return, resolve_return, review_return
from services.pickup_service import call_due_drivers, request_order_pickup
from services.cod import CodError, cancel_cod, confirm_cod
from services.shipment_followup import FollowupError, never_collected, resolve_returned_shipment
from services.refunds import RefundError, confirm_manual, retry_refund, try_refund
from services.return_settings import load_return_settings
from services.order_automation import run_order_automation
from services.account_deletion import deletion_requested, process_deletions
from services.parcel_return import ParcelError, record_parcel_stock
from services.bulk_labels import check_labels, provider_label_id, start_labels
from services.shipment_sync import (
    ConcurrentShipmentUpdate, reconcile_shipment, recover_due_shipments, sync_shipping_notice,
)
from services.webhook_ledger import PaymentMismatch
from services.payment_status import NotYourOrder, apply_verified, enabled_payments, refresh as refresh_payment
from services.payment_recovery import settle_expired_order
from services.payment_attempts import (
    PaymentActionError, cancel_order, change_method, split_provider_id, start_payment,
)
from services.buyer_notifications import deliver_order_notices, purge_old_notices
from services.order_chat import record_message, record_shop_message
from services.product_schedule import publish_due_products
from services.push import forget_devices
from services.finance_auto import on_order_change as record_order_costs
from services.promo_planner import KINDS as PROMO_KINDS, apply_plan, dismiss_plan, plan_now, run_promo_rounds
from services.ai_assist import AssistError, answer_question, draft_reply
from services.audit_log import purge_old_audit, record_action, record_write
from services.stock_history import purge_old_stock_history, record_stock_changes, refresh_low_stock
from services.stock_count import StockCountError, record_stock_count
from services.customer_summary import apply_customer_events
from services.staff_notifications import deliver_staff_order_notices, purge_old_staff_notices
from services.shipping_settings import load_shipping_settings, needs_point
from services.warehouses import with_origin
from services.payment_review import ReviewError, resolve_payment_review

STAGING_RUNTIME_SERVICE_ACCOUNT = 'zarqa-staging-functions@zarqa-erp-system.iam.gserviceaccount.com'
PRODUCTION_RUNTIME_SERVICE_ACCOUNT = 'zarqa-functions@zarqa-webshop.iam.gserviceaccount.com'

# Staging shares the Firebase project with other apps, so its Functions run as a
# dedicated identity instead of the project-wide default compute account, and
# reads only the staging provider secrets from Secret Manager.
if is_staging:
    options.set_global_options(
        region='us-central1',
        service_account=STAGING_RUNTIME_SERVICE_ACCOUNT,
        secrets=list(STAGING_PROVIDER_SECRETS),
    )
elif is_production:
    options.set_global_options(
        region='us-central1',
        service_account=PRODUCTION_RUNTIME_SERVICE_ACCOUNT,
        secrets=list(PRODUCTION_PROVIDER_SECRETS),
    )
else:
    options.set_global_options(region='us-central1')


@https_fn.on_request()
def healthcheck(req: https_fn.Request) -> https_fn.Response:
    return https_fn.Response('ok', status=200)


@https_fn.on_call()
def calculate_shipping(req: https_fn.CallableRequest) -> dict:
    items = req.data.get('items', [])
    destination_district_id = req.data.get('destination_district_id')
    if not items or not destination_district_id:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message='items and destination_district_id are required',
        )

    try:
        packages = shipment_items(items)
        origin = choose_origin(items)
    except CheckoutError as exc:
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.INVALID_ARGUMENT, str(exc)) from exc

    try:
        settings = with_origin(load_shipping_settings(db=db), origin)
        couriers = biteship.get_rates(destination_district_id, packages, *([settings, req.data.get('destination_point')] if settings else []))
    except biteship.BiteshipError as exc:
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.FAILED_PRECONDITION, str(exc)) from exc
    return {'couriers': couriers, 'needsPoint': needs_point(settings, req.data.get('destination_point'))}


@https_fn.on_call(timeout_sec=10)
def track_visit(req: https_fn.CallableRequest) -> dict:
    """Anonymous storefront visit and funnel events; see services/visit_analytics.py."""
    origin = ''
    try:
        origin = urlparse(req.raw_request.headers.get('Origin', '')).hostname or ''
    except Exception:  # noqa: BLE001 - a missing header only affects the direct channel
        origin = ''
    try:
        changed = record_events(db, req.data, own_host=origin or None)
    except AnalyticsError as exc:
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.INVALID_ARGUMENT, str(exc)) from exc
    return {'counted': changed}


@https_fn.on_call(timeout_sec=15)
def search_areas(req: https_fn.CallableRequest) -> dict:
    # Signed-in buyers only: live Maps searches count against the provider quota.
    if not req.auth:
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.UNAUTHENTICATED, 'Masuk untuk mencari wilayah.')
    try:
        query = req.data.get('query') if isinstance(req.data, dict) else None
        return {'areas': biteship.search_areas(query)}
    except biteship.BiteshipError as exc:
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.INVALID_ARGUMENT, str(exc)) from exc
    except biteship.requests.RequestException as exc:
        logging.warning('Biteship area search failed: %s', type(exc).__name__)
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.UNAVAILABLE,
                                  'Pencarian wilayah sedang tidak tersedia. Coba lagi.') from exc


@https_fn.on_call()
def checkout_payment(req: https_fn.CallableRequest) -> dict:
    if req.auth is None:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.UNAUTHENTICATED,
            message='Login is required to checkout.',
        )

    items = req.data.get('items', [])
    shipping = req.data.get('shipping')
    courier = req.data.get('courier')
    voucher_code = req.data.get('voucherCode') or None
    payment_channel = req.data.get('paymentChannel') or None
    cod = payment_channel == 'cod'
    try:
        if not cod:
            enabled_payments(payment_channel)
    except ValueError as exc:
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.INVALID_ARGUMENT, str(exc)) from exc
    if (midtrans.IS_MOCK or biteship.IS_MOCK) and os.getenv('FUNCTIONS_EMULATOR') != 'true':
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                                  'Provider pembayaran atau pengiriman belum dikonfigurasi.')
    if not items or not shipping or not courier:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message='items, shipping and courier are required',
        )

    if deletion_requested(req.auth.uid):
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                                  'Akun ini sedang diproses untuk dihapus. Batalkan dulu di Pengaturan Akun sebelum belanja.')

    timing = CheckoutTiming(os.getenv('ZARQA_CHECKOUT_TIMINGS') == 'true')

    def response(order_id, token):
        result = {'orderId': order_id, 'snap_token': token, 'channel': payment_channel}
        if timing.enabled:
            logging.info('Checkout stage timings %s', timing.stages)
            if os.getenv('FUNCTIONS_EMULATOR') == 'true' and os.getenv('GCLOUD_PROJECT') == 'demo-zarqa':
                result['_timing'] = timing.stages
        return result

    try:
        result = run_checkout(
            req.auth.uid, items, shipping, courier, req.data.get('destination_district_id'), voucher_code,
            req.data.get('requestId'), req.data.get('expectedTotal'), timing=timing,
            points=req.data.get('points') or None,
            shipping_voucher_code=req.data.get('shippingVoucherCode') or None, cod=cod,
        )
    except InsufficientStockError as exc:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            message=f'Stok tidak cukup untuk SKU {exc.sku}',
        )
    except ShippingQuoteChangedError as exc:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            message=str(exc),
            details={'reason': 'SHIPPING_QUOTE_CHANGED'},
        ) from exc
    except (CheckoutError, biteship.BiteshipError) as exc:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            message=str(exc),
        )

    order_id = result['order_id']
    try:
        record_order_attribution(db, order_id, req.data.get('attribution'), int(time.time() * 1000))
    except Exception:  # noqa: BLE001 - attribution must never block payment
        logging.exception('Could not record attribution for %s', order_id)
    if cod:
        # If this fails the order stays unplaced: a retry finishes it, or its stock is released in time.
        try:
            confirm_cod(order_id)
        except CodError as exc:
            raise https_fn.HttpsError(https_fn.FunctionsErrorCode.FAILED_PRECONDITION, str(exc)) from exc
        return response(order_id, None)
    if result.get('replayed'):
        return response(order_id, result.get('snap_token'))

    try:
        with timing.measure('payment_provider'):
            started = start_payment(order_id, payment_channel, result)

    except midtrans.SnapRejected as exc:
        # Nothing was created at Midtrans, so the buyer may try again (another
        # channel) on the same order while its stock is still reserved.
        logging.warning('Midtrans rejected Snap for %s (channel %s): %s', order_id, payment_channel, exc)
        db.collection('orders').document(order_id).update({
            'payment.snap_rejected': True,
            'payment.snap_error': '; '.join(exc.messages)[:300],
        })
        raise https_fn.HttpsError(
            https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            'Metode pembayaran ini belum bisa dipakai. Pilih metode lain lalu tekan Buat Pesanan lagi.',
            details={'reason': 'PAYMENT_CHANNEL_REJECTED', 'orderId': order_id},
        ) from exc
    except Exception as exc:
        logging.exception('Snap transaction for %s is unconfirmed', order_id)
        db.collection('payment_reconciliation').document(order_id).set({
            'orderId': order_id, 'reason': 'snap_unconfirmed', 'updatedAt': firestore.SERVER_TIMESTAMP,
            'resolution': firestore.DELETE_FIELD,
        }, merge=True)
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.UNAVAILABLE,
                                  f'Periksa pesanan {order_id}. Pembayaran belum terkonfirmasi.') from exc

    return response(order_id, started['snap_token'])


@https_fn.on_request()
def midtrans_webhook(req: https_fn.Request) -> https_fn.Response:
    body = req.get_json(silent=True)
    if not isinstance(body, dict):
        return https_fn.Response('Invalid payload', status=400)
    order_id = body.get('order_id')
    transaction_id = body.get('transaction_id')
    if not all(isinstance(x, str) and re.fullmatch(r'[a-zA-Z0-9_-]{1,128}', x)
               for x in (order_id, transaction_id)):
        return https_fn.Response('Invalid identifiers', status=400)
    if midtrans.IS_MOCK and os.getenv('FUNCTIONS_EMULATOR') != 'true':
        return https_fn.Response('Provider unavailable', status=503)
    if not midtrans.verify_signature(order_id, str(body.get('status_code', '')),
                                     str(body.get('gross_amount', '')), str(body.get('signature_key', ''))):
        return https_fn.Response('Forbidden', status=403)
    try:
        verified = body if midtrans.IS_MOCK else midtrans.transaction_status(transaction_id)
        # A later payment attempt carries its own Midtrans order id.
        apply_verified(split_provider_id(order_id), transaction_id, verified, order_id)
    except PaymentMismatch as exc:
        db.collection('payment_reconciliation').document(transaction_id).set({
            'orderId': order_id, 'reason': str(exc), 'updatedAt': firestore.SERVER_TIMESTAMP,
            'resolution': firestore.DELETE_FIELD,
        }, merge=True)
        return https_fn.Response('Review required', status=409)
    except Exception:
        logging.exception('Payment processing failed for %s', order_id)
        return https_fn.Response('Retry', status=503)
    return https_fn.Response('OK', status=200)


@https_fn.on_call(timeout_sec=20)
def refresh_payment_status(req: https_fn.CallableRequest) -> dict:
    """The buyer asks Midtrans about their own pending order."""
    if req.auth is None:
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.UNAUTHENTICATED, 'Login is required.')
    order_id = req.data.get('orderId') if isinstance(req.data, dict) else None
    if not isinstance(order_id, str) or not re.fullmatch(r'[a-zA-Z0-9_-]{1,128}', order_id):
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.INVALID_ARGUMENT, 'orderId is required')
    try:
        return {'result': refresh_payment(req.auth.uid, order_id)}
    except NotYourOrder:
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.NOT_FOUND, 'Pesanan tidak ditemukan.')
    except PaymentMismatch as exc:
        db.collection('payment_reconciliation').document(order_id).set({
            'orderId': order_id, 'reason': str(exc), 'updatedAt': firestore.SERVER_TIMESTAMP,
            'resolution': firestore.DELETE_FIELD,
        }, merge=True)
        return {'result': 'review'}
    except midtrans.requests.RequestException as exc:
        logging.warning('Payment status lookup failed for %s: %s', order_id, type(exc).__name__)
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.UNAVAILABLE, 'Status pembayaran belum bisa dicek. Coba lagi.')


def _buyer_order_action(req: https_fn.CallableRequest, action):
    if req.auth is None:
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.UNAUTHENTICATED, 'Login is required.')
    data = req.data if isinstance(req.data, dict) else {}
    order_id = data.get('orderId')
    if not isinstance(order_id, str) or not re.fullmatch(r'[a-zA-Z0-9_-]{1,128}', order_id):
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.INVALID_ARGUMENT, 'orderId is required')
    try:
        return {'result': action(req.auth.uid, order_id, data)}
    except NotYourOrder:
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.NOT_FOUND, 'Pesanan tidak ditemukan.')
    except ValueError as exc:
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.INVALID_ARGUMENT, str(exc))
    except PaymentActionError as exc:
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.FAILED_PRECONDITION, str(exc))
    except midtrans.SnapRejected as exc:
        logging.warning('Midtrans rejected a payment for %s: %s', order_id, exc)
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                                  'Metode pembayaran ini belum bisa dipakai. Pilih metode lain.',
                                  details={'reason': 'PAYMENT_CHANNEL_REJECTED'})
    except PaymentMismatch as exc:
        db.collection('payment_reconciliation').document(order_id).set({
            'orderId': order_id, 'reason': str(exc), 'updatedAt': firestore.SERVER_TIMESTAMP,
            'resolution': firestore.DELETE_FIELD,
        }, merge=True)
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                                  'Pembayaran pesanan ini sedang diperiksa tim ZARQA.')
    except midtrans.requests.RequestException as exc:
        logging.warning('Payment action failed for %s: %s', order_id, type(exc).__name__)
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.UNAVAILABLE, 'Pembayaran belum bisa diproses. Coba lagi.')


@https_fn.on_call(timeout_sec=60)
def change_payment_method(req: https_fn.CallableRequest) -> dict:
    """The buyer picks another payment method for an unpaid order."""
    return _buyer_order_action(req, lambda uid, order_id, data: change_method(uid, order_id, data.get('channel')))


@https_fn.on_call(timeout_sec=60)
def cancel_unpaid_order(req: https_fn.CallableRequest) -> dict:
    """The buyer cancels an order they have not paid."""
    return _buyer_order_action(req, lambda uid, order_id, data: cancel_order(uid, order_id, data.get('reason')))


@firestore_fn.on_document_updated(document='orders/{orderId}', database=database_id)
def on_order_paid_aggregate(event: firestore_fn.Event) -> None:
    before = (event.data.before.to_dict() if event.data.before else None) or {}
    after = (event.data.after.to_dict() if event.data.after else None) or {}

    try:
        record_order_costs(db, event.params['orderId'], before, after)
    except Exception:
        logging.exception('Automatic cost entry failed')

    before_status = before.get('payment', {}).get('status')
    after_status = after.get('payment', {}).get('status')

    # Only fire on the transition into 'paid'. Guards against both duplicate
    # webhook-triggered updates and the trigger's own follow-up write below.
    if before_status == 'paid' or after_status != 'paid' or after.get('stats_applied'):
        return

    order_id = event.params['orderId']
    apply_paid_order_stats(order_id)


@firestore_fn.on_document_created(document='orders/{orderId}/messages/{messageId}', database=database_id)
def on_order_message_created(event: firestore_fn.Event) -> None:
    message = (event.data.to_dict() if event.data else None) or {}
    record_message(event.params['orderId'], event.params['messageId'], message)


@firestore_fn.on_document_created(document='zarqa_shop_chats/{buyerId}/messages/{messageId}', database=database_id)
def on_shop_message_created(event: firestore_fn.Event) -> None:
    message = (event.data.to_dict() if event.data else None) or {}
    record_shop_message(event.params['buyerId'], event.params['messageId'], message)


@firestore_fn.on_document_updated(document='orders/{orderId}', database=database_id)
def on_order_loyalty(event: firestore_fn.Event) -> None:
    before = (event.data.before.to_dict() if event.data.before else None) or {}
    after = (event.data.after.to_dict() if event.data.after else None) or {}
    earn_for_order(db, event.params['orderId'], before, after)
    take_back_for_refund(db, event.params['orderId'], before, after)


@firestore_fn.on_document_updated(document='orders/{orderId}', database=database_id)
def on_order_notify_buyer(event: firestore_fn.Event) -> None:
    before = (event.data.before.to_dict() if event.data.before else None) or {}
    after = (event.data.after.to_dict() if event.data.after else None) or {}
    deliver_order_notices(event.params['orderId'], before, after)


@firestore_fn.on_document_updated(document='products/{productId}', database=database_id)
def on_product_buyer_alerts(event: firestore_fn.Event) -> None:
    before = (event.data.before.to_dict() if event.data.before else None) or {}
    after = (event.data.after.to_dict() if event.data.after else None) or {}
    deliver_product_alerts(db, event.params['productId'], before, after)


@firestore_fn.on_document_written_with_auth_context(document='products/{productId}', database=database_id)
def on_product_audit(event: firestore_fn.AuthEvent) -> None:
    record_write(event, 'product', event.params['productId'])


@firestore_fn.on_document_written_with_auth_context(document='products/{productId}/costs/{costId}', database=database_id)
def on_product_cost_audit(event: firestore_fn.AuthEvent) -> None:
    record_write(event, 'product_cost', event.params['productId'])


@firestore_fn.on_document_written_with_auth_context(document='vouchers/{code}', database=database_id)
def on_voucher_audit(event: firestore_fn.AuthEvent) -> None:
    record_write(event, 'voucher', event.params['code'])


@firestore_fn.on_document_written_with_auth_context(document='zarqa_storefront/home', database=database_id)
def on_storefront_audit(event: firestore_fn.AuthEvent) -> None:
    record_write(event, 'storefront', 'home')


@firestore_fn.on_document_written_with_auth_context(document='zarqa_storefront/home/campaigns/{campaignId}', database=database_id)
def on_campaign_audit(event: firestore_fn.AuthEvent) -> None:
    record_write(event, 'campaign', event.params['campaignId'])


def staff_actor(event) -> str | None:
    """The signed-in user behind a client write; None for Functions and other services."""
    auth_type, auth_id = getattr(event, 'auth_type', None), getattr(event, 'auth_id', None)
    return auth_id if auth_id and auth_type not in ('service_account', 'system', 'api_key', 'unauthenticated') else None


@firestore_fn.on_document_written_with_auth_context(document='products/{productId}', database=database_id)
def on_product_stock_history(event: firestore_fn.AuthEvent) -> None:
    before = (event.data.before.to_dict() if event.data and event.data.before else None) or {}
    after = (event.data.after.to_dict() if event.data and event.data.after else None) or {}
    record_stock_changes(event.params['productId'], before, after, event.id, staff_actor(event))


@firestore_fn.on_document_written(document='zarqa_settings/stock', database=database_id)
def on_stock_settings(event: firestore_fn.Event) -> None:
    # A new threshold applies to every product now, not at its next stock change.
    refresh_low_stock(db)


@firestore_fn.on_document_updated(document='orders/{orderId}', database=database_id)
def on_order_customer_summary(event: firestore_fn.Event) -> None:
    before = (event.data.before.to_dict() if event.data.before else None) or {}
    after = (event.data.after.to_dict() if event.data.after else None) or {}
    apply_customer_events(event.params['orderId'], before, after)


@firestore_fn.on_document_updated(document='orders/{orderId}', database=database_id)
def on_order_notify_staff(event: firestore_fn.Event) -> None:
    before = (event.data.before.to_dict() if event.data.before else None) or {}
    after = (event.data.after.to_dict() if event.data.after else None) or {}
    deliver_staff_order_notices(event.params['orderId'], before, after)


@firestore_fn.on_document_created(document='zarqa_broadcasts/{broadcastId}', database=database_id, timeout_sec=540)
def on_broadcast_created(event: firestore_fn.Event) -> None:
    sent = send_broadcast(db, event.params['broadcastId'])
    logging.info('Broadcast %s reached %s buyers', event.params['broadcastId'], sent)


@firestore_fn.on_document_created(document='products/{productId}/reviews/{reviewId}', database=database_id)
def on_review_created(event: firestore_fn.Event) -> None:
    review = event.data.to_dict() if event.data else None
    if not review:
        return
    apply_review_created(event.params['productId'], review['rating'])


@https_fn.on_call()
def record_product_stock_count(req: https_fn.CallableRequest) -> dict:
    actor = require_role(req, {'warehouse_manager'})
    product_id, count_id = req.data.get('productId'), req.data.get('countId')
    if not isinstance(product_id, str) or not product_id or not isinstance(count_id, str) \
            or not 8 <= len(count_id) <= 64 or not count_id.replace('-', '').isalnum():
        raise https_fn.HttpsError(code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                                  message='productId and countId are required.')
    try:
        result = record_stock_count(db, product_id, req.data.get('counts'), actor, req.data.get('note'), count_id)
    except StockCountError as exc:
        raise https_fn.HttpsError(code=https_fn.FunctionsErrorCode.FAILED_PRECONDITION, message=str(exc)) from exc
    record_action(actor, 'stock_count', 'product', product_id, 'Stock opname dicatat',
                  {'skus': len(result['lines']),
                   'difference': sum(line['difference'] for line in result['lines'])})
    return result


@https_fn.on_call()
def complete_order(req: https_fn.CallableRequest) -> dict:
    if req.auth is None:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.UNAUTHENTICATED,
            message='Login is required.',
        )

    order_id = req.data.get('orderId')
    if not order_id:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message='orderId is required',
        )

    order_ref = db.collection('orders').document(order_id)
    order_snap = order_ref.get()
    if not order_snap.exists:
        raise https_fn.HttpsError(code=https_fn.FunctionsErrorCode.NOT_FOUND, message='Order not found')

    order_data = order_snap.to_dict()
    if order_data.get('userId') != req.auth.uid:
        raise https_fn.HttpsError(code=https_fn.FunctionsErrorCode.PERMISSION_DENIED, message='Not your order')
    if order_data.get('shipping', {}).get('status') != 'delivered':
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            message='Pesanan belum sampai tujuan',
        )

    order_ref.update({'status': 'completed', 'updatedAt': firestore.SERVER_TIMESTAMP})
    return {'ok': True}


def _return_order_id(data):
    order_id = data.get('orderId')
    if not isinstance(order_id, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,128}', order_id):
        raise https_fn.HttpsError(code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                                  message='ID pesanan tidak valid.')
    return order_id


def _return_details(data, note_key):
    order_id = _return_order_id(data)
    note = data.get(note_key)
    if not isinstance(note, str) or not note.strip() or len(note.strip()) > 1000:
        raise https_fn.HttpsError(code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                                  message='Keterangan sampai 1000 karakter wajib diisi.')
    return order_id, note.strip()


def _return_failure(error):
    code = {
        'not_found': https_fn.FunctionsErrorCode.NOT_FOUND,
        'invalid': https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
        'invalid_amount': https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
        'invalid_stock': https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
    }.get(error.code, https_fn.FunctionsErrorCode.FAILED_PRECONDITION)
    return https_fn.HttpsError(code=code, message=str(error))


@https_fn.on_call()
def submit_return_request(req: https_fn.CallableRequest) -> dict:
    if req.auth is None:
        raise https_fn.HttpsError(code=https_fn.FunctionsErrorCode.UNAUTHENTICATED,
                                  message='Silakan masuk terlebih dahulu.')
    data = req.data if isinstance(req.data, dict) else {}
    order_id, reason = _return_details(data, 'reason')
    try:
        # Without a code this is the form from before reasons, items and photos.
        claim = clean_claim(req.auth.uid, order_id, data['reasonCode'], data.get('items'), data.get('photos')) \
            if data.get('reasonCode') is not None else None
        return {'status': request_return(order_id, req.auth.uid, reason, claim, load_return_settings(db))}
    except ReturnError as error:
        raise _return_failure(error) from None


@https_fn.on_call()
def review_return_request(req: https_fn.CallableRequest) -> dict:
    reviewer = require_role(req, {'returns_manager'})
    data = req.data if isinstance(req.data, dict) else {}
    order_id, note = _return_details(data, 'decisionNote')
    decision = data.get('decision')
    if decision not in ('approved', 'declined', 'offered'):
        raise https_fn.HttpsError(code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                                  message='Keputusan retur tidak valid.')
    try:
        status = review_return(order_id, reviewer, decision, note, data.get('amount'))
    except ReturnError as error:
        raise _return_failure(error) from None
    if status == 'refund_processing':
        try_refund(order_id)
    record_action(reviewer, f'return_{decision}', 'order', order_id, f'Retur {order_id}', {'keputusan': decision, 'catatan': note})
    return {'status': status}


@https_fn.on_call()
def advance_return_request(req: https_fn.CallableRequest) -> dict:
    if req.auth is None:
        raise https_fn.HttpsError(code=https_fn.FunctionsErrorCode.UNAUTHENTICATED,
                                  message='Silakan masuk terlebih dahulu.')
    data = req.data if isinstance(req.data, dict) else {}
    action = data.get('action')
    if action not in ('ship', 'receive', 'inspect', 'accept_offer', 'decline_offer', 'appeal'):
        raise https_fn.HttpsError(code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                                  message='Langkah retur tidak valid.')

    actor = req.auth.uid if action in BUYER_STEPS else require_role(req, {'returns_manager', 'warehouse_manager', 'warehouse_staff'})
    order_id = _return_order_id(data)
    details = {}
    if action == 'ship':
        for key, maximum in (('courier', 60), ('waybill', 128)):
            value = data.get(key)
            if (not isinstance(value, str) or not 1 <= len(value.strip()) <= maximum
                    or any(ord(char) < 32 or ord(char) == 127 for char in value)):
                raise https_fn.HttpsError(code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                                          message='Isi nama kurir dan nomor resi pengembalian.')
            details[key] = value.strip()
    elif action == 'inspect':
        _, note = _return_details(data, 'inspectionNote')
        result = data.get('result')
        if result not in ('checked', 'needs_review'):
            raise https_fn.HttpsError(code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                                      message='Pilih hasil pemeriksaan.')
        details = {'result': result, 'note': note}
    elif action == 'receive':
        details = {'inspect_days': load_return_settings(db)['autoApproveDays']}
    elif action == 'decline_offer':
        details = {'respond_days': load_return_settings(db)['autoApproveDays']}

    try:
        if action == 'appeal':
            details = clean_appeal(actor, order_id, data.get('note'), data.get('photos'))
        status = advance_return(order_id, actor, action, details)
    except ReturnError as error:
        raise _return_failure(error) from None
    if status == 'refund_processing':
        try_refund(order_id)
    if action not in BUYER_STEPS:
        record_action(actor, f'return_{action}', 'order', order_id, f'Retur {order_id}', details)
    return {'status': status}


@https_fn.on_call()
def resolve_return_request(req: https_fn.CallableRequest) -> dict:
    actor = require_role(req, {'returns_manager'})
    data = req.data if isinstance(req.data, dict) else {}
    action = data.get('action')
    order_id = _return_order_id(data)
    if action in ('refund_sent', 'refund_retry'):
        reference = data.get('reference')
        if action == 'refund_sent' and (not isinstance(reference, str) or not 1 <= len(reference.strip()) <= 100):
            raise https_fn.HttpsError(code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                                      message='Isi nomor referensi transfer.')
        try:
            status = confirm_manual(order_id, actor, reference.strip()) if action == 'refund_sent' else retry_refund(order_id)
        except RefundError as error:
            raise https_fn.HttpsError(code=https_fn.FunctionsErrorCode.FAILED_PRECONDITION, message=str(error)) from None
        record_action(actor, action, 'order', order_id, f'Refund {order_id}',
                      {'referensi': reference.strip()} if action == 'refund_sent' else {})
        return {'status': status}
    if action in ('appeal_grant', 'appeal_reject'):
        # The owner settles a dispute over a staff decision.
        require_role(req, {'owner'})
    if action in ('draft', 'refund', 'appeal_grant'):
        _, note = _return_details(data, 'note')
        amount = data.get('amount')
        if type(amount) is not int or amount < 1:
            raise https_fn.HttpsError(code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                                      message='Nominal rupiah harus berupa bilangan bulat positif.')
        details = {'amount': amount, 'note': note}
    elif action == 'withdraw':
        revision = data.get('revision')
        if type(revision) is not int or revision < 1:
            raise https_fn.HttpsError(code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                                      message='Versi draf tidak valid. Muat ulang halaman.')
        details = {'revision': revision}
    elif action in ('close', 'appeal_reject'):
        _, note = _return_details(data, 'note')
        details = {'note': note}
    else:
        raise https_fn.HttpsError(code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                                  message='Tindak lanjut retur tidak valid.')
    try:
        status = resolve_return(order_id, actor, action, details)
    except ReturnError as error:
        raise _return_failure(error) from None
    if status == 'refund_processing':
        try_refund(order_id)
    record_action(actor, f'refund_{action}', 'order', order_id, f'Retur {order_id}', details)
    return {'status': status}


@https_fn.on_call()
def record_return_inventory(req: https_fn.CallableRequest) -> dict:
    actor = require_role(req, {'returns_manager', 'warehouse_manager'})
    data = req.data if isinstance(req.data, dict) else {}
    order_id, note = _return_details(data, 'note')
    action = data.get('action')
    selection = data.get('items')
    if (
        action not in ('restock', 'no_restock') or not isinstance(selection, list)
        or len(selection) > 100 or (action == 'restock') != bool(selection)
        or any(not isinstance(item, dict) or type(item.get('index')) is not int
               or type(item.get('quantity')) is not int or item['quantity'] <= 0
               for item in selection)
        or len({item['index'] for item in selection}) != len(selection)
    ):
        raise https_fn.HttpsError(code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                                  message='Pilih keputusan stok dan jumlah barang yang sesuai.')
    canonical = sorted(
        ({'index': item['index'], 'quantity': item['quantity']} for item in selection),
        key=lambda item: item['index'],
    )
    try:
        return {'status': record_inventory(order_id, actor, action, canonical, note)}
    except ReturnError as error:
        raise _return_failure(error) from None


@https_fn.on_request()
def biteship_webhook(req: https_fn.Request) -> https_fn.Response:
    if req.method != 'POST':
        return https_fn.Response(status=405)
    secret = BITESHIP_WEBHOOK_SECRET
    if not secret:
        return https_fn.Response('Webhook is not configured.', status=503)
    # Biteship checks a new endpoint with an empty POST. It may not include
    # the configured header on this probe; accepting it cannot update an order.
    if not req.get_data(cache=True):
        return https_fn.Response(status=204)
    supplied = req.headers.get('X-Zarqa-Biteship-Secret', '')
    if not hmac.compare_digest(supplied.encode(), secret.encode()):
        return https_fn.Response(status=401)

    body = req.get_json(silent=True)
    if not isinstance(body, dict):
        return https_fn.Response(status=400)
    if body.get('event') not in ('order.status', 'order.waybill_id'):
        return https_fn.Response(status=204)
    provider_id = body.get('order_id')
    status = body.get('status') or ''
    waybill = body.get('courier_waybill_id') or ''
    if (
        not isinstance(provider_id, str)
        or not re.fullmatch(r'[A-Za-z0-9_-]{1,128}', provider_id)
        or not isinstance(status, str) or len(status) > 64
        or not isinstance(waybill, str) or len(waybill) > 128
    ):
        return https_fn.Response(status=400)
    demo = biteship.IS_MOCK and os.getenv('FUNCTIONS_EMULATOR') == 'true'
    if not demo and (biteship.IS_MOCK or provider_id.startswith('MOCK-')):
        return https_fn.Response(status=503)
    try:
        sync_shipping_notice(provider_id, biteship.normalize_status(status), waybill.strip(), demo=demo)
    except ConcurrentShipmentUpdate:
        return https_fn.Response('Retry shipment update.', status=503)
    except Exception:
        logging.error('Biteship shipment synchronization failed.')
        return https_fn.Response(status=503)
    return https_fn.Response(status=204)


@https_fn.on_call(timeout_sec=25)
def biteship_shipping_label(req: https_fn.CallableRequest) -> dict:
    require_role(req, {'operations', 'warehouse_manager', 'warehouse_staff'})
    data = req.data if isinstance(req.data, dict) else {}
    order_id = data.get('orderId')
    paper = data.get('paperSize', '10x15cm')
    if (
        not isinstance(order_id, str)
        or not re.fullmatch(r'[A-Za-z0-9_-]{1,128}', order_id)
        or not isinstance(paper, str) or paper not in biteship.LABEL_PAPER_SIZES
    ):
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message='Pesanan atau ukuran label tidak valid.',
        )

    snapshot = db.collection('orders').document(order_id).get()
    if not snapshot.exists:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.NOT_FOUND, message='Pesanan tidak ditemukan.',
        )
    order = snapshot.to_dict()
    provider_id = provider_label_id(order)
    if not provider_id:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            message='Label belum tersedia untuk kiriman ini.',
        )

    if biteship.IS_MOCK and os.getenv('FUNCTIONS_EMULATOR') == 'true' and provider_id.startswith('MOCK-'):
        return {'mode': 'preview'}
    if biteship.IS_MOCK or provider_id.startswith('MOCK-'):
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            message='Label resmi tidak tersedia. Cek pengaturan kurir atau dashboard Biteship.',
        )
    try:
        return {'mode': 'pdf', 'url': biteship.retrieve_shipping_label(provider_id, paper)}
    except biteship.BiteshipLabelPlanError:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            message='API label memerlukan paket Grow atau lebih tinggi. Unduh label dari dashboard Biteship.',
        ) from None
    except Exception as error:
        logging.warning('Shipping label lookup failed for %s (%s)', order_id, type(error).__name__)
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.UNAVAILABLE,
            message='PDF label belum tersedia. Coba lagi atau buka dashboard Biteship.',
        ) from None


@https_fn.on_call(timeout_sec=25)
def biteship_bulk_labels(req: https_fn.CallableRequest) -> dict:
    require_role(req, {'operations', 'warehouse_manager', 'warehouse_staff'})
    data = req.data if isinstance(req.data, dict) else {}
    action = data.get('action')
    demo = biteship.IS_MOCK and os.getenv('FUNCTIONS_EMULATOR') == 'true'
    if biteship.IS_MOCK and not demo:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            message='Konfigurasi Biteship belum tersedia.',
        )

    order_ids = data.get('orderIds')
    if (
        not isinstance(order_ids, list) or not 2 <= len(order_ids) <= 20
        or any(not isinstance(value, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,128}', value)
               for value in order_ids)
        or len(set(order_ids)) != len(order_ids)
    ):
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message='Pilih 2 sampai 20 pesanan berbeda.',
        )

    if action == 'start':
        paper = data.get('paperSize')
        if not isinstance(paper, str) or paper not in biteship.LABEL_PAPER_SIZES:
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT, message='Ukuran PDF tidak valid.',
            )
    elif action == 'check':
        key = data.get('jobId')
        if not isinstance(key, str) or not re.fullmatch(r'[0-9a-f]{64}', key):
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT, message='ID job PDF tidak valid.',
            )
    else:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT, message='Aksi PDF tidak valid.',
        )

    try:
        if action == 'start':
            return start_labels(order_ids, paper, demo=demo)
        return check_labels(key, order_ids, demo=demo)
    except biteship.BiteshipLabelPlanError:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            message='API label memerlukan paket Grow atau lebih tinggi. Gunakan dashboard Biteship.',
        ) from None
    except Exception as error:
        logging.warning('Bulk label request failed (%s)', type(error).__name__)
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.UNAVAILABLE,
            message='Status PDF belum tersedia. Tunggu sebentar sebelum memeriksa batch yang sama.',
        ) from None


@https_fn.on_call(timeout_sec=25)
def biteship_reconcile_shipment(req: https_fn.CallableRequest) -> dict:
    require_role(req, {'operations', 'warehouse_manager', 'warehouse_staff'})
    order_id = req.data.get('orderId') if isinstance(req.data, dict) else None
    if not isinstance(order_id, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,128}', order_id):
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message='ID pesanan tidak valid.',
        )
    demo = biteship.IS_MOCK and os.getenv('FUNCTIONS_EMULATOR') == 'true'
    if biteship.IS_MOCK and not demo:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            message='Konfigurasi kurir belum tersedia.',
        )
    try:
        return {'result': reconcile_shipment(order_id, demo=demo)}
    except ConcurrentShipmentUpdate:
        return {'result': 'concurrent_update'}
    except Exception as error:
        logging.warning('Shipment reconciliation failed for %s (%s)', order_id, type(error).__name__)
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.UNAVAILABLE,
            message='Status kurir belum bisa diperiksa. Coba lagi dalam 30 detik.',
        ) from None


def _finish_cancelled_shipment(order_id):
    """Refund, and put goods the courier never took back on sale. Staff can do the latter by hand if it fails."""
    try_refund(order_id)
    try:
        order = db.collection('orders').document(order_id).get().to_dict() or {}
        if never_collected(order.get('shipping') or {}):
            record_parcel_stock(order_id, 'system', 'restock',
                                [{'index': i, 'quantity': item['quantity']} for i, item in enumerate(order['items'])],
                                'Otomatis: barang belum diambil kurir.')
    except Exception:
        logging.exception('Automatic restock failed for %s', order_id)


@https_fn.on_call()
def resolve_shipment_followup(req: https_fn.CallableRequest) -> dict:
    actor = require_role(req, {'operations', 'returns_manager'})
    data = req.data if isinstance(req.data, dict) else {}
    order_id, note = _return_details(data, 'note')
    if data.get('action') == 'cancel_cod':
        # Before any shipment: the shop does not want to send this COD order.
        try:
            result = cancel_cod(order_id, 'seller', note)
        except CodError as error:
            raise https_fn.HttpsError(code=https_fn.FunctionsErrorCode.FAILED_PRECONDITION, message=str(error)) from None
        record_action(actor, 'shipment_followup', 'order', order_id, f'Pesanan COD {order_id}', {'tindakan': 'cancel_cod', 'catatan': note})
        return {'result': result}
    current = db.collection('orders').document(order_id).get().to_dict() or {}
    if (current.get('shipping') or {}).get('provider_status') == 'courier_not_found':
        # A courier may have turned up since; the decision below reads the refreshed order.
        try:
            reconcile_shipment(order_id, demo=biteship.IS_MOCK and os.getenv('FUNCTIONS_EMULATOR') == 'true')
        except Exception:
            logging.warning('Shipment check before follow-up failed for %s', order_id)
            raise https_fn.HttpsError(code=https_fn.FunctionsErrorCode.UNAVAILABLE,
                                      message='Status kurir belum bisa dicek. Coba lagi sebentar.') from None
    try:
        result = resolve_returned_shipment(order_id, actor, data.get('action'), note)
    except FollowupError as error:
        code = {
            'not_found': https_fn.FunctionsErrorCode.NOT_FOUND,
            'invalid': https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
        }.get(error.code, https_fn.FunctionsErrorCode.FAILED_PRECONDITION)
        raise https_fn.HttpsError(code=code, message=str(error)) from None
    if result == 'refund':
        _finish_cancelled_shipment(order_id)
    record_action(actor, 'shipment_followup', 'order', order_id, f'Pengiriman {order_id}', {'tindakan': data.get('action'), 'catatan': note})
    return {'result': result}


@https_fn.on_call()
def record_returned_parcel_stock(req: https_fn.CallableRequest) -> dict:
    actor = require_role(req, {'returns_manager', 'warehouse_manager'})
    data = req.data if isinstance(req.data, dict) else {}
    order_id, note = _return_details(data, 'note')
    action, selection = data.get('action'), data.get('items')
    if (
        action not in ('restock', 'no_restock') or not isinstance(selection, list)
        or len(selection) > 100 or (action == 'restock') != bool(selection)
        or any(not isinstance(item, dict) or type(item.get('index')) is not int
               or type(item.get('quantity')) is not int or item['quantity'] <= 0
               for item in selection)
        or len({item['index'] for item in selection}) != len(selection)
    ):
        raise https_fn.HttpsError(code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                                  message='Pilih keputusan stok dan jumlah barang yang sesuai.')
    canonical = sorted(({'index': item['index'], 'quantity': item['quantity']} for item in selection),
                       key=lambda item: item['index'])
    try:
        status = record_parcel_stock(order_id, actor, action, canonical, note)
    except ParcelError as error:
        code = {'not_found': https_fn.FunctionsErrorCode.NOT_FOUND,
                'invalid': https_fn.FunctionsErrorCode.INVALID_ARGUMENT}.get(error.code, https_fn.FunctionsErrorCode.FAILED_PRECONDITION)
        raise https_fn.HttpsError(code=code, message=str(error)) from None
    record_action(actor, 'parcel_stock', 'order', order_id, f'Paket kembali {order_id}',
                  {'keputusan': status, 'barang': sum(item['quantity'] for item in canonical), 'catatan': note})
    return {'status': status}


@https_fn.on_call()
def resolve_payment_reconciliation(req: https_fn.CallableRequest) -> dict:
    actor = require_role(req, {'finance'})
    data = req.data if isinstance(req.data, dict) else {}
    record_id = data.get('recordId')
    note = data.get('note')
    if not isinstance(record_id, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,128}', record_id):
        raise https_fn.HttpsError(code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                                  message='ID catatan tidak valid.')
    if not isinstance(note, str) or not note.strip() or len(note.strip()) > 1000:
        raise https_fn.HttpsError(code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                                  message='Keterangan sampai 1000 karakter wajib diisi.')
    try:
        result = resolve_payment_review(record_id, actor, data.get('action'), note.strip())
    except ReviewError as error:
        code = {
            'not_found': https_fn.FunctionsErrorCode.NOT_FOUND,
            'invalid': https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
        }.get(error.code, https_fn.FunctionsErrorCode.FAILED_PRECONDITION)
        raise https_fn.HttpsError(code=code, message=str(error)) from None
    except ValueError:
        logging.exception('Payment review failed for %s', record_id)
        raise https_fn.HttpsError(code=https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                                  message='Stok pesanan tidak konsisten. Periksa pesanan secara manual.') from None
    record_action(actor, 'payment_review', 'payment', record_id, f'Rekonsiliasi {record_id}', {'tindakan': data.get('action'), 'catatan': note.strip()})
    return {'result': result}


@https_fn.on_call(timeout_sec=540)
def biteship_request_pickup(req: https_fn.CallableRequest) -> dict:
    require_role(req, {'operations', 'warehouse_manager', 'warehouse_staff'})

    order_ids = req.data.get('orderIds') if isinstance(req.data, dict) else None
    if (
        not isinstance(order_ids, list) or not 1 <= len(order_ids) <= 20
        or any(
            not isinstance(order_id, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,128}', order_id)
            for order_id in order_ids
        )
    ):
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message='Pilih 1 sampai 20 pesanan yang valid.',
        )

    if biteship.IS_MOCK and os.getenv('FUNCTIONS_EMULATOR') != 'true':
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            message='Konfigurasi kurir belum tersedia.',
        )

    results, issues = [], []
    for order_id in dict.fromkeys(order_ids):
        try:
            result, issue = request_order_pickup(order_id)
        except Exception:
            logging.error('Failed to verify pickup state for %s', order_id)
            result, issue = None, 'unavailable'
        if result:
            results.append(result)
        if issue:
            issues.append({'orderId': order_id, 'code': issue})
    return {'results': results, 'issues': issues}


if not is_staging:
    @https_fn.on_call()
    def create_staff_account(req: https_fn.CallableRequest) -> dict:
        """Owner creates a ZARQA-only staff identity and hands off its setup link."""
        owner_uid = require_role(req, {'owner'})
        email = req.data.get('email')
        name = req.data.get('displayName')
        try:
            roles = validate_roles(req.data.get('roles'))
        except (ValueError, TypeError) as exc:
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT, message=str(exc),
            ) from exc
        if not roles or not isinstance(email, str) or not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', email.strip()) \
                or not isinstance(name, str) or not 1 <= len(name.strip()) <= 80:
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                message='Valid email, name, and at least one staff role are required.',
            )
        email = email.strip().lower()
        created_uid = None
        profile_ref = None
        try:
            # Never reuse an Auth account that may belong to another app in
            # this shared Firebase project.
            user = admin_auth.create_user(
                email=email, display_name=name.strip(), password=secrets.token_urlsafe(48),
            )
            created_uid = user.uid
            profile_ref = db.collection('users').document(created_uid)
            profile_ref.create({
                'uid': created_uid, 'email': email, 'displayName': name.strip(),
                'phone': '', 'addresses': [], 'roles': roles, 'role': roles[0],
                'createdBy': owner_uid, 'createdAt': firestore.SERVER_TIMESTAMP,
                'updatedAt': firestore.SERVER_TIMESTAMP,
            })
            admin_auth.set_custom_user_claims(created_uid, {ROLES_CLAIM: roles})
            setup_link = admin_auth.generate_password_reset_link(email)
            record_action(owner_uid, 'staff_created', 'user', created_uid,
                          'Akun staf dibuat', {'email': email, 'roles': ', '.join(roles)})
            return {'ok': True, 'uid': created_uid, 'setupLink': setup_link}
        except Exception as exc:
            if created_uid:
                if profile_ref:
                    try:
                        profile_ref.delete()
                    except Exception:
                        logging.exception('Failed to roll back ZARQA staff profile')
                try:
                    admin_auth.delete_user(created_uid)
                except Exception:
                    logging.exception('Failed to roll back ZARQA staff Auth account')
            if isinstance(exc, admin_auth.EmailAlreadyExistsError):
                raise https_fn.HttpsError(
                    code=https_fn.FunctionsErrorCode.ALREADY_EXISTS,
                    message='Email already belongs to an account in this Firebase project.',
                ) from exc
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.INTERNAL,
                message='Could not create staff account.',
            ) from exc

    @https_fn.on_call()
    def set_user_role(req: https_fn.CallableRequest) -> dict:
        require_role(req, {'owner'})

        target_uid = req.data.get('uid')
        new_roles = req.data.get('roles')
        if new_roles is None and isinstance(req.data.get('role'), str):
            new_roles = [] if req.data['role'] == 'customer' else [req.data['role']]
        if not isinstance(target_uid, str) or not target_uid.strip() or \
                not isinstance(new_roles, list):
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                message='uid and roles are required.',
            )

        try:
            roles = validate_roles(new_roles)
            if target_uid == req.auth.uid and 'owner' not in roles:
                raise ValueError('Owner cannot remove their own owner access.')
            assign_zarqa_roles(admin_auth, db, target_uid, roles, firestore.SERVER_TIMESTAMP)
        except ValueError as exc:
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                message=str(exc),
            ) from exc
        if not roles:
            forget_devices(db, target_uid)
        record_action(req.auth.uid, 'role_changed', 'user', target_uid,
                      'Akses staf diubah', {'roles': ', '.join(roles) if roles else 'none'})
        return {'ok': True}


@https_fn.on_call()
def ai_assist(req: https_fn.CallableRequest) -> dict:
    """AI help for staff; the result is a draft they read before using it."""
    data = req.data if isinstance(req.data, dict) else {}
    kind, buyer_id, order_id = data.get('kind'), data.get('buyerId'), data.get('orderId')
    try:
        if kind == 'reply':
            require_role(req, {'customer_support', 'operations'})
            if not all(isinstance(value, str) and re.fullmatch(r'[\w-]{1,128}', value) for value in (buyer_id, order_id or 'none')):
                raise AssistError('Percakapan tidak ditemukan.')
            return draft_reply(db, buyer_id, order_id or None)
        if kind == 'guide':
            require_role(req, set(STAFF_ROLES))
            return answer_question(db, data.get('question'), data.get('guides'))
        if kind in ('promo_plan', 'promo_apply', 'promo_dismiss'):
            require_role(req, {'owner'})
            if kind == 'promo_plan' and data.get('round') in PROMO_KINDS:
                return {'planId': plan_now(db, data['round'])}
            plan_id, skip = data.get('planId'), data.get('skip') or []
            if not isinstance(plan_id, str) or not re.fullmatch(r'(daily|weekly|monthly)-\d{4}-\d\d-\d\d', plan_id) or not isinstance(skip, list):
                raise AssistError('Rancangan promo tidak ditemukan.')
            if kind == 'promo_apply':
                return {'products': apply_plan(db, plan_id, datetime.datetime.now(datetime.timezone.utc), req.auth.uid, skip)}
            dismiss_plan(db, plan_id, req.auth.uid)
            return {'ok': True}
    except AssistError as exc:
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.FAILED_PRECONDITION, str(exc)) from exc
    except vertex.AiError as exc:
        raise https_fn.HttpsError(https_fn.FunctionsErrorCode.UNAVAILABLE, 'AI sedang tidak bisa menjawab. Coba lagi sebentar lagi.') from exc
    raise https_fn.HttpsError(https_fn.FunctionsErrorCode.INVALID_ARGUMENT, 'Unknown request.')


@scheduler_fn.on_schedule(schedule='every 5 minutes', timeout_sec=120)
def recover_shipping_status(event: scheduler_fn.ScheduledEvent) -> None:
    demo = biteship.IS_MOCK and os.getenv('FUNCTIONS_EMULATOR') == 'true'
    if biteship.IS_MOCK and not demo:
        logging.warning('Scheduled shipping recovery has no provider configuration.')
        return
    called = call_due_drivers()
    if called:
        logging.info('Called %s drivers automatically', called)
    if os.getenv('BITESHIP_AUTO_RECONCILE') != 'true':
        return
    logging.info('Scheduled shipping recovery %s', recover_due_shipments(demo=demo))


EXPIRED_ORDERS_PER_RUN = 50


@scheduler_fn.on_schedule(schedule='every 15 minutes', timeout_sec=540)
def release_expired_reservations(event: scheduler_fn.ScheduledEvent) -> None:
    try:
        published = publish_due_products(db)
        if published:
            logging.info('Published %s scheduled products', published)
    except Exception:
        logging.exception('Scheduled publishing failed')
    automated = run_order_automation()
    if automated:
        logging.info('Order automation %s', automated)
    deletions = process_deletions()
    if deletions:
        logging.info('Account deletions %s', deletions)
    expired = (db.collection('orders')
               .where(filter=FieldFilter('payment.status', '==', 'pending'))
               .where(filter=FieldFilter('reservation_expires_at', '<', time.time()))
               .order_by('reservation_expires_at')
               .limit(EXPIRED_ORDERS_PER_RUN))
    outcomes = {}
    for order in expired.stream():
        try:
            outcome = settle_expired_order(order.id)
        except Exception:
            logging.exception('Reservation release failed for %s', order.id)
            outcome = 'error'
        outcomes[outcome] = outcomes.get(outcome, 0) + 1
    if outcomes:
        logging.info('Expired reservations %s', outcomes)


@scheduler_fn.on_schedule(schedule='every 60 minutes', timeout_sec=300)
def remind_idle_carts(event: scheduler_fn.ScheduledEvent) -> None:
    try:
        rounds = run_promo_rounds(db)
        if any(rounds.values()):
            logging.info('Promotion rounds %s', rounds)
    except Exception:
        logging.exception('Promotion rounds failed')
    sent = send_cart_reminders(db)
    if sent:
        logging.info('Sent %s cart reminders', sent)


@scheduler_fn.on_schedule(schedule='every day 03:30', timezone='Asia/Jakarta', timeout_sec=300)
def purge_old_buyer_notices(event: scheduler_fn.ScheduledEvent) -> None:
    deleted = purge_old_notices()
    if deleted:
        logging.info('Deleted %s buyer notices past retention', deleted)
    audit_deleted = purge_old_audit()
    if audit_deleted:
        logging.info('Deleted %s audit entries past retention', audit_deleted)
    kept = refresh_low_stock(db)
    logging.info('Refreshed %s low-stock alerts', kept)
    history_deleted = purge_old_stock_history()
    if history_deleted:
        logging.info('Deleted %s stock history entries past retention', history_deleted)
    staff_deleted = purge_old_staff_notices()
    if staff_deleted:
        logging.info('Deleted %s staff notices past retention', staff_deleted)
    expired = expire_inactive(db)
    if expired:
        logging.info('Cleared %s inactive loyalty balances', expired)
