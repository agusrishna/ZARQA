import type { Order } from '@/lib/types/order';
import { ZARQA_WATERMARK, orderToResiView, type ResiSender } from '@/lib/seller/orderResiLabel';
import { renderPickingList } from '@/lib/seller/pickingList';
import { buildResiDocument, openResiPrintWindow, resiFontCss, writeResiPrintWindow, type ResiDesign } from '@/lib/seller/resiLabel';

const BLOCKED = 'Jendela cetak diblokir browser. Izinkan pop-up lalu coba lagi.';

/** Both open the print window inside the click, so popup blockers allow it. They return an error text, or ''. */
export async function printLabels(orders: Order[], sender: ResiSender | null, design: ResiDesign): Promise<string> {
  if (!orders.length) return '';
  const win = openResiPrintWindow();
  if (!win) return BLOCKED;
  try {
    writeResiPrintWindow(win, await buildResiDocument(orders.map((order) => orderToResiView(order, sender)), design,
      { origin: window.location.origin, autoPrint: true, printedAt: new Date(), title: 'Resi ZARQA', watermark: ZARQA_WATERMARK }));
    return '';
  } catch {
    win.close();
    return 'Resi belum bisa dicetak. Coba lagi.';
  }
}

export function printPickingList(orders: Order[]): string {
  if (!orders.length) return '';
  const win = openResiPrintWindow();
  if (!win) return BLOCKED;
  writeResiPrintWindow(win, renderPickingList(orders, { fontCss: resiFontCss(window.location.origin), printedAt: new Date(), autoPrint: true }));
  return '';
}
