"use client";

/**
 * Campo de estación: se escribe el nombre y sugiere estaciones reales (OpenStreetMap),
 * o se pega un enlace de Google Maps. Al elegir, guarda ciudad y coordenadas.
 */
import { AnimatePresence, motion } from "motion/react";
import { MapPinCheck, TrainFront } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/format";
import { isMapsLink, resolveMapsLink } from "@/lib/maps";
import { useDebounced } from "@/components/ui/hooks";
import { Spinner } from "@/components/ui/Spinner";

export interface StationValue {
  station: string;
  city: string;
  lat: number | null;
  lng: number | null;
}

interface Result {
  place_id: number;
  name?: string;
  display_name: string;
  lat: string;
  lon: string;
  category?: string;
  type?: string;
  address?: Record<string, string>;
  namedetails?: Record<string, string>;
}

/** Nombre legible: español, inglés o el local (Nominatim da 新大阪 en "name") */
const nameOf = (r: Result) => r.namedetails?.["name:es"] ?? r.namedetails?.["name:en"] ?? r.namedetails?.["int_name"] ?? r.name ?? r.display_name.split(",")[0];

const TRANSPORT = /^(railway|public_transport|amenity)$/;
const isStation = (r: Result) => (r.category && TRANSPORT.test(r.category)) || /station|halt|stop|terminal|ferry/.test(r.type ?? "");
const cityOf = (r: Result) => r.address?.city ?? r.address?.town ?? r.address?.village ?? r.address?.municipality ?? r.address?.county ?? r.address?.state ?? "";

export function StationField({
  label,
  value,
  onChange,
  placeholder,
  countryCodes,
  align = "left",
}: {
  label: string;
  value: StationValue;
  onChange: (v: StationValue) => void;
  placeholder: string;
  countryCodes?: string[];
  align?: "left" | "right";
}) {
  const [results, setResults] = useState<Result[]>([]);
  const [busy, setBusy] = useState(false);
  const [focused, setFocused] = useState(false);
  const typed = useRef(false);
  const q = useDebounced(value.station, 550);
  const cc = (countryCodes ?? []).filter(Boolean).map((c) => c.toLowerCase()).join(",");

  useEffect(() => {
    const text = q.trim();
    if (!typed.current || text.length < 3 || isMapsLink(text)) {
      queueMicrotask(() => setResults([]));
      return;
    }
    const ctrl = new AbortController();
    const params = new URLSearchParams({ format: "jsonv2", q: text, limit: "8", addressdetails: "1", namedetails: "1", "accept-language": "es" });
    if (cc) params.set("countrycodes", cc);
    queueMicrotask(() => setBusy(true));
    fetch(`https://nominatim.openstreetmap.org/search?${params}`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((r: Result[]) => {
        const list = Array.isArray(r) ? r : [];
        // Primero las estaciones; luego el resto (por si es un muelle o una terminal de buses)
        const sorted = [...list.filter(isStation), ...list.filter((x) => !isStation(x))];
        // Una estación suele venir repetida (tren, metro, entrada…): una sola por nombre y ciudad
        const seen = new Set<string>();
        setResults(
          sorted
            .filter((x) => {
              const k = `${nameOf(x)}|${cityOf(x)}`.toLowerCase();
              if (seen.has(k)) return false;
              seen.add(k);
              return true;
            })
            .slice(0, 6)
        );
      })
      .catch(() => {})
      .finally(() => setBusy(false));
    return () => ctrl.abort();
  }, [q, cc]);

  const type = (text: string) => {
    typed.current = true;
    if (isMapsLink(text)) {
      setBusy(true);
      resolveMapsLink(text)
        .then((m) => {
          if (m && m.lat != null) onChange({ station: m.name ?? value.station, city: value.city, lat: m.lat, lng: m.lng });
        })
        .finally(() => setBusy(false));
      return;
    }
    onChange({ ...value, station: text, lat: null, lng: null });
  };

  const pick = (r: Result) => {
    typed.current = false;
    onChange({ station: nameOf(r), city: cityOf(r) || value.city, lat: Number(Number(r.lat).toFixed(7)), lng: Number(Number(r.lon).toFixed(7)) });
    setResults([]);
  };

  const located = value.lat != null && value.lng != null;

  return (
    <div className={cn("relative flex min-w-0 flex-col gap-1", align === "right" ? "items-end text-right" : "")}>
      <span className="text-[11px] font-bold uppercase tracking-wider text-ink-400">{label}</span>
      <div className="relative w-full">
        <input
          value={value.station}
          onChange={(e) => type(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => window.setTimeout(() => setFocused(false), 150)}
          placeholder={placeholder}
          required
          aria-label={label}
          className={cn("w-full bg-transparent font-display text-lg font-bold text-ink-900 outline-none placeholder:text-ink-200 sm:text-2xl", align === "right" ? "pl-5 text-right" : "pr-5")}
        />
        <span className={cn("absolute top-1/2 -translate-y-1/2", align === "right" ? "left-0" : "right-0")}>
          {busy ? <Spinner className="h-3.5 w-3.5 text-ink-300" /> : located ? <MapPinCheck className="h-4 w-4 text-emerald-500" aria-label="Ubicada en el mapa" /> : null}
        </span>
      </div>
      <input
        value={value.city}
        onChange={(e) => onChange({ ...value, city: e.target.value })}
        placeholder="Ciudad"
        className={cn("w-full bg-transparent text-sm text-ink-600 outline-none placeholder:text-ink-300", align === "right" ? "text-right" : "")}
      />
      <AnimatePresence>
        {focused && results.length ? (
          <motion.ul
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className={cn("absolute top-full z-30 mt-1 max-h-72 w-[min(20rem,80vw)] overflow-auto rounded-2xl bg-white p-1.5 text-left shadow-lift ring-1 ring-ink-900/5", align === "right" ? "right-0" : "left-0")}
          >
            {results.map((r) => (
              <li key={r.place_id}>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(r)} className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left hover:bg-sand-100">
                  <TrainFront className={cn("mt-0.5 h-4 w-4 shrink-0", isStation(r) ? "text-emerald-600" : "text-ink-300")} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-ink-800">
                      {nameOf(r)}
                      {r.name && r.name !== nameOf(r) ? <span className="ml-1.5 font-normal text-ink-400">{r.name}</span> : null}
                    </span>
                    <span className="block truncate text-xs text-ink-400">{[cityOf(r), r.address?.country].filter(Boolean).join(", ") || r.display_name}</span>
                  </span>
                </button>
              </li>
            ))}
          </motion.ul>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
