/** Mirrors clean_point in functions/services/shipping_settings.py: a coordinate inside Indonesia. */
export interface Point { latitude: number; longitude: number }

export function cleanPoint(value: { latitude?: unknown; longitude?: unknown } | null | undefined): Point | null {
  const { latitude, longitude } = value ?? {};
  if (typeof latitude !== 'number' || typeof longitude !== 'number') return null;
  return latitude >= -11.5 && latitude <= 6.5 && longitude >= 94.5 && longitude <= 141.5 ? { latitude, longitude } : null;
}

/** "-6.2443, 106.7835", the way Google Maps copies a point. */
export function parsePoint(text: string): Point | null {
  const match = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(\d{2,3}(?:\.\d+)?)\s*$/.exec(text);
  return match ? cleanPoint({ latitude: Number(match[1]), longitude: Number(match[2]) }) : null;
}

export const mapsHref = (point: Point) => `https://www.google.com/maps?q=${point.latitude},${point.longitude}`;
