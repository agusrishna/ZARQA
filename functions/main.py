import time

from firebase_functions import firestore_fn, https_fn, options, scheduler_fn
from firebase_admin import auth as admin_auth
from google.cloud import firestore

from shared.auth_guard import require_role
from shared.firestore_client import db
from adapters import biteship, midtrans
from services.checkout_service import CheckoutError, run_checkout
from services.stock_service import InsufficientStockError, with_reserved_delta
from services.stats_service import apply_paid_order_stats
from services.review_service import apply_review_created
from services.webhook_ledger import apply_webhook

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

    total_weight = 0
    for item in items:
        product_snap = db.collection('products').document(item['productId']).get()
        if not product_snap.exists:
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.NOT_FOUND,
                message=f'Product {item["productId"]} not found',
            )
        if not isinstance(item.get('quantity'), (int, float)):
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                message=f'Invalid quantity for product {item["productId"]}',
            )
        weight = product_snap.to_dict().get('weight_grams', 0)
        total_weight += weight * int(item.get('quantity', 1))

    couriers = biteship.get_rates(destination_district_id, max(total_weight, 1))
    return {'couriers': couriers}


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
    if not items or not shipping or not courier:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message='items, shipping and courier are required',
        )

    try:
        result = run_checkout(
            req.auth.uid, items, shipping, courier, req.data.get('destination_district_id'), voucher_code
        )
    except InsufficientStockError as exc:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            message=f'Stok tidak cukup untuk SKU {exc.sku}',
        )
    except CheckoutError as exc:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            message=str(exc),
        )

    order_id = result['order_id']
    item_details = [
        {
            'id': item['sku'],
            'price': item['price_at_purchase'],
            'quantity': item['quantity'],
            'name': item['name'][:50],
        }
        for item in result['order_items']
    ]
    name_parts = result['customer_name'].split(' ', 1)

    snap = midtrans.create_snap_transaction(
        order_id=order_id,
        gross_amount=result['total'],
        item_details=item_details,
        customer_details={
            'first_name': name_parts[0],
            'last_name': name_parts[1] if len(name_parts) > 1 else '',
            'phone': result['phone'],
        },
    )

    db.collection('orders').document(order_id).update({
        'payment.transaction_id': order_id,
        'payment.snap_token': snap.get('token'),
    })

    return {'orderId': order_id, 'snap_token': snap.get('token')}


@https_fn.on_request()
def midtrans_webhook(req: https_fn.Request) -> https_fn.Response:
    body = req.get_json(silent=True) or {}
    order_id = body.get('order_id')
    transaction_id = body.get('transaction_id')
    transaction_status = body.get('transaction_status')

    if not order_id or not transaction_id or not transaction_status:
        return https_fn.Response('Bad Request', status=400)

    is_valid = midtrans.verify_signature(
        order_id=order_id,
        status_code=str(body.get('status_code', '')),
        gross_amount=str(body.get('gross_amount', '')),
        signature_key=body.get('signature_key', ''),
    )
    if not is_valid:
        return https_fn.Response('Forbidden', status=403)

    try:
        apply_webhook(order_id, transaction_id, transaction_status)
    except Exception as exc:  # noqa: BLE001 — never let a business-logic
        # error trigger a Midtrans retry storm; log and still return 200.
        print(f'midtrans_webhook error for order {order_id}: {exc}')

    # Midtrans requires a 200 response regardless of business outcome,
    # otherwise it retries the notification on a backoff schedule.
    return https_fn.Response(status=200)


@firestore_fn.on_document_updated(document='orders/{orderId}')
def on_order_paid_aggregate(event: firestore_fn.Event) -> None:
    before = (event.data.before.to_dict() if event.data.before else None) or {}
    after = (event.data.after.to_dict() if event.data.after else None) or {}

    before_status = before.get('payment', {}).get('status')
    after_status = after.get('payment', {}).get('status')

    # Only fire on the transition into 'paid'. Guards against both duplicate
    # webhook-triggered updates and the trigger's own follow-up write below.
    if before_status == 'paid' or after_status != 'paid' or after.get('stats_applied'):
        return

    order_id = event.params['orderId']
    apply_paid_order_stats(order_id, after)
    db.collection('orders').document(order_id).update({'stats_applied': True})


