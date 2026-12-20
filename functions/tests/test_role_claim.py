from shared.role_claim import ROLE_CLAIM, STAGING_ROLE_CLAIM, role_claim_for_environment, with_zarqa_role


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
