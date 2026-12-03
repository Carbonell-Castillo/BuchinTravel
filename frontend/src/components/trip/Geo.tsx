"use client";

/**
 * "Estoy aquí": detección de ubicación durante el viaje.
 *
 * - Se activa por dispositivo (localStorage) y la posición nunca sale del navegador:
 *   al servidor solo llega el "visitado" / "hecho".
 * - Al acercarse (~150 m) a un lugar guardado o a un plan de hoy aparece una tarjeta
 *   para marcarlo. En modo automático, si se quedan unos minutos, se marca solo.
 * - Se pausa cuando la pestaña no está visible para cuidar la batería.
 */
import { AnimatePresence, motion } from "motion/react";
import { Check, LocateFixed, MapPin, Navigation, Undo2, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { todayISO, tripPhase } from "@/lib/dates";
import { directionsUrl } from "@/lib/format";
import { distanceM, fmtDistance, fmtWalk, type LatLng } from "@/lib/geo";
import { activitiesOn, activityCoords } from "@/lib/trip";
import { CATEGORIES } from "@/lib/theme";
import type { Category, TripBundle } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { IconTile } from "@/components/ui/Bits";
import { Switch } from "@/components/ui/Field";
import { Spinner } from "@/components/ui/Spinner";
import { useTrip } from "./TripContext";
import { isInstalledApp } from "@/lib/push";

/* ------------------------------- Tipos ------------------------------- */

export interface GeoPos extends LatLng {
  accuracy: number;
  ts: number;
}

export interface GeoTarget extends LatLng {
  key: string;
  kind: "place" | "activity";
  id: number;
  placeId?: number | null;
  title: string;
  category: Category;
}

export type GeoStatus = "off" | "asking" | "on" | "denied" | "nofix" | "unavailable";

interface Prefs {
  enabled: boolean;
  auto: boolean;
}

interface Marked {
  target: GeoTarget;
  auto: boolean;
}

interface GeoCtx {
  status: GeoStatus;
  prefs: Prefs;
  setEnabled: (v: boolean) => void;
  /** Vuelve a pedir la ubicación (después de activarla en Ajustes o encender el GPS) */
  retry: () => void;
  setAuto: (v: boolean) => void;
  pos: GeoPos | null;
  distanceTo: (lat: number | null | undefined, lng: number | null | undefined) => number | null;
  /** Objetivo más cercano dentro del radio (para la tarjeta "¿Están aquí?") */
  prompt: (GeoTarget & { distance: number }) | null;
  marked: Marked | null;
  markNow: (t: GeoTarget) => void;
  undo: () => void;
  clearMarked: () => void;
  dismiss: (key: string) => void;
}

const NOOP_CTX: GeoCtx = {
  status: "off",
  prefs: { enabled: false, auto: false },
  setEnabled: () => undefined,
  retry: () => undefined,
  setAuto: () => undefined,
  pos: null,
  distanceTo: () => null,
  prompt: null,
  marked: null,
  markNow: () => undefined,
  undo: () => undefined,
  clearMarked: () => undefined,
  dismiss: () => undefined,
};

const GeoContext = createContext<GeoCtx>(NOOP_CTX);
export const useGeo = () => useContext(GeoContext);

/* ------------------------------ Ajustes ------------------------------ */

/** Tiempo que hay que quedarse en un lugar para el marcado automático */
const DWELL_MS = 3 * 60_000;
/** Un "ahora no" se respeta durante 8 h */
const DISMISS_MS = 8 * 3_600_000;
/** Con precisión peor que esto no se sugiere nada */
const MAX_ACCURACY = 500;

const radiusFor = (accuracy: number) => Math.min(250, Math.max(120, accuracy));

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* sin almacenamiento: queda en memoria */
  }
}

