/**
 * Utilidades de fechas.
 * Las horas de vuelos, check-in y actividades se guardan como "hora local del
 * lugar" (lo que dice el boleto), sin zona horaria. Por eso se interpretan
 * siempre como hora de pared, nunca se convierten.
 * Las marcas de auditoría (created_at) vienen en UTC.
 */

export const LOCALE = "es-MX";

const pad = (n: number) => String(n).padStart(2, "0");

/** 'YYYY-MM-DD' de una fecha local */
export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayISO(): string {
  return toISODate(new Date());
}

/** 'YYYY-MM-DD' → Date local a medianoche */
export function parseDate(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** 'YYYY-MM-DD HH:MM:SS' (hora local de pared) → Date */
export function parseDateTime(s: string): Date {
  const [date, time = "00:00:00"] = s.replace("T", " ").split(" ");
  const [h, mi] = time.split(":").map(Number);
  const d = parseDate(date);
  d.setHours(h || 0, mi || 0, 0, 0);
  return d;
}

/** created_at de MySQL (UTC) → Date */
export function parseUTC(s: string): Date {
  return new Date(s.replace(" ", "T") + "Z");
}

export function addDays(iso: string, n: number): string {
  const d = parseDate(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

export function diffDays(fromISO: string, toISO: string): number {
  const a = parseDate(fromISO).getTime();
  const b = parseDate(toISO).getTime();
  return Math.round((b - a) / 86_400_000);
}

export function eachDay(startISO: string, endISO: string): string[] {
  const out: string[] = [];
  const total = diffDays(startISO, endISO);
  if (total < 0 || total > 400) return out;
  for (let i = 0; i <= total; i++) out.push(addDays(startISO, i));
  return out;
}

export function datePart(s: string | null | undefined): string | null {
  return s ? s.slice(0, 10) : null;
}

export function timePart(s: string | null | undefined): string | null {
  if (!s) return null;
  const t = s.includes(" ") || s.includes("T") ? s.replace("T", " ").split(" ")[1] : s;
  return t ? t.slice(0, 5) : null;
}

/* ---------------------------- Formato ---------------------------- */

export function fmtDate(iso: string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat(LOCALE, opts).format(parseDate(iso)).replace(".", "");
}

export function fmtDayLong(iso: string): string {
  const s = new Intl.DateTimeFormat(LOCALE, { weekday: "long", day: "numeric", month: "long" }).format(parseDate(iso));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function fmtWeekday(iso: string, style: "short" | "long" = "short"): string {
  const s = new Intl.DateTimeFormat(LOCALE, { weekday: style }).format(parseDate(iso)).replace(".", "");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** '14:30:00' → '2:30 p. m.' */
export function fmtTime(t: string | null | undefined): string {
  const hhmm = timePart(t);
  if (!hhmm) return "";
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date(2000, 0, 1, h, m);
  return new Intl.DateTimeFormat(LOCALE, { hour: "numeric", minute: "2-digit" }).format(d);
}

export function fmtDateTime(s: string | null | undefined): string {
  if (!s) return "";
  return `${fmtDate(datePart(s), { weekday: "short", day: "numeric", month: "short" })} · ${fmtTime(s)}`;
}

export function fmtRange(start: string | null, end: string | null): string {
  if (!start && !end) return "Sin fechas";
  if (start && !end) return `Desde ${fmtDate(start, { day: "numeric", month: "short", year: "numeric" })}`;
  if (!start && end) return `Hasta ${fmtDate(end, { day: "numeric", month: "short", year: "numeric" })}`;
  const s = parseDate(start!);
  const e = parseDate(end!);
  const sameYear = s.getFullYear() === e.getFullYear();
  const sameMonth = sameYear && s.getMonth() === e.getMonth();
  if (sameMonth) {
    return `${s.getDate()} – ${fmtDate(end, { day: "numeric", month: "short", year: "numeric" })}`;
  }
  return `${fmtDate(start, { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) })} – ${fmtDate(end, {
    day: "numeric",
    month: "short",
    year: "numeric",
  })}`;
}

export function relativeTime(date: Date, now = new Date()): string {
  const diff = (date.getTime() - now.getTime()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(LOCALE, { numeric: "auto" });
  const abs = Math.abs(diff);
  if (abs < 45) return "justo ahora";
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  if (abs < 86400 * 7) return rtf.format(Math.round(diff / 86400), "day");
  return new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short" }).format(date);
}

/** "en 2 d 5 h", "en 3 h 20 min", "en 12 min" */
export function countdown(target: Date, now = new Date()): string {
  let s = Math.max(0, Math.floor((target.getTime() - now.getTime()) / 1000));
  const d = Math.floor(s / 86400);
  s -= d * 86400;
  const h = Math.floor(s / 3600);
  s -= h * 3600;
  const m = Math.floor(s / 60);
  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${m} min`;
  return `${m} min`;
}

/* ------------------------- Estado del viaje ------------------------ */

export type TripPhase =
  | { phase: "undated" }
  | { phase: "upcoming"; daysLeft: number; totalDays: number }
  | { phase: "ongoing"; dayNumber: number; totalDays: number; progress: number }
  | { phase: "past"; totalDays: number; daysAgo: number };

export function tripPhase(start: string | null, end: string | null, today = todayISO()): TripPhase {
  if (!start) return { phase: "undated" };
  const last = end ?? start;
  const totalDays = diffDays(start, last) + 1;
  if (today < start) return { phase: "upcoming", daysLeft: diffDays(today, start), totalDays };
  if (today > last) return { phase: "past", totalDays, daysAgo: diffDays(last, today) };
  const dayNumber = diffDays(start, today) + 1;
  return { phase: "ongoing", dayNumber, totalDays, progress: dayNumber / totalDays };
}

export function nights(checkIn: string | null, checkOut: string | null): number | null {
  if (!checkIn || !checkOut) return null;
  return Math.max(0, diffDays(checkIn.slice(0, 10), checkOut.slice(0, 10)));
}

/** Valor para <input type="datetime-local"> */
export function toInputDateTime(s: string | null | undefined): string {
  if (!s) return "";
  return s.replace(" ", "T").slice(0, 16);
}
