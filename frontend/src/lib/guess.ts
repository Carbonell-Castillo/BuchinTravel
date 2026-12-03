import type { Activity, Category } from "./types";

const RULES: [Category, RegExp][] = [
  ["transport", /\b(tren|vuelo|bus|autob[uú]s|metro|taxi|uber|traslado|ferry|shinkansen|aeropuerto|transfer|ktx|jr pass)\b/i],
  ["cafe", /\b(caf[eé]|coffee|cafeter[ií]a|matcha|t[eé] )\b/i],
  ["bar", /\b(bar|tragos|drinks|cerveza|vino|antro|club|izakaya|c[oó]ctel|pub)\b/i],
  ["food", /\b(comida|cena|cenar|desayuno|desayunar|almuerzo|lunch|brunch|restaurante|ramen|sushi|tacos|comer|pizza|mercado de comida|street food)\b/i],
  ["museum", /\b(museo|museum|galer[ií]a|exposici[oó]n|teamlab)\b/i],
  ["tour", /\b(tour|excursi[oó]n|entrada|show|concierto|clase|visita guiada|espect[aá]culo|partido)\b/i],
  ["nature", /\b(parque|playa|monta[nñ]a|bosque|lago|caminata|hike|jard[ií]n|cascada|volc[aá]n|onsen)\b/i],
  ["shopping", /\b(compras|shopping|tienda|mall|outlet|souvenir)\b/i],
  ["sight", /\b(templo|santuario|catedral|castillo|palacio|mirador|torre|plaza|iglesia|monumento|barrio|cruce)\b/i],
];

export function guessCategory(text: string): Category | null {
  for (const [cat, re] of RULES) if (re.test(text)) return cat;
  return null;
}

/**
 * "13:00 ramen en Ichiran" → { time: "13:00", title: "ramen en Ichiran" }
 * Acepta 9, 9:30, 9am, 9:30 pm, 21h, 21:15 al inicio.
 */
export function parseQuickAdd(raw: string): { time: string | null; title: string } {
  const s = raw.trim();
  const m = s.match(/^(\d{1,2})(?::|\.|h)?(\d{2})?\s*(a\.?\s?m\.?|p\.?\s?m\.?|h)?\s+(.+)$/i);
  if (!m) return { time: null, title: s };
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  const ampm = (m[3] ?? "").toLowerCase().replace(/[\s.]/g, "");
  if (h > 23 || min > 59) return { time: null, title: s };
  // Sin minutos ni a.m./p.m. ni "h", un número suelto no es una hora ("3 museos")
  if (!m[2] && !ampm) return { time: null, title: s };
  if (ampm === "pm" && h < 12) h += 12;
  if (ampm === "am" && h === 12) h = 0;
  return { time: `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`, title: m[4].trim() };
}

export const addMinutes = (hhmm: string, mins: number): string => {
  const [h, m] = hhmm.split(":").map(Number);
  const t = Math.min(23 * 60 + 59, h * 60 + m + mins);
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};

export const minutesBetween = (a: string, b: string): number => {
  const [h1, m1] = a.split(":").map(Number);
  const [h2, m2] = b.split(":").map(Number);
  return h2 * 60 + m2 - (h1 * 60 + m1);
};

/** Actividades del mismo día que se cruzan con el horario indicado */
export function overlaps(list: Activity[], start: string | null, end: string | null, ignoreId?: number): Activity[] {
  if (!start) return [];
  const s = start;
  const e = end && end > start ? end : addMinutes(start, 60);
  return list.filter((a) => {
    if (a.id === ignoreId || !a.start_time) return false;
    const as = a.start_time.slice(0, 5);
    const ae = a.end_time ? a.end_time.slice(0, 5) : addMinutes(as, 60);
    return as < e && s < ae;
  });
}
