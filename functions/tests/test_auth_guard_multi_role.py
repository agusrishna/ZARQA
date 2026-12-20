from types import SimpleNamespace

import pytest

from firebase_functions import https_fn
from shared.auth_guard import require_role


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
