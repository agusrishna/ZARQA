import { httpsCallable } from 'firebase/functions';
import { functionName } from './name';
import { functions } from '@/lib/firebase/client';

export interface StockCountLine { sku: string; before: number; counted: number; difference: number }

const recordProductStockCountFn = httpsCallable<
  { productId: string; countId: string; counts: { sku: string; counted: number }[]; note: string },
  { countId: string; lines: StockCountLine[] }
>(functions, functionName('record_product_stock_count'));

// countId makes a retried submit apply the count once.
export async function recordProductStockCount(input: {
  productId: string; countId: string; counts: { sku: string; counted: number }[]; note: string;
}) {
  return (await recordProductStockCountFn(input)).data;
}
