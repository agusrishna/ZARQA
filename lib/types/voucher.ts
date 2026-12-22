export interface Voucher {
  code: string;
  // Absent on older vouchers, which discount goods. An order takes one of each kind.
  kind?: 'goods' | 'shipping';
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
