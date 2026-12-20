import hashlib

from adapters import midtrans


def signature(secret):
    return hashlib.sha512(f'order-1' f'200' f'100000.00' f'{secret}'.encode()).hexdigest()


def test_webhook_uses_separate_signature_secret(monkeypatch):
    monkeypatch.setattr(midtrans, 'IS_MOCK', False)
    monkeypatch.setattr(midtrans, 'MIDTRANS_SERVER_KEY', 'server-key')
    monkeypatch.setattr(midtrans, 'MIDTRANS_SIGNATURE_SECRET_KEY', 'signature-secret')

    assert midtrans.verify_signature('order-1', '200', '100000.00', signature('signature-secret'))
    assert not midtrans.verify_signature('order-1', '200', '100000.00', signature('server-key'))


def test_legacy_webhook_can_use_unchanged_server_key(monkeypatch):
    monkeypatch.setattr(midtrans, 'IS_MOCK', False)
    monkeypatch.setattr(midtrans, 'MIDTRANS_SERVER_KEY', 'legacy-key')
    monkeypatch.setattr(midtrans, 'MIDTRANS_SIGNATURE_SECRET_KEY', None)

    assert midtrans.verify_signature('order-1', '200', '100000.00', signature('legacy-key'))
