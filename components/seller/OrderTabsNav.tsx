import { ORDER_TABS, orderTabHref } from '@/lib/seller/orderTabs';
import { TabLink } from '@/components/seller/SellerUi';

/** Scrolling status tabs shared by the order list and the return list. */
export function OrderTabsNav({ active }: { active: string | null }) {
  const [before, after] = [ORDER_TABS.slice(0, 5), ORDER_TABS.slice(5)];
  const link = (tab: (typeof ORDER_TABS)[number]) => (
    <TabLink key={tab.id} href={orderTabHref({ tab: tab.id })} active={active === tab.id}>{tab.label}</TabLink>
  );
  return (
    <nav aria-label="Status pesanan" className="-mx-3 -mt-3 flex overflow-x-auto bg-white px-1 [scrollbar-width:none] lg:mx-0 lg:mt-0 lg:rounded-xl">
      {before.map(link)}
      <TabLink href="/seller/returns" active={active === 'returns'}>Retur</TabLink>
      {after.map(link)}
    </nav>
  );
}
