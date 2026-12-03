"use client";

/**
 * Campo de texto con ubicación opcional: se escribe una estación, parada o lugar y sugiere
 * resultados reales (OpenStreetMap), o se pega un enlace de Google Maps. Al elegir uno,
 * guarda sus coordenadas; si solo se escribe, queda como texto sin ubicar.
 */
import { AnimatePresence, motion } from "motion/react";
import { MapPin, MapPinCheck, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/format";
import { isMapsLink, resolveMapsLink } from "@/lib/maps";
import { useDebounced } from "@/components/ui/hooks";
import { Field } from "@/components/ui/Field";
import { Spinner } from "@/components/ui/Spinner";

export interface PlaceValue {
  text: string;
  lat: number | null;
  lng: number | null;
}

interface Result {
  place_id: number;
  name?: string;
  display_name: string;
  lat: string;
  lon: string;
  type?: string;
  address?: Record<string, string>;
  namedetails?: Record<string, string>;
}

const nameOf = (r: Result) => r.namedetails?.["name:es"] ?? r.namedetails?.["name:en"] ?? r.namedetails?.["int_name"] ?? r.name ?? r.display_name.split(",")[0];
const areaOf = (r: Result) => [r.address?.suburb ?? r.address?.neighbourhood ?? r.address?.quarter, r.address?.city ?? r.address?.town ?? r.address?.village ?? r.address?.state].filter(Boolean).join(", ");

export function PlaceInput({
  label,
  value,
  onChange,
  placeholder,
  countryCodes,
  near,
}: {
  label: string;
  value: PlaceValue;
  onChange: (v: PlaceValue) => void;
  placeholder?: string;
  countryCodes?: string[];
  /** Punto cercano para ordenar resultados (p. ej. la actividad) */
  near?: { lat: number; lng: number } | null;
}) {
  const id = useId();
  const [results, setResults] = useState<Result[]>([]);
  const [busy, setBusy] = useState(false);
  const [focused, setFocused] = useState(false);
  const typed = useRef(false);
  const q = useDebounced(value.text, 550);
  const cc = (countryCodes ?? []).filter(Boolean).map((c) => c.toLowerCase()).join(",");
  const nearKey = near ? `${near.lat.toFixed(2)},${near.lng.toFixed(2)}` : "";

  useEffect(() => {
    const text = q.trim();
    if (!typed.current || text.length < 3 || isMapsLink(text)) {
      queueMicrotask(() => setResults([]));
      return;
    }
    const ctrl = new AbortController();
    const params = new URLSearchParams({ format: "jsonv2", q: text, limit: "6", addressdetails: "1", namedetails: "1", "accept-language": "es" });
    if (cc) params.set("countrycodes", cc);
    if (nearKey) {
      // Prefiere resultados alrededor de la actividad (~60 km), sin excluir los demás
      const [la, ln] = nearKey.split(",").map(Number);
      params.set("viewbox", `${ln - 0.6},${la + 0.6},${ln + 0.6},${la - 0.6}`);
    }
    queueMicrotask(() => setBusy(true));
    fetch(`https://nominatim.openstreetmap.org/search?${params}`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((r: Result[]) => {
        const seen = new Set<string>();
        setResults(
          (Array.isArray(r) ? r : []).filter((x) => {
            const k = `${nameOf(x)}|${areaOf(x)}`.toLowerCase();
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
          })
        );
      })
      .catch(() => {})
      .finally(() => setBusy(false));
    return () => ctrl.abort();
  }, [q, cc, nearKey]);

  const type = (text: string) => {
    typed.current = true;
    if (isMapsLink(text)) {
      setBusy(true);
      resolveMapsLink(text)
        .then((m) => {
          if (m && m.lat != null) onChange({ text: m.name ?? value.text ?? "", lat: m.lat, lng: m.lng });
        })
        .finally(() => setBusy(false));
      return;
    }
    onChange({ text, lat: null, lng: null });
  };

  const pick = (r: Result) => {
    typed.current = false;
    onChange({ text: nameOf(r), lat: Number(Number(r.lat).toFixed(7)), lng: Number(Number(r.lon).toFixed(7)) });
    setResults([]);
  };

  const located = value.lat != null && value.lng != null;

  return (
    <Field label={label} htmlFor={id}>
      <div className="relative">
        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2">
          {located ? <MapPinCheck className="h-4 w-4 text-emerald-500" aria-label="Con ubicación" /> : <MapPin className="h-4 w-4 text-ink-300" />}
        </span>
        <input
          id={id}
          value={value.text}
          onChange={(e) => type(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => window.setTimeout(() => setFocused(false), 150)}
          placeholder={placeholder}
          autoComplete="off"
          className={cn("field pl-11", located || busy ? "pr-10" : "")}
        />
        <span className="absolute right-3 top-1/2 -translate-y-1/2">
          {busy ? (
            <Spinner className="h-4 w-4 text-ink-300" />
          ) : located ? (
            <button
              type="button"
              onClick={() => onChange({ ...value, lat: null, lng: null })}
              className="grid h-6 w-6 place-items-center rounded-full text-ink-300 hover:bg-sand-100 hover:text-ink-700"
              aria-label="Quitar la ubicación"
              title="Quitar la ubicación (deja solo el texto)"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </span>
        <AnimatePresence>
          {focused && results.length ? (
            <motion.ul
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 overflow-auto rounded-2xl bg-white p-1.5 shadow-lift ring-1 ring-ink-900/5"
            >
              {results.map((r) => (
                <li key={r.place_id}>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(r)} className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-sand-100">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-500" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-ink-800">{nameOf(r)}</span>
                      <span className="block truncate text-xs text-ink-400">{areaOf(r) || r.display_name}</span>
                    </span>
                  </button>
                </li>
              ))}
            </motion.ul>
          ) : null}
        </AnimatePresence>
      </div>
    </Field>
  );
}
