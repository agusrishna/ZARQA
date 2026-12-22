import datetime
import json
import os
import uuid

import pytest

from adapters import vertex
from services.ai_assist import AssistError, answer_question, check_allowed, draft_reply, product_facts, redact

emulator = pytest.mark.skipif(os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080'
                              or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa', reason='requires demo-zarqa Firestore emulator')
NOW = datetime.datetime(2026, 12, 23, 5, tzinfo=datetime.timezone.utc)
HOUR = datetime.timedelta(hours=1)
PRODUCT = {'name': 'Gamis Aira', 'price': 100000, 'isActive': True, 'variants': [
    {'sku': 'M', 'color': 'Hitam', 'size': 'M', 'stock': 5, 'reserved': 2}, {'sku': 'L', 'color': 'Hitam', 'size': 'L', 'price': 120000, 'stock': 1, 'reserved': 1}],
    'promo': {'id': 'p', 'startsAt': NOW - HOUR, 'endsAt': NOW + HOUR, 'prices': {'M': 80000}}}


def test_contact_details_are_removed_but_prices_and_sizes_stay():
    assert redact('wa 0812-3456-7890 / +62 812 3456 7890, a.b@mail.com') == 'wa [nomor] / [nomor], [email]'
    assert redact('harga Rp150.000 ukuran 38') == 'harga Rp150.000 ukuran 38'


def test_product_facts_use_the_price_and_stock_a_buyer_gets():
    facts = product_facts(PRODUCT, NOW)
    assert 'Hitam M: Rp80.000 (harga normal Rp100.000), stok 3' in facts
    assert 'Hitam L: Rp120.000, habis' in facts


class Response:
    def __init__(self, status=200, body=None):
        self.status_code, self._body = status, body or {}

    def json(self):
        return self._body


def ask(response, **extra):
    sent = {}

    def post(url, **kwargs):
        sent.update(url=url, **kwargs)
        return response
    return vertex.generate('aturan', 'tanya', post=post, token=lambda: ('t', 'demo'), **extra), sent


def candidate(text, reason='STOP'):
    return {'candidates': [{'finishReason': reason, 'content': {'parts': [{'text': 'pikir', 'thought': True}, {'text': text}]}}]}


def test_vertex_request_and_answer():
    text, sent = ask(Response(body=candidate(' Halo kak ')), schema={'type': 'OBJECT'})
    assert text == 'Halo kak'
    assert '/projects/demo/locations/global/' in sent['url'] and sent['json']['generationConfig']['responseSchema'] == {'type': 'OBJECT'}


@pytest.mark.parametrize('response', [Response(429), Response(body={}), Response(body=candidate('Halo k', 'MAX_TOKENS')), Response(body=candidate(''))])
def test_unusable_answers_are_errors(response):
    with pytest.raises(vertex.AiError):
        ask(response)


@emulator
def test_draft_uses_facts_without_personal_data_and_stays_in_the_conversation():
    from shared.firestore_client import db
    mark = uuid.uuid4().hex[:8]
    buyer, product, mine, theirs = f'ai-{mark}', f'p-{mark}', f'O-{mark}', f'X-{mark}'
    chat = db.collection('zarqa_shop_chats').document(buyer).collection('messages')
    db.document('zarqa_settings/ai').set({'enabled': True})
    db.document(f'products/{product}').set(PRODUCT)
    for order_id, uid in ((mine, buyer), (theirs, 'orang-lain')):
        db.document(f'orders/{order_id}').set({'userId': uid, 'status': 'shipped', 'items': [{'name': f'Barang {order_id}', 'quantity': 1}],
            'shipping': {'courier': 'jne', 'waybill_number': f'R{order_id}', 'customer_name': 'Siti Rahma', 'phone': '081234567890', 'address': {'detail': 'Jl. Melati'}}})
    prompts = []

    def model(system, prompt, **_):
        prompts.append(prompt)
        return 'Halo kak'
    try:
        with pytest.raises(AssistError, match='Belum ada pesan'):
            draft_reply(db, buyer, now=NOW, generate=model)
        chat.document('1').set({'sender': 'buyer', 'text': 'Produk', 'card': {'type': 'product', 'id': product}, 'createdAt': NOW - HOUR})
        chat.document('2').set({'sender': 'buyer', 'text': 'L ada? wa 081299998888', 'createdAt': NOW})
        assert draft_reply(db, buyer, mine, NOW, model) == {'text': 'Halo kak'}
        assert 'Gamis Aira' in prompts[0] and f'RO-{mark}' in prompts[0] and 'sedang dikirim' in prompts[0]
        assert prompts[0].index('Pembeli: Produk') < prompts[0].index('Pembeli: L ada?')
        for private in ('Siti', '0812', 'Melati'):
            assert private not in prompts[0]
        draft_reply(db, buyer, theirs, NOW, model)
        assert f'Barang {theirs}' not in prompts[1]
    finally:
        db.recursive_delete(db.collection('zarqa_shop_chats').document(buyer))
        for path in (f'products/{product}', f'orders/{mine}', f'orders/{theirs}', 'zarqa_settings/ai', 'zarqa_ai_usage/2026-12-23'):
            db.document(path).delete()


@emulator
def test_guides_the_switch_and_the_daily_ceiling():
    from shared.firestore_client import db
    guides = [{'id': 'resi', 'question': 'Cetak resi?', 'answer': 'Buka Pesanan.'}]
    settings, usage = db.document('zarqa_settings/ai'), db.document('zarqa_ai_usage/2026-12-23')
    settings.delete()
    usage.delete()
    reply = {'answer': 'Buka Pesanan.', 'topic': 'resi'}

    def model(system, prompt, schema):
        return json.dumps(reply)
    try:
        with pytest.raises(AssistError, match='belum dinyalakan'):
            answer_question(db, 'cara cetak resi', guides, NOW, model)
        settings.set({'enabled': True})
        assert answer_question(db, 'cara cetak resi', guides, NOW, model) == {'text': 'Buka Pesanan.', 'topic': 'resi'}
        reply['topic'] = 'karangan'
        assert answer_question(db, 'cara cetak resi', guides, NOW, model)['topic'] == ''
        with pytest.raises(vertex.AiError):
            answer_question(db, 'cara cetak resi', guides, NOW, lambda *a, **k: 'bukan json')
        assert usage.get().to_dict()['count'] == 3
        with pytest.raises(AssistError, match='Batas'):
            check_allowed(db, NOW, limit=3)
    finally:
        settings.delete()
        usage.delete()
