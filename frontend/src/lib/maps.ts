/**
 * Enlaces de Google Maps / Apple Maps: coordenadas, nombre y dirección.
 * Los enlaces cortos que comparte el teléfono (maps.app.goo.gl) se resuelven con api/maps.php.
 */
import { api } from "./api";
import { extractUrl } from "./booking";
import { parseCoords } from "./format";

export interface MapsPlace {
  url: string;
  lat: number | null;
  lng: number | null;
  name: string | null;
  address: string | null;
}

const MAPS_HOST = /^(maps\.app\.goo\.gl|goo\.gl|g\.co|maps\.apple\.com|maps\.apple|(www\.|maps\.)?google\.[a-z]{2,3}(\.[a-z]{2})?)$/i;
const SHORT_HOST = /^(maps\.app\.goo\.gl|goo\.gl|g\.co|maps\.apple)$/i;

function toUrl(text: string): URL | null {
  const raw = extractUrl(text.trim());
  if (!raw) return null;
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

/** ¿El texto trae un enlace de mapas? */
export function isMapsLink(text: string): boolean {
  const u = toUrl(text);
  if (!u || !MAPS_HOST.test(u.hostname)) return false;
  if (/google\./i.test(u.hostname) && !/^maps\./i.test(u.hostname)) return u.pathname.startsWith("/maps") || u.searchParams.has("cid");
  return true;
}

const clean = (s: string | null | undefined) => {
  if (!s) return null;
  const v = decodeURIComponent(s.replace(/\+/g, " ")).trim();
  return v && !parseCoords(v) ? v : null;
};

/** Lee lo que se pueda de un enlace largo, sin red */
export function parseMapsUrl(href: string): MapsPlace {
  let u: URL | null = null;
  try {
    u = new URL(href);
  } catch {
    /* enlace roto */
  }
  const c = parseCoords(href);
  let name: string | null = null;
  let address: string | null = null;
  if (u) {
    const place = u.pathname.match(/\/maps\/place\/([^/]+)/)?.[1];
    if (place) name = clean(place);
    const q = u.searchParams;
    name ??= clean(q.get("q")) ?? clean(q.get("query")) ?? clean(q.get("name"));
    address = clean(q.get("address"));
    // "Hotel X, Calle 1, Ciudad" → nombre = primera parte
    if (name && name.includes(",")) {
      address ??= name;
      name = name.split(",")[0].trim();
    }
  }
  return { url: href, lat: c?.lat ?? null, lng: c?.lng ?? null, name, address };
}

async function nominatim(path: string, params: Record<string, string>) {
  const qs = new URLSearchParams({ format: "jsonv2", "accept-language": "es", ...params });
  const r = await fetch(`https://nominatim.openstreetmap.org/${path}?${qs}`);
  return r.ok ? r.json() : null;
}

const shortAddress = (display: string) => display.split(",").slice(0, 4).join(",").trim();

/** Resuelve un enlace de mapas pegado (largo o corto) a coordenadas + nombre + dirección */
export async function resolveMapsLink(text: string): Promise<MapsPlace | null> {
  const u = toUrl(text);
  if (!u || !isMapsLink(u.href)) return null;
  let href = u.href;
  if (SHORT_HOST.test(u.hostname) || (!parseCoords(href) && !/\/maps\/place\//.test(href) && !u.searchParams.get("q"))) {
    try {
      href = (await api<{ url: string }>(`maps.php?url=${encodeURIComponent(u.href)}`)).url;
    } catch {
      /* se intenta con lo que haya */
    }
  }
  const p = parseMapsUrl(href);
  try {
    if (p.lat == null && (p.name || p.address)) {
      const r = (await nominatim("search", { q: p.address ?? p.name!, limit: "1" })) as { lat: string; lon: string; display_name: string }[] | null;
      if (r?.[0]) {
        p.lat = Number(r[0].lat);
        p.lng = Number(r[0].lon);
        p.address ??= shortAddress(r[0].display_name);
      }
    } else if (p.lat != null && !p.address) {
      const r = (await nominatim("reverse", { lat: String(p.lat), lon: String(p.lng), zoom: "18" })) as { display_name?: string } | null;
      if (r?.display_name) p.address = shortAddress(r.display_name);
    }
  } catch {
    /* sin dirección, no pasa nada */
  }
  if (p.lat != null) {
    p.lat = Number(p.lat.toFixed(7));
    p.lng = Number(p.lng!.toFixed(7));
  }
  return p.lat != null || p.name ? p : null;
}

/**
 * Ubica una dirección o lugar escrito ("Rue de Rivoli, 75001 París (Pirámide del Louvre)").
 * Prueba varias versiones: tal cual, sin paréntesis, solo el nombre + ciudad.
 */
export async function geocode(queries: (string | null | undefined)[], countryCode?: string | null): Promise<{ lat: number; lng: number } | null> {
  const tried = new Set<string>();
  const list = queries
    .flatMap((q) => (q ? [q, q.replace(/\s*\([^)]*\)/g, "")] : []))
    .map((q) => q.replace(/\s+/g, " ").trim())
    .filter((q) => q.length >= 3 && !tried.has(q.toLowerCase()) && tried.add(q.toLowerCase()));
  for (const q of list.slice(0, 5)) {
    try {
      const r = (await nominatim("search", { q, limit: "1", ...(countryCode ? { countrycodes: countryCode.toLowerCase() } : {}) })) as { lat: string; lon: string }[] | null;
      if (r?.[0]) return { lat: Number(Number(r[0].lat).toFixed(7)), lng: Number(Number(r[0].lon).toFixed(7)) };
    } catch {
      /* siguiente intento */
    }
    await new Promise((res) => setTimeout(res, 1100)); // Nominatim: 1 petición por segundo
  }
  return null;
}
