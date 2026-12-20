export interface Voucher {
  code: string;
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
