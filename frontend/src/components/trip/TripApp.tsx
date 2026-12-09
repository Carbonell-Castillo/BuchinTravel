"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, BedDouble, CalendarDays, Globe2, History, IdCard, ListChecks, type LucideIcon, Luggage, Map as MapIcon, MapPin, MoreHorizontal, Plane, Settings, Sparkles, StickyNote, Sun, Ticket, Wallet, TrainFront } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useCoverStyle } from "@/lib/covers";
import { GeoProvider, NearbyPrompt } from "./Geo";
import { fmtRange, tripPhase } from "@/lib/dates";
import { cn } from "@/lib/format";
import type { ResourceType, TripBundle } from "@/lib/types";
import { RequireAuth } from "@/components/RequireAuth";
import { UserMenu } from "@/components/UserMenu";
import { AvatarStack, TripIcon } from "@/components/ui/Bits";
import { FullScreenLoader } from "@/components/ui/Spinner";
import { Sheet } from "@/components/ui/Sheet";
import { useConfirm } from "@/components/ui/Confirm";
import { useToast } from "@/components/ui/Toast";
import { buttonClass } from "@/components/ui/Button";
import { TripContext, type TabKey, type TripCtx } from "./TripContext";
import { TodayView } from "./views/TodayView";
import { ItineraryView } from "./views/ItineraryView";
import { RouteView } from "./views/RouteView";
import { FlightsView } from "./views/FlightsView";
import { TrainsView } from "./views/TrainsView";
import { LodgingView } from "./views/LodgingView";
import { PlacesView } from "./views/PlacesView";
import { MapView } from "./views/MapView";
import { AssistantView } from "./views/AssistantView";
import { DocumentsView } from "./views/DocumentsView";
import { NotesView } from "./views/NotesView";
import { ChecklistView } from "./views/ChecklistView";
import { CalendarHints } from "@/components/ui/DatePicker";
import { destinationOn } from "@/lib/trip";
import { geocode } from "@/lib/maps";
import { ExpensesView } from "./views/ExpensesView";
import { ActivityView } from "./views/ActivityView";
import { SettingsView } from "./views/SettingsView";
import { TravelDocsView } from "./views/TravelDocsView";

const TABS: { key: TabKey; label: string; icon: LucideIcon; group: number }[] = [
  { key: "hoy", label: "Hoy", icon: Sun, group: 0 },
  { key: "itinerario", label: "Itinerario", icon: CalendarDays, group: 0 },
  { key: "checklist", label: "Checklist", icon: ListChecks, group: 0 },
  { key: "mapa", label: "Mapa", icon: MapIcon, group: 0 },
  { key: "asistente", label: "Asistente IA", icon: Sparkles, group: 0 },
  { key: "ruta", label: "Países y ruta", icon: Globe2, group: 1 },
  { key: "vuelos", label: "Vuelos", icon: Plane, group: 1 },
  { key: "trenes", label: "Trenes y traslados", icon: TrainFront, group: 1 },
  { key: "hospedaje", label: "Hospedaje", icon: BedDouble, group: 1 },
  { key: "lugares", label: "Lugares y comida", icon: MapPin, group: 1 },
  { key: "boletos", label: "Boletos y docs", icon: Ticket, group: 1 },
  { key: "documentos", label: "Documentos", icon: IdCard, group: 1 },
  { key: "notas", label: "Notas", icon: StickyNote, group: 2 },
  { key: "gastos", label: "Gastos", icon: Wallet, group: 2 },
  { key: "actividad", label: "Historial", icon: History, group: 2 },
  { key: "ajustes", label: "Ajustes y personas", icon: Settings, group: 2 },
];


const VIEWS: Record<TabKey, React.ComponentType> = {
  hoy: TodayView,
  itinerario: ItineraryView,
  checklist: ChecklistView,
  ruta: RouteView,
  vuelos: FlightsView,
  trenes: TrainsView,
  hospedaje: LodgingView,
  lugares: PlacesView,
  mapa: MapView,
  asistente: AssistantView,
  boletos: DocumentsView,
  documentos: TravelDocsView,
  notas: NotesView,
  gastos: ExpensesView,
  actividad: ActivityView,
  ajustes: SettingsView,
};

