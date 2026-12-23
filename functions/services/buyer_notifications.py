"""In-app notices for the buyer when their order changes.

Every buyer-visible change (payment, shipment, return decision) lands on the
order document, so one trigger compares the order before and after a write.
Each notice has a fixed ID per change, so a retried trigger cannot add a
second copy.
"""
import datetime

from google.api_core.exceptions import AlreadyExists
from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from services.push import push_to_buyers

# Marks ZARQA notices. The Firebase project is shared with other apps, so
# cleanup only ever deletes documents that carry this marker.
NOTICE_SOURCE = 'zarqa_order'
RETENTION_DAYS = 90
PURGE_BATCH = 400
PURGE_MAX_BATCHES = 10

SHIPPING_NOTICES = {
    'picked_up': ('Paket dijemput kurir', 'Pesanan {order} sudah dijemput kurir.'),
    'in_transit': ('Paket dalam perjalanan', 'Pesanan {order} sedang dikirim.'),
    'delivered': ('Paket tiba', 'Pesanan {order} sudah tiba. Konfirmasi penerimaan bila sudah sesuai.'),
}
RETURN_NOTICES = {
    'approved': ('Retur disetujui', 'Pengajuan retur pesanan {order} disetujui. Kirim barang sesuai petunjuk.'),
    'offered': ('Ada tawaran refund', 'Toko menawarkan refund sebagian untuk pesanan {order}. Jawab di detail pesanan.'),
    'declined': ('Retur ditolak', 'Pengajuan retur pesanan {order} ditolak. Lihat alasannya di detail pesanan.'),
    'received': ('Barang retur diterima', 'Barang retur pesanan {order} sudah kami terima dan akan diperiksa.'),
    'return_shipped': ('Resi retur tercatat', 'Resi pengembalian pesanan {order} sudah tercatat.'),
    'refund_drafted': ('Refund sedang diproses', 'Refund pesanan {order} sedang ditinjau tim ZARQA.'),
    'closed_no_refund': ('Retur ditutup', 'Retur pesanan {order} ditutup tanpa refund. Lihat catatan di detail pesanan.'),
}


def _get(data, *path):
    for key in path:
        data = data.get(key) if isinstance(data, dict) else None
    return data


def order_notices(order_id, before, after):
    """The notices this order write should create, as (notice_id, fields)."""
    before, after = before or {}, after or {}
    notices = []

    def add(notice_id, kind, title, body):
        notices.append((f'{order_id}-{notice_id}', {
            'orderId': order_id, 'kind': kind, 'title': title,
            'body': body.format(order=order_id), 'link': f'/orders/{order_id}',
        }))

    paid_before = _get(before, 'payment', 'status')
    paid_after = _get(after, 'payment', 'status')
    if paid_after != paid_before:
        total = 'Rp' + f"{_get(after, 'financials', 'total') or 0:,}".replace(',', '.')
        if paid_after == 'cod':
            add('cod', 'payment', 'Pesanan COD dibuat',
                f'Pesanan {{order}} sedang disiapkan. Siapkan uang tunai {total} saat kurir datang.')
        elif paid_after == 'paid' and paid_before == 'cod':
            add('paid', 'payment', 'Pembayaran COD diterima', f'Kurir sudah menerima {total} untuk pesanan {{order}}.')
        elif paid_before == 'cod' and paid_after == 'failed' and _get(after, 'cancellation', 'by'):
            who = 'kamu batalkan' if _get(after, 'cancellation', 'by') == 'buyer' else 'dibatalkan toko'
            add('payment-closed', 'payment', 'Pesanan dibatalkan',
                f'Pesanan COD {{order}} sudah {who}. Voucher dan poin yang dipakai sudah dikembalikan.')
        elif paid_after == 'paid':
            add('paid', 'payment', 'Pembayaran diterima', 'Pembayaran pesanan {order} sudah kami terima.')
        elif paid_before == 'pending' and paid_after in {'expired', 'failed'}:
            if _get(after, 'cancellation', 'by') == 'buyer':
                add('payment-closed', 'payment', 'Pesanan dibatalkan',
                    'Pesanan {order} sudah kamu batalkan. Voucher dan poin yang dipakai sudah dikembalikan.')
            else:
                add('payment-closed', 'payment', 'Pesanan dibatalkan',
                    'Pembayaran pesanan {order} tidak selesai, jadi pesanan dibatalkan.')

    # A reship starts a new shipment, so shipment notices are numbered by attempt.
    previous = _get(after, 'shipping', 'previous_shipments')
    attempt = len(previous) if isinstance(previous, list) else 0
    ship_after = _get(after, 'shipping', 'status')
    if ship_after != _get(before, 'shipping', 'status') and ship_after in SHIPPING_NOTICES:
        title, body = SHIPPING_NOTICES[ship_after]
        add(f'ship{attempt}-{ship_after}', 'shipping', title, body)

    followup = _get(after, 'shipping', 'followup')
    if isinstance(followup, dict) and followup != _get(before, 'shipping', 'followup'):
        if followup.get('action') == 'reship':
            add(f'reship{attempt}', 'shipping', 'Pesanan dikirim ulang',
                'Kiriman sebelumnya tidak sampai. Pesanan {order} akan dikirim ulang.')
        elif followup.get('action') == 'refund':
            add('shipment-refund', 'shipping', 'Pengiriman tidak dilanjutkan',
                'Pesanan {order} dibatalkan karena paket tidak dapat dikirim. '
                + ('Kamu tidak perlu membayar.' if _get(after, 'payment', 'method') == 'cod' else 'Dananya kami kembalikan.'))

    refund, earlier = _get(after, 'refund') or {}, _get(before, 'refund') or {}
    amount = 'Rp' + f"{refund.get('amount', 0):,}".replace(',', '.')
    if refund.get('status') != earlier.get('status'):
        if refund.get('status') == 'queued' and not earlier:
            add('refund-queued', 'payment', 'Refund diproses', f'Refund {amount} untuk pesanan {{order}} sedang diproses.')
        elif refund.get('status') == 'manual' and refund.get('manual_reason') != 'disabled':
            add('refund-account', 'payment', 'Isi rekening untuk refund',
                f'Refund {amount} untuk pesanan {{order}} dikirim lewat transfer bank. Isi rekeningmu di detail pesanan.')
        elif refund.get('status') == 'sent':
            add('refund-sent', 'payment', 'Refund sudah dikirim',
                f'Refund {amount} untuk pesanan {{order}} sudah dikirim. Waktu masuknya mengikuti bank atau penyedia pembayaran.')

    ret_after = _get(after, 'return_request', 'status')
    if ret_after != _get(before, 'return_request', 'status') and ret_after in RETURN_NOTICES:
        title, body = RETURN_NOTICES[ret_after]
        add(f'return-{ret_after}', 'return', title, body)
    return notices


