export interface Voucher {
  code: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minSpend: number;
  maxDiscount?: number;
  isActive: boolean;
  expiresAt: number;
  createdAt: number;
  updatedAt: number;
}
