from types import SimpleNamespace

import pytest

from scripts.migrate_zarqa_role_claim import validated_claims


def user(**overrides):
    fields = {'uid': 'zarqa-uid', 'email': 'owner@zarqa.test', 'disabled': False,
              'custom_claims': {'role': 'admin', 'other_app': True}}
    fields.update(overrides)
    return SimpleNamespace(**fields)


def profile(**overrides):
    fields = {'uid': 'zarqa-uid', 'email': 'owner@zarqa.test', 'role': 'owner'}
    fields.update(overrides)
    return fields


def test_migration_preserves_other_app_claims():
    assert validated_claims(user(), profile(), 'owner@zarqa.test', 'owner') == {
        'role': 'admin', 'other_app': True, 'zarqa_role': 'owner',
    }


def test_staging_role_does_not_grant_production_role():
    claims = validated_claims(user(), profile(), 'owner@zarqa.test', 'owner', 'zarqa-staging')
    assert claims['zarqa_staging_role'] == 'owner'
    assert 'zarqa_role' not in claims


@pytest.mark.parametrize('auth_user,zarqa_profile,email,role', [
    (user(uid='other-uid'), profile(), 'owner@zarqa.test', 'owner'),
    (user(), profile(email='other@zarqa.test'), 'owner@zarqa.test', 'owner'),
    (user(), profile(role='customer'), 'owner@zarqa.test', 'owner'),
    (user(disabled=True), profile(), 'owner@zarqa.test', 'owner'),
    (user(custom_claims={'zarqa_role': 'warehouse_manager'}), profile(), 'owner@zarqa.test', 'owner'),
])
def test_migration_rejects_wrong_identity_or_conflicting_role(auth_user, zarqa_profile, email, role):
    with pytest.raises(ValueError):
        validated_claims(auth_user, zarqa_profile, email, role)
