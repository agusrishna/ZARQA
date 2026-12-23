/** The stored photo per colour, without anything that is not a usable address. With `colors`, other names are dropped. */
export function cleanColorImages(value: unknown, colors?: string[]): Record<string, string> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const kept = Object.entries(value).filter((entry): entry is [string, string] =>
    typeof entry[1] === 'string' && entry[1].length > 0 && (!colors || colors.includes(entry[0])));
  return kept.length ? Object.fromEntries(kept) : undefined;
}
