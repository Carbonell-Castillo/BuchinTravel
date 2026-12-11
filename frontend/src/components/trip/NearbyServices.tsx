"use client";

/**
 * "Baños cerca" y "Guardar maleta": busca en el mapa (OpenStreetMap) alrededor de tu ubicación, tu hospedaje
 * o las actividades del día, y deja guardar los que te sirvan como lugares del viaje (salen en el mapa).
 */
import { Check, ExternalLink, LocateFixed, Luggage, Navigation, Search, Toilet, BedDouble, MapPin, Bookmark, Link2, Pencil } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { distanceM, fmtDistance, fmtWalk, type LatLng } from "@/lib/geo";
import { findNearby, mapsSearchNear, walkTo, type NearbyService, type ServiceKind } from "@/lib/overpass";
import { destinationOn, lodgingOn } from "@/lib/trip";
import { fmtTime, todayISO } from "@/lib/dates";
import { cn } from "@/lib/format";
import { CATEGORIES } from "@/lib/theme";
import type { Place } from "@/lib/types";
import { Sheet } from "@/components/ui/Sheet";
import { Spinner } from "@/components/ui/Spinner";
import { IconTile } from "@/components/ui/Bits";
import { useToast } from "@/components/ui/Toast";
import { useGeo } from "./Geo";
import { PlaceForm } from "./forms";
import { useEditor } from "./useEditor";
import { useTrip } from "./TripContext";

interface Origin extends LatLng {
  key: string;
  label: string;
  icon: typeof MapPin;
}

const KINDS: Record<ServiceKind, { title: string; empty: string; icon: typeof Toilet; color: string }> = {
  restroom: { title: "Baños cerca", empty: "No encontré baños públicos registrados cerca.", icon: Toilet, color: CATEGORIES.restroom.color },
  luggage: { title: "Guardar maleta", empty: "No encontré lockers ni consignas registrados cerca.", icon: Luggage, color: CATEGORIES.luggage.color },
};

const TONE = { good: "bg-emerald-50 text-emerald-700 ring-emerald-100", warn: "bg-amber-50 text-amber-800 ring-amber-100", info: "bg-sand-100 text-ink-600 ring-ink-900/5" };

/** Devuelve los botones de acceso rápido y la hoja con los resultados */
export function useNearbyServices(day: string) {
  const [kind, setKind] = useState<ServiceKind | null>(null);
  const open = useCallback((k: ServiceKind) => setKind(k), []);
  const element = kind ? <NearbySheet key={`${kind}-${day}`} kind={kind} day={day} onClose={() => setKind(null)} onSwitch={setKind} /> : null;
  return { open, element };
}

/** Dos botones: "Baños cerca" y "Guardar maleta" */
export function NearbyServiceButtons({ onOpen, className }: { onOpen: (k: ServiceKind) => void; className?: string }) {
  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      {(["restroom", "luggage"] as const).map((k) => {
        const K = KINDS[k];
        return (
          <motion.button
            key={k}
            whileTap={{ scale: 0.96 }}
            onClick={() => onOpen(k)}
            className="inline-flex items-center gap-2 rounded-full bg-white py-1.5 pl-1.5 pr-3.5 text-sm font-bold text-ink-700 shadow-soft ring-1 ring-ink-900/5 transition hover:ring-brand-300"
          >
            <span className="grid h-7 w-7 place-items-center rounded-full text-white" style={{ background: K.color }}>
              <K.icon className="h-4 w-4" />
            </span>
            {K.title}
          </motion.button>
        );
      })}
    </div>
  );
}

