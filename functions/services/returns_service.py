"""Review return requests without altering payment, fulfillment, or inventory."""
from google.cloud import firestore

from shared.firestore_client import db
from shared.transactions import transact


class ReturnError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def _returnable(order):
    return (
        order.get('payment', {}).get('status') == 'paid'
        and order.get('status') != 'cancelled'
        and (order.get('status') == 'completed' or order.get('shipping', {}).get('status') == 'delivered')
    )


def _request(transaction, order_ref, return_ref, uid, reason):
    order = order_ref.get(transaction=transaction).to_dict() or {}
    if not order or order.get('userId') != uid:
        raise ReturnError('not_found', 'Pesanan tidak ditemukan.')
    existing = return_ref.get(transaction=transaction).to_dict()
    if existing:
        return existing['status']
    if not _returnable(order):
        raise ReturnError('not_ready', 'Retur dapat diajukan setelah pesanan diterima.')

    now = firestore.SERVER_TIMESTAMP
    transaction.create(return_ref, {
        'order_id': order_ref.id,
        'status': 'submitted',
        'reason': reason,
        'createdAt': now,
    })
    transaction.update(order_ref, {
        'return_request': {'status': 'submitted'},
        'updatedAt': now,
    })
    return 'submitted'


def _review(transaction, order_ref, return_ref, reviewer, decision, note):
    request = return_ref.get(transaction=transaction).to_dict()
    if not request:
        raise ReturnError('not_found', 'Pengajuan retur tidak ditemukan.')
    if request['status'] != 'submitted':
        if request['status'] == decision:
            return decision
        raise ReturnError('not_ready', 'Pengajuan sudah memiliki keputusan.')
    order = order_ref.get(transaction=transaction).to_dict()
    if not order or order.get('return_request', {}).get('status') != 'submitted':
        raise ReturnError('not_ready', 'Status pesanan berubah. Periksa kembali pengajuan.')
    if decision == 'approved' and not _returnable(order):
        raise ReturnError('not_ready', 'Pesanan sudah tidak memenuhi syarat pengajuan.')

    now = firestore.SERVER_TIMESTAMP
    transaction.update(return_ref, {
        'status': decision,
        'decision_note': note,
        'reviewed_by': reviewer,
        'reviewedAt': now,
    })
    transaction.update(order_ref, {
        'return_request': {'status': decision, 'decision_note': note},
        'updatedAt': now,
    })
    return decision


def request_return(order_id, uid, reason):
    return transact(
        _request, db.collection('orders').document(order_id),
        db.collection('return_requests').document(order_id), uid, reason,
    )


def review_return(order_id, reviewer, decision, note):
    return transact(
        _review, db.collection('orders').document(order_id),
        db.collection('return_requests').document(order_id), reviewer, decision, note,
    )


def _advance(transaction, order_ref, return_ref, actor, action, details):
    order = order_ref.get(transaction=transaction).to_dict() or {}
    if not order or (action == 'ship' and order.get('userId') != actor):
        raise ReturnError('not_found', 'Pesanan tidak ditemukan.')
    request = return_ref.get(transaction=transaction).to_dict() or {}
    status = request.get('status')
    progress = order.get('return_request') or {}
    if not status or status != progress.get('status'):
        raise ReturnError('not_ready', 'Status pengajuan retur berubah. Muat ulang pesanan.')

    now = firestore.SERVER_TIMESTAMP
    if action == 'ship':
        if request.get('return_shipping') == details:
            return status
        if status != 'approved' or not _returnable(order):
            raise ReturnError('not_ready', 'Resi hanya dapat dicatat untuk retur yang telah disetujui.')
        visible = {'status': 'return_shipped', 'return_shipping': details}
        audit = {'returnShippedAt': now}
    elif action == 'receive':
        if status in ('received', 'inspected', 'inspection_review', 'refund_drafted', 'closed_no_refund'):
            return status
        if status != 'return_shipped':
            raise ReturnError('not_ready', 'Resi pengembalian belum tercatat.')
        visible = {'status': 'received'}
        audit = {'receivedAt': now, 'received_by': actor}
    elif action == 'inspect':
        final_status = 'inspected' if details['result'] == 'checked' else 'inspection_review'
        if status == final_status and request.get('inspection_note') == details['note']:
            return status
        if status != 'received':
            raise ReturnError('not_ready', 'Hasil pemeriksaan hanya bisa dicatat setelah paket diterima.')
        visible = {'status': final_status, 'inspection_note': details['note']}
        audit = {'inspectedAt': now, 'inspected_by': actor, 'inspection_result': details['result']}
    else:
        raise ValueError('Unknown return step.')

    transaction.update(return_ref, {**visible, **audit})
    transaction.update(order_ref, {
        **{f'return_request.{key}': value for key, value in visible.items()},
        'updatedAt': now,
    })
    return visible['status']