/** Planes de hoy pendientes y lugares sin visitar que tienen ubicación */
export function geoTargets(b: TripBundle, today = todayISO()): GeoTarget[] {
  const out: GeoTarget[] = [];
  const linked = new Set<number>();
  for (const a of activitiesOn(b, today)) {
    const c = activityCoords(b, a);
    if (!c) continue;
    if (a.place_id) linked.add(a.place_id);
    if (a.done) continue;
    out.push({ key: `a${a.id}`, kind: "activity", id: a.id, placeId: a.place_id, title: a.title, category: a.category, ...c });
  }
  for (const p of b.places) {
    if (p.visited || p.lat == null || p.lng == null || linked.has(p.id)) continue;
    out.push({ key: `p${p.id}`, kind: "place", id: p.id, title: p.name, category: p.category, lat: p.lat, lng: p.lng });
  }
  return out;
}

const isDismissed = (d: Record<string, number>, key: string) => !!d[key] && Date.now() - d[key] < DISMISS_MS;

/* ------------------------------ Proveedor ----------------------------- */

export function GeoProvider({ children }: { children: React.ReactNode }) {
  const { data, canEdit, toggle } = useTrip();
  const tripId = data.trip.id;
  const prefsKey = `bt_geo_${tripId}`;
  const dismissKey = `bt_geo_dismiss_${tripId}`;

  const [prefs, setPrefs] = useState<Prefs>(() => readJson(prefsKey, { enabled: false, auto: false }));
  const [dismissed, setDismissed] = useState<Record<string, number>>(() => readJson(dismissKey, {}));
  const [watch, setWatch] = useState<"asking" | "on" | "denied" | "nofix">("asking");
  const [retry, setRetry] = useState(0);
  const [pos, setPos] = useState<GeoPos | null>(null);
  const [marked, setMarked] = useState<Marked | null>(null);

  const supported = typeof window !== "undefined" && "geolocation" in navigator && window.isSecureContext;
  const status: GeoStatus = !prefs.enabled ? "off" : !supported ? "unavailable" : watch;

  const arrivals = useRef(new Map<string, number>());
  const lastPos = useRef<GeoPos | null>(null);
  const latest = useRef({ data, canEdit, toggle, prefs, dismissed });
  useEffect(() => {
    latest.current = { data, canEdit, toggle, prefs, dismissed };
  });

  const markTarget = useCallback((t: GeoTarget, value = true) => {
    const { toggle: tg } = latest.current;
    if (t.kind === "activity") {
      tg("activities", t.id, "done", value);
      if (t.placeId) tg("places", t.placeId, "visited", value);
    } else {
      tg("places", t.id, "visited", value);
    }
  }, []);

  // Llegadas y marcado automático: se evalúa con cada posición y cada 30 s
  const evaluate = useCallback(() => {
    const g = lastPos.current;
    const L = latest.current;
    if (!g || g.accuracy > MAX_ACCURACY) return;
    const targets = geoTargets(L.data);
    const radius = radiusFor(g.accuracy);
    const now = Date.now();
    for (const t of targets) {
      const d = distanceM(g, t);
      if (d <= radius) {
        if (!arrivals.current.has(t.key)) arrivals.current.set(t.key, now);
      } else if (d > radius * 1.6) {
        arrivals.current.delete(t.key);
      }
    }
    if (!L.prefs.auto || !L.canEdit) return;
    const due = targets.find((t) => {
      const since = arrivals.current.get(t.key);
      return since != null && now - since >= DWELL_MS && !isDismissed(L.dismissed, t.key);
    });
    if (due) {
      arrivals.current.delete(due.key);
      markTarget(due);
      setMarked({ target: due, auto: true });
    }
  }, [markTarget]);

  useEffect(() => {
    if (!prefs.enabled || !supported) return;
    let id: number | null = null;
    let alive = true;
    let gotFix = false;
    const onPos = (p: GeolocationPosition) => {
      if (!alive) return;
      gotFix = true;
      const g = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, ts: p.timestamp };
      lastPos.current = g;
      setPos(g);
      setWatch("on");
      evaluate();
    };
    const onErr = (e: GeolocationPositionError) => {
      if (!alive) return;
      if (e.code === e.PERMISSION_DENIED) {
        setWatch("denied");
        stop(); // al volver de Ajustes se intenta de nuevo
      } else if (!gotFix) {
        // GPS apagado o sin señal: se sigue intentando, pero se avisa
        setWatch("nofix");
      }
    };
    function start() {
      if (id != null) return;
      // Primero una ubicación rápida (red/última conocida) y luego la precisa
      navigator.geolocation.getCurrentPosition(onPos, onErr, { enableHighAccuracy: false, maximumAge: 5 * 60_000, timeout: 12_000 });
      id = navigator.geolocation.watchPosition(onPos, onErr, { enableHighAccuracy: true, maximumAge: 30_000, timeout: 45_000 });
    }
    function stop() {
      if (id != null) navigator.geolocation.clearWatch(id);
      id = null;
    }
    const onVisibility = () => (document.hidden ? stop() : start());
    start();
    const timer = window.setInterval(evaluate, 30_000);
    document.addEventListener("visibilitychange", onVisibility);
    // Si el permiso cambia (p. ej. lo activan en Ajustes), se reanuda solo
    let perm: PermissionStatus | null = null;
    const onPerm = () => {
      if (!perm) return;
      if (perm.state === "denied") setWatch("denied");
      else {
        stop();
        start();
      }
    };
    navigator.permissions
      ?.query({ name: "geolocation" as PermissionName })
      .then((ps) => {
        if (!alive) return;
        perm = ps;
        ps.addEventListener("change", onPerm);
      })
      .catch(() => {});
    return () => {
      alive = false;
      stop();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      perm?.removeEventListener("change", onPerm);
    };
  }, [prefs.enabled, supported, evaluate, retry]);

  // La tarjeta de "marcado" se oculta sola
  useEffect(() => {
    if (!marked) return;
    const t = window.setTimeout(() => setMarked(null), 9000);
    return () => window.clearTimeout(t);
  }, [marked]);

  const savePrefs = useCallback(
    (p: Prefs) => {
      setPrefs(p);
      writeJson(prefsKey, p);
    },
    [prefsKey]
  );

  const value = useMemo<GeoCtx>(() => {
    const live = status === "on" && pos && pos.accuracy <= MAX_ACCURACY ? pos : null;
    let prompt: GeoCtx["prompt"] = null;
    if (live) {
      const radius = radiusFor(live.accuracy);
      for (const t of geoTargets(data)) {
        if (isDismissed(dismissed, t.key)) continue;
        const d = distanceM(live, t);
        if (d <= radius && (!prompt || d < prompt.distance)) prompt = { ...t, distance: d };
      }
    }
    return {
      status,
      prefs,
      retry: () => {
        setWatch("asking");
        setRetry((n) => n + 1);
      },
      setEnabled: (v) => {
        if (v) setWatch("asking");
        savePrefs({ ...prefs, enabled: v, auto: v ? prefs.auto : false });
      },
      setAuto: (v) => savePrefs({ ...prefs, auto: v, enabled: v ? true : prefs.enabled }),
      pos: status === "on" ? pos : null,
      distanceTo: (lat, lng) => (status === "on" && pos && lat != null && lng != null ? distanceM(pos, { lat, lng }) : null),
      prompt,
      marked,
      markNow: (t) => {
        markTarget(t);
        arrivals.current.delete(t.key);
        setMarked({ target: t, auto: false });
      },
      undo: () => {
        if (!marked) return;
        markTarget(marked.target, false);
        const next = { ...dismissed, [marked.target.key]: Date.now() };
        setDismissed(next);
        writeJson(dismissKey, next);
        setMarked(null);
      },
      clearMarked: () => setMarked(null),
      dismiss: (key) => {
        const next = { ...dismissed, [key]: Date.now() };
        setDismissed(next);
        writeJson(dismissKey, next);
      },
    };
  }, [status, prefs, pos, data, dismissed, marked, markTarget, savePrefs, dismissKey]);

  return <GeoContext.Provider value={value}>{children}</GeoContext.Provider>;
}

