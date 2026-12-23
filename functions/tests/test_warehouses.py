from services.stock_service import with_permanent_deduction, with_reserved_delta, with_restock
from services.warehouses import clean_warehouses, pick_warehouse, with_origin

ENTRY = {'id': 'bdg001', 'name': 'Bandung', 'originName': 'Admin', 'originPhone': '0812345678',
         'originAddress': 'Jl. Contoh 1', 'originAreaId': 'A1', 'originAreaLabel': 'Ciwidey, Bandung'}
EXTRA = clean_warehouses({'list': [ENTRY, {'id': 'bad', 'name': 'x'}]})


def variant(stock=10, reserved=0, at=0, held=0, sku='S'):
    return {'sku': sku, 'stock': stock, 'reserved': reserved, **({'at': {'bdg001': at}} if at else {}), **({'held': {'bdg001': held}} if held else {})}


def chosen(*lines):
    return (pick_warehouse(list(lines), EXTRA) or {}).get('id')


def test_only_complete_warehouses_are_used():
    assert [w['id'] for w in EXTRA] == ['bdg001']


def test_main_ships_first_and_the_extra_one_only_for_a_whole_order():
    assert chosen((variant(at=4), 6)) is None
    assert chosen((variant(at=10), 2)) == 'bdg001'
    assert chosen((variant(at=10), 2), (variant(at=0, sku='T'), 1)) is None
    assert chosen((variant(at=10, held=9), 2)) is None
    assert pick_warehouse([(variant(at=10), 2)], []) is None


def test_the_split_follows_an_order_and_never_changes_the_totals_rule():
    held = with_reserved_delta([variant(at=5)], 'S', 2, 'bdg001')
    assert (held[0]['reserved'], held[0]['held']) == (2, {'bdg001': 2})
    paid = with_permanent_deduction(held, 'S', 2, 'bdg001')[0]
    assert (paid['stock'], paid['reserved'], paid['at'], paid['held']) == (8, 0, {'bdg001': 3}, {'bdg001': 0})
    assert with_restock([paid], 'S', 2, 'bdg001')[0]['at'] == {'bdg001': 5}
    assert 'at' not in with_restock([variant()], 'S', 1)[0]


def test_an_extra_warehouse_never_borrows_the_main_address():
    settings = {'originName': 'Utama', 'originPoint': {'latitude': -6.9, 'longitude': 107.6}, 'couriers': ['jne']}
    seen = with_origin(settings, EXTRA[0])
    assert seen['originName'] == 'Admin' and 'originPoint' not in seen and seen['couriers'] == ['jne']
    assert with_origin(settings, None) is settings
