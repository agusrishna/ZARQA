import datetime
import os
import uuid

import pytest

from services.broadcasts import audience_uid, notice_for

emulator = pytest.mark.skipif(os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080'
                              or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa', reason='requires demo-zarqa Firestore emulator')


class Ref:
    def __init__(self, path):
        parts = path.split('/')
        self.id = parts[-1]
        self._parts = parts

    @property
    def parent(self):
        return Ref('/'.join(self._parts[:-1])) if len(self._parts) > 1 else None


def test_audience_only_from_buyer_promotion_preferences():
    assert audience_uid(Ref('users/u1/preferences/promotions')) == 'u1'
    assert audience_uid(Ref('users/u1/preferences/notifications')) is None
    assert audience_uid(Ref('teams/u1/preferences/promotions')) is None


def test_notice_defaults_link_and_marks_source():
    notice = notice_for('b1', {'title': 'Koleksi baru', 'body': 'Lihat sekarang', 'link': ''})
    assert notice['link'] == '/notifications' and notice['kind'] == 'promo' and notice['source'] == 'zarqa_order'


@emulator
def test_send_reaches_opted_in_buyers_once_and_respects_gap():
    from shared.firestore_client import db
    from services.broadcasts import STATE, send_broadcast

    db.collection(STATE[0]).document(STATE[1]).delete()
    yes, no = f'bc-yes-{uuid.uuid4().hex[:6]}', f'bc-no-{uuid.uuid4().hex[:6]}'
    db.document(f'users/{yes}/preferences/promotions').set({'zarqaPromotions': True})
    db.document(f'users/{no}/preferences/promotions').set({'zarqaPromotions': False})
    db.document(f'teams/{yes}/preferences/promotions').set({'zarqaPromotions': True})
    first, second = db.collection('zarqa_broadcasts').document(), db.collection('zarqa_broadcasts').document()
    body = {'title': 'Koleksi baru', 'body': 'Lihat sekarang', 'link': '/kategori', 'status': 'queued'}
    first.set(body)
    second.set(body)
    now = datetime.datetime(2026, 12, 20, tzinfo=datetime.timezone.utc)
    try:
        assert send_broadcast(db, first.id, now) >= 1
        assert send_broadcast(db, first.id, now) == 0
        assert db.document(f'users/{yes}/notifications/broadcast-{first.id}').get().to_dict()['link'] == '/kategori'
        assert not db.document(f'users/{no}/notifications/broadcast-{first.id}').get().exists
        assert first.get().to_dict()['status'] == 'sent'
        assert send_broadcast(db, second.id, now + datetime.timedelta(hours=2)) == 0
        assert second.get().to_dict()['status'] == 'rejected'
    finally:
        for path in (f'users/{yes}/preferences/promotions', f'users/{no}/preferences/promotions', f'teams/{yes}/preferences/promotions',
                     f'users/{yes}/notifications/broadcast-{first.id}'):
            db.document(path).delete()
        first.delete()
        second.delete()
        db.collection(STATE[0]).document(STATE[1]).delete()
