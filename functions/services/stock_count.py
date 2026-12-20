"""Stock counts (stock opname): physical counts become the system stock.

A count sets each counted SKU's stock to the units found on the shelf.
Reserved units are still on the shelf until they ship, so a count below the
reserved units is refused: those orders would have nothing to send. Each
count is kept at products/{id}/stock_counts/{countId}; the product carries
lastStockCount so the stock history labels the change and its counter.
"""
from google.cloud import firestore

MAX_UNITS = 100_000
NOTE_CHARS = 200
MAX_LINES = 60


class StockCountError(ValueError):
    pass


def clean_counts(counts):
    """{sku: units} from the request, or StockCountError."""
    if not isinstance(counts, list) or not counts or len(counts) > MAX_LINES:
        raise StockCountError('Isi hitungan untuk minimal satu varian.')
    cleaned = {}
    for line in counts:
        sku = line.get('sku') if isinstance(line, dict) else None
        units = line.get('counted') if isinstance(line, dict) else None
        if not isinstance(sku, str) or not sku or len(sku) > 64:
            raise StockCountError('SKU tidak valid.')
        if type(units) is not int or units < 0 or units > MAX_UNITS:
            raise StockCountError(f'Hitungan {sku} harus angka bulat 0–{MAX_UNITS}.')
        if sku in cleaned:
            raise StockCountError(f'{sku} dihitung dua kali.')
        cleaned[sku] = units
    return cleaned


def plan_count(variants, counted):
    """(new variants, lines) for counted {sku: units}; lines list only SKUs whose stock changes."""
    by_sku = {v.get('sku'): v for v in variants if isinstance(v, dict)}
    unknown = [sku for sku in counted if sku not in by_sku]
    if unknown:
        raise StockCountError(f'Varian {unknown[0]} tidak ada di produk ini. Muat ulang halaman.')
    lines = []
    updated = []
    for variant in variants:
        sku = variant.get('sku') if isinstance(variant, dict) else None
        if sku not in counted:
            updated.append(variant)
            continue
        stock, reserved = variant.get('stock', 0), variant.get('reserved', 0)
        units = counted[sku]
        if type(reserved) is int and units < reserved:
            raise StockCountError(
                f'Hitungan {sku} ({units}) lebih kecil dari unit yang sudah dipesan ({reserved}). '
                'Periksa lagi rak dan pesanan yang belum dikirim.')
        if units != stock:
            lines.append({'sku': sku, 'before': stock, 'counted': units, 'difference': units - stock})
        updated.append({**variant, 'stock': units})
    return updated, lines


def record_stock_count(db, product_id, counts, actor, note, count_id):
    """Apply a count in one transaction. Returns {'countId', 'lines'}; repeating a count_id returns the first result."""
    counted = clean_counts(counts)
    note = ' '.join(str(note or '').split())[:NOTE_CHARS]
    product_ref = db.collection('products').document(product_id)
    count_ref = product_ref.collection('stock_counts').document(count_id)

    @firestore.transactional
    def apply(transaction):
        existing = count_ref.get(transaction=transaction)
        if existing.exists:
            return {'countId': count_id, 'lines': existing.to_dict().get('lines', [])}
        snapshot = product_ref.get(transaction=transaction)
        if not snapshot.exists:
            raise StockCountError('Produk tidak ditemukan.')
        product = snapshot.to_dict() or {}
        variants = product.get('variants') or []
        updated, lines = plan_count(variants, counted)
        transaction.set(count_ref, {
            # productId and productName let the history page list counts across products.
            'productId': product_id, 'productName': str(product.get('name') or '')[:120],
            'lines': lines, 'counted': len(counted), 'note': note, 'actorUid': actor,
            'createdAt': firestore.SERVER_TIMESTAMP,
        })
        transaction.update(product_ref, {
            'variants': updated,
            'lastStockCount': {'id': count_id, 'by': actor, 'at': firestore.SERVER_TIMESTAMP},
            'updatedAt': firestore.SERVER_TIMESTAMP,
        })
        return {'countId': count_id, 'lines': lines}

    return apply(db.transaction())
