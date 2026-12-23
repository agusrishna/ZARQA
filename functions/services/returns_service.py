"""Return requests, from the buyer's form to the refund they lead to. Stock is decided separately."""
import re
import time

from google.cloud import firestore

from services.refunds import RefundError, new_refund
from services.return_settings import DAY
from shared.firestore_client import db
from shared.transactions import transact


class ReturnError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


# Reasons a buyer picks. The shop caused `fault` ones, so shipping is refunded
# too when every item is affected; `refund_only` ones leave nothing to send back.
REASONS = {
    'damaged': {'label': 'Barang rusak atau cacat', 'fault': True, 'photo': True},
    'wrong_item': {'label': 'Barang tidak sesuai pesanan', 'fault': True, 'photo': True},
    'incomplete': {'label': 'Barang kurang', 'fault': True, 'photo': True, 'refund_only': True},
    'not_received': {'label': 'Paket tidak saya terima', 'fault': True, 'refund_only': True},
    'size': {'label': 'Ukuran tidak pas'},
    'changed_mind': {'label': 'Berubah pikiran'},
}
MAX_PHOTOS = 5
CLOSED_STATES = {'declined', 'closed_no_refund', 'refunded'}
OFFER_DAYS = 2  # An offer the buyer does not answer lapses and the request is reviewed again.
APPEAL_DAYS = 3  # To object to a refusal; once per order, decided by the owner.
REFUND_STATES = {'refund_processing', 'refunded'}


def delivered_at(order):
    shipping = order.get('shipping') or {}
    if isinstance(shipping.get('delivered_at'), (int, float)):
        return shipping['delivered_at']
    history = shipping.get('history')
    times = [entry.get('at') for entry in history if isinstance(entry, dict) and entry.get('status') == 'delivered'] \
        if isinstance(history, list) else []
    return times[-1] if times and isinstance(times[-1], (int, float)) else None


def clean_claim(uid, order_id, reason_code, items, photos):
    """The structured part of a request, checked before it touches an order."""
    rule = REASONS.get(reason_code) if isinstance(reason_code, str) else None
    if not rule:
        raise ReturnError('invalid', 'Pilih alasan retur.')
    if (not isinstance(items, list) or not 1 <= len(items) <= 100
            or any(not isinstance(i, dict) or type(i.get('index')) is not int or type(i.get('quantity')) is not int
                   or i['index'] < 0 or i['quantity'] < 1 for i in items)
            or len({i['index'] for i in items}) != len(items)):
        raise ReturnError('invalid', 'Pilih barang yang diretur.')
    photos = [] if photos is None else photos
    path = re.compile(f'return_photos/{re.escape(uid)}/{re.escape(order_id)}/[A-Za-z0-9]{{20}}[.]jpg')
    if (not isinstance(photos, list) or len(photos) > MAX_PHOTOS
            or any(not isinstance(p, str) or not path.fullmatch(p) for p in photos)):
        raise ReturnError('invalid', 'Foto bukti tidak valid.')
    if rule.get('photo') and not photos:
        raise ReturnError('invalid', 'Lampirkan minimal satu foto bukti.')
    return {'reason_code': reason_code, 'photos': photos,
            'items': sorted(({'index': i['index'], 'quantity': i['quantity']} for i in items), key=lambda i: i['index'])}


def clean_appeal(uid, order_id, note, photos):
    """A buyer's objection to a refusal: words, and optionally more photos."""
    photos = [] if photos is None else photos
    path = re.compile(f'return_photos/{re.escape(uid)}/{re.escape(order_id)}/[A-Za-z0-9]{{20}}[.]jpg')
    if not isinstance(note, str) or not 1 <= len(note.strip()) <= 1000:
        raise ReturnError('invalid', 'Tulis alasan banding sampai 1000 karakter.')
    if (not isinstance(photos, list) or len(photos) > MAX_PHOTOS
            or any(not isinstance(p, str) or not path.fullmatch(p) for p in photos)):
        raise ReturnError('invalid', 'Foto bukti tidak valid.')
    return {'note': note.strip(), 'photos': photos}


