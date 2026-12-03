"use client";

/**
 * Tipos de cambio aproximados (open.er-api.com: gratis, sin API key, con CORS).
 * Se guardan 12 horas en localStorage.
 */
import { useEffect, useState } from "react";

const KEY = "bt_rates_v1";
const TTL = 12 * 60 * 60_000;

type Rates = Record<string, number>;

function readCache(base: string): Rates | null {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, { t: number; rates: Rates }>;
    const r = all[base];
    return r && Date.now() - r.t < TTL ? r.rates : null;
  } catch {
    return null;
  }
}

function writeCache(base: string, rates: Rates) {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    all[base] = { t: Date.now(), rates };
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* sin almacenamiento */
  }
}

/** Unidades de cada moneda por 1 `base`. null mientras carga o si no hay conexión. */
export function useRates(base: string, enabled = true): Rates | null {
  const [rates, setRates] = useState<Rates | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const cached = readCache(base);
    if (cached) {
      queueMicrotask(() => setRates(cached));
      return;
    }
    let alive = true;
    fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(base)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.result === "success" && j.rates) {
          writeCache(base, j.rates);
          if (alive) setRates(j.rates);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [base, enabled]);
  return enabled ? rates : null;
}

/** Convierte `amount` en `from` a la moneda base de `rates`; null si no hay tipo de cambio */
export function convert(amount: number, from: string, base: string, rates: Rates | null): number | null {
  if (from === base) return amount;
  const r = rates?.[from];
  return r ? amount / r : null;
}
