import { redirect } from 'next/navigation';

// /seller has no page of its own; staff land on the Seller Center home.
// proxy.ts has already checked the session and staff role for this path.
export default function SellerIndexPage() {
  redirect('/seller/dashboard');
}