@firestore_fn.on_document_created(document='products/{productId}/reviews/{reviewId}')
def on_review_created(event: firestore_fn.Event) -> None:
    review = event.data.to_dict() if event.data else None
    if not review:
        return
    apply_review_created(event.params['productId'], review['rating'])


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


@https_fn.on_call()
def biteship_request_pickup(req: https_fn.CallableRequest) -> dict:
    require_role(req, {'owner', 'warehouse_manager'})

    order_ids = req.data.get('orderIds', [])
    if not order_ids:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message='orderIds is required',
        )

    results = []
    for order_id in order_ids:
        order_ref = db.collection('orders').document(order_id)
        order_snap = order_ref.get()
        if not order_snap.exists:
            continue
        order_data = order_snap.to_dict()
        if order_data.get('payment', {}).get('status') != 'paid':
            continue

        created = biteship.create_order(order_id, {
            'order_id': order_id,
            'destination_address': order_data['shipping']['address'],
            'items': order_data['items'],
            # create_order re-checks payment.status as a defense-in-depth
            # guard, so pass it through (it is stripped from the API payload).
            'payment': order_data.get('payment', {}),
        })
        pickup = biteship.request_pickup(created['biteship_order_id'])

        order_ref.update({
            'shipping.biteship_order_id': created['biteship_order_id'],
            'shipping.waybill_number': pickup['waybill_number'],
            'shipping.status': 'ready_to_ship',
            'status': 'processing',
            'updatedAt': firestore.SERVER_TIMESTAMP,
        })
        results.append({'orderId': order_id, 'waybill_number': pickup['waybill_number']})

    return {'results': results}


VALID_ROLES = {'customer', 'warehouse_manager', 'owner'}


@https_fn.on_call()
def set_user_role(req: https_fn.CallableRequest) -> dict:
    require_role(req, {'owner'})

    target_uid = req.data.get('uid')
    new_role = req.data.get('role')
    if not target_uid or new_role not in VALID_ROLES:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message=f'role must be one of {sorted(VALID_ROLES)}',
        )

    admin_auth.set_custom_user_claims(target_uid, {'role': new_role})
    db.collection('users').document(target_uid).update({
        'role': new_role,
        'updatedAt': firestore.SERVER_TIMESTAMP,
    })
    return {'ok': True}


@scheduler_fn.on_schedule(schedule='every 15 minutes')
@firestore.transactional
def release_expired_reservations(transaction, event: scheduler_fn.ScheduledEvent) -> None:
    now = firestore.SERVER_TIMESTAMP

    # Reads and writes live in the same transaction. The read of the order
    # doubles as the precondition: if Midtrans settled the payment in the
    # meantime, the transaction fails and the expired reservation is left
    # untouched for the next run instead of cancelling a paid order (which
    # would also double-release stock against a permanent webhook deduction).
    expired_orders = (
        db.collection('orders')
        .where('payment.status', '==', 'pending')
        .where('reservation_expires_at', '<', time.time())
        .stream(transaction=transaction)
    )

    for order_snap in expired_orders:
        order_data = order_snap.to_dict()
        if order_data.get('payment', {}).get('status') != 'pending':
            continue

        for item in order_data.get('items', []):
            product_ref = db.collection('products').document(item['productId'])
            product_snap = product_ref.get(transaction=transaction)
            if not product_snap.exists:
                continue
            variants = product_snap.to_dict().get('variants', [])
            product_ref.update(
                {'variants': with_reserved_delta(variants, item['sku'], -item['quantity'])},
                transaction=transaction,
            )

        order_snap.reference.update(
            {
                'payment.status': 'expired',
                'status': 'cancelled',
                'updatedAt': now,
            },
            transaction=transaction,
        )
