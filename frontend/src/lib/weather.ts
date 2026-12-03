"use client";

/**
 * Clima del destino con Open-Meteo (gratis, sin API key, con CORS).
 * Se guarda una hora en localStorage para no repetir consultas.
 */
import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, type LucideIcon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { activitiesOn, activityCoords, destinationOn, lodgingOn } from "./trip";
import { todayISO } from "./dates";
import type { TripBundle } from "./types";

export interface DayWeather {
  date: string;
  code: number;
  max: number;
  min: number;
  rain: number | null;
  /** Temperatura actual (solo si la fecha es hoy en el destino) */
  now: number | null;
}

export function weatherInfo(code: number): { label: string; icon: LucideIcon } {
  if (code === 0) return { label: "Despejado", icon: Sun };
  if (code <= 2) return { label: "Parcialmente nublado", icon: CloudSun };
  if (code === 3) return { label: "Nublado", icon: Cloud };
  if (code === 45 || code === 48) return { label: "Niebla", icon: CloudFog };
  if (code >= 51 && code <= 57) return { label: "Llovizna", icon: CloudDrizzle };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { label: "Lluvia", icon: CloudRain };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { label: "Nieve", icon: CloudSnow };
  if (code >= 95) return { label: "Tormenta", icon: CloudLightning };
  return { label: "Variable", icon: CloudSun };
}

/** Coordenadas del destino de un día: hospedaje de esa noche, actividades del día o lugares del destino */
export function dayCoords(b: TripBundle, day: string): { lat: number; lng: number } | null {
  const l = lodgingOn(b, day);
  if (l?.lat != null && l.lng != null) return { lat: l.lat, lng: l.lng };
  for (const a of activitiesOn(b, day)) {
    const c = activityCoords(b, a);
    if (c) return c;
  }
  const d = destinationOn(b, day);
  const p = b.places.find((x) => x.lat != null && x.lng != null && (!d || x.destination_id === d.id));
  if (p) return { lat: p.lat!, lng: p.lng! };
  const any = b.lodgings.find((x) => x.lat != null && x.lng != null && (!d || x.destination_id === d.id));
  return any ? { lat: any.lat!, lng: any.lng! } : null;
}

interface Forecast {
  t: number;
  tz: string;
  current: number | null;
  currentDate: string | null;
  days: { date: string; code: number; max: number; min: number; rain: number | null }[];
}

const KEY = "bt_weather_v1";
const TTL = 60 * 60_000;
const inflight = new Map<string, Promise<Forecast | null>>();

function readCache(k: string): Forecast | null {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, Forecast>;
    const f = all[k];
    return f && Date.now() - f.t < TTL ? f : null;
  } catch {
    return null;
  }
}

function writeCache(k: string, f: Forecast) {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, Forecast>;
    all[k] = f;
    for (const key of Object.keys(all)) if (Date.now() - all[key].t > TTL * 6) delete all[key];
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* sin almacenamiento */
  }
}

async function fetchForecast(lat: number, lng: number): Promise<Forecast | null> {
  const qs = new URLSearchParams({
    latitude: lat.toFixed(2),
    longitude: lng.toFixed(2),
    current: "temperature_2m",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
    timezone: "auto",
    forecast_days: "16",
  });
  const r = await fetch(`https://api.open-meteo.com/v1/forecast?${qs}`);
  if (!r.ok) return null;
  const j = await r.json();
  const d = j.daily;
  return {
    t: Date.now(),
    tz: j.timezone,
    current: j.current?.temperature_2m ?? null,
    currentDate: typeof j.current?.time === "string" ? j.current.time.slice(0, 10) : null,
    days: (d?.time ?? []).map((date: string, i: number) => ({
      date,
      code: d.weather_code[i],
      max: Math.round(d.temperature_2m_max[i]),
      min: Math.round(d.temperature_2m_min[i]),
      rain: d.precipitation_probability_max?.[i] ?? null,
    })),
  };
}

/** Pronóstico para un día (hasta 16 días adelante). null mientras carga o si no hay datos. */
export function useWeather(coords: { lat: number; lng: number } | null, date: string | null): DayWeather | null {
  const k = coords ? `${coords.lat.toFixed(2)},${coords.lng.toFixed(2)}` : null;
  const [, rerender] = useState(0);

  useEffect(() => {
    if (!k || readCache(k)) return;
    let alive = true;
    let p = inflight.get(k);
    if (!p) {
      const [lat, lng] = k.split(",").map(Number);
      p = fetchForecast(lat, lng)
        .catch(() => null)
        .finally(() => inflight.delete(k));
      inflight.set(k, p);
    }
    p.then((f) => {
      if (f) writeCache(k, f);
      if (alive) rerender((n) => n + 1);
    });
    return () => {
      alive = false;
    };
  }, [k]);

  if (!k || !date) return null;
  const f = readCache(k);
  // Si en el destino ya es otro día (diferencia horaria), "hoy" es el primer día del pronóstico
  const day = f?.days.find((x) => x.date === date) ?? (f && f.days[0] && date < f.days[0].date && date === todayISO() ? f.days[0] : undefined);
  if (!f || !day) return null;
  return { ...day, now: f.currentDate === day.date ? Math.round(f.current ?? day.max) : null };
}
