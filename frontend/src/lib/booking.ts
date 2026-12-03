/**
 * Enlaces de reservas (Airbnb, Booking, Expedia…): detecta la plataforma,
 * limpia el enlace y saca lo que se pueda (nombre y fechas) para llenar el formulario.
 */

export interface BookingPlatform {
  key: string;
  label: string;
  color: string;
  domain: string;
}

const PLATFORMS: (BookingPlatform & { match: RegExp })[] = [
  { key: "airbnb", label: "Airbnb", color: "#ff385c", domain: "airbnb.com", match: /(^|\.)airbnb\.|(^|\.)abnb\.me$/ },
  { key: "booking", label: "Booking", color: "#003b95", domain: "booking.com", match: /(^|\.)booking\.com$/ },
  { key: "expedia", label: "Expedia", color: "#1f2b6c", domain: "expedia.com", match: /(^|\.)expedia\./ },
  { key: "hotels", label: "Hotels.com", color: "#d32f2f", domain: "hotels.com", match: /(^|\.)hotels\.com$/ },
  { key: "agoda", label: "Agoda", color: "#5542f6", domain: "agoda.com", match: /(^|\.)agoda\./ },
  { key: "vrbo", label: "Vrbo", color: "#245abc", domain: "vrbo.com", match: /(^|\.)vrbo\.com$/ },
  { key: "hostelworld", label: "Hostelworld", color: "#f25621", domain: "hostelworld.com", match: /(^|\.)hostelworld\.com$/ },
  { key: "trip", label: "Trip.com", color: "#287dfa", domain: "trip.com", match: /(^|\.)trip\.com$/ },
  { key: "google", label: "Google", color: "#4285f4", domain: "google.com", match: /(^|\.)google\.[a-z.]+$|(^|\.)goo\.gl$/ },
];

/** Primer enlace dentro de un texto (p. ej. "Mira este lugar en Airbnb: https://…") */
export function extractUrl(text: string): string | null {
  const m = text.match(/https?:\/\/[^\s<>"']+/i) ?? text.match(/\b(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+\/[^\s<>"']*/i);
  if (!m) return null;
  const raw = m[0].replace(/[).,;!?]+$/, "");
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
}

function safeUrl(url: string | null | undefined): URL | null {
  if (!url) return null;
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
  } catch {
    return null;
  }
}

/** Plataforma de un enlace; si no es conocida, el dominio como etiqueta */
export function bookingPlatform(url: string | null | undefined): BookingPlatform | null {
  const u = safeUrl(url);
  if (!u) return null;
  const host = u.hostname.replace(/^www\./, "").toLowerCase();
  const p = PLATFORMS.find((x) => x.match.test(host));
  if (p) return { key: p.key, label: p.label, color: p.color, domain: p.domain };
  const base = host.split(".").slice(-2).join(".");
  const name = base.split(".")[0];
  return { key: "web", label: name.charAt(0).toUpperCase() + name.slice(1), color: "#475569", domain: base };
}

export const platformIcon = (p: BookingPlatform) => `https://www.google.com/s2/favicons?domain=${p.domain}&sz=64`;

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const CHECK_IN_KEYS = ["check_in", "checkin", "checkIn", "chkin", "startDate", "arrival", "from", "date_from"];
const CHECK_OUT_KEYS = ["check_out", "checkout", "checkOut", "chkout", "endDate", "departure", "to", "date_to"];

function dateParam(q: URLSearchParams, keys: string[]): string | null {
  for (const k of keys) {
    const v = q.get(k);
    if (!v) continue;
    if (ISO.test(v)) return v;
    // 12/14/2026 (Expedia en EE. UU.)
    const us = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (us) return `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
  }
  return null;
}

const titleCase = (slug: string) =>
  decodeURIComponent(slug)
    .replace(/[-_+]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\p{L}/gu, (c) => c.toUpperCase());

/** Nombre del hospedaje a partir de la ruta, cuando la plataforma lo incluye */
function nameFromPath(key: string, path: string): string | null {
  const parts = path.split("/").filter(Boolean);
  let slug: string | undefined;
  if (key === "booking") slug = parts[0] === "hotel" ? parts[2]?.replace(/(\.[a-z]{2}(-[a-z]{2})?)?\.html$/i, "") : undefined;
  else if (key === "agoda") slug = parts.find((_, i) => parts[i + 1] === "hotel");
  else if (key === "hotels") slug = parts[0]?.startsWith("ho") ? parts[1] : undefined;
  else if (key === "expedia") slug = parts.find((x) => /\.h\d+\.Hotel-Information$/i.test(x))?.replace(/\.h\d+\.Hotel-Information$/i, "").replace(/^.*?-Hotels-/i, "");
  else if (key === "hostelworld") slug = parts[0] === "hostels" && parts[1] === "p" ? parts[3] : parts.includes("hosteldetails.php") ? parts[parts.indexOf("hosteldetails.php") + 1] : undefined;
  if (!slug || slug.length < 3 || /^\d+$/.test(slug)) return null;
  return titleCase(slug);
}

export interface ParsedBooking {
  url: string;
  platform: BookingPlatform | null;
  name: string | null;
  checkIn: string | null;
  checkOut: string | null;
}

/** Lee un enlace pegado (o un texto que lo contenga) */
export function parseBookingLink(text: string): ParsedBooking | null {
  const raw = extractUrl(text.trim());
  const u = safeUrl(raw);
  if (!u) return null;
  const platform = bookingPlatform(u.href);
  const q = u.searchParams;
  const checkIn = dateParam(q, CHECK_IN_KEYS);
  let checkOut = dateParam(q, CHECK_OUT_KEYS);
  // Agoda: checkIn + los (noches)
  if (checkIn && !checkOut && q.get("los")) {
    const d = new Date(`${checkIn}T12:00:00`);
    d.setDate(d.getDate() + Number(q.get("los")));
    checkOut = d.toISOString().slice(0, 10);
  }
  if (checkIn && checkOut && checkOut <= checkIn) checkOut = null;
  if (!checkIn) checkOut = null;

  // Enlace limpio: sin rastreo y sin pasarse de 500 caracteres
  const keep = new URLSearchParams();
  for (const k of [...CHECK_IN_KEYS, ...CHECK_OUT_KEYS, "adults", "guests", "group_adults", "los"]) {
    const v = q.get(k);
    if (v) keep.set(k, v);
  }
  const short = platform && platform.key !== "web" && platform.key !== "google";
  let url = short ? `${u.origin}${u.pathname}${keep.toString() ? `?${keep}` : ""}` : u.href.replace(/#.*$/, "");
  if (url.length > 500) url = `${u.origin}${u.pathname}`.slice(0, 500);

  return { url, platform, name: platform ? nameFromPath(platform.key, u.pathname) : null, checkIn, checkOut };
}
