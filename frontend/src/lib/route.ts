/**
 * Guía de "cómo llegar" de una actividad: un flujo de tramos (caminar → metro → tren → …).
 * Se guarda como JSON en activities.route. Cada tramo puede llevar la ubicación de donde
 * termina (estación, parada, salida…), y el punto de partida también.
 */
import { Bike, Car, CarTaxiFront, Footprints, type LucideIcon, Route, Ship, TrainFront, TramFront, BusFront } from "lucide-react";

export type StepMode = "walk" | "metro" | "train" | "bus" | "taxi" | "ferry" | "car" | "other";

export interface RouteStep {
  mode: StepMode;
  from: string;
  to: string;
  line: string;
  minutes: number | null;
  notes: string;
  /** Ubicación de donde termina el tramo (opcional) */
  lat?: number | null;
  lng?: number | null;
}

export interface RouteGuide {
  /** Punto de partida (p. ej. el hotel) */
  from: string;
  from_lat?: number | null;
  from_lng?: number | null;
  /** Consejo general: pase, a qué hora salir, costo… */
  tip?: string;
  steps: RouteStep[];
}

export interface RoutePoint {
  label: string;
  lat: number | null;
  lng: number | null;
}

export const STEP_MODES: Record<StepMode, { label: string; verb: string; icon: LucideIcon; color: string; gmaps: "walking" | "transit" | "driving" }> = {
  walk: { label: "A pie", verb: "Camina", icon: Footprints, color: "#64748b", gmaps: "walking" },
  metro: { label: "Metro", verb: "Toma el metro", icon: TramFront, color: "#e11d48", gmaps: "transit" },
  train: { label: "Tren", verb: "Toma el tren", icon: TrainFront, color: "#059669", gmaps: "transit" },
  bus: { label: "Bus", verb: "Toma el bus", icon: BusFront, color: "#7c3aed", gmaps: "transit" },
  taxi: { label: "Taxi / Uber", verb: "Pide un taxi", icon: CarTaxiFront, color: "#d97706", gmaps: "driving" },
  ferry: { label: "Ferry", verb: "Toma el ferry", icon: Ship, color: "#0284c7", gmaps: "transit" },
  car: { label: "Auto", verb: "Maneja", icon: Car, color: "#475569", gmaps: "driving" },
  other: { label: "Otro", verb: "Sigue", icon: Bike, color: "#8a8f98", gmaps: "transit" },
};

export const ROUTE_ICON = Route;

export const emptyStep = (mode: StepMode = "walk", from = ""): RouteStep => ({ mode, from, to: "", line: "", minutes: null, notes: "", lat: null, lng: null });

const coord = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= max ? Number(v.toFixed(7)) : null);

export function parseRoute(raw: string | null | undefined): RouteGuide | null {
  if (!raw) return null;
  try {
    const j = JSON.parse(raw) as Partial<RouteGuide>;
    if (!j || !Array.isArray(j.steps)) return null;
    const steps = j.steps
      .filter((s): s is RouteStep => !!s && typeof s === "object")
      .map((s) => {
        const lat = coord(s.lat, 90);
        const lng = coord(s.lng, 180);
        return {
          mode: (s.mode in STEP_MODES ? s.mode : "other") as StepMode,
          from: String(s.from ?? ""),
          to: String(s.to ?? ""),
          line: String(s.line ?? ""),
          minutes: typeof s.minutes === "number" && s.minutes > 0 ? s.minutes : null,
          notes: String(s.notes ?? ""),
          lat: lat != null && lng != null ? lat : null,
          lng: lat != null && lng != null ? lng : null,
        };
      });
    const fl = coord(j.from_lat, 90);
    const fg = coord(j.from_lng, 180);
    return steps.length ? { from: String(j.from ?? ""), from_lat: fl != null && fg != null ? fl : null, from_lng: fl != null && fg != null ? fg : null, tip: j.tip ? String(j.tip) : "", steps } : null;
  } catch {
    return null;
  }
}

/** JSON para guardar (o null si no hay pasos útiles) */
export function serializeRoute(g: RouteGuide | null): string | null {
  if (!g) return null;
  const steps = g.steps.filter((s) => s.from.trim() || s.to.trim() || s.line.trim());
  if (!steps.length) return null;
  const at = (lat?: number | null, lng?: number | null) => (lat != null && lng != null ? { lat: Number(lat.toFixed(7)), lng: Number(lng.toFixed(7)) } : {});
  const from = at(g.from_lat, g.from_lng);
  return JSON.stringify({
    from: g.from.trim(),
    ...("lat" in from ? { from_lat: from.lat, from_lng: from.lng } : {}),
    tip: (g.tip ?? "").trim(),
    steps: steps.map((s) => ({ mode: s.mode, from: s.from.trim(), to: s.to.trim(), line: s.line.trim(), minutes: s.minutes, notes: s.notes.trim(), ...at(s.lat, s.lng) })),
  });
}

