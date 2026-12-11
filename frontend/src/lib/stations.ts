/**
 * Estaciones de tren en el mapa: dónde sales y dónde llegas, con los boletos de cada persona
 * y cómo llegar (del hotel a la estación y de la estación al hotel).
 */
import type { MapMarker } from "@/components/map/types";
import { addDays, datePart, fmtDate, fmtTime } from "./dates";
import { trainMode } from "./trains";
import { lodgingOn } from "./trip";
import type { Lodging, Train, TripBundle } from "./types";
import { distanceM, type LatLng } from "./geo";

export type StationSide = "from" | "to";
export type StationLookup = (t: Train, side: StationSide) => LatLng | null;

/** Coordenadas guardadas en el tren (o null) */
export const savedStation: StationLookup = (t, side) => {
  const lat = side === "from" ? t.from_lat : t.to_lat;
  const lng = side === "from" ? t.from_lng : t.to_lng;
  return lat != null && lng != null ? { lat, lng } : null;
};

const hasCoords = (l?: Lodging): l is Lodging & { lat: number; lng: number } => l?.lat != null && l.lng != null;
/** El hotel solo sirve de origen/destino si está en la misma zona que la estación (no otra ciudad) */
const nearHotel = (l: Lodging | undefined, p: LatLng) => (hasCoords(l) && distanceM(l, p) < 60_000 ? l : undefined);

/** Hotel del que sales ese día (el del check-out o donde dormiste la noche anterior) */
function leavingFrom(b: TripBundle, day: string): Lodging | undefined {
  return b.lodgings.find((l) => datePart(l.check_out) === day) ?? lodgingOn(b, addDays(day, -1)) ?? lodgingOn(b, day);
}

/** Google Maps en transporte público; sin origen usa tu ubicación actual */
const transit = (to: LatLng, from?: LatLng) =>
  `https://www.google.com/maps/dir/?api=1${from ? `&origin=${from.lat},${from.lng}` : ""}&destination=${to.lat},${to.lng}&travelmode=transit`;

/** "Bryan · coche 6 · 8A" por cada boleto del tren */
function seatLines(b: TripBundle, t: Train): string[] {
  const passes = (b.passes ?? []).filter((p) => p.train_id === t.id);
  if (passes.length) {
    return passes.map((p) => {
      const who = (p.name || b.members.find((m) => m.id === p.member_id)?.name || "Pasajero").split(/\s+/)[0];
      return [who, p.car ? `coche ${p.car}` : "", p.seat ? `asiento ${p.seat}` : ""].filter(Boolean).join(" · ");
    });
  }
  const general = [t.car ? `coche ${t.car}` : "", t.seats ? `asientos ${t.seats}` : ""].filter(Boolean).join(" · ");
  return general ? [general] : [];
}

/**
 * Pines de salida y llegada de un tren. Con `day`, solo los que tocan ese día.
 * Los textos dicen a qué hora sale/llega, el andén y los asientos de cada quien.
 */
export function stationMarkers(b: TripBundle, t: Train, lookup: StationLookup, day?: string): MapMarker[] {
  const m = trainMode(t);
  const out: MapMarker[] = [];
  const dDay = datePart(t.depart_at)!;
  const aDay = datePart(t.arrive_at ?? t.depart_at)!;
  const label = `${m.label}${t.number ? ` ${t.number}` : ""}`;
  const seats = seatLines(b, t);
  const when = (d: string) => fmtDate(d, { weekday: "short", day: "numeric", month: "short" });

  const from = lookup(t, "from");
  if (from && (!day || day === dDay)) {
    const hotel = nearHotel(leavingFrom(b, dDay), from);
    out.push({
      id: `ts${t.id}`,
      ...from,
      icon: m.icon,
      color: m.color,
      kindLabel: `${label} · Salida`,
      title: t.from_station,
      subtitle: `${day ? "" : `${when(dDay)} · `}Sale ${fmtTime(t.depart_at)} hacia ${t.to_station}${t.platform ? ` · andén ${t.platform}` : ""}`,
      details: seats,
      links: [
        hasCoords(hotel) ? { label: "Cómo llegar desde el hotel", href: transit(from, hotel) } : null,
        { label: hasCoords(hotel) ? "Desde donde estoy" : "Cómo llegar a la estación", href: transit(from) },
      ].filter((x): x is { label: string; href: string } => !!x),
    });
  }

  const to = lookup(t, "to");
  if (to && (!day || day === aDay)) {
    const hotel = nearHotel(lodgingOn(b, aDay), to);
    out.push({
      id: `te${t.id}`,
      ...to,
      icon: m.icon,
      color: m.color,
      kindLabel: `${label} · Llegada`,
      title: t.to_station,
      subtitle: `${day ? "" : `${when(aDay)} · `}${t.arrive_at ? `Llega ${fmtTime(t.arrive_at)}` : "Llegada"} desde ${t.from_station}`,
      details: seats,
      links: hasCoords(hotel)
        ? [{ label: "De la estación al hotel", href: transit(hotel, to) }]
        : [{ label: "Abrir en Google Maps", href: `https://www.google.com/maps/search/?api=1&query=${to.lat},${to.lng}` }],
    });
  }
  return out;
}

/** Trenes que salen o llegan ese día */
export const trainsOn = (b: TripBundle, day: string) => (b.trains ?? []).filter((t) => datePart(t.depart_at) === day || datePart(t.arrive_at ?? t.depart_at) === day);
