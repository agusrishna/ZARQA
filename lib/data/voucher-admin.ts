import { collection, doc, getDocs, limit, orderBy, query, runTransaction, startAfter, type Firestore, type QueryDocumentSnapshot } from 'firebase/firestore';
import type { Voucher } from '@/lib/types/voucher';

export const VOUCHER_PAGE_SIZE = 25;

export class VoucherCodeExistsError extends Error {}

export async function loadVoucherPage(db: Firestore, after: QueryDocumentSnapshot | null = null) {
  const base = collection(db, 'vouchers');
  const q = after
    ? query(base, orderBy('createdAt', 'desc'), startAfter(after), limit(VOUCHER_PAGE_SIZE + 1))
    : query(base, orderBy('createdAt', 'desc'), limit(VOUCHER_PAGE_SIZE + 1));
  const snap = await getDocs(q);
  const visible = snap.docs.slice(0, VOUCHER_PAGE_SIZE);
  return {
    vouchers: visible.map((item) => ({ ...(item.data() as Omit<Voucher, 'code'>), code: item.id })),
    lastVisible: visible.at(-1) ?? null,
    hasNext: snap.docs.length > VOUCHER_PAGE_SIZE,
  };
}

export async function createVoucher(db: Firestore, voucher: Voucher): Promise<void> {
  const voucherRef = doc(db, 'vouchers', voucher.code);
  await runTransaction(db, async (transaction) => {
    if ((await transaction.get(voucherRef)).exists()) throw new VoucherCodeExistsError();
    transaction.set(voucherRef, { ...voucher, reservedCount: 0, redeemedCount: 0 });
  });
}
