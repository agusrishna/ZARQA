"""In-app notices for ZARQA staff.

One shared inbox, zarqa_staff_notices, for the store's staff: a paid order
to prepare, a buyer question that now waits on staff, a new return request,
or a shipment that will not arrive without help. Each notice has a fixed ID
per change, so a retried trigger cannot add a second copy. Staff keep their
own "seen up to" time, so unread counts cost one aggregation.
"""
import datetime

from google.api_core.exceptions import AlreadyExists
from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from services.push import push_to_staff

COLLECTION = 'zarqa_staff_notices'
STAFF_NOTICE_SOURCE = 'zarqa_staff'
RETENTION_DAYS = 90
PURGE_BATCH = 400
PURGE_MAX_BATCHES = 10

# Kept in step with PROBLEM_STATES in lib/shipping/status.ts.
SHIPPING_PROBLEMS = {
    'on_hold': 'Pengiriman tertunda',
    'courier_not_found': 'Kurir belum tersedia',
    'return_in_transit': 'Paket dalam perjalanan kembali',
    'returned': 'Paket kembali ke pengirim',
    'rejected': 'Pengiriman ditolak kurir',
    'disposed': 'Paket tidak dapat dikirim',
    'cancelled': 'Kurir membatalkan pengiriman',
}
PREVIEW_CHARS = 140


def _get(data, *path):
    for key in path:
        data = data.get(key) if isinstance(data, dict) else None
    return data


def _preview(text):
    text = ' '.join(str(text or '').split())
    return text if len(text) <= PREVIEW_CHARS else text[:PREVIEW_CHARS - 1] + '…'


def _notice(order_id, notice_id, kind, title, body):
    return f'{order_id}-{notice_id}', {
        'orderId': order_id, 'kind': kind, 'title': title, 'body': body,
        'link': f'/seller/orders/{order_id}',
    }


def order_staff_notices(order_id, before, after):
    """The staff notices this order write should create, as (notice_id, fields)."""
    before, after = before or {}, after or {}
    notices = []

    was, now = _get(before, 'payment', 'status'), _get(after, 'payment', 'status')
    if now == 'cod' and was != 'cod':
        notices.append(_notice(order_id, 'cod', 'order', 'Pesanan COD baru',
                               f'Pesanan {order_id} dibayar saat paket diterima dan siap disiapkan.'))
    if was == 'cod' and _get(after, 'cancellation', 'by') == 'buyer' and _get(before, 'cancellation', 'by') != 'buyer':
        notices.append(_notice(order_id, 'cod-cancelled', 'order', 'Pesanan COD dibatalkan pembeli',
                               f'Jangan kirim pesanan {order_id}. Stoknya sudah kembali.'))
    if now == 'paid' and was not in ('paid', 'cod'):
        notices.append(_notice(order_id, 'paid', 'order', 'Pesanan baru dibayar',
                               f'Pesanan {order_id} sudah dibayar dan siap disiapkan.'))

    if (_get(after, 'return_request', 'status') == 'submitted'
            and _get(before, 'return_request', 'status') not in ('submitted', 'offered')):
        reason = _preview(_get(after, 'return_request', 'reason'))
        body = f'Pembeli mengajukan retur untuk pesanan {order_id}.' + (f' Alasan: {reason}' if reason else '')
        notices.append(_notice(order_id, 'return-submitted', 'return', 'Pengajuan retur baru', body))

    if _get(before, 'return_request', 'status') == 'offered' and _get(after, 'return_request', 'status') == 'submitted':
        notices.append(_notice(order_id, 'return-offer-back', 'return', 'Tawaran refund tidak diterima',
                               f'Putuskan lagi pengajuan retur pesanan {order_id}.'))
    if _get(after, 'return_request', 'status') == 'appealed' and _get(before, 'return_request', 'status') != 'appealed':
        notices.append(_notice(order_id, 'return-appeal', 'return', 'Pembeli mengajukan banding',
                               f'Banding retur pesanan {order_id} menunggu keputusan owner.'))

    # A reship starts a new shipment, so problems are numbered by attempt.
    problem = _get(after, 'shipping', 'provider_status')
    if problem in SHIPPING_PROBLEMS and problem != _get(before, 'shipping', 'provider_status'):
        previous = _get(after, 'shipping', 'previous_shipments')
        attempt = len(previous) if isinstance(previous, list) else 0
        notices.append(_notice(order_id, f'ship{attempt}-{problem}', 'shipping', SHIPPING_PROBLEMS[problem],
                               f'Pengiriman pesanan {order_id} perlu ditindaklanjuti.'))
    if _get(after, 'refund', 'status') == 'manual' and _get(before, 'refund', 'status') != 'manual':
        notices.append(_notice(order_id, 'refund-manual', 'return', 'Refund perlu ditransfer',
                               f'Refund pesanan {order_id} tidak bisa dikirim otomatis. Transfer ke rekening pembeli.'))
    return notices


def question_notice(order_id, message_id, message):
    """A buyer message that starts a wait for staff."""
    notice_id, fields = _notice(order_id, f'ask-{message_id}', 'chat', 'Pertanyaan pembeli',
                                _preview(message.get('text')) or 'Pembeli mengirim pesan baru.')
    # A question to the shop has no order page to open.
    if order_id.startswith('shop-'):
        fields['link'] = f'/seller/messages/{order_id}'
    return notice_id, fields


def write_staff_notices(db, notices):
    created = []
    for notice_id, fields in notices:
        try:
            db.collection(COLLECTION).document(notice_id).create(
                {**fields, 'source': STAFF_NOTICE_SOURCE, 'createdAt': firestore.SERVER_TIMESTAMP})
            created.append((notice_id, fields))
        except AlreadyExists:
            pass
    push_to_staff(db, created)
    return len(created)


def deliver_staff_order_notices(order_id, before, after):
    notices = order_staff_notices(order_id, before, after)
    if not notices:
        return 0
    # Imported here so order_staff_notices stays testable without credentials.
    from shared.firestore_client import db
    return write_staff_notices(db, notices)


def purge_old_staff_notices(now=None, retention_days=RETENTION_DAYS, batch_size=PURGE_BATCH,
                            max_batches=PURGE_MAX_BATCHES):
    """Delete staff notices older than the retention period. Bounded per run."""
    from shared.firestore_client import db

    now = now or datetime.datetime.now(datetime.timezone.utc)
    cutoff = now - datetime.timedelta(days=retention_days)
    deleted = 0
    for _ in range(max_batches):
        stale = (db.collection(COLLECTION)
                 .where(filter=FieldFilter('createdAt', '<', cutoff))
                 .order_by('createdAt').limit(batch_size).get())
        if not stale:
            break
        batch = db.batch()
        for doc in stale:
            batch.delete(doc.reference)
        batch.commit()
        deleted += len(stale)
        if len(stale) < batch_size:
            break
    return deleted