def advance_return(order_id, actor, action, details):
    return transact(
        _advance, db.collection('orders').document(order_id),
        db.collection('return_requests').document(order_id), actor, action, details,
    )


INSPECTED_STATES = {'inspected', 'inspection_review'}


def _resolve(transaction, order_ref, return_ref, draft_ref, actor, action, details):
    order = order_ref.get(transaction=transaction).to_dict() or {}
    request = return_ref.get(transaction=transaction).to_dict() or {}
    draft = draft_ref.get(transaction=transaction).to_dict() or {}
    status = request.get('status')
    if not status or (order.get('return_request') or {}).get('status') != status:
        raise ReturnError('not_ready', 'Status pengajuan retur berubah. Muat ulang pesanan.')

    now = firestore.SERVER_TIMESTAMP
    if action == 'draft':
        if status == 'refund_drafted' and draft.get('status') == 'draft':
            if all(draft.get(key) == details[key] for key in ('amount', 'note')):
                return status
            raise ReturnError('not_ready', 'Tarik draf sebelumnya sebelum membuat draf baru.')
        if status not in INSPECTED_STATES or draft.get('status') == 'draft' or not _returnable(order):
            raise ReturnError('not_ready', 'Draf refund membutuhkan pesanan lunas dan barang yang sudah diperiksa.')
        total = (order.get('financials') or {}).get('total')
        amount = details['amount']
        if type(total) is not int or type(amount) is not int or not 1 <= amount <= total:
            raise ReturnError('invalid_amount', 'Nominal draf harus positif dan tidak melebihi total pembayaran.')
        transaction.set(draft_ref, {
            **details, 'status': 'draft', 'previous_status': status,
            'created_by': actor, 'createdAt': now,
            'revision': (draft.get('revision') or 0) + 1,
        })
        visible = {'status': 'refund_drafted'}
    elif action == 'withdraw':
        previous = draft.get('previous_status')
        if status in INSPECTED_STATES and draft.get('status') == 'withdrawn':
            return status
        if status != 'refund_drafted' or draft.get('status') != 'draft' or previous not in INSPECTED_STATES:
            raise ReturnError('not_ready', 'Draf refund aktif tidak ditemukan.')
        if draft.get('revision') != details['revision']:
            raise ReturnError('not_ready', 'Draf sudah berubah. Muat ulang halaman.')
        transaction.update(draft_ref, {'status': 'withdrawn', 'withdrawn_by': actor, 'withdrawnAt': now})
        visible = {'status': previous}
    elif action == 'close':
        if status == 'closed_no_refund' and request.get('resolution_note') == details['note']:
            return status
        if status not in INSPECTED_STATES or draft.get('status') == 'draft':
            raise ReturnError('not_ready', 'Selesaikan pemeriksaan dan tarik draf aktif sebelum menutup retur.')
        visible = {'status': 'closed_no_refund', 'resolution_note': details['note']}
    else:
        raise ValueError('Unknown resolution action.')

    transaction.update(return_ref, {**visible, 'resolution_by': actor, 'resolutionAt': now})
    transaction.update(order_ref, {
        **{f'return_request.{key}': value for key, value in visible.items()},
        'updatedAt': now,
    })
    return visible['status']


def resolve_return(order_id, actor, action, details):
    return_ref = db.collection('return_requests').document(order_id)
    return transact(
        _resolve, db.collection('orders').document(order_id), return_ref,
        return_ref.collection('internal').document('refund_draft'), actor, action, details,
    )
