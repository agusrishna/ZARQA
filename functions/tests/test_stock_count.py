import os
import uuid

import pytest

from services.stock_count import StockCountError, clean_counts, plan_count

VARIANTS = [
    {'sku': 'A', 'size': 'M', 'color': 'Hitam', 'stock': 10, 'reserved': 2},
    {'sku': 'B', 'size': 'L', 'color': 'Hitam', 'stock': 5, 'reserved': 0},
]


def test_counts_must_be_whole_units_once_per_sku():
    assert clean_counts([{'sku': 'A', 'counted': 0}]) == {'A': 0}
    for bad in ([], None, [{'sku': 'A', 'counted': -1}], [{'sku': 'A', 'counted': 1.5}],
                [{'sku': '', 'counted': 1}], [{'sku': 'A', 'counted': 1}, {'sku': 'A', 'counted': 2}], ['x']):
        with pytest.raises(StockCountError):
            clean_counts(bad)


def test_plan_sets_stock_and_lists_only_differences():
    updated, lines = plan_count(VARIANTS, {'A': 8, 'B': 5})
    assert [v['stock'] for v in updated] == [8, 5]
    assert updated[0]['reserved'] == 2
    assert lines == [{'sku': 'A', 'before': 10, 'counted': 8, 'difference': -2}]


def test_plan_refuses_counts_below_reserved_and_unknown_skus():
    with pytest.raises(StockCountError, match='sudah dipesan'):
        plan_count(VARIANTS, {'A': 1})
    with pytest.raises(StockCountError, match='tidak ada'):
        plan_count(VARIANTS, {'Z': 1})


@pytest.mark.skipif(os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080'
                    or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa', reason='requires demo-zarqa Firestore emulator')
def test_count_applies_once_and_keeps_reservations():
    from services.stock_count import record_stock_count
    from shared.firestore_client import db
    assert db.project == 'demo-zarqa'
    ref = db.collection('products').document(f'count-{uuid.uuid4().hex[:8]}')
    ref.set({'name': 'Gamis', 'isActive': True, 'variants': VARIANTS})
    try:
        result = record_stock_count(db, ref.id, [{'sku': 'A', 'counted': 7}], 'wh-1', '  rak   B ', 'count-0001')
        assert result['lines'] == [{'sku': 'A', 'before': 10, 'counted': 7, 'difference': -3}]
        data = ref.get().to_dict()
        assert [(v['stock'], v['reserved']) for v in data['variants']] == [(7, 2), (5, 0)]
        assert data['lastStockCount']['id'] == 'count-0001' and data['lastStockCount']['by'] == 'wh-1'
        saved = ref.collection('stock_counts').document('count-0001').get().to_dict()
        assert saved['note'] == 'rak B' and saved['actorUid'] == 'wh-1'
        assert saved['productId'] == ref.id and saved['productName'] == 'Gamis'
        # A retried submit returns the first result and changes nothing.
        again = record_stock_count(db, ref.id, [{'sku': 'A', 'counted': 1}], 'wh-1', '', 'count-0001')
        assert again['lines'] == result['lines']
        assert ref.get().to_dict()['variants'][0]['stock'] == 7
    finally:
        for doc in ref.collection('stock_counts').list_documents():
            doc.delete()
        ref.delete()
