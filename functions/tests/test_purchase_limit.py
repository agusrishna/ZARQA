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


def test_buyer_limit_adds_earlier_orders_and_skips_cancelled():
    from services.purchase_limit import buyer_limit, check_buyer_limits, units_bought
    assert buyer_limit({'maxPerBuyer': 2}) == 2
    for bad in (0, 100, 1.5, '2', None, True):
        assert buyer_limit({'maxPerBuyer': bad}) is None
    orders = [
        {'status': 'paid', 'items': [{'productId': 'p', 'quantity': 1}, {'productId': 'q', 'quantity': 4}]},
        {'status': 'awaiting_payment', 'items': [{'productId': 'p', 'quantity': 1}]},
        {'status': 'cancelled', 'items': [{'productId': 'p', 'quantity': 5}]},
        {'status': 'shipped', 'items': [{'productId': 'p', 'quantity': -2}, 'rusak']},
    ]
    assert units_bought(orders, 'p') == 2
    products = {'p': {'name': 'Gamis', 'maxPerBuyer': 3}, 'q': {'name': 'Khimar'}}
    check_buyer_limits([{'productId': 'p', 'quantity': 1}, {'productId': 'q', 'quantity': 9}], products, {'p': 2})
    with pytest.raises(PurchaseLimitError, match='Anda masih bisa membeli 1'):
        check_buyer_limits([{'productId': 'p', 'quantity': 2}], products, {'p': 2})
    with pytest.raises(PurchaseLimitError, match='sudah mencapai batas 3'):
        check_buyer_limits([{'productId': 'p', 'quantity': 1}], products, {'p': 3})


def test_minimum_counts_all_variants():
    from services.purchase_limit import minimum_units
    for bad in (0, 100, '2', True, None):
        assert minimum_units({'minPerOrder': bad}) == 1
    products = {'p': {'name': 'Gamis', 'minPerOrder': 2}}
    check_purchase_limits([{'productId': 'p', 'quantity': 1}, {'productId': 'p', 'quantity': 1}], products)
    with pytest.raises(PurchaseLimitError, match='Minimal 2 barang per pesanan untuk Gamis'):
        check_purchase_limits([{'productId': 'p', 'quantity': 1}], products)
