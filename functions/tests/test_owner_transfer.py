from types import SimpleNamespace

import pytest

from scripts.transfer_zarqa_owner import validated_transfer_claims


def user(uid, email, claim='owner', **overrides):
    fields = {'uid': uid, 'email': email, 'disabled': False,
              'custom_claims': {'zarqa_role': claim, 'role': 'admin'}}
    fields.update(overrides)
    return SimpleNamespace(**fields)


def profile(uid, email, role='owner'):
    return {'uid': uid, 'email': email, 'role': role}


def test_transfer_preserves_other_claims_and_replacement_owner():
    old = user('old', 'old@zarqa.test')
    new = user('new', 'new@zarqa.test')
    claims = validated_transfer_claims(
        old, profile('old', 'old@zarqa.test'), 'old@zarqa.test',
        new, profile('new', 'new@zarqa.test'), 'new@zarqa.test', '(default)',
    )
    assert claims == {'zarqa_role': 'customer', 'role': 'admin'}
    assert new.custom_claims['zarqa_role'] == 'owner'


def test_staging_transfer_does_not_change_production_role():
    old = user('old', 'old@zarqa.test', custom_claims={
        'zarqa_role': 'owner', 'zarqa_staging_role': 'owner', 'role': 'admin',
    })
    new = user('new', 'new@zarqa.test', custom_claims={
        'zarqa_staging_role': 'owner',
    })
    claims = validated_transfer_claims(
        old, profile('old', 'old@zarqa.test'), 'old@zarqa.test',
        new, profile('new', 'new@zarqa.test'), 'new@zarqa.test', 'zarqa-staging',
    )
    assert claims == {
        'zarqa_role': 'owner', 'zarqa_staging_role': 'customer', 'role': 'admin',
    }


@pytest.mark.parametrize('old,new,old_profile,new_profile', [
    (user('old', 'old@zarqa.test'), user('new', 'new@zarqa.test', claim='customer'),
     profile('old', 'old@zarqa.test'), profile('new', 'new@zarqa.test')),
    (user('old', 'old@zarqa.test'), user('new', 'new@zarqa.test'),
     profile('old', 'old@zarqa.test'), profile('new', 'new@zarqa.test', role='customer')),
    (user('old', 'old@zarqa.test'), user('new', 'new@zarqa.test'),
     profile('old', 'other@zarqa.test'), profile('new', 'new@zarqa.test')),
    (user('old', 'old@zarqa.test', disabled=True), user('new', 'new@zarqa.test'),
     profile('old', 'old@zarqa.test'), profile('new', 'new@zarqa.test')),
    (user('old', 'old@zarqa.test'), user('old', 'old@zarqa.test'),
     profile('old', 'old@zarqa.test'), profile('old', 'old@zarqa.test')),
])
def test_transfer_rejects_missing_replacement_or_wrong_identity(old, new, old_profile, new_profile):
    with pytest.raises(ValueError):
        validated_transfer_claims(
            old, old_profile, 'old@zarqa.test', new, new_profile, 'new@zarqa.test', '(default)',
        )
