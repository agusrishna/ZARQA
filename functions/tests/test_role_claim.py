from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest

from shared.role_claim import (ROLE_CLAIM, STAGING_ROLE_CLAIM, assign_zarqa_role, matches_zarqa_profile,
                               role_claim_for_environment, with_zarqa_role, assign_zarqa_roles,
                               effective_roles, validate_roles)


def test_zarqa_role_preserves_unrelated_claims():
    old = {'role': 'admin', 'billing_access': True, ROLE_CLAIM: 'customer'}
    new = with_zarqa_role(old, 'owner')
    assert new == {'role': 'admin', 'billing_access': True, ROLE_CLAIM: 'owner'}
    assert old[ROLE_CLAIM] == 'customer'


def test_zarqa_role_initializes_empty_claims():
    assert with_zarqa_role(None, 'warehouse_manager') == {ROLE_CLAIM: 'warehouse_manager'}


def test_staging_claim_is_separate():
    assert role_claim_for_environment('staging') == STAGING_ROLE_CLAIM
    assert role_claim_for_environment(None) == ROLE_CLAIM
    assert with_zarqa_role({'role': 'admin'}, 'owner', STAGING_ROLE_CLAIM) == {
        'role': 'admin', STAGING_ROLE_CLAIM: 'owner',
    }


def test_role_target_requires_matching_profile():
    user = SimpleNamespace(uid='zarqa-uid', email='Owner@zarqa.test', disabled=False)
    assert matches_zarqa_profile(user, {'uid': 'zarqa-uid', 'email': 'owner@zarqa.test'})
    assert not matches_zarqa_profile(user, {'uid': 'another-uid', 'email': 'owner@zarqa.test'})
    assert not matches_zarqa_profile(user, {'uid': 'zarqa-uid', 'email': 'other@zarqa.test'})
    assert not matches_zarqa_profile(user, None)


def test_role_assignment_does_not_touch_auth_for_other_app_user():
    auth_client = MagicMock()
    auth_client.get_user.return_value = SimpleNamespace(
        uid='other-uid', email='owner@other.test', disabled=False, custom_claims={'role': 'admin'},
    )
    db = MagicMock()
    snapshot = db.collection.return_value.document.return_value.get.return_value
    snapshot.exists = False
    try:
        assign_zarqa_role(auth_client, db, 'other-uid', 'owner', object())
    except ValueError:
        pass
    else:
        raise AssertionError('A matching ZARQA profile is required')
    auth_client.set_custom_user_claims.assert_not_called()
    db.collection.return_value.document.return_value.update.assert_not_called()


def test_role_assignment_preserves_other_claims_for_matching_user():
    auth_client = MagicMock()
    auth_client.get_user.return_value = SimpleNamespace(
        uid='zarqa-uid', email='owner@zarqa.test', disabled=False, custom_claims={'role': 'admin'},
    )
    db = MagicMock()
    profile_ref = db.collection.return_value.document.return_value
    profile_ref.get.return_value.exists = True
    profile_ref.get.return_value.to_dict.return_value = {
        'uid': 'zarqa-uid', 'email': 'owner@zarqa.test', 'role': 'customer',
    }
    assign_zarqa_role(auth_client, db, 'zarqa-uid', 'owner', 'now')
    auth_client.set_custom_user_claims.assert_called_once_with(
        'zarqa-uid', {'role': 'admin', 'zarqa_role': 'owner'},
    )
    profile_ref.update.assert_called_once_with({'role': 'owner', 'updatedAt': 'now'})


def test_multi_role_assignment_preserves_other_apps_and_staging():
    auth_client = MagicMock()
    auth_client.get_user.return_value = SimpleNamespace(
        uid='zarqa-uid', email='staff@zarqa.test', disabled=False,
        custom_claims={'role': 'admin', 'zarqa_role': 'warehouse_manager', 'zarqa_staging_roles': ['marketing']},
    )
    db = MagicMock()
    profile_ref = db.collection.return_value.document.return_value
    profile_ref.get.return_value.exists = True
    profile_ref.get.return_value.to_dict.return_value = {'uid': 'zarqa-uid', 'email': 'staff@zarqa.test'}
    assign_zarqa_roles(auth_client, db, 'zarqa-uid', ['marketing', 'customer_support'], 'now')
    auth_client.set_custom_user_claims.assert_called_once_with('zarqa-uid', {
        'role': 'admin', 'zarqa_staging_roles': ['marketing'],
        'zarqa_roles': ['customer_support', 'marketing'],
    })
    profile_ref.update.assert_called_once_with({
        'roles': ['customer_support', 'marketing'], 'role': 'customer_support', 'updatedAt': 'now',
    })


