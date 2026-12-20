from types import SimpleNamespace

import pytest

from firebase_functions import https_fn
from shared.auth_guard import require_role, token_revoked as real_token_revoked


@pytest.fixture(autouse=True)
def no_revocations(monkeypatch):
    # Role checks here; revocation markers have their own tests below.
    monkeypatch.setattr('shared.auth_guard.token_revoked', lambda uid, token: False)


def request(uid, claims):
    return SimpleNamespace(auth=SimpleNamespace(uid=uid, token=claims))


def test_combined_role_grants_matching_task(monkeypatch):
    monkeypatch.delenv('ZARQA_APP_ENVIRONMENT', raising=False)
    assert require_role(request('staff-1', {'zarqa_roles': ['marketing', 'customer_support']}),
                        {'customer_support'}) == 'staff-1'


def test_unrelated_app_claim_does_not_grant_access(monkeypatch):
    monkeypatch.delenv('ZARQA_APP_ENVIRONMENT', raising=False)
    with pytest.raises(https_fn.HttpsError):
        require_role(request('other-1', {'role': 'owner'}), {'marketing'})


def test_staging_does_not_use_production_roles(monkeypatch):
    monkeypatch.setenv('ZARQA_APP_ENVIRONMENT', 'staging')
    with pytest.raises(https_fn.HttpsError):
        require_role(request('staff-1', {'zarqa_roles': ['owner']}), {'marketing'})
    assert require_role(request('staff-1', {'zarqa_staging_roles': ['marketing']}),
                        {'marketing'}) == 'staff-1'


def fake_db(marker):
    from unittest.mock import MagicMock
    db = MagicMock()
    snapshot = db.collection.return_value.document.return_value.get.return_value
    snapshot.exists = marker is not None
    snapshot.to_dict.return_value = marker
    return db


def test_token_issued_before_role_removal_is_revoked():
    token_revoked = real_token_revoked
    assert token_revoked('u', {'iat': 100}, db=fake_db(None)) is False
    assert token_revoked('u', {'iat': 100}, db=fake_db({'validAfter': 100})) is True
    assert token_revoked('u', {'iat': 101}, db=fake_db({'validAfter': 100})) is False
    # A token or marker without a usable time fails closed.
    assert token_revoked('u', {}, db=fake_db({'validAfter': 100})) is True
    assert token_revoked('u', {'iat': 101}, db=fake_db({'validAfter': 'x'})) is True


def test_require_role_refuses_a_revoked_token(monkeypatch):
    monkeypatch.delenv('ZARQA_APP_ENVIRONMENT', raising=False)
    monkeypatch.setattr('shared.auth_guard.token_revoked', lambda uid, token: True)
    with pytest.raises(https_fn.HttpsError) as caught:
        require_role(request('staff-1', {'zarqa_roles': ['marketing'], 'iat': 1}), {'marketing'})
    assert 'Silakan masuk lagi' in caught.value.message