NOTICE_KINDS = ('payment', 'shipping', 'return', 'chat', 'cart', 'product')


def muted_kinds(db, uid):
    """Notice kinds the buyer turned off in users/{uid}/preferences/notifications."""
    snapshot = db.collection('users').document(uid).collection('preferences').document('notifications').get()
    muted = (snapshot.to_dict() or {}).get('muted') if snapshot.exists else None
    return {kind for kind in muted if kind in NOTICE_KINDS} if isinstance(muted, list) else set()


def deliver_order_notices(order_id, before, after):
    # Imported here so order_notices stays testable without Firestore credentials.
    from shared.firestore_client import db

    uid = (after or {}).get('userId')
    if not isinstance(uid, str) or not uid:
        return 0
    notices = order_notices(order_id, before, after)
    if not notices:
        return 0
    muted = muted_kinds(db, uid)
    inbox = db.collection('users').document(uid).collection('notifications')
    created = []
    for notice_id, fields in notices:
        if fields['kind'] in muted:
            continue
        try:
            inbox.document(notice_id).create({**fields, 'source': NOTICE_SOURCE, 'read': False, 'createdAt': firestore.SERVER_TIMESTAMP})
            created.append((notice_id, fields))
        except AlreadyExists:
            pass
    push_to_buyers(db, [uid], created)
    return len(created)


def _is_buyer_notice(reference):
    # users/{uid}/notifications/{id}, nothing deeper or elsewhere.
    parts = reference.path.split('/')
    return len(parts) == 4 and parts[0] == 'users' and parts[2] == 'notifications'


def purge_old_notices(now=None, retention_days=RETENTION_DAYS, batch_size=PURGE_BATCH, max_batches=PURGE_MAX_BATCHES):
    """Delete ZARQA buyer notices older than the retention period.

    Bounded per run; a backlog drains over later runs. Returns the number deleted.
    """
    from shared.firestore_client import db

    now = now or datetime.datetime.now(datetime.timezone.utc)
    cutoff = now - datetime.timedelta(days=retention_days)
    deleted = 0
    cursor = None
    for _ in range(max_batches):
        query = (db.collection_group('notifications')
                 .where(filter=FieldFilter('source', '==', NOTICE_SOURCE))
                 .where(filter=FieldFilter('createdAt', '<', cutoff))
                 .order_by('createdAt'))
        if cursor is not None:
            # Skip past documents left in place, such as same-named
            # subcollections outside users/{uid}.
            query = query.start_after(cursor)
        stale = query.limit(batch_size).get()
        if not stale:
            break
        targets = [doc.reference for doc in stale if _is_buyer_notice(doc.reference)]
        if targets:
            batch = db.batch()
            for reference in targets:
                batch.delete(reference)
            batch.commit()
            deleted += len(targets)
        if len(stale) < batch_size:
            break
        cursor = stale[-1]
    return deleted