/* ------------------------- Tarjeta flotante ------------------------- */

function PulseDot({ className = "bg-sky-500" }: { className?: string }) {
  return (
    <span className="relative flex h-2.5 w-2.5">
      <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 ${className}`} />
      <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${className}`} />
    </span>
  );
}

export function NearbyPrompt() {
  const { canEdit } = useTrip();
  const { prompt, marked, markNow, undo, clearMarked, dismiss, prefs } = useGeo();
  const show = marked ?? (prompt && canEdit ? prompt : null);
  const key = marked ? `m-${marked.target.key}` : prompt ? `p-${prompt.key}` : "none";

  return (
    <div className="pointer-events-none fixed inset-x-3 bottom-[5.6rem] z-[45] flex justify-center lg:inset-x-auto lg:bottom-6 lg:right-6 lg:w-96">
      <AnimatePresence mode="wait">
        {show ? (
          <motion.div
            key={key}
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
            className="pointer-events-auto w-full max-w-md overflow-hidden rounded-3xl bg-ink-900 p-4 text-white shadow-lift"
          >
            {marked ? (
              <div className="flex items-center gap-3">
                <motion.span initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-emerald-500">
                  <Check className="h-6 w-6" strokeWidth={3} />
                </motion.span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-emerald-300">
                    {marked.auto ? "Detectamos que estuvieron aquí · " : ""}
                    {marked.target.kind === "activity" ? "Marcado como hecho" : "Marcado como visitado"}
                  </p>
                  <p className="truncate font-bold">{marked.target.title}</p>
                </div>
                <button onClick={undo} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold hover:bg-white/20">
                  <Undo2 className="h-3.5 w-3.5" /> Deshacer
                </button>
                <button onClick={clearMarked} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-white/50 hover:bg-white/10" aria-label="Cerrar">
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : prompt ? (
              <>
                <div className="flex items-start gap-3">
                  <IconTile icon={(CATEGORIES[prompt.category] ?? CATEGORIES.other).icon} color={(CATEGORIES[prompt.category] ?? CATEGORIES.other).color} tone="solid" size="lg" />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-xs font-semibold text-sky-300">
                      <PulseDot /> {prompt.kind === "activity" ? "Plan de hoy · estás cerca" : "Parece que están aquí"}
                    </p>
                    <p className="mt-0.5 line-clamp-2 font-display text-lg font-bold leading-snug">{prompt.title}</p>
                    <p className="text-xs text-white/50">
                      {prompt.distance < 50 ? "Estás justo aquí" : fmtDistance(prompt.distance)}
                      {prefs.auto ? " · si se quedan unos minutos lo marcamos solo" : ""}
                    </p>
                  </div>
                  <button onClick={() => dismiss(prompt.key)} className="-mr-1 -mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-full text-white/50 hover:bg-white/10" aria-label="Ahora no">
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="mt-3 flex gap-2">
                  <Button onClick={() => markNow(prompt)} className="min-w-0 flex-1">
                    <Check className="h-4.5 w-4.5 shrink-0" /> <span className="truncate">{prompt.kind === "activity" ? "¡Aquí estamos! Ya lo hicimos" : "¡Aquí estamos!"}</span>
                  </Button>
                  <button onClick={() => dismiss(prompt.key)} className="shrink-0 whitespace-nowrap rounded-2xl bg-white/10 px-4 text-sm font-semibold text-white/80 hover:bg-white/15">
                    Ahora no
                  </button>
                </div>
              </>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/* --------------------------- "Cerca de ti" --------------------------- */

export function NearbyCard() {
  const { data, canEdit } = useTrip();
  const geo = useGeo();
  const phase = tripPhase(data.trip.start_date, data.trip.end_date);
  const pos = geo.pos;

  const near = useMemo(() => {
    if (!pos) return [];
    return data.places
      .filter((p) => !p.visited && p.lat != null && p.lng != null)
      .map((p) => ({ p, d: distanceM(pos, { lat: p.lat!, lng: p.lng! }) }))
      .filter((x) => x.d < 8000)
      .sort((a, b) => a.d - b.d)
      .slice(0, 4);
  }, [pos, data.places]);

  // Antes o después del viaje, solo si ya lo activaron
  if (geo.status === "off" && (phase.phase !== "ongoing" || !canEdit)) return null;

  return (
    <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="card overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 bg-[linear-gradient(135deg,#e0f2fe,#f0f9ff)] px-5 py-4">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-sky-500 text-white shadow-soft">
          {geo.status === "asking" ? <Spinner className="h-5 w-5" /> : <LocateFixed className="h-5 w-5" />}
        </span>
        <div className="min-w-[11rem] flex-1">
          <h2 className="flex items-center gap-2 font-bold text-ink-900">
            Cerca de ti {geo.status === "on" ? <PulseDot /> : null}
          </h2>
          <p className="text-xs text-ink-500">
            {geo.status === "off"
              ? "Te avisamos al llegar a un lugar guardado y lo marcamos como visitado."
              : geo.status === "asking"
                ? "Buscando tu ubicación…"
                : geo.status === "denied"
                  ? isInstalledApp()
                    ? "Permiso de ubicación bloqueado. Actívalo en Ajustes → Apps → BuchinTravel → Permisos → Ubicación."
                    : "Permiso de ubicación bloqueado. Permítelo en el candado de la barra de direcciones."
                  : geo.status === "nofix"
                    ? "No encontramos tu ubicación. Enciende la Ubicación (GPS) del teléfono o sal a un lugar abierto."
                    : geo.status === "unavailable"
                      ? "Este navegador no permite ubicación aquí (se necesita HTTPS)."
                      : pos && pos.accuracy > MAX_ACCURACY
                        ? "Ubicación poco precisa; sal a un lugar abierto."
                        : "Lugares pendientes, del más cercano al más lejano."}
          </p>
        </div>
        {geo.status === "off" ? (
          <Button size="sm" onClick={() => geo.setEnabled(true)} className="ml-auto">
            Activar
          </Button>
        ) : geo.status === "denied" || geo.status === "nofix" ? (
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <button onClick={() => geo.setEnabled(false)} className="rounded-full px-3 py-2 text-xs font-semibold text-ink-400 hover:text-ink-700">
              Ocultar
            </button>
            <Button size="sm" onClick={geo.retry}>
              Reintentar
            </Button>
          </div>
        ) : null}
      </div>
      {geo.status === "on" ? (
        near.length ? (
          <ul className="divide-y divide-ink-900/5">
            {near.map(({ p, d }) => {
              const cat = CATEGORIES[p.category] ?? CATEGORIES.other;
              const walk = fmtWalk(d);
              return (
                <li key={p.id} className="flex items-center gap-3 px-5 py-3">
                  <IconTile icon={cat.icon} color={cat.color} size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-ink-800">{p.name}</p>
                    <p className="text-xs text-ink-400">
                      <span className="font-semibold text-sky-700">{fmtDistance(d)}</span>
                      {walk ? ` · ${walk}` : ""}
                      {p.must_go ? " · imperdible" : ""}
                    </p>
                  </div>
                  <a
                    href={directionsUrl(p.lat, p.lng, p.address) ?? undefined}
                    target="_blank"
                    rel="noreferrer"
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-sky-50 text-sky-700 transition hover:bg-sky-100"
                    aria-label={`Cómo llegar a ${p.name}`}
                  >
                    <Navigation className="h-4 w-4" />
                  </a>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="flex items-center gap-2 px-5 py-4 text-sm text-ink-400">
            <MapPin className="h-4 w-4" /> No hay lugares pendientes cerca. ¡A explorar!
          </p>
        )
      ) : null}
    </motion.section>
  );
}

/* ------------------------------ Ajustes ------------------------------ */

export function GeoSettings() {
  const { canEdit } = useTrip();
  const geo = useGeo();
  return (
    <div className="flex flex-col gap-2">
      <Switch
        checked={geo.prefs.enabled}
        onChange={geo.setEnabled}
        label="Detectar dónde estoy"
        description="Te avisa al llegar a un lugar guardado o a un plan de hoy, muestra lo que tienes cerca y tu punto en el mapa."
      />
      <Switch
        checked={geo.prefs.auto}
        onChange={geo.setAuto}
        disabled={!canEdit}
        label="Marcar visitados automáticamente"
        description="Si se quedan unos minutos en el lugar, se marca solo (con opción de deshacer)."
      />
      <p className="px-1 text-xs text-ink-400">
        {geo.status === "denied"
          ? "La ubicación está bloqueada: actívala en los ajustes del teléfono o del navegador para este sitio."
          : geo.status === "unavailable"
            ? "La ubicación solo funciona con HTTPS."
            : "Solo en este dispositivo. Tu ubicación no se guarda ni se envía al servidor: solo se registra qué lugares visitaron."}
      </p>
    </div>
  );
}
