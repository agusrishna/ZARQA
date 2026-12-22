// A product the voucher counts, with every variant or only the listed SKUs.
export interface VoucherScope { productId: string; name: string; skus?: string[] }

export interface Voucher {
  code: string;
  // Absent on older vouchers, which discount goods. An order takes one of each kind.
  kind?: 'goods' | 'shipping';
  // Absent: the voucher counts the whole cart.
  scope?: VoucherScope[];
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minSpend: number;
  maxDiscount?: number;
  usageLimit?: number;
  reservedCount?: number;
  redeemedCount?: number;
  isActive: boolean;
  expiresAt: number;
  createdAt: number;
  updatedAt: number;
}
