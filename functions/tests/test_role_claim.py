from shared.role_claim import ROLE_CLAIM, with_zarqa_role


def test_zarqa_role_preserves_unrelated_claims():
    old = {'role': 'admin', 'billing_access': True, ROLE_CLAIM: 'customer'}
    new = with_zarqa_role(old, 'owner')
    assert new == {'role': 'admin', 'billing_access': True, ROLE_CLAIM: 'owner'}
    assert old[ROLE_CLAIM] == 'customer'


def test_zarqa_role_initializes_empty_claims():
    assert with_zarqa_role(None, 'warehouse_manager') == {ROLE_CLAIM: 'warehouse_manager'}