function NearbySheet({ kind, day, onClose, onSwitch }: { kind: ServiceKind; day: string; onClose: () => void; onSwitch: (k: ServiceKind) => void }) {
  const { data, save, canEdit } = useTrip();
  const toast = useToast();
  const geo = useGeo();
  const K = KINDS[kind];

  // Desde dónde buscar: tu ubicación, el hospedaje de esa noche o las actividades del día
  const origins = useMemo<Origin[]>(() => {
    const list: Origin[] = [];
    const hotel = lodgingOn(data, day);
    if (hotel?.lat != null && hotel.lng != null) list.push({ key: "hotel", label: hotel.name, icon: BedDouble, lat: hotel.lat, lng: hotel.lng });
    data.activities
      .filter((a) => a.day === day && a.lat != null && a.lng != null)
      .sort((a, b) => (a.start_time ?? "99").localeCompare(b.start_time ?? "99"))
      .forEach((a) => list.push({ key: `a${a.id}`, label: a.start_time ? `${fmtTime(a.start_time)} · ${a.title}` : a.title, icon: MapPin, lat: a.lat!, lng: a.lng! }));
    return list;
  }, [data, day]);

  const [here, setHere] = useState<LatLng | null>(geo.pos ? { lat: geo.pos.lat, lng: geo.pos.lng } : null);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);
  const [originKey, setOriginKey] = useState<string>(() => (day === todayISO() || !origins.length ? "here" : origins[0].key));
  const origin: LatLng | null = originKey === "here" ? here : (origins.find((o) => o.key === originKey) ?? null);

  const locate = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setLocError("Tu navegador no comparte la ubicación.");
      return;
    }
    setLocating(true);
    setLocError(null);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setHere({ lat: p.coords.latitude, lng: p.coords.longitude });
        setLocating(false);
      },
      (e) => {
        setLocating(false);
        setLocError(e.code === e.PERMISSION_DENIED ? "Permite la ubicación para buscar cerca de ti." : "No pude obtener tu ubicación. ¿Está encendido el GPS?");
      },
      { enableHighAccuracy: true, maximumAge: 60_000, timeout: 15_000 }
    );
  }, []);

  useEffect(() => {
    if (originKey === "here" && !here) queueMicrotask(locate);
  }, [originKey, here, locate]);

  const [results, setResults] = useState<NearbyService[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const lat = origin?.lat;
  const lng = origin?.lng;
  useEffect(() => {
    if (lat == null || lng == null) return;
    let alive = true;
    queueMicrotask(() => {
      setResults(null);
      setError(null);
    });
    findNearby(kind, { lat, lng })
      .then((r) => alive && setResults(r))
      .catch(() => alive && setError("No pude consultar el mapa. Revisa tu conexión e intenta de nuevo."));
    return () => {
      alive = false;
    };
  }, [kind, lat, lng]);

  // Los que ya guardaste de este tipo, del más cercano al más lejano
  const mine = useMemo(
    () =>
      origin
        ? data.places
            .filter((p): p is Place & { lat: number; lng: number } => p.category === kind && p.lat != null && p.lng != null)
            .map((p) => ({ p, d: distanceM(origin, p) }))
            .filter((x) => x.d < 6000)
            .sort((a, b) => a.d - b.d)
        : [],
    [data.places, kind, origin]
  );
  const isSaved = (s: NearbyService) => saved.has(s.id) || data.places.some((p) => p.category === kind && p.lat != null && p.lng != null && distanceM(p as LatLng, s) < 15);

  // Agregar uno que conozco: con mi ubicación actual o pegando el enlace / tocando el mapa
  const placeEd = useEditor<Place>();
  const [pinning, setPinning] = useState(false);
  const newKnown = (at?: LatLng) =>
    placeEd.openNew({
      category: kind,
      name: kind === "restroom" ? "Baño" : "",
      destination_id: destinationOn(data, day)?.id ?? null,
      ...(at ? { lat: Number(at.lat.toFixed(7)), lng: Number(at.lng.toFixed(7)) } : {}),
    });
  const saveHere = () => {
    if (!("geolocation" in navigator)) return newKnown();
    setPinning(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setPinning(false);
        const at = { lat: p.coords.latitude, lng: p.coords.longitude };
        setHere(at);
        newKnown(at);
      },
      () => {
        setPinning(false);
        toast.info("No pude obtener tu ubicación: pega el enlace de Google Maps o toca el mapa.");
        newKnown();
      },
      { enableHighAccuracy: true, maximumAge: 30_000, timeout: 15_000 }
    );
  };

  const keep = async (s: NearbyService) => {
    try {
      await save("places", {
        name: s.name,
        category: kind,
        lat: s.lat,
        lng: s.lng,
        address: s.address,
        destination_id: destinationOn(data, day)?.id ?? null,
        notes: [s.badges.map((b) => b.text).join(" · "), s.hours].filter(Boolean).join(" · ") || null,
      });
      setSaved((x) => new Set(x).add(s.id));
      toast.success("Guardado en tus lugares");
    } catch (e) {
      toast.error(e);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      size="md"
      title={
        <span className="flex items-center gap-2">
          <IconTile icon={K.icon} color={K.color} size="sm" /> {K.title}
        </span>
      }
      subtitle={kind === "luggage" ? "Lockers, consignas y guardado de maletas cerca. Tu hotel también suele guardarlas antes del check-in o después del check-out." : "Baños públicos cerca, del más cercano al más lejano."}
    >
      <div className="flex flex-col gap-4 pb-2">
        {/* Cambiar entre baños y maletas */}
        <div className="flex gap-2">
          {(["restroom", "luggage"] as const).map((k) => (
            <button
              key={k}
              onClick={() => onSwitch(k)}
              className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition", k === kind ? "bg-ink-900 text-white" : "bg-sand-100 text-ink-600 hover:bg-sand-200")}
            >
              {(() => {
                const I = KINDS[k].icon;
                return <I className="h-3.5 w-3.5" />;
              })()}
              {KINDS[k].title}
            </button>
          ))}
        </div>

        {/* Punto de búsqueda */}
        <div>
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-ink-400">Buscar cerca de</p>
          <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {[{ key: "here", label: "Mi ubicación", icon: LocateFixed } as const, ...origins].map((o) => (
              <button
                key={o.key}
                onClick={() => setOriginKey(o.key)}
                className={cn(
                  "inline-flex max-w-[14rem] shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 transition",
                  o.key === originKey ? "bg-brand-50 text-brand-700 ring-brand-200" : "bg-white text-ink-600 ring-ink-900/10 hover:ring-brand-200"
                )}
              >
                <o.icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{o.label}</span>
              </button>
            ))}
          </div>
        </div>

        {originKey === "here" && !here ? (
          <div className="flex flex-col items-center gap-3 rounded-3xl bg-sand-50 px-4 py-6 text-center">
            {locating ? <Spinner className="h-6 w-6 text-brand-500" /> : <LocateFixed className="h-6 w-6 text-ink-300" />}
            <p className="text-sm font-semibold text-ink-600">{locating ? "Buscando tu ubicación…" : (locError ?? "Necesito tu ubicación")}</p>
            {!locating ? (
              <button onClick={locate} className="rounded-full bg-ink-900 px-4 py-2 text-xs font-bold text-white">
                Usar mi ubicación
              </button>
            ) : null}
            {origins.length && !locating ? <p className="text-xs text-ink-400">O elige tu hospedaje o una actividad arriba.</p> : null}
          </div>
        ) : null}

        {canEdit ? (
          <div className="flex flex-col gap-2.5 rounded-3xl border-2 border-dashed p-3.5" style={{ borderColor: `${K.color}55`, background: `${K.color}0d` }}>
            <p className="text-sm font-bold text-ink-800">
              {kind === "restroom" ? "¿Sabes dónde hay un baño?" : "¿Sabes dónde dejar la maleta?"}
              <span className="block text-xs font-normal text-ink-500">Guárdalo y aparecerá aquí, en el mapa y en tus lugares.</span>
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={saveHere}
                disabled={pinning}
                className="inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-2xl px-3 py-2.5 text-sm font-bold text-white shadow-soft transition active:scale-[0.98] disabled:opacity-70"
                style={{ background: K.color }}
              >
                {pinning ? <Spinner className="h-4 w-4" /> : <LocateFixed className="h-4 w-4" />} Estoy aquí
              </button>
              <button type="button" onClick={() => newKnown()} className="inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-2xl bg-white px-3 py-2.5 text-sm font-bold text-ink-700 ring-1 ring-ink-900/10 transition hover:ring-brand-300">
                <Link2 className="h-4 w-4" /> Enlace o mapa
              </button>
            </div>
          </div>
        ) : null}

        {mine.length ? (
          <div className="flex flex-col gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink-400">Tus guardados</p>
            {mine.slice(0, 5).map(({ p, d }) => (
              <div key={p.id} className="flex items-center gap-2 rounded-2xl bg-brand-50/60 p-2 pl-3 ring-1 ring-brand-100">
                <Bookmark className="h-4 w-4 shrink-0 text-brand-600" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-ink-800">{p.name}</span>
                  <span className="block truncate text-xs text-ink-400">{[fmtDistance(d), fmtWalk(d), p.notes?.split("\n")[0]].filter(Boolean).join(" · ")}</span>
                </span>
                {canEdit ? (
                  <button type="button" onClick={() => placeEd.openEdit(p)} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-ink-400 transition hover:bg-white hover:text-ink-800" aria-label={`Editar ${p.name}`}>
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                ) : null}
                <a href={walkTo(p)} target="_blank" rel="noreferrer" className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-brand-500 px-3 text-xs font-bold text-white transition hover:bg-brand-600">
                  <Navigation className="h-3.5 w-3.5" /> Ir
                </a>
              </div>
            ))}
          </div>
        ) : null}

        {origin ? (
          error ? (
            <p className="rounded-2xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{error}</p>
          ) : !results ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm font-semibold text-ink-400">
              <Spinner className="h-5 w-5 text-brand-500" /> Buscando en el mapa…
            </div>
          ) : !results.length ? (
            <div className="flex flex-col items-center gap-3 rounded-3xl bg-sand-50 px-4 py-5 text-center">
              <p className="text-sm text-ink-500">{K.empty}</p>
              <a href={mapsSearchNear(kind, origin)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full bg-ink-900 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-ink-800">
                <Search className="h-4 w-4" /> {kind === "luggage" ? "Ver guardado de maletas en Google Maps" : "Ver baños en Google Maps"}
              </a>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {results.map((s, i) => {
                const done = isSaved(s);
                return (
                  <motion.div key={s.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.03 }} className="flex flex-wrap items-center gap-3 rounded-2xl bg-white p-3 ring-1 ring-ink-900/5">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl text-white" style={{ background: K.color }}>
                      <K.icon className="h-5 w-5" />
                    </span>
                    <div className="min-w-[9rem] flex-1">
                      <p className="truncate text-sm font-bold text-ink-800">{s.name}</p>
                      <p className="text-xs font-semibold text-ink-400">{[fmtDistance(s.distance), fmtWalk(s.distance), s.hours].filter(Boolean).join(" · ")}</p>
                      {s.badges.length ? (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {s.badges.map((b) => (
                            <span key={b.text} className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold ring-1", TONE[b.tone])}>
                              {b.text}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                    <div className="ml-auto flex shrink-0 items-center gap-1.5">
                      {canEdit ? (
                        <button
                          onClick={() => !done && keep(s)}
                          disabled={done}
                          className={cn("grid h-9 w-9 place-items-center rounded-full transition", done ? "bg-emerald-50 text-emerald-600" : "bg-sand-100 text-ink-500 hover:bg-sand-200 hover:text-ink-900")}
                          aria-label={done ? "Ya está en tus lugares" : "Guardar en mis lugares"}
                          title={done ? "Ya está en tus lugares" : "Guardar en mis lugares"}
                        >
                          {done ? <Check className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
                        </button>
                      ) : null}
                      <a href={walkTo(s)} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-full bg-ink-900 px-3.5 text-xs font-bold text-white transition hover:bg-ink-800">
                        <Navigation className="h-3.5 w-3.5" /> Ir
                      </a>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )
        ) : null}

        {origin && results?.length ? (
          <a href={mapsSearchNear(kind, origin)} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-2xl bg-sand-50 p-3 text-sm font-semibold text-ink-600 ring-1 ring-ink-900/5 transition hover:ring-brand-200">
            <Search className="h-4 w-4 shrink-0 text-ink-400" />
            <span className="min-w-0 flex-1">
              Buscar también en Google Maps
              <span className="block text-xs font-normal text-ink-400">
                {kind === "luggage" ? "Incluye servicios como Bounce, Radical Storage o tiendas que guardan maletas." : "Incluye baños en cafés, centros comerciales y estaciones."}
              </span>
            </span>
            <ExternalLink className="h-4 w-4 shrink-0 text-ink-300" />
          </a>
        ) : null}
        <p className="text-center text-[11px] text-ink-300">Datos de OpenStreetMap; pueden no estar completos ni al día.</p>
      </div>
      <PlaceForm key={`nps${placeEd.key}`} open={placeEd.open} onClose={placeEd.close} item={placeEd.item} />
    </Sheet>
  );
}
