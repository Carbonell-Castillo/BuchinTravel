/**
 * Guía de "cómo llegar" de una actividad: un flujo de tramos (caminar → metro → tren → …).
 * Se guarda como JSON en activities.route.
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
}

export interface RouteGuide {
  /** Punto de partida (p. ej. el hotel) */
  from: string;
  /** Consejo general: pase, a qué hora salir, costo… */
  tip?: string;
  steps: RouteStep[];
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

export const emptyStep = (mode: StepMode = "walk", from = ""): RouteStep => ({ mode, from, to: "", line: "", minutes: null, notes: "" });

export function parseRoute(raw: string | null | undefined): RouteGuide | null {
  if (!raw) return null;
  try {
    const j = JSON.parse(raw) as Partial<RouteGuide>;
    if (!j || !Array.isArray(j.steps)) return null;
    const steps = j.steps
      .filter((s): s is RouteStep => !!s && typeof s === "object")
      .map((s) => ({
        mode: (s.mode in STEP_MODES ? s.mode : "other") as StepMode,
        from: String(s.from ?? ""),
        to: String(s.to ?? ""),
        line: String(s.line ?? ""),
        minutes: typeof s.minutes === "number" && s.minutes > 0 ? s.minutes : null,
        notes: String(s.notes ?? ""),
      }));
    return steps.length ? { from: String(j.from ?? ""), tip: j.tip ? String(j.tip) : "", steps } : null;
  } catch {
    return null;
  }
}

/** JSON para guardar (o null si no hay pasos útiles) */
export function serializeRoute(g: RouteGuide | null): string | null {
  if (!g) return null;
  const steps = g.steps.filter((s) => s.from.trim() || s.to.trim() || s.line.trim());
  if (!steps.length) return null;
  return JSON.stringify({ from: g.from.trim(), tip: (g.tip ?? "").trim(), steps: steps.map((s) => ({ ...s, from: s.from.trim(), to: s.to.trim(), line: s.line.trim(), notes: s.notes.trim() })) });
}

export const routeMinutes = (g: RouteGuide) => g.steps.reduce((n, s) => n + (s.minutes ?? 0), 0);

export function minutesLabel(m: number) {
  const h = Math.floor(m / 60);
  return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`;
}

/** Abre ese tramo en Google Maps (de "from" a "to" con el modo adecuado) */
export function stepMapsUrl(s: RouteStep, city?: string | null) {
  const q = (t: string) => (city && t && !t.toLowerCase().includes(city.toLowerCase()) ? `${t}, ${city}` : t);
  const p = new URLSearchParams({ api: "1", destination: q(s.to || s.from), travelmode: STEP_MODES[s.mode].gmaps });
  if (s.from) p.set("origin", q(s.from));
  return `https://www.google.com/maps/dir/?${p}`;
}