export const routeMinutes = (g: RouteGuide) => g.steps.reduce((n, s) => n + (s.minutes ?? 0), 0);

export function minutesLabel(m: number) {
  const h = Math.floor(m / 60);
  return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`;
}

/* ------------------------------ Google Maps ------------------------------ */

/** Texto o coordenadas para Google Maps (las coordenadas son exactas; el texto lleva la ciudad) */
function mapsPlace(p: RoutePoint, city?: string | null): string {
  if (p.lat != null && p.lng != null) return `${p.lat},${p.lng}`;
  const t = p.label.trim();
  return city && t && !t.toLowerCase().includes(city.toLowerCase()) ? `${t}, ${city}` : t;
}

/**
 * Todos los puntos del flujo: salida, el final de cada tramo y el destino.
 * El último tramo sin ubicación toma la del destino (la actividad).
 */
export function routePoints(g: RouteGuide, dest: RoutePoint): RoutePoint[] {
  const pts: RoutePoint[] = [{ label: g.from || g.steps[0]?.from || "Salida", lat: g.from_lat ?? null, lng: g.from_lng ?? null }];
  g.steps.forEach((s, i) => {
    const last = i === g.steps.length - 1;
    const has = s.lat != null && s.lng != null;
    pts.push({ label: s.to || (last ? dest.label : ""), lat: has ? s.lat! : last ? dest.lat : null, lng: has ? s.lng! : last ? dest.lng : null });
  });
  if (g.steps.length && g.steps[g.steps.length - 1].to && dest.lat != null) {
    // Si el último tramo termina en una estación cercana, el destino final se agrega aparte
    const end = pts[pts.length - 1];
    if (end.lat !== dest.lat || end.lng !== dest.lng) pts.push(dest);
  }
  return pts.filter((p) => p.label || p.lat != null);
}

/** De la salida al destino en transporte público: Google arma la ruta y muestra horarios en vivo */
export function fullRouteUrl(g: RouteGuide, dest: RoutePoint, city?: string | null) {
  const pts = routePoints(g, dest);
  const usesCar = g.steps.every((s) => STEP_MODES[s.mode].gmaps === "driving");
  const onFoot = g.steps.every((s) => s.mode === "walk");
  const p = new URLSearchParams({ api: "1", origin: mapsPlace(pts[0], city), destination: mapsPlace(pts[pts.length - 1], city), travelmode: usesCar ? "driving" : onFoot ? "walking" : "transit" });
  return `https://www.google.com/maps/dir/?${p}`;
}

/**
 * Todas las paradas del flujo en un solo mapa (salida → cada estación/parada → destino).
 * Google Maps no permite varias paradas en transporte público, así que se abre en el modo
 * que elija Maps; sirve para ver el recorrido completo y guardarlo.
 */
export function stopsRouteUrl(g: RouteGuide, dest: RoutePoint, city?: string | null) {
  const pts = routePoints(g, dest).slice(0, 10); // Maps acepta hasta ~10 puntos
  return `https://www.google.com/maps/dir/${pts.map((p) => encodeURIComponent(mapsPlace(p, city)).replace(/%2C/g, ",")).join("/")}/`;
}

/** Abre ese tramo en Google Maps (de su inicio a su final con el modo adecuado) */
export function stepMapsUrl(s: RouteStep, city?: string | null, start?: RoutePoint | null) {
  const end: RoutePoint = { label: s.to || s.from, lat: s.lat ?? null, lng: s.lng ?? null };
  const p = new URLSearchParams({ api: "1", destination: mapsPlace(end, city), travelmode: STEP_MODES[s.mode].gmaps });
  const from = start && (start.lat != null || start.label) ? start : s.from ? { label: s.from, lat: null, lng: null } : null;
  if (from) p.set("origin", mapsPlace(from, city));
  return `https://www.google.com/maps/dir/?${p}`;
}

/** Guía en texto para compartir (WhatsApp, notas…) con el enlace de cada tramo */
export function routeShareText(g: RouteGuide, dest: RoutePoint, title: string, city?: string | null) {
  const pts = routePoints(g, dest);
  const total = routeMinutes(g);
  const lines = [`Cómo llegar a ${title}${total ? ` (unos ${minutesLabel(total)})` : ""}`, `Salida: ${pts[0].label}`, ""];
  g.steps.forEach((s, i) => {
    const m = STEP_MODES[s.mode];
    lines.push(`${i + 1}. ${m.label}${s.line ? ` · ${s.line}` : ""}${s.minutes ? ` · ${minutesLabel(s.minutes)}` : ""}`);
    if (s.from || s.to) lines.push(`   ${[s.from, s.to].filter(Boolean).join(" → ")}`);
    if (s.notes) lines.push(`   ${s.notes}`);
    lines.push(`   ${stepMapsUrl(s, city, pts[i])}`);
  });
  if (g.tip) lines.push("", `Consejo: ${g.tip}`);
  lines.push("", `Ruta completa: ${fullRouteUrl(g, dest, city)}`);
  return lines.join("\n");
}
