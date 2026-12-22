export const TARGET_LABEL: Record<string, string> = {
  product: 'Produk',
  product_cost: 'HPP produk',
  voucher: 'Voucher',
  storefront: 'Beranda toko',
  campaign: 'Kampanye beranda',
  order: 'Pesanan dan retur',
  payment: 'Pembayaran',
  user: 'Akses staf',
};
export const AUDIT_TARGETS = Object.keys(TARGET_LABEL);

const ACTION_LABEL: Record<string, string> = {
  created: 'Membuat',
  updated: 'Mengubah',
  deleted: 'Menghapus',
  role_changed: 'Mengubah peran',
  return_approved: 'Menyetujui retur',
  return_declined: 'Menolak retur',
  return_receive: 'Menerima barang retur',
  return_inspect: 'Memeriksa barang retur',
  refund_draft: 'Membuat draf refund',
  refund_withdraw: 'Menarik draf refund',
  refund_refund: 'Menyetujui refund retur',
  refund_sent: 'Mencatat transfer refund',
  refund_retry: 'Mencoba ulang refund',
  refund_close: 'Menutup retur tanpa refund',
  shipment_followup: 'Menindaklanjuti pengiriman',
  parcel_stock: 'Mencatat stok paket kembali',
  payment_review: 'Meninjau pembayaran',
};

export function actionLabel(action: string) {
  return ACTION_LABEL[action] ?? action;
}

export function targetLabel(target: string) {
  return TARGET_LABEL[target] ?? target;
}

export function parseTarget(value: string | null) {
  return value && AUDIT_TARGETS.includes(value) ? value : null;
}

// Where to look at the thing that changed, if it has a page.
export function targetHref(targetType: string, targetId: string) {
  if (targetType === 'product' || targetType === 'product_cost') return `/seller/products/${targetId}/edit`;
  if (targetType === 'order') return `/seller/orders/${targetId}`;
  if (targetType === 'voucher') return '/seller/vouchers';
  if (targetType === 'storefront' || targetType === 'campaign') return '/seller/storefront';
  if (targetType === 'payment') return '/seller/payments';
  if (targetType === 'user') return '/seller/users';
  return null;
}
