import { LOCALE } from "./dates";

export function money(amount: number, currency: string, compact = false): string {
  try {
    return new Intl.NumberFormat(LOCALE, {
      style: "currency",
      currency,
      maximumFractionDigits: compact || Math.abs(amount) >= 1000 ? 0 : 2,
      // $608.40 en lugar de $608.4; los enteros sin decimales ($600)
      minimumFractionDigits: compact || Math.abs(amount) >= 1000 || Number.isInteger(Math.round(amount * 100) / 100) ? 0 : 2,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

export function firstName(name: string | null | undefined): string {
  return (name ?? "").split(/\s+/)[0] ?? "";
}

/* ------------------------------ Mapas ------------------------------ */

export function directionsUrl(lat: number | null, lng: number | null, address?: string | null): string | null {
  if (lat != null && lng != null) return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  if (address) return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;
  return null;
}

export function mapsSearchUrl(lat: number | null, lng: number | null, query?: string | null): string | null {
  if (lat != null && lng != null) return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  if (query) return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  return null;
}

/** Extrae coordenadas de un enlace de Google Maps / Apple Maps o de "lat, lng". */
export function parseCoords(input: string): { lat: number; lng: number } | null {
  const s = decodeURIComponent(input.trim());
  const patterns = [
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/, // google data param (más preciso)
    /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/, // google @lat,lng
    /[?&](?:q|ll|query|destination|sll|daddr)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/, // ?q=lat,lng
    /^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/, // "19.43, -99.13"
  ];
  for (const p of patterns) {
    const m = s.match(p);
    if (m) {
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
    }
  }
  return null;
}

export function cn(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}
