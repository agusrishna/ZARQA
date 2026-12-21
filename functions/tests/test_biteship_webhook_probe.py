from flask import Request


def test_registration_probe_is_inert_and_payload_still_requires_secret(monkeypatch):
    import main

    monkeypatch.setattr(main, 'BITESHIP_WEBHOOK_SECRET', 'test-secret')

    def reject_shipping_update(*args, **kwargs):
        raise AssertionError('Registration probe must not update shipping')

    monkeypatch.setattr(main, 'sync_shipping_notice', reject_shipping_update)

    probe = Request.from_values(method='POST', content_type='application/json')
    assert main.biteship_webhook(probe).status_code == 204

    payload = Request.from_values(method='POST', content_type='application/json', data=b'{}')
    assert main.biteship_webhook(payload).status_code == 401

    invalid = Request.from_values(method='POST', content_type='application/json', data=b'{}',
                                  headers={'X-Zarqa-Biteship-Secret': 'wrong'})
    assert main.biteship_webhook(invalid).status_code == 401
