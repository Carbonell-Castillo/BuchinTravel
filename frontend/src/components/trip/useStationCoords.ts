"use client";

/**
 * Ubica en el mapa las estaciones de los trenes que no tienen coordenadas (p. ej. los leídos de un boleto):
 * busca "estación, ciudad" en OpenStreetMap, una a la vez (Nominatim pide 1 consulta por segundo),
 * y si puedes editar el viaje las guarda en el tren para no volver a buscarlas.
 */
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { datePart } from "@/lib/dates";
import type { LatLng } from "@/lib/geo";
import { geocode } from "@/lib/maps";
import { savedStation, type StationLookup, type StationSide } from "@/lib/stations";
import { destinationOn } from "@/lib/trip";
import type { Train, TripBundle } from "@/lib/types";
import { useTrip } from "./TripContext";

interface Job {
  key: string;
  train: Train;
  side: StationSide;
  country?: string | null;
  persist: boolean;
}

// Compartido por toda la app: así el mapa del día y el de la pestaña Mapa no repiten búsquedas
const cache = new Map<string, LatLng | null>();
const queued = new Set<string>();
const queue: Job[] = [];
const listeners = new Set<() => void>();
let running = false;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const keyOf = (t: Train, side: StationSide) => `${t.id}:${side}:${side === "from" ? t.from_station : t.to_station}`;

async function run() {
  if (running) return;
  running = true;
  while (queue.length) {
    const j = queue.shift()!;
    const station = (j.side === "from" ? j.train.from_station : j.train.to_station).trim();
    const city = (j.side === "from" ? j.train.from_city : j.train.to_city)?.trim();
    const looksLikeStation = /station|estaci[oó]n|gare|bahnhof|stazione|駅|역|站/i.test(station);
    const queries = [city ? `${station}, ${city}` : null, looksLikeStation ? station : `${station} station`, city && !looksLikeStation ? `${station} station, ${city}` : null];
    let c = await geocode(queries, j.country);
    if (!c && j.country) c = await geocode(queries.slice(0, 2)); // tren entre países: sin limitar al país
    cache.set(j.key, c);
    listeners.forEach((l) => l());
    if (c && j.persist) {
      const body = j.side === "from" ? { from_lat: c.lat, from_lng: c.lng } : { to_lat: c.lat, to_lng: c.lng };
      await api(`resource.php?type=trains&id=${j.train.id}`, { method: "PUT", body }).catch(() => undefined);
    }
    await wait(1100);
  }
  running = false;
}

function enqueue(b: TripBundle, canEdit: boolean) {
  for (const t of b.trains ?? []) {
    for (const side of ["from", "to"] as const) {
      if (savedStation(t, side)) continue;
      const key = keyOf(t, side);
      if (cache.has(key) || queued.has(key)) continue;
      queued.add(key);
      const day = datePart(side === "from" ? t.depart_at : (t.arrive_at ?? t.depart_at));
      queue.push({ key, train: t, side, country: day ? destinationOn(b, day)?.country_code : null, persist: canEdit });
    }
  }
  void run();
}

/** Devuelve cómo ubicar cada estación: la guardada en el tren o la encontrada en el mapa */
export function useStationCoords(): StationLookup {
  const { data, canEdit } = useTrip();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const l = () => setTick((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);

  useEffect(() => {
    enqueue(data, canEdit);
  }, [data, canEdit]);

  // Cambia de identidad cuando llega una estación nueva, para que los mapas se vuelvan a dibujar
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useCallback((t: Train, side: StationSide) => savedStation(t, side) ?? cache.get(keyOf(t, side)) ?? null, [tick]);
}
