import pytest

from services.purchase_limit import PurchaseLimitError, check_purchase_limits, purchase_limit


def test_limit_value_must_be_a_sane_integer():
    assert purchase_limit({'maxPerOrder': 3}) == 3
    for value in (0, 100, '3', 2.0, True, None):
        assert purchase_limit({'maxPerOrder': value}) is None


def test_units_add_up_across_variants():
    products = {'p': {'name': 'Gamis', 'maxPerOrder': 2}, 'q': {'name': 'Kerudung'}}
    check_purchase_limits([{'productId': 'p', 'quantity': 1}, {'productId': 'p', 'quantity': 1},
                           {'productId': 'q', 'quantity': 50}], products)
    with pytest.raises(PurchaseLimitError, match='Maksimal 2 barang per pesanan untuk Gamis'):
        check_purchase_limits([{'productId': 'p', 'quantity': 2}, {'productId': 'p', 'quantity': 1}], products)
