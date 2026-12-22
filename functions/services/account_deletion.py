"""Deletes a buyer's ZARQA account on request.

The buyer writes zarqa_account_deletions/{uid} with status `pending`; the
15-minute schedule does the work. Orders stay for bookkeeping without name,
phone, street, coordinates or chat. Every step can run again, so a failed run
continues on the next schedule.

`blocked`: the account still has something open; see blocker(). Owner decision:
an account goes only when nothing at all is unsettled.
`photos`: everything is gone except uploaded photos; retried.
"""
import logging
import os
import secrets
import time

import firebase_admin
from firebase_admin import auth as admin_auth
from firebase_admin import storage
from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from services.push import forget_devices
from services.cod import clean_settings as cod_settings
from services.return_settings import DAY, load_return_settings
from services.returns_service import CLOSED_STATES, delivered_at
from shared.firestore_client import db, is_staging
from shared.role_claim import effective_roles
from shared.transactions import transact

REQUESTS = 'zarqa_account_deletions'
BATCH = 20
SHARED_PROJECT = 'zarqa-erp-system'
STAGING_BUCKET = 'zarqa-erp-system-staging'
FINISHED_ORDERS = {'completed', 'cancelled'}
WAITING = {'pending', 'processing', 'photos'}
REMOVED_NAME = 'Akun dihapus'
REVIEW_NAME = 'Pembeli ZARQA'


def owns_auth_project():
    """The Auth login may be deleted only where no other app uses it."""
    return not is_staging and firebase_admin.get_app().project_id != SHARED_PROJECT


def deletion_requested(uid):
    """An account on its way out takes no new orders."""
    return (db.collection(REQUESTS).document(uid).get().to_dict() or {}).get('status') in WAITING


def order_blocker(order, return_days, now):
    refund = (order.get('refund') or {}).get('status')
    returned = (order.get('return_request') or {}).get('status')
    # Anything not known to be finished counts as running.
    if order.get('status') not in FINISHED_ORDERS:
        return 'order'
    if refund and refund != 'sent':
        return 'refund'
    if returned:
        return None if returned in CLOSED_STATES else 'return'
    if order['status'] == 'cancelled':
        # Paid, cancelled, and the money never went back.
        paid = (order.get('payment') or {}).get('status') == 'paid'
        return 'refund' if paid and refund != 'sent' else None
    arrived = delivered_at(order)
    return 'return_window' if arrived is not None and now <= arrived + return_days * DAY else None


def blocker(orders, now=None):
    """Why the account cannot go yet, or None when nothing is unsettled."""
    now = time.time() if now is None else now
    days = load_return_settings(db)['days']
    for snapshot in orders:
        reason = order_blocker(snapshot.to_dict() or {}, days, now)
        if reason:
            return reason
    # A payment still under review, matched to one of the buyer's orders.
    for snapshot in orders:
        records = db.collection('payment_reconciliation').where(filter=FieldFilter('orderId', '==', snapshot.id)).get()
        if any(not (record.to_dict() or {}).get('resolution') for record in records):
            return 'payment'
    # Deleting the account must not lift a pause on cash on delivery.
    saved = db.collection('zarqa_settings').document('cod').get()
    rules = cod_settings(saved.to_dict() if saved.exists else None)
    failed = [(snapshot.to_dict() or {}).get('cod_failed_at') for snapshot in orders]
    recent = [at for at in failed if isinstance(at, (int, float)) and at >= now - rules['blockDays'] * DAY]
    return 'cod' if rules['blockAfter'] and len(recent) >= rules['blockAfter'] else None


def is_staff(uid, login):
    """Without a login to read (shared project), firestore.rules has already
    refused the request of anyone holding a staff claim."""
    if (db.collection('users').document(uid).get().to_dict() or {}).get('roles'):
        return True
    return bool(login and effective_roles(login.custom_claims or {}, 'staging' if is_staging else None))


def _login(uid):
    try:
        return admin_auth.get_user(uid)
    except admin_auth.UserNotFoundError:
        return None