def refund_amount(order, request):
    """What the chosen items cost the buyer, after their share of every discount."""
    lines, money = order.get('items') or [], order.get('financials') or {}
    chosen = {i['index']: i['quantity'] for i in request.get('items') or []}
    goods = sum(line['price_at_purchase'] * line['quantity'] for line in lines)
    picked = sum(line['price_at_purchase'] * chosen.get(index, 0) for index, line in enumerate(lines))
    shipping = money.get('shipping_fee', 0) - money.get('shipping_discount', 0) + money.get('cod_fee', 0)
    paid_goods = money['total'] - shipping
    if goods <= 0 or picked <= 0:
        return 0
    amount = paid_goods * picked // goods
    if picked == goods and REASONS.get(request.get('reason_code'), {}).get('fault'):
        amount += shipping
    return max(0, min(amount, money['total']))


def _start_refund(transaction, order_ref, order, amount, actor, now):
    try:
        transaction.update(order_ref, {'refund': new_refund(order_ref.id, order, amount, 'return', actor, now)})
    except RefundError as error:
        raise ReturnError('not_ready', str(error)) from None


def _returnable(order):
    return (
        order.get('payment', {}).get('status') == 'paid'
        and order.get('status') != 'cancelled'
        and (order.get('status') == 'completed' or order.get('shipping', {}).get('status') == 'delivered')
    )


def _request(transaction, order_ref, return_ref, uid, reason, claim=None, settings=None):
    order = order_ref.get(transaction=transaction).to_dict() or {}
    if not order or order.get('userId') != uid:
        raise ReturnError('not_found', 'Pesanan tidak ditemukan.')
    existing = return_ref.get(transaction=transaction).to_dict()
    if existing:
        return existing['status']
    if not _returnable(order):
        raise ReturnError('not_ready', 'Retur dapat diajukan setelah pesanan diterima.')
    clock, extra = time.time(), dict(claim or {})
    if settings:
        arrived = delivered_at(order)
        if arrived is not None and clock > arrived + settings['days'] * DAY:
            raise ReturnError('not_ready', f'Batas pengajuan retur {settings["days"]} hari setelah paket tiba sudah lewat.')
    if claim:
        lines = order.get('items') or []
        if any(i['index'] >= len(lines) or i['quantity'] > lines[i['index']]['quantity'] for i in claim['items']):
            raise ReturnError('invalid', 'Jumlah barang retur melebihi yang dibeli.')
        # Money without goods coming back always waits for a person.
        if settings and settings['autoApproveDays'] and not REASONS[claim['reason_code']].get('refund_only'):
            extra['respond_due_at'] = clock + settings['autoApproveDays'] * DAY

    now = firestore.SERVER_TIMESTAMP
    transaction.create(return_ref, {
        'order_id': order_ref.id,
        'status': 'submitted',
        'reason': reason,
        **extra,
        'createdAt': now,
    })
    transaction.update(order_ref, {
        'return_request': {'status': 'submitted', **({'reason_code': claim['reason_code']} if claim else {})},
        'updatedAt': now,
    })
    return 'submitted'


