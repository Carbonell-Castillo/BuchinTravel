import { datePart, eachDay, parseDateTime, timePart } from "./dates";
import type { Activity, Destination, Flight, Lodging, Train, TripBundle } from "./types";
import { LogIn, LogOut, type LucideIcon, Plane, PlaneLanding } from "lucide-react";
import { TRAIN_MODES } from "./trains";

/** Todos los días del viaje (rango de fechas + días con actividades fuera del rango). */
export function tripDays(b: TripBundle): string[] {
  const set = new Set<string>();
  if (b.trip.start_date) eachDay(b.trip.start_date, b.trip.end_date ?? b.trip.start_date).forEach((d) => set.add(d));
  b.activities.forEach((a) => set.add(a.day));
  return Array.from(set).sort();
}

export function destinationOn(b: TripBundle, day: string): Destination | undefined {
  return b.destinations.find((d) => d.start_date && d.start_date <= day && (d.end_date ?? d.start_date) >= day);
}

/** Hospedaje donde se duerme la noche de `day`. */
export function lodgingOn(b: TripBundle, day: string): Lodging | undefined {
  return b.lodgings.find((l) => {
    const ci = datePart(l.check_in);
    const co = datePart(l.check_out);
    if (!ci) return false;
    return co ? ci <= day && day < co : ci === day;
  });
}

export function flightsOn(b: TripBundle, day: string): Flight[] {
  return b.flights.filter((f) => datePart(f.depart_at) === day || datePart(f.arrive_at) === day);
}

export function activitiesOn(b: TripBundle, day: string): Activity[] {
  return b.activities
    .filter((a) => a.day === day)
    .sort((x, y) => (x.start_time ?? "99").localeCompare(y.start_time ?? "99") || x.id - y.id);
}

/** "Estación de Kioto" → "Kioto"; "Tokyo Station" → "Tokyo" (para textos cortos) */
export function shortStation(name: string): string {
  return name.replace(/^(estaci[oó]n( de)?|gare( de)?|stazione( di)?)\s+/i, "").replace(/\s*(駅|역)$|\s+(station|sta\.?|eki|hauptbahnhof|hbf)$/i, "").trim() || name;
}

/** Próximo tren (o el que va en camino) */
export function nextTrain(b: TripBundle, now = new Date()): Train | undefined {
  return [...(b.trains ?? [])]
    .filter((t) => parseDateTime(t.arrive_at ?? t.depart_at).getTime() > now.getTime() - 10 * 60_000)
    .sort((x, y) => x.depart_at.localeCompare(y.depart_at))[0];
}

export function nextFlight(b: TripBundle, now = new Date()): Flight | undefined {
  return [...b.flights]
    .filter((f) => parseDateTime(f.depart_at).getTime() > now.getTime() - 30 * 60_000)
    .sort((x, y) => x.depart_at.localeCompare(y.depart_at))[0];
}

export function activityCoords(b: TripBundle, a: Activity): { lat: number; lng: number } | null {
  if (a.lat != null && a.lng != null) return { lat: a.lat, lng: a.lng };
  const p = a.place_id ? b.places.find((x) => x.id === a.place_id) : undefined;
  if (p?.lat != null && p?.lng != null) return { lat: p.lat, lng: p.lng };
  return null;
}

export function activityAddress(b: TripBundle, a: Activity): string | null {
  if (a.address) return a.address;
  const p = a.place_id ? b.places.find((x) => x.id === a.place_id) : undefined;
  return p?.address ?? null;
}

/* ----------------------- Línea de tiempo del día ----------------------- */

export type DayEvent =
  | { kind: "flight-dep"; time: string | null; flight: Flight }
  | { kind: "flight-arr"; time: string | null; flight: Flight }
  | { kind: "train-dep"; time: string | null; train: Train }
  | { kind: "train-arr"; time: string | null; train: Train }
  | { kind: "check-in"; time: string | null; lodging: Lodging }
  | { kind: "check-out"; time: string | null; lodging: Lodging }
  | { kind: "activity"; time: string | null; activity: Activity };

/** Ícono y texto de un evento que no es actividad (vuelos y hospedaje) */
export function eventInfo(e: Exclude<DayEvent, { kind: "activity" }>, verbose = false): { icon: LucideIcon; text: string } {
  switch (e.kind) {
    case "flight-dep":
      return { icon: Plane, text: `${verbose ? "Vuelo " : ""}${e.flight.from_code} → ${e.flight.to_code}` };
    case "flight-arr":
      return { icon: PlaneLanding, text: `Llegada a ${verbose ? e.flight.to_city || e.flight.to_code : e.flight.to_code}` };
    case "train-dep":
      return { icon: TRAIN_MODES[e.train.mode]?.icon ?? TRAIN_MODES.train.icon, text: `${verbose ? `${TRAIN_MODES[e.train.mode]?.label ?? "Tren"} ` : ""}${shortStation(e.train.from_station)} → ${shortStation(e.train.to_station)}` };
    case "train-arr":
      return { icon: TRAIN_MODES[e.train.mode]?.arrive ?? TRAIN_MODES.train.arrive, text: `Llegada a ${verbose ? e.train.to_station : shortStation(e.train.to_station)}` };
    case "check-in":
      return { icon: LogIn, text: `Check-in${verbose ? " ·" : ""} ${e.lodging.name}` };
    case "check-out":
      return { icon: LogOut, text: `Check-out${verbose ? " ·" : ""} ${e.lodging.name}` };
  }
}

export function dayEvents(b: TripBundle, day: string): DayEvent[] {
  const ev: DayEvent[] = [];
  for (const f of b.flights) {
    if (datePart(f.depart_at) === day) ev.push({ kind: "flight-dep", time: timePart(f.depart_at), flight: f });
    if (f.arrive_at && datePart(f.arrive_at) === day) ev.push({ kind: "flight-arr", time: timePart(f.arrive_at), flight: f });
  }
  for (const t of b.trains ?? []) {
    if (datePart(t.depart_at) === day) ev.push({ kind: "train-dep", time: timePart(t.depart_at), train: t });
    if (t.arrive_at && datePart(t.arrive_at) === day) ev.push({ kind: "train-arr", time: timePart(t.arrive_at), train: t });
  }
  for (const l of b.lodgings) {
    if (datePart(l.check_in) === day) ev.push({ kind: "check-in", time: timePart(l.check_in), lodging: l });
    if (datePart(l.check_out) === day) ev.push({ kind: "check-out", time: timePart(l.check_out), lodging: l });
  }
  for (const a of activitiesOn(b, day)) ev.push({ kind: "activity", time: timePart(a.start_time), activity: a });

  // Con hora primero (en orden), después lo que no tiene hora
  return ev.sort((x, y) => {
    if (x.time && y.time) return x.time.localeCompare(y.time);
    if (x.time) return -1;
    if (y.time) return 1;
    return 0;
  });
}

export function docsFor(b: TripBundle, type: string, id: number) {
  return b.documents.filter((d) => d.entity_type === type && d.entity_id === id);
}

/** Entradas de una actividad: las propias y las del lugar vinculado. */
export function activityDocs(b: TripBundle, a: Activity) {
  return [...docsFor(b, "activities", a.id), ...(a.place_id ? docsFor(b, "places", a.place_id) : [])];
}

export function memberName(b: TripBundle, id: number | null | undefined): string {
  return b.members.find((m) => m.id === id)?.name ?? "Alguien";
}
