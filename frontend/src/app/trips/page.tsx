"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { CalendarDays, Luggage, MapPin, Plane, Plus, Sparkles, Ticket } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtRange, tripPhase } from "@/lib/dates";
import { useCoverStyle } from "@/lib/covers";
import { countryName } from "@/lib/countries";
import { firstName } from "@/lib/format";
import type { TripSummary } from "@/lib/types";
import { RequireAuth } from "@/components/RequireAuth";
import { Logo } from "@/components/Logo";
import { UserMenu } from "@/components/UserMenu";
import { Button } from "@/components/ui/Button";
import { AvatarStack, EmptyState, Flag, itemVariants, listVariants, TripIcon } from "@/components/ui/Bits";
import { Skeleton } from "@/components/ui/Spinner";
import { Sheet } from "@/components/ui/Sheet";
import { Input } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import { TripFormSheet } from "@/components/trips/TripForm";

const GO_TABS = new Set(["hoy", "itinerario", "boletos", "asistente", "gastos", "mapa", "vuelos", "trenes", "hospedaje", "checklist"]);

/** "Compartir → BuchinTravel": elige el viaje y qué hacer con lo compartido */
function SharedSheet({ trips, count, onClose }: { trips: TripSummary[]; count: string; onClose: () => void }) {
  const router = useRouter();
  // Primero el viaje en curso, luego los próximos y al final los pasados
  const rank = (t: TripSummary) => ({ ongoing: 0, upcoming: 1, undated: 2, past: 3 })[tripPhase(t.start_date, t.end_date).phase];
  const editable = trips.filter((t) => t.role !== "viewer").sort((a, b) => rank(a) - rank(b) || (a.start_date ?? "9999").localeCompare(b.start_date ?? "9999"));
  const [tripId, setTripId] = useState<number | null>(editable[0]?.id ?? null);
  const files = Number(count) || 0;
  const go = (tab: string) => tripId && router.replace(`/trip/?id=${tripId}&tab=${tab}&shared=1`);
  return (
    <Sheet open onClose={onClose} title="Compartido a BuchinTravel" subtitle={files ? `${files === 1 ? "1 archivo listo" : `${files} archivos listos`}. ¿A qué viaje van?` : "¿A qué viaje lo agregamos?"} size="sm">
      <div className="flex flex-col gap-2 pb-2">
        {editable.length ? (
          editable.map((t) => (
            <button
              key={t.id}
              onClick={() => setTripId(t.id)}
              className={"flex items-center gap-3 rounded-2xl p-3 text-left ring-1 transition " + (tripId === t.id ? "bg-ink-900 text-white ring-ink-900" : "bg-sand-50 ring-ink-100 hover:bg-white")}
            >
              <span className={"grid h-10 w-10 shrink-0 place-items-center rounded-xl " + (tripId === t.id ? "bg-white/15" : "bg-white text-brand-500 shadow-soft")}>
                <TripIcon value={t.emoji} className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{t.name}</span>
                <span className={"block text-xs " + (tripId === t.id ? "text-white/70" : "text-ink-400")}>{fmtRange(t.start_date, t.end_date) || "Sin fechas"}</span>
              </span>
            </button>
          ))
        ) : (
          <p className="rounded-2xl bg-sand-100 p-4 text-sm text-ink-500">Necesitas un viaje donde puedas editar. Crea uno primero.</p>
        )}
        {tripId ? (
          <div className="mt-2 grid gap-2">
            <Button onClick={() => go("asistente")}>
              <Sparkles className="h-4.5 w-4.5" /> Pedírselo al asistente
            </Button>
            {files ? (
              <Button variant="secondary" onClick={() => go("boletos")}>
                <Ticket className="h-4.5 w-4.5" /> Leer boletos con Claude
              </Button>
            ) : null}
            <p className="px-1 text-xs text-ink-400">El asistente agrega vuelos, trenes, hospedajes o entradas al día correcto; también puedes decirle qué hacer.</p>
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}

function PhaseBadge({ trip }: { trip: TripSummary }) {
  const p = tripPhase(trip.start_date, trip.end_date);
  const base = "rounded-full px-3 py-1 text-xs font-bold backdrop-blur-md";
  if (p.phase === "ongoing")
    return (
      <span className={`${base} flex items-center gap-1.5 bg-white text-brand-600`}>
        <span className="h-2 w-2 animate-pulse rounded-full bg-brand-500" /> Día {p.dayNumber} de {p.totalDays}
      </span>
    );
  if (p.phase === "upcoming")
    return <span className={`${base} bg-black/35 text-white ring-1 ring-white/20`}>{p.daysLeft === 0 ? "¡Hoy!" : p.daysLeft === 1 ? "Mañana" : `Faltan ${p.daysLeft} días`}</span>;
  if (p.phase === "past") return <span className={`${base} bg-black/35 text-white ring-1 ring-white/20`}>Completado</span>;
  return <span className={`${base} bg-black/35 text-white ring-1 ring-white/20`}>Sin fechas</span>;
}

function TripCard({ trip, featured }: { trip: TripSummary; featured?: boolean }) {
  const countries = Array.from(new Set(trip.destinations.map((d) => d.country_code)));
  const p = tripPhase(trip.start_date, trip.end_date);
  const cover = useCoverStyle(trip, "card");
  return (
    <motion.div variants={itemVariants} whileHover={{ y: -4 }} transition={{ type: "spring", stiffness: 300, damping: 24 }}>
      <Link href={`/trip/?id=${trip.id}`} className="card group block overflow-hidden">
        <div className={`relative ${featured ? "h-48 sm:h-56" : "h-36"} overflow-hidden`} style={cover.style}>
          {cover.photo ? null : <div className="absolute inset-0 opacity-20 [background-image:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:20px_20px]" />}
          <motion.span
            className={`absolute grid place-items-center bg-black/30 text-white ring-1 ring-white/25 backdrop-blur-md ${featured ? "right-5 top-5 h-12 w-12 rounded-2xl" : "right-4 top-4 h-10 w-10 rounded-xl"}`}
            whileHover={{ rotate: 12, scale: 1.1 }}
          >
            <TripIcon value={trip.emoji} className={featured ? "h-6 w-6" : "h-5 w-5"} />
          </motion.span>
          <div className="absolute left-4 top-4">
            <PhaseBadge trip={trip} />
          </div>
          {p.phase === "ongoing" ? (
            <div className="absolute inset-x-0 bottom-0 h-1.5 bg-black/15">
              <motion.div className="h-full bg-white" initial={{ width: 0 }} animate={{ width: `${p.progress * 100}%` }} transition={{ duration: 1.2, ease: "easeOut" }} />
            </div>
          ) : null}
          <div className="absolute bottom-4 left-4 right-4">
            <h3 className={`truncate font-display font-bold text-white drop-shadow ${featured ? "text-3xl" : "text-xl"}`}>{trip.name}</h3>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-ink-700">
              <CalendarDays className="h-4 w-4 text-ink-300" />
              {fmtRange(trip.start_date, trip.end_date)}
            </p>
            <div className="mt-2 flex items-center gap-1.5">
              {countries.length ? (
                <>
                  {countries.slice(0, 5).map((c) => (
                    <Flag key={c} code={c} size={14} />
                  ))}
                  <span className="ml-1 truncate text-xs text-ink-400">
                    {countries.length === 1 ? countryName(countries[0]) : `${countries.length} países`}
                  </span>
                </>
              ) : (
                <span className="text-xs text-ink-300">Aún sin destinos</span>
              )}
            </div>
          </div>
          <div className="flex flex-col items-end gap-2">
            <AvatarStack people={trip.members} size="xs" />
            <div className="flex gap-2 text-[11px] font-semibold text-ink-300">
              <span className="flex items-center gap-0.5">
                <Plane className="h-3 w-3" />
                {trip.counts.flights}
              </span>
              <span className="flex items-center gap-0.5">
                <MapPin className="h-3 w-3" />
                {trip.counts.places}
              </span>
            </div>
          </div>
        </div>
      </Link>
    </motion.div>
  );
}

function JoinSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const go = (e: React.FormEvent) => {
    e.preventDefault();
    const m = value.trim().match(/code=([a-z0-9]+)/i) ?? value.trim().match(/^([a-z0-9]{8,32})$/i);
    if (m) router.push(`/join/?code=${m[1].toLowerCase()}`);
  };
  return (
    <Sheet open={open} onClose={onClose} title="Unirme a un viaje" subtitle="Pega el enlace o el código que te compartieron." size="sm">
      <form onSubmit={go} className="flex flex-col gap-4">
        <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder="https://…/join/?code=… o el código" autoFocus />
        <Button type="submit" disabled={!value.trim()}>
          Continuar
        </Button>
      </form>
    </Sheet>
  );
}

function TripsInner() {
  const { user } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [trips, setTrips] = useState<TripSummary[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);

  const load = useCallback(() => {
    api<TripSummary[]>("trips.php")
      .then(setTrips)
      .catch((e) => {
        toast.error(e);
        setTrips([]);
      });
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  // Atajos del ícono de la app (?go=hoy|boletos|asistente|gastos&new=1) y Compartir → BuchinTravel (?shared=N)
  const [shared, setShared] = useState<string | null>(null);
  useEffect(() => {
    if (!trips) return;
    const q = new URLSearchParams(window.location.search);
    const go = q.get("go");
    const sh = q.get("shared");
    if (sh === "retry") {
      toast.info("Vuelve a compartir: la app ya quedó lista para recibir archivos");
      window.history.replaceState(null, "", "/trips/");
      return;
    }
    if (sh && sh !== "0") {
      queueMicrotask(() => setShared(sh));
      window.history.replaceState(null, "", "/trips/");
      return;
    }
    if (go && GO_TABS.has(go)) {
      const pick = trips.find((t) => tripPhase(t.start_date, t.end_date).phase === "ongoing") ?? [...trips].filter((t) => ["upcoming", "undated"].includes(tripPhase(t.start_date, t.end_date).phase)).sort((a, b) => (a.start_date ?? "9999").localeCompare(b.start_date ?? "9999"))[0] ?? trips[0];
      if (pick) router.replace(`/trip/?id=${pick.id}&tab=${go}${q.get("new") === "1" ? "&new=1" : ""}`);
      else window.history.replaceState(null, "", "/trips/");
    }
  }, [trips, router, toast]);

  const { featured, upcoming, past } = useMemo(() => {
    const list = trips ?? [];
    const ongoing = list.filter((t) => tripPhase(t.start_date, t.end_date).phase === "ongoing");
    const next = list
      .filter((t) => ["upcoming", "undated"].includes(tripPhase(t.start_date, t.end_date).phase))
      .sort((a, b) => (a.start_date ?? "9999").localeCompare(b.start_date ?? "9999"));
    const done = list.filter((t) => tripPhase(t.start_date, t.end_date).phase === "past");
    const feat = ongoing[0] ?? next[0] ?? null;
    return {
      featured: feat,
      upcoming: [...ongoing, ...next].filter((t) => t !== feat),
      past: done,
    };
  }, [trips]);

  const hour = new Date().getHours();
  const greet = hour < 12 ? "Buenos días" : hour < 19 ? "Buenas tardes" : "Buenas noches";

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-ink-900/5 bg-sand-100/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <UserMenu />
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-16 pt-8 sm:px-6">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-brand-600">
              {greet}, {firstName(user?.name)}
            </p>
            <h1 className="mt-1 text-3xl font-bold sm:text-4xl">Tus viajes</h1>
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
            <Button variant="secondary" onClick={() => setJoining(true)} className="min-w-0 px-3 sm:px-5">
              <Ticket className="h-4 w-4 shrink-0" /> <span className="truncate"><span className="sm:hidden">Invitación</span><span className="hidden sm:inline">Tengo una invitación</span></span>
            </Button>
            <Button onClick={() => setCreating(true)} className="min-w-0 px-3 sm:px-5">
              <Plus className="h-4.5 w-4.5" /> Nuevo viaje
            </Button>
          </div>
        </motion.div>

        {trips === null ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <Skeleton className="h-64 sm:col-span-2 lg:col-span-3" />
            <Skeleton className="h-56" />
            <Skeleton className="h-56" />
          </div>
        ) : trips.length === 0 ? (
          <EmptyState
            icon={Luggage}
            title="Tu primera aventura empieza aquí"
            text="Crea un viaje para registrar vuelos, boletos, hospedaje y el plan de cada día. Después invita a tu acompañante."
            action={
              <Button size="lg" onClick={() => setCreating(true)}>
                <Plus className="h-5 w-5" /> Crear mi viaje
              </Button>
            }
          />
        ) : (
          <div className="flex flex-col gap-10">
            {featured ? (
              <motion.section variants={listVariants} initial="hidden" animate="show">
                <TripCard trip={featured} featured />
              </motion.section>
            ) : null}
            {upcoming.length ? (
              <section>
                <h2 className="mb-4 text-lg font-bold text-ink-700">Próximos</h2>
                <motion.div variants={listVariants} initial="hidden" animate="show" className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {upcoming.map((t) => (
                    <TripCard key={t.id} trip={t} />
                  ))}
                </motion.div>
              </section>
            ) : null}
            {past.length ? (
              <section>
                <h2 className="mb-4 text-lg font-bold text-ink-700">Recuerdos</h2>
                <motion.div variants={listVariants} initial="hidden" animate="show" className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {past.map((t) => (
                    <TripCard key={t.id} trip={t} />
                  ))}
                </motion.div>
              </section>
            ) : null}
          </div>
        )}
      </main>

      <TripFormSheet open={creating} onClose={() => setCreating(false)} onSaved={(t) => router.push(`/trip/?id=${t.id}&tab=ruta&welcome=1`)} />
      <JoinSheet open={joining} onClose={() => setJoining(false)} />
      {shared && trips ? <SharedSheet trips={trips} count={shared} onClose={() => setShared(null)} /> : null}
    </div>
  );
}

export default function TripsPage() {
  return (
    <RequireAuth>
      <TripsInner />
    </RequireAuth>
  );
}