def _review(transaction, order_ref, return_ref, reviewer, decision, note, amount=None):
    request = return_ref.get(transaction=transaction).to_dict()
    if not request:
        raise ReturnError('not_found', 'Pengajuan retur tidak ditemukan.')
    if request['status'] != 'submitted':
        if request['status'] == decision or (decision == 'approved' and request['status'] in REFUND_STATES):
            return request['status']
        raise ReturnError('not_ready', 'Pengajuan sudah memiliki keputusan.')
    order = order_ref.get(transaction=transaction).to_dict()
    if not order or order.get('return_request', {}).get('status') != 'submitted':
        raise ReturnError('not_ready', 'Status pesanan berubah. Periksa kembali pengajuan.')
    if decision in ('approved', 'offered') and not _returnable(order):
        raise ReturnError('not_ready', 'Pesanan sudah tidak memenuhi syarat pengajuan.')

    now, visible, audit = firestore.SERVER_TIMESTAMP, {'status': decision, 'decision_note': note}, {}
    if 'respond_due_at' in request:
        audit['respond_due_at'] = firestore.DELETE_FIELD
    if decision == 'offered':
        full = refund_amount(order, request) if request.get('items') else 0
        if request.get('offer'):
            raise ReturnError('not_ready', 'Tawaran hanya bisa dibuat sekali. Setujui atau tolak pengajuan ini.')
        if type(amount) is not int or not 1 <= amount < full:
            raise ReturnError('invalid_amount', 'Tawaran harus lebih kecil dari nominal retur penuh.')
        visible['offer'] = {'amount': amount, 'note': note}
        audit['offer_due_at'] = time.time() + OFFER_DAYS * DAY
    if decision == 'approved' and request.get('items'):
        total = (order.get('financials') or {}).get('total', 0)
        amount = refund_amount(order, request) if amount is None else amount
        if type(amount) is not int or not 1 <= amount <= total:
            raise ReturnError('invalid_amount', 'Nominal refund harus positif dan tidak melebihi total pembayaran.')
        # Set here by the reviewer; the inspection only confirms the goods.
        visible['refund_amount'] = amount
        if REASONS[request['reason_code']].get('refund_only'):
            visible['status'] = 'refund_processing'
            _start_refund(transaction, order_ref, order, amount, reviewer, time.time())
    if request.get('reason_code'):
        visible['reason_code'] = request['reason_code']
    transaction.update(return_ref, {**visible, **audit, 'reviewed_by': reviewer, 'reviewedAt': now})
    transaction.update(order_ref, {'return_request': visible, 'updatedAt': now})
    return visible['status']


def request_return(order_id, uid, reason, claim=None, settings=None):
    return transact(
        _request, db.collection('orders').document(order_id),
        db.collection('return_requests').document(order_id), uid, reason, claim, settings,
    )


def review_return(order_id, reviewer, decision, note, amount=None):
    return transact(
        _review, db.collection('orders').document(order_id),
        db.collection('return_requests').document(order_id), reviewer, decision, note, amount,
    )


BUYER_STEPS = {'ship', 'accept_offer', 'decline_offer', 'appeal'}


