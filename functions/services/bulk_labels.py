"""Create and check a carrier batch without persisting its signed PDF URL."""
import hashlib
import json
import re
import time

from google.cloud import firestore

from adapters import biteship
from shared.firestore_client import db
from shared.transactions import transact


def provider_label_id(order):
    shipping = order.get('shipping') or {}
    provider_id = shipping.get('biteship_order_id')
    waybill = shipping.get('waybill_number')
    if (
        order.get('payment', {}).get('status') != 'paid'
        or order.get('status') == 'cancelled'
        or shipping.get('status') not in {'ready_to_ship', 'picked_up', 'in_transit', 'delivered'}
        or shipping.get('provider_status') == 'return_in_transit'
        or not isinstance(provider_id, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,128}', provider_id)
        or not isinstance(waybill, str) or not waybill.strip()
    ):
        return None
    return provider_id


def _job_key(provider_ids, paper, demo):
    # Reuse the same job regardless of checkbox order.
    normalized = json.dumps([1, provider_ids, paper, demo], separators=(',', ':')).encode()
    return hashlib.sha256(normalized).hexdigest()


def _reserve(transaction, reference, job):
    snapshot = reference.get(transaction=transaction)
    existing = snapshot.to_dict() or {}
    if existing and existing.get('shipments') != job['shipments']:
        return 'changed'
    if existing.get('provider_job_id'):
        return existing['status']
    now = time.time()
    if existing.get('create_after', 0) > now:
        return 'requesting'
    transaction.set(reference, {
        **job, 'status': 'requesting', 'create_after': now + 30,
        'updatedAt': firestore.SERVER_TIMESTAMP,
    })
    return None


def _reserve_check(transaction, reference, ids, demo):
    snapshot = reference.get(transaction=transaction)
    job = snapshot.to_dict() or {}
    if not job or job.get('demo') != demo or job.get('order_ids') != sorted(ids):
        return None, 'missing'
    if not job.get('provider_job_id'):
        return None, 'requesting'
    if job['status'] == 'failed':
        return None, 'failed'
    now = time.time()
    if job.get('check_after', 0) > now:
        return None, 'wait'
    transaction.update(reference, {'check_after': now + 10})
    return job, None


def _selected_shipments(ids, demo):
    refs = [db.collection('orders').document(order_id) for order_id in ids]
    shipments = {}
    for snapshot in db.get_all(refs):
        order = snapshot.to_dict() or {}
        provider_id = provider_label_id(order)
        if not provider_id or provider_id.startswith('MOCK-') != demo:
            continue
        shipments[snapshot.id] = {
            'provider_id': provider_id,
            'waybill': order['shipping']['waybill_number'],
        }
    return shipments


def start_labels(ids, paper, *, demo):
    shipments = _selected_shipments(ids, demo)
    providers = sorted(value['provider_id'] for value in shipments.values())
    if len(providers) != len(ids) or len(set(providers)) != len(providers):
        return {'status': 'ineligible'}

    key = _job_key(providers, paper, demo)
    reference = db.collection('shipping_label_jobs').document(key)
    existing_status = transact(_reserve, reference, {
        'provider_ids': providers, 'paper': paper, 'demo': demo,
        'order_ids': sorted(ids), 'shipments': shipments,
    })
    if existing_status == 'changed':
        return {'status': 'changed'}
    if existing_status is not None:
        return {'jobId': key, 'status': existing_status}
    # Keep provider IO outside retryable transactions.
    provider = ({'id': 'MOCK-BULK-' + key, 'status': 'pending'} if demo
                else biteship.create_bulk_labels(providers, paper))
    reference.update({
        'provider_job_id': provider['id'], 'status': provider['status'],
        'updatedAt': firestore.SERVER_TIMESTAMP,
    })
    return {'jobId': key, 'status': provider['status']}


def check_labels(key, ids, *, demo):
    reference = db.collection('shipping_label_jobs').document(key)
    job, issue = transact(_reserve_check, reference, ids, demo)
    if issue:
        return {'status': issue}
    if _selected_shipments(ids, demo) != job['shipments']:
        return {'status': 'changed'}
    if demo:
        data = {'status': 'completed', 'count': len(job['provider_ids']), 'partial': False}
    else:
        data = biteship.retrieve_bulk_labels(job['provider_job_id'], job['provider_ids'], job['paper'])
    if data['status'] != job['status']:
        reference.update({'status': data['status'], 'updatedAt': firestore.SERVER_TIMESTAMP})
    result = {'status': 'preview' if demo else data['status'], 'total': len(job['provider_ids'])}
    if data['status'] == 'completed':
        result.update(count=data['count'], partial=data['partial'])
        if not demo:
            result['url'] = data['url']
    return result
