// Whether a voucher can push a sale below cost price (HPP).
// For each product, the worst case is the smallest cart of that product
// alone that meets the minimum spend: the discount is largest relative to
// the margin there. Mixed carts sit between their products' cases.
export interface ProductMargin { id: string; name: string; price: number; hpp: number | null }

export interface VoucherTerms { discountType: 'percentage' | 'fixed'; discountValue: number; minSpend: number; maxDiscount?: number }

export interface MarginLoss { id: string; name: string; units: number; subtotal: number; discount: number; margin: number; loss: number }

export function voucherDiscount(terms: VoucherTerms, subtotal: number) {
  const raw = terms.discountType === 'percentage' ? Math.floor((subtotal * terms.discountValue) / 100) : terms.discountValue;
  const capped = terms.discountType === 'percentage' && terms.maxDiscount ? Math.min(raw, terms.maxDiscount) : raw;
  return Math.min(capped, subtotal);
}

export function worstCase(terms: VoucherTerms, product: ProductMargin): MarginLoss | null {
  if (product.hpp === null || product.price <= 0) return null;
  const units = Math.max(1, Math.ceil(terms.minSpend / product.price));
  const subtotal = units * product.price;
  const discount = voucherDiscount(terms, subtotal);
  const margin = (product.price - product.hpp) * units;
  const loss = discount - margin;
  return loss > 0 ? { id: product.id, name: product.name, units, subtotal, discount, margin, loss } : null;
}

export function voucherRisk(terms: VoucherTerms, products: ProductMargin[]) {
  const losses = products.flatMap((p) => worstCase(terms, p) ?? []).sort((a, b) => b.loss - a.loss || a.name.localeCompare(b.name, 'id'));
  const missingCost = products.filter((p) => p.hpp === null).map((p) => p.name);
  return { losses, missingCost };
}

// Lowest margin as a percentage of price, for the owner's reference.
export function lowestMarginPercent(products: ProductMargin[]) {
  const rates = products.filter((p) => p.hpp !== null && p.price > 0).map((p) => ((p.price - (p.hpp as number)) / p.price) * 100);
  return rates.length ? Math.round(Math.min(...rates) * 10) / 10 : null;
}