def _advance(transaction, order_ref, return_ref, actor, action, details):
    order = order_ref.get(transaction=transaction).to_dict() or {}
    if not order or (action in BUYER_STEPS and order.get('userId') != actor):
        raise ReturnError('not_found', 'Pesanan tidak ditemukan.')
    request = return_ref.get(transaction=transaction).to_dict() or {}
    status = request.get('status')
    progress = order.get('return_request') or {}
    if not status or status != progress.get('status'):
        raise ReturnError('not_ready', 'Status pengajuan retur berubah. Muat ulang pesanan.')

    now = firestore.SERVER_TIMESTAMP
    if action in ('accept_offer', 'decline_offer', 'lapse_offer'):
        offer = request.get('offer') or {}
        if action == 'accept_offer' and status in REFUND_STATES and offer.get('accepted'):
            return status
        if status != 'offered':
            raise ReturnError('not_ready', 'Tawaran ini sudah tidak berlaku.')
        audit = {'offer_due_at': firestore.DELETE_FIELD}
        if action == 'accept_offer':
            if not _returnable(order):
                raise ReturnError('not_ready', 'Pesanan sudah tidak memenuhi syarat pengajuan.')
            visible = {'status': 'refund_processing', 'refund_amount': offer['amount'], 'offer': {**offer, 'accepted': True}}
            _start_refund(transaction, order_ref, order, offer['amount'], actor, time.time())
        else:
            visible = {'status': 'submitted', 'offer': {**offer, 'declined': True}}
            rule = REASONS.get(request.get('reason_code'), {})
            if details.get('respond_days') and not rule.get('refund_only'):
                audit['respond_due_at'] = time.time() + details['respond_days'] * DAY
    elif action == 'appeal':
        if status == 'appealed':
            return status
        decided = request.get('resolutionAt') if status == 'closed_no_refund' else request.get('reviewedAt')
        if status not in ('declined', 'closed_no_refund') or request.get('appeal'):
            raise ReturnError('not_ready', 'Banding hanya bisa diajukan sekali setelah retur ditolak.')
        if decided is not None and time.time() > decided.timestamp() + APPEAL_DAYS * DAY:
            raise ReturnError('not_ready', f'Batas banding {APPEAL_DAYS} hari sudah lewat.')
        visible = {'status': 'appealed', 'appeal': {'note': details['note'], 'from': status}}
        audit = {'appeal_photos': details['photos'], 'appealedAt': now}
    elif action == 'ship':
        if request.get('return_shipping') == details:
            return status
        if status != 'approved' or not _returnable(order):
            raise ReturnError('not_ready', 'Resi hanya dapat dicatat untuk retur yang telah disetujui.')
        visible = {'status': 'return_shipped', 'return_shipping': details}
        audit = {'returnShippedAt': now}
    elif action == 'receive':
        if status in ('received', 'inspected', 'inspection_review', 'refund_drafted', 'closed_no_refund', *REFUND_STATES):
            return status
        if status != 'return_shipped':
            raise ReturnError('not_ready', 'Resi pengembalian belum tercatat.')
        visible = {'status': 'received'}
        audit = {'receivedAt': now, 'received_by': actor}
        if request.get('refund_amount') and details.get('inspect_days'):
            audit['inspect_due_at'] = time.time() + details['inspect_days'] * DAY
    elif action == 'inspect':
        final_status = 'inspected' if details['result'] == 'checked' else 'inspection_review'
        amount = request.get('refund_amount')
        if final_status == 'inspected' and type(amount) is int:
            final_status = 'refund_processing'
        if (status == final_status or (status == 'refunded' and final_status == 'refund_processing')) and request.get('inspection_note') == details['note']:
            return status
        if status != 'received':
            raise ReturnError('not_ready', 'Hasil pemeriksaan hanya bisa dicatat setelah paket diterima.')
        visible = {'status': final_status, 'inspection_note': details['note']}
        audit = {'inspectedAt': now, 'inspected_by': actor, 'inspection_result': details['result']}
        if 'inspect_due_at' in request:
            audit['inspect_due_at'] = firestore.DELETE_FIELD
        if final_status == 'refund_processing':
            _start_refund(transaction, order_ref, order, amount, actor, time.time())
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
    if action in ('appeal_grant', 'appeal_reject'):
        appeal = request.get('appeal') or {}
        if status != 'appealed':
            if appeal.get('result') == ('granted' if action == 'appeal_grant' else 'rejected'):
                return status
            raise ReturnError('not_ready', 'Tidak ada banding yang menunggu keputusan.')
        note = details['note']
        if action == 'appeal_reject':
            visible = {'status': appeal['from'], 'appeal': {**appeal, 'result': 'rejected', 'answer': note}}
        else:
            total = (order.get('financials') or {}).get('total')
            amount = details['amount']
            if not _returnable(order):
                raise ReturnError('not_ready', 'Pesanan sudah tidak memenuhi syarat refund.')
            if type(total) is not int or type(amount) is not int or not 1 <= amount <= total:
                raise ReturnError('invalid_amount', 'Nominal refund harus positif dan tidak melebihi total pembayaran.')
            visible = {'status': 'approved', 'refund_amount': amount, 'appeal': {**appeal, 'result': 'granted', 'answer': note}}
            # Goods the shop already holds, or that never need to come back, are refunded now.
            if appeal['from'] == 'closed_no_refund' or REASONS.get(request.get('reason_code'), {}).get('refund_only') or not request.get('items'):
                visible['status'] = 'refund_processing'
                _start_refund(transaction, order_ref, order, amount, actor, time.time())
    elif action == 'draft':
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
    elif action == 'refund':
        if status in REFUND_STATES:
            return status
        if status not in INSPECTED_STATES or not _returnable(order):
            raise ReturnError('not_ready', 'Refund membutuhkan pesanan lunas dan barang yang sudah diperiksa.')
        _start_refund(transaction, order_ref, order, details['amount'], actor, time.time())
        visible = {'status': 'refund_processing', 'refund_amount': details['amount'], 'resolution_note': details['note']}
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