def _claim(transaction, ref):
    """Take the request, unless the buyer withdrew it in the meantime."""
    status = (ref.get(transaction=transaction).to_dict() or {}).get('status')
    if status not in WAITING:
        return None
    if status == 'pending':
        transaction.update(ref, {'status': 'processing', 'updatedAt': firestore.SERVER_TIMESTAMP})
    return status


def _strip_order(snapshot, alias):
    order, ref = snapshot.to_dict() or {}, snapshot.reference
    for product_id in order.get('productIds') or []:
        review = (db.collection('products').document(product_id).collection('reviews')
                  .document(f'{snapshot.id}_{product_id}'))
        if review.get().exists:
            review.update({'userId': alias, 'userName': REVIEW_NAME})
    returned = db.collection('return_requests').document(snapshot.id)
    if returned.get().exists:
        returned.update({'reason': '', 'photos': []})
    for name in ('messages', 'chat_limits', 'refund_account'):
        db.recursive_delete(ref.collection(name))
    db.collection('order_chats').document(snapshot.id).delete()
    # Last: the order is found by userId, so a retry still sees unfinished ones.
    ref.update({
        'userId': alias,
        'shipping.customer_name': REMOVED_NAME,
        'shipping.phone': '',
        'shipping.address.detail': '',
        'shipping.address.latitude': firestore.DELETE_FIELD,
        'shipping.address.longitude': firestore.DELETE_FIELD,
    })


def _photo_bucket():
    if os.getenv('FUNCTIONS_EMULATOR') == 'true':
        # firebase_admin asks for Google credentials even for the Storage emulator.
        from google.auth.credentials import AnonymousCredentials
        from google.cloud.storage import Client
        name = firebase_admin.get_app().options.get('storageBucket') or f'{firebase_admin.get_app().project_id}.appspot.com'
        return Client(project=firebase_admin.get_app().project_id, credentials=AnonymousCredentials()).bucket(name)
    return storage.bucket(STAGING_BUCKET if is_staging else None)


def _delete_photos(uid):
    bucket = _photo_bucket()
    for folder in ('chat_photos', 'return_photos'):
        for blob in bucket.list_blobs(prefix=f'{folder}/{uid}/'):
            blob.delete()


def delete_account(uid):
    """Returns the new request status, or None when there is nothing to do."""
    ref = db.collection(REQUESTS).document(uid)
    status = transact(_claim, ref)
    if status is None:
        return None
    if status != 'photos':
        # Reading logins needs project-wide access, so it stays out of the shared project.
        login = _login(uid) if owns_auth_project() else None
        orders = db.collection('orders').where(filter=FieldFilter('userId', '==', uid)).get()
        reason = 'staff' if is_staff(uid, login) else blocker(orders)
        if reason:
            ref.update({'status': 'blocked', 'reason': reason, 'updatedAt': firestore.SERVER_TIMESTAMP})
            return 'blocked'
        alias = f'deleted-{secrets.token_hex(8)}'
        for order in orders:
            _strip_order(order, alias)
        for collection in ('users', 'carts', 'zarqa_shop_chats', 'zarqa_customers', 'zarqa_loyalty'):
            db.recursive_delete(db.collection(collection).document(uid))
        db.collection('order_chats').document(f'shop-{uid}').delete()
        forget_devices(db, uid)
        if login and owns_auth_project():
            admin_auth.delete_user(uid)
    try:
        _delete_photos(uid)
        result = 'done'
    except Exception:
        logging.exception('Photos of a deleted account could not be removed yet')
        result = 'photos'
    ref.set({'status': result, 'updatedAt': firestore.SERVER_TIMESTAMP})
    return result


def process_deletions():
    due = db.collection(REQUESTS).where(filter=FieldFilter('status', 'in', ['pending', 'processing', 'photos'])).limit(BATCH)
    results = {}
    for request in due.get():
        try:
            outcome = delete_account(request.id)
        except Exception:
            logging.exception('Account deletion failed and will be retried')
            outcome = 'error'
        if outcome:
            results[outcome] = results.get(outcome, 0) + 1
    return results
