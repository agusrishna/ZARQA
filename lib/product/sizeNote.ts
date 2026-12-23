/** The line of the seller's size guide written for one size, such as "XL: LD 110 cm". Null when there is none. */
export function sizeNote(sizeGuide: string | undefined, size: string): string | null {
  const wanted = size.trim().toLowerCase();
  for (const line of (sizeGuide ?? '').split('\n')) {
    const at = line.search(/[:=]/);
    if (at > 0 && line.slice(0, at).trim().toLowerCase() === wanted) return line.slice(at + 1).trim() || null;
  }
  return null;
}
