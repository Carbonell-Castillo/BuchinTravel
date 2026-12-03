"use client";

import { AnimatePresence, motion } from "motion/react";
import { LocateFixed, type LucideIcon, MapPin, MapPinned, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { parseCoords } from "@/lib/format";
import { isMapsLink, resolveMapsLink } from "@/lib/maps";
import { Field } from "@/components/ui/Field";
import { Spinner } from "@/components/ui/Spinner";
import { useDebounced } from "@/components/ui/hooks";
import { PickerMap } from "@/components/map";

export interface LocationValue {
  address: string;
  lat: number | null;
  lng: number | null;
}

interface NominatimResult {
  place_id: number;
  display_name: string;
  name?: string;
  lat: string;
  lon: string;
}

/**
 * Busca direcciones con OpenStreetMap (Nominatim), acepta enlaces de Google
 * Maps o coordenadas pegadas, la ubicación actual del teléfono, o tocar el mapa.
 */
export function LocationPicker({
  value,
  onChange,
  countryCode,
  fallbackCenter,
  label = "Ubicación",
  icon,
  color,
  placeholderQuery,
  onName,
}: {
  value: LocationValue;
  onChange: (v: LocationValue) => void;
  countryCode?: string | null;
  fallbackCenter?: [number, number];
  label?: string;
  icon?: LucideIcon;
  color?: string;
  placeholderQuery?: string;
  /** Nombre del lugar cuando se pega un enlace de Google Maps */
  onName?: (name: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<NominatimResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [showMap, setShowMap] = useState(value.lat != null);
  const [fromLink, setFromLink] = useState<"loading" | "ok" | "fail" | null>(null);
  const debounced = useDebounced(query, 650);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const q = debounced.trim();
    if (q.length < 3 || parseCoords(q) || isMapsLink(q)) {
      queueMicrotask(() => setResults([]));
      return;
    }
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const params = new URLSearchParams({ format: "jsonv2", q, limit: "6", "accept-language": "es" });
    if (countryCode) params.set("countrycodes", countryCode.toLowerCase());
    queueMicrotask(() => setSearching(true));
    fetch(`https://nominatim.openstreetmap.org/search?${params}`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((r: NominatimResult[]) => setResults(Array.isArray(r) ? r : []))
      .catch(() => {})
      .finally(() => setSearching(false));
    return () => ctrl.abort();
  }, [debounced, countryCode]);

  const onQuery = (q: string) => {
    setQuery(q);
    setFromLink(null);
    if (isMapsLink(q)) {
      setFromLink("loading");
      resolveMapsLink(q).then((m) => {
        if (!m || m.lat == null) {
          setFromLink("fail");
          return;
        }
        onChange({ address: m.address ?? value.address, lat: m.lat, lng: m.lng });
        if (m.name) onName?.(m.name);
        setQuery("");
        setShowMap(true);
        setFromLink("ok");
      });
      return;
    }
    const c = parseCoords(q);
    if (c) {
      onChange({ ...value, lat: c.lat, lng: c.lng });
      setShowMap(true);
    }
  };

  const pick = (r: NominatimResult) => {
    onChange({ address: r.display_name.split(",").slice(0, 4).join(",").trim(), lat: Number(r.lat), lng: Number(r.lon) });
    setQuery("");
    setResults([]);
    setShowMap(true);
  };

  const locate = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        onChange({ ...value, lat: Number(p.coords.latitude.toFixed(7)), lng: Number(p.coords.longitude.toFixed(7)) });
        setShowMap(true);
        setLocating(false);
      },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const has = value.lat != null && value.lng != null;

  return (
    <Field label={label} hint="Busca, pega un enlace de Google Maps (también los cortos del teléfono) o coordenadas, o toca el mapa.">
      <div className="flex flex-col gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-ink-300" />
          <input
            className="field pl-11 pr-24"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder={placeholderQuery ? `Buscar “${placeholderQuery}”…` : "Buscar dirección o lugar…"}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (results[0]) pick(results[0]);
              }
            }}
          />
          <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
            {searching || fromLink === "loading" ? <Spinner className="h-4 w-4 text-ink-300" /> : null}
            {placeholderQuery && !query ? (
              <button type="button" onClick={() => onQuery(placeholderQuery)} className="rounded-lg px-2 py-1 text-xs font-semibold text-brand-600 hover:bg-brand-50">
                Buscar
              </button>
            ) : null}
            <button type="button" onClick={locate} title="Usar mi ubicación actual" className="grid h-9 w-9 place-items-center rounded-xl text-ink-400 hover:bg-ink-900/5 hover:text-ink-900">
              {locating ? <Spinner className="h-4 w-4" /> : <LocateFixed className="h-4.5 w-4.5" />}
            </button>
          </div>
          <AnimatePresence>
            {results.length ? (
              <motion.ul
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                className="absolute inset-x-0 top-full z-20 mt-1.5 max-h-64 overflow-auto rounded-2xl bg-white p-1.5 shadow-lift ring-1 ring-ink-900/5"
              >
                {results.map((r) => (
                  <li key={r.place_id}>
                    <button type="button" onClick={() => pick(r)} className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left hover:bg-sand-100">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-500" />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-ink-800">{r.name || r.display_name.split(",")[0]}</span>
                        <span className="block truncate text-xs text-ink-400">{r.display_name}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </motion.ul>
            ) : null}
          </AnimatePresence>
        </div>

        {fromLink === "ok" ? (
          <p className="flex items-center gap-1.5 px-1 text-xs font-semibold text-emerald-700">
            <MapPinned className="h-3.5 w-3.5" /> Ubicación tomada del enlace de mapas
          </p>
        ) : fromLink === "fail" ? (
          <p className="px-1 text-xs font-semibold text-amber-700">No pudimos leer ese enlace. Busca el nombre o toca el mapa.</p>
        ) : null}

        <input className="field" value={value.address} onChange={(e) => onChange({ ...value, address: e.target.value })} placeholder="Dirección (se muestra en las tarjetas)" />

        <div className="flex items-center justify-between px-1">
          <button type="button" onClick={() => setShowMap((s) => !s)} className="text-xs font-semibold text-ink-500 hover:text-ink-900">
            {showMap ? "Ocultar mapa" : has ? "Ver en el mapa" : "Elegir en el mapa"}
          </button>
          {has ? (
            <button type="button" onClick={() => onChange({ ...value, lat: null, lng: null })} className="flex items-center gap-1 text-xs font-semibold text-rose-600">
              <X className="h-3.5 w-3.5" /> Quitar punto
            </button>
          ) : (
            <span className="text-xs text-ink-300">Sin punto en el mapa</span>
          )}
        </div>
        {showMap ? (
          <PickerMap lat={value.lat} lng={value.lng} onPick={(lat, lng) => onChange({ ...value, lat: Number(lat.toFixed(7)), lng: Number(lng.toFixed(7)) })} fallbackCenter={fallbackCenter} icon={icon} color={color} />
        ) : null}
      </div>
    </Field>
  );
}