def test_multi_role_claim_takes_precedence_over_legacy():
    assert effective_roles({'zarqa_role': 'owner', 'zarqa_roles': []}) == set()
    assert effective_roles({'zarqa_role': 'warehouse_manager'}) == {'warehouse_manager'}
    assert effective_roles({'role': 'owner'}) == set()


def test_owner_cannot_be_combined_with_other_roles():
    try:
        validate_roles(['owner', 'marketing'])
    except ValueError:
        pass
    else:
        raise AssertionError('Owner must be exclusive')


@pytest.mark.parametrize('claim_role,profile_role', [
    ('owner', 'owner'),
    ('owner', 'customer'),
    ('customer', 'owner'),
])
def test_owner_cannot_be_demoted_from_staff_page(claim_role, profile_role):
    auth_client = MagicMock()
    auth_client.get_user.return_value = SimpleNamespace(
        uid='zarqa-uid', email='owner@zarqa.test', disabled=False,
        custom_claims={'zarqa_role': claim_role, 'role': 'admin'},
    )
    db = MagicMock()
    profile_ref = db.collection.return_value.document.return_value
    profile_ref.get.return_value.exists = True
    profile_ref.get.return_value.to_dict.return_value = {
        'uid': 'zarqa-uid', 'email': 'owner@zarqa.test', 'role': profile_role,
    }
    try:
        assign_zarqa_role(auth_client, db, 'zarqa-uid', 'customer', 'now')
    except ValueError as exc:
        assert 'Role owner' in str(exc)
    else:
        raise AssertionError('Owner demotion must be rejected')
    auth_client.set_custom_user_claims.assert_not_called()
    profile_ref.update.assert_not_called()


@pytest.mark.parametrize('claims,profile', [
    ({'zarqa_roles': ['owner']}, {}),
    ({'zarqa_role': 'owner'}, {}),
    ({}, {'roles': ['owner']}),
])
def test_owner_cannot_lose_owner_through_multi_role_change(claims, profile):
    auth_client = MagicMock()
    auth_client.get_user.return_value = SimpleNamespace(
        uid='zarqa-uid', email='owner@zarqa.test', disabled=False, custom_claims=claims)
    db = MagicMock()
    profile_ref = db.collection.return_value.document.return_value
    profile_ref.get.return_value.exists = True
    profile_ref.get.return_value.to_dict.return_value = {'uid': 'zarqa-uid', 'email': 'owner@zarqa.test', **profile}
    with pytest.raises(ValueError, match='Role owner'):
        assign_zarqa_roles(auth_client, db, 'zarqa-uid', ['marketing'], 'now')
    auth_client.set_custom_user_claims.assert_not_called()


def _staff(claims):
    auth_client = MagicMock()
    auth_client.get_user.return_value = SimpleNamespace(
        uid='zarqa-uid', email='staff@zarqa.test', disabled=False, custom_claims=claims,
        tokens_valid_after_timestamp=1_766_300_000_000,
    )
    db = MagicMock()
    profile_ref = db.collection.return_value.document.return_value
    profile_ref.get.return_value.exists = True
    profile_ref.get.return_value.to_dict.return_value = {'uid': 'zarqa-uid', 'email': 'staff@zarqa.test'}
    return auth_client, db


def test_removing_a_role_ends_old_sessions():
    auth_client, db = _staff({'zarqa_roles': ['marketing', 'finance']})
    assign_zarqa_roles(auth_client, db, 'zarqa-uid', ['marketing'], 'now')
    auth_client.revoke_refresh_tokens.assert_called_once_with('zarqa-uid')
    marker = db.collection.return_value.document.return_value.set.call_args.args[0]
    assert marker['uid'] == 'zarqa-uid' and marker['validAfter'] == 1_766_300_000
    assert 'expiresAt' in marker
    db.collection.assert_any_call('zarqa_access_revocations')


def test_adding_a_role_keeps_sessions():
    auth_client, db = _staff({'zarqa_roles': ['marketing']})
    assign_zarqa_roles(auth_client, db, 'zarqa-uid', ['marketing', 'finance'], 'now')
    auth_client.revoke_refresh_tokens.assert_not_called()
    db.collection.return_value.document.return_value.set.assert_not_called()


def test_staging_change_does_not_revoke_for_production_roles():
    auth_client, db = _staff({'zarqa_roles': ['finance'], 'zarqa_staging_roles': ['marketing']})
    assign_zarqa_roles(auth_client, db, 'zarqa-uid', ['marketing', 'finance'], 'now', environment='staging')
    auth_client.revoke_refresh_tokens.assert_not_called()