const COUNT_KEYS: Partial<Record<TabKey, keyof TripBundle>> = {
  vuelos: "flights",
  trenes: "trains",
  hospedaje: "lodgings",
  lugares: "places",
  boletos: "documents",
  documentos: "travel_docs",
  ruta: "destinations",
};

function TripInner() {
  const params = useSearchParams();
  const tripId = Number(params.get("id"));
  const tab = (TABS.some((t) => t.key === params.get("tab")) ? params.get("tab") : "hoy") as TabKey;
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [data, setData] = useState<TripBundle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const loaded = useRef(false);
  const lastSeen = useRef(0);

  const refresh = useCallback(async () => {
    if (!tripId) return;
    try {
      const b = await api<TripBundle>(`trips.php?id=${tripId}`);
      loaded.current = true;
      // trains puede faltar si el servidor aún no tiene la versión con trenes
      setData({ ...b, trains: b.trains ?? [], passes: b.passes ?? [], travel_docs: b.travel_docs ?? [] });
    } catch (e) {
      const a = e as ApiError;
      // Sin acceso: pantalla de error. Fallo de red con datos ya cargados: se conservan.
      if (a.status === 404 || a.status === 403 || !loaded.current) setError(a.message);
    }
  }, [tripId]);

  // Actividades con dirección pero sin punto en el mapa (p. ej. creadas por el asistente):
  // se ubican una vez en segundo plano para que aparezcan en el mapa y en la ruta del día.
  const geoRunning = useRef(false);
  useEffect(() => {
    if (!data || data.role === "viewer" || geoRunning.current) return;
    const triedKey = "bt_geo_tried";
    let tried: Record<string, number> = {};
    try {
      tried = JSON.parse(localStorage.getItem(triedKey) ?? "{}");
    } catch {
      /* nada */
    }
    const week = 7 * 24 * 3600_000;
    const missing = data.activities.filter((a) => a.lat == null && !a.place_id && a.address?.trim() && !(Date.now() - (tried[a.id] ?? 0) < week)).slice(0, 6);
    if (!missing.length) return;
    geoRunning.current = true;
    (async () => {
      let changed = false;
      for (const a of missing) {
        const dest = destinationOn(data, a.day);
        const city = dest?.city ?? "";
        const at = await geocode([a.address, city ? `${a.title}, ${city}` : null, city ? `${a.address}, ${city}` : null], dest?.country_code);
        if (at) {
          try {
            await api(`resource.php?type=activities&id=${a.id}`, { method: "PUT", body: { lat: at.lat, lng: at.lng } });
            changed = true;
          } catch {
            tried[a.id] = Date.now(); // sin permiso o sin red: no reintentar en cada sincronización
          }
        } else {
          tried[a.id] = Date.now();
          try {
            localStorage.setItem(triedKey, JSON.stringify(tried));
          } catch {
            /* nada */
          }
        }
      }
      try {
        localStorage.setItem(triedKey, JSON.stringify(tried));
      } catch {
        /* nada */
      }
      if (changed) await refresh();
      geoRunning.current = false;
    })();
  }, [data, refresh]);

  // Aviso cuando tu acompañante hizo cambios (llegan con la sincronización)
  useEffect(() => {
    const top = data?.activity[0];
    if (!top) return;
    if (lastSeen.current && top.id > lastSeen.current && top.user_id !== user?.id) {
      toast.info(`${top.user_name?.split(" ")[0] ?? "Alguien"} ${top.summary}`);
    }
    lastSeen.current = Math.max(lastSeen.current, top.id);
  }, [data, user?.id, toast]);

  useEffect(() => {
    if (!tripId) {
      queueMicrotask(() => setError("Viaje no encontrado"));
      return;
    }
    // Carga inicial (asíncrona: el estado se actualiza cuando responde la API)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
    // Sincroniza los cambios de tu acompañante: al volver a la pestaña y cada 45 s
    const onFocus = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("focus", onFocus);
    const id = window.setInterval(() => document.visibilityState === "visible" && refresh(), 45_000);
    return () => {
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("focus", onFocus);
      window.clearInterval(id);
    };
  }, [tripId, refresh]);

  const go = useCallback(
    (t: TabKey, extra?: Record<string, string>) => {
      const q = new URLSearchParams({ id: String(tripId), tab: t, ...(extra ?? {}) });
      window.history.pushState(null, "", `/trip/?${q}`);
      window.scrollTo({ top: 0 });
      setMoreOpen(false);
    },
    [tripId]
  );

  const ctx = useMemo<TripCtx | null>(() => {
    if (!data || !user) return null;
    const canEdit = data.role !== "viewer";
    return {
      data,
      me: user,
      canEdit,
      isOwner: data.role === "owner",
      refresh,
      go,
      param: (k) => params.get(k),
      save: async <T,>(type: ResourceType, values: Record<string, unknown>, id?: number) => {
        const row = id
          ? await api<T>(`resource.php?type=${type}&id=${id}`, { method: "PUT", body: values })
          : await api<T>(`resource.php?type=${type}`, { method: "POST", body: { ...values, trip_id: data.trip.id } });
        await refresh();
        return row;
      },
      remove: async (type, id, what) => {
        const ok = await confirm({ title: `¿Eliminar ${what}?`, message: "Esta acción no se puede deshacer.", confirmText: "Eliminar", danger: true });
        if (!ok) return false;
        try {
          await api(`resource.php?type=${type}&id=${id}`, { method: "DELETE" });
          toast.success("Eliminado");
          await refresh();
          return true;
        } catch (e) {
          toast.error(e);
          return false;
        }
      },
      toggle: async (type, id, field, value) => {
        // Optimista: se ve el cambio al instante
        setData((d) => (d ? { ...d, [type]: (d[type] as unknown as { id: number }[]).map((r) => (r.id === id ? { ...r, [field]: value } : r)) } : d));
        try {
          await api(`resource.php?type=${type}&id=${id}`, { method: "PUT", body: { [field]: value } });
        } catch (e) {
          toast.error(e);
        }
        refresh();
      },
    };
  }, [data, user, refresh, go, params, confirm, toast]);
  const cover = useCoverStyle(data ? { ...data.trip, destinations: data.destinations } : null, "card");

  if (error)
    return (
      <div className="grid min-h-dvh place-items-center px-6 text-center">
        <div>
          <div className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-brand-50 text-brand-500">
            <Luggage className="h-9 w-9" strokeWidth={1.8} />
          </div>
          <h1 className="mt-4 text-2xl font-bold">No pudimos abrir este viaje</h1>
          <p className="mt-2 text-ink-400">{error}</p>
          <Link href="/trips/" className={buttonClass("primary", "md", "mt-6")}>
            Volver a mis viajes
          </Link>
        </div>
      </div>
    );
  if (!data || !user) return <FullScreenLoader />;

  const View = VIEWS[tab];
  const phase = tripPhase(data.trip.start_date, data.trip.end_date);
  // Antes del viaje la barra inferior muestra el checklist; durante, el mapa
  const MOBILE_TABS: TabKey[] = phase.phase === "ongoing" ? ["hoy", "itinerario", "mapa", "boletos"] : ["hoy", "itinerario", "checklist", "boletos"];
  const hints = { tripStart: data.trip.start_date, tripEnd: data.trip.end_date, colorOf: (iso: string) => destinationOn(data, iso)?.color ?? undefined };
  const count = (k: TabKey) => {
    if (k === "checklist") return data.checklist.filter((c) => !c.done).length || null;
    const key = COUNT_KEYS[k];
    return key ? (data[key] as unknown[]).length : null;
  };
  const isMap = tab === "mapa";

  return (
    <TripContext.Provider value={ctx!}>
      <GeoProvider>
      <CalendarHints.Provider value={hints}>
      <div className="min-h-dvh">
        {/* ---------------- Barra lateral (escritorio) ---------------- */}
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-68 flex-col border-r border-ink-900/5 bg-white/70 backdrop-blur-xl lg:flex">
          <div className="p-4">
            <Link href="/trips/" className="mb-4 flex items-center gap-1.5 px-2 text-xs font-semibold text-ink-400 hover:text-ink-700">
              <ArrowLeft className="h-3.5 w-3.5" /> Mis viajes
            </Link>
            <div className="relative overflow-hidden rounded-2xl p-4 text-white shadow-soft" style={cover.style}>
              {cover.photo ? null : <div className="absolute inset-0 opacity-20 [background-image:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:16px_16px]" />}
              <span className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-xl bg-white/20 ring-1 ring-white/25 backdrop-blur-md">
                <TripIcon value={data.trip.emoji} className="h-4.5 w-4.5" />
              </span>
              <p className="relative mt-6 truncate font-display text-lg font-bold leading-tight drop-shadow">{data.trip.name}</p>
              <p className="relative text-xs font-medium text-white/80">{fmtRange(data.trip.start_date, data.trip.end_date)}</p>
              {phase.phase === "ongoing" ? (
                <div className="relative mt-3 h-1.5 overflow-hidden rounded-full bg-black/20">
                  <motion.div className="h-full rounded-full bg-white" initial={{ width: 0 }} animate={{ width: `${phase.progress * 100}%` }} transition={{ duration: 1 }} />
                </div>
              ) : null}
            </div>
          </div>
          <nav className="no-scrollbar flex-1 overflow-y-auto px-3 pb-4">
            {[0, 1, 2].map((g) => (
              <div key={g} className={cn("flex flex-col gap-0.5", g ? "mt-3 border-t border-ink-900/5 pt-3" : "")}>
                {TABS.filter((t) => t.group === g).map((t) => {
                  const active = t.key === tab;
                  const c = count(t.key);
                  return (
                    <button
                      key={t.key}
                      onClick={() => go(t.key)}
                      className={cn("relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors", active ? "text-ink-900" : "text-ink-500 hover:bg-ink-900/[0.03] hover:text-ink-800")}
                    >
                      {active ? <motion.span layoutId="side-active" className="absolute inset-0 rounded-xl bg-brand-50 ring-1 ring-brand-100" transition={{ type: "spring", stiffness: 500, damping: 38 }} /> : null}
                      <t.icon className={cn("relative h-4.5 w-4.5", active ? "text-brand-600" : "")} />
                      <span className="relative flex-1">{t.label}</span>
                      {c ? <span className="relative rounded-full bg-ink-900/5 px-2 py-0.5 text-[11px] font-bold text-ink-400">{c}</span> : null}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
          <div className="flex items-center justify-between border-t border-ink-900/5 p-4">
            <button onClick={() => go("ajustes")} className="flex items-center gap-2 text-xs font-semibold text-ink-500 hover:text-ink-800">
              <AvatarStack people={data.members} size="xs" />
              {data.members.length < data.max_members ? "Invitar" : `${data.members.length} viajeros`}
            </button>
            <UserMenu />
          </div>
        </aside>

        {/* ---------------- Encabezado (móvil) ---------------- */}
        <header className="sticky top-0 z-30 border-b border-ink-900/5 bg-sand-100/85 backdrop-blur-xl lg:hidden">
          <div className="flex h-14 items-center gap-3 px-4">
            <Link href="/trips/" className="-ml-2 grid h-9 w-9 place-items-center rounded-full text-ink-600 hover:bg-ink-900/5" aria-label="Mis viajes">
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 font-display text-[15px] font-bold leading-tight">
                <TripIcon value={data.trip.emoji} className="h-4 w-4 shrink-0 text-brand-500" />
                <span className="truncate">{data.trip.name}</span>
              </p>
              <p className="truncate text-[11px] font-medium text-ink-400">
                {phase.phase === "ongoing" ? `Día ${phase.dayNumber} de ${phase.totalDays}` : fmtRange(data.trip.start_date, data.trip.end_date)}
              </p>
            </div>
            <button onClick={() => go("ajustes")} aria-label="Personas del viaje">
              <AvatarStack people={data.members} size="xs" />
            </button>
          </div>
          {phase.phase === "ongoing" ? (
            <div className="h-0.5 bg-ink-900/5">
              <div className="h-full bg-brand-500" style={{ width: `${phase.progress * 100}%` }} />
            </div>
          ) : null}
        </header>

        {/* ---------------- Contenido ---------------- */}
        <main className={cn("lg:pl-68", isMap ? "" : "pb-40 sm:pb-28 lg:pb-12")}>
          <div className={cn(isMap ? "" : "mx-auto max-w-5xl px-4 pt-5 sm:px-6 lg:pt-8")}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={tab}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: "easeOut" }}
              >
                <View />
              </motion.div>
            </AnimatePresence>
          </div>
        </main>

        {/* ---------------- Barra inferior (móvil) ---------------- */}
        <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-ink-900/5 bg-white/90 px-2 pt-1.5 backdrop-blur-xl lg:hidden">
          <div className="mx-auto flex max-w-md items-stretch justify-between">
            {MOBILE_TABS.map((k) => {
              const t = TABS.find((x) => x.key === k)!;
              const active = tab === k;
              return (
                <button key={k} onClick={() => go(k)} className="relative flex flex-1 flex-col items-center gap-0.5 py-1.5">
                  {active ? <motion.span layoutId="bottom-active" className="absolute top-0 h-1 w-8 rounded-full bg-brand-500" transition={{ type: "spring", stiffness: 500, damping: 36 }} /> : null}
                  <t.icon className={cn("h-5.5 w-5.5 transition", active ? "text-brand-600" : "text-ink-400")} />
                  <span className={cn("text-[11px] font-semibold", active ? "text-ink-900" : "text-ink-400")}>{t.label.split(" ")[0]}</span>
                </button>
              );
            })}
            <button onClick={() => setMoreOpen(true)} className="relative flex flex-1 flex-col items-center gap-0.5 py-1.5">
              {!MOBILE_TABS.includes(tab) ? <motion.span layoutId="bottom-active" className="absolute top-0 h-1 w-8 rounded-full bg-brand-500" /> : null}
              <MoreHorizontal className={cn("h-5.5 w-5.5", !MOBILE_TABS.includes(tab) ? "text-brand-600" : "text-ink-400")} />
              <span className={cn("text-[11px] font-semibold", !MOBILE_TABS.includes(tab) ? "text-ink-900" : "text-ink-400")}>
                {!MOBILE_TABS.includes(tab) ? TABS.find((t) => t.key === tab)!.label.split(" ")[0] : "Más"}
              </span>
            </button>
          </div>
        </nav>

        <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title="Todo tu viaje">
          <div className="grid grid-cols-3 gap-2 pb-2">
            {TABS.filter((t) => !MOBILE_TABS.includes(t.key)).map((t, i) => (
              <motion.button
                key={t.key}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.03 }}
                onClick={() => go(t.key)}
                className={cn(
                  "flex flex-col items-center gap-2 rounded-2xl p-4 text-center text-xs font-semibold transition",
                  tab === t.key ? "bg-brand-50 text-brand-700 ring-1 ring-brand-100" : "bg-sand-100 text-ink-600 active:bg-sand-200"
                )}
              >
                <t.icon className="h-6 w-6" />
                {t.label}
                {count(t.key) ? <span className="-mt-1 text-[10px] text-ink-300">{count(t.key)}</span> : null}
              </motion.button>
            ))}
          </div>
        </Sheet>
      </div>
        <NearbyPrompt />
      </CalendarHints.Provider>
      </GeoProvider>
    </TripContext.Provider>
  );
}

export function TripApp() {
  return (
    <RequireAuth>
      <TripInner />
    </RequireAuth>
  );
}
