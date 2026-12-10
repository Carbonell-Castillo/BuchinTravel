"use client";

import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { AlertTriangle, ArrowRight, BedDouble, CalendarDays, Check, ChevronRight, CircleDashed, DoorOpen, FileText, History, ListTodo, Luggage, MapPin, Pin, Plus, Umbrella, Wallet } from "lucide-react";
import { NextFlightHero } from "../FlightBits";
import { RepackBanner, useRepack } from "../Repack";
import { useEventSheet, type TripEvent } from "../EventSheet";
import { dayCoords, useWeather, weatherInfo } from "@/lib/weather";
import { createElement, useEffect, useMemo } from "react";
import { countryName } from "@/lib/countries";
import { addDays, datePart, fmtDate, fmtDayLong, fmtTime, fmtWeekday, parseUTC, relativeTime, todayISO, tripPhase } from "@/lib/dates";
import { CATEGORIES, NOTE_COLORS } from "@/lib/theme";
import { useCoverStyle } from "@/lib/covers";
import { NearbyCard } from "../Geo";
import { NearbyServiceButtons, useNearbyServices } from "../NearbyServices";
import { activitiesOn, dayEvents, destinationOn, eventInfo, lodgingOn, nextFlight, nextTrain, tripDays } from "@/lib/trip";
import { trainMode } from "@/lib/trains";
import { TrainCard } from "../TrainBits";
import { cn, firstName, money } from "@/lib/format";
import { Avatar, Flag, IconTile, itemVariants, listVariants, TripIcon } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { useNow } from "@/components/ui/hooks";
import { CheckCircle, LodgingCard, TicketButton } from "../cards";
import { useActivityDetail } from "../ActivityDetail";
import { ActivityForm, FlightForm, TrainForm } from "../forms";
import { useEditor } from "../useEditor";
import { useTrip } from "../TripContext";
import type { Activity, ChecklistItem, Flight, Train } from "@/lib/types";
import { LIST_ORDER, LISTS, type ListKey } from "@/lib/checklist";
import { Ring } from "./ChecklistView";
import { PushPrompt } from "@/components/PushPrompt";
import { DayTasks } from "../DayTasks";
import { docAlerts } from "@/lib/traveldocs";

function CountUp({ to, className }: { to: number; className?: string }) {
  const mv = useMotionValue(0);
  const rounded = useTransform(mv, (v) => Math.round(v).toString());
  useEffect(() => {
    const c = animate(mv, to, { duration: 1.1, ease: [0.22, 1, 0.36, 1] });
    return () => c.stop();
  }, [to, mv]);
  return <motion.span className={className}>{rounded}</motion.span>;
}

function ProgressRing({ value, size = 112 }: { value: number; size?: number }) {
  const r = size / 2 - 8;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} className="-rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} stroke="white" strokeOpacity={0.25} strokeWidth={8} fill="none" />
      <motion.circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke="white"
        strokeWidth={8}
        strokeLinecap="round"
        fill="none"
        strokeDasharray={c}
        initial={{ strokeDashoffset: c }}
        animate={{ strokeDashoffset: c * (1 - value) }}
        transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }}
      />
    </svg>
  );
}

/** Clima del destino de hoy (o del primer día si el viaje empieza en menos de 15 días) */
function WeatherChip() {
  const { data } = useTrip();
  const today = todayISO();
  const phase = tripPhase(data.trip.start_date, data.trip.end_date, today);
  const day = phase.phase === "ongoing" ? today : phase.phase === "upcoming" && phase.daysLeft <= 15 ? data.trip.start_date : null;
  const w = useWeather(day ? dayCoords(data, day) : null, day);
  if (!w || !day) return null;
  const info = weatherInfo(w.code);
  const dest = destinationOn(data, day);
  return (
    <motion.div
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex shrink-0 items-center gap-2.5 rounded-2xl bg-white/15 py-2 pl-2.5 pr-3.5 ring-1 ring-white/25 backdrop-blur-md"
      title={info.label}
    >
      <info.icon className="h-8 w-8 shrink-0" strokeWidth={1.7} />
      <div className="leading-tight">
        <p className="font-display text-xl font-bold">{w.now ?? w.max}°</p>
        <p className="text-[11px] font-semibold text-white/80">
          {day === today ? info.label : fmtDate(day, { day: "numeric", month: "short" })} · {w.max}°/{w.min}°
        </p>
        {w.rain != null && w.rain >= 30 ? (
          <p className="flex items-center gap-1 text-[11px] font-semibold text-sky-200">
            <Umbrella className="h-3 w-3" /> {w.rain}% lluvia
          </p>
        ) : dest?.city && day !== today ? (
          <p className="text-[11px] font-semibold text-white/70">{dest.city}</p>
        ) : null}
      </div>
    </motion.div>
  );
}

function Hero() {
  const { data, me, go, canEdit } = useTrip();
  const today = todayISO();
  const phase = tripPhase(data.trip.start_date, data.trip.end_date, today);
  const dest = destinationOn(data, today);
  const countries = new Set(data.destinations.map((d) => d.country_code)).size;
  const cover = useCoverStyle({ ...data.trip, destinations: data.destinations }, "hero");

  return (
    <motion.section
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      className="relative overflow-hidden rounded-[32px] p-6 text-white shadow-lift sm:p-8"
      style={cover.style}
    >
      {cover.photo ? null : (
        <>
          <div className="absolute inset-0 opacity-20 [background-image:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:22px_22px]" />
          <motion.div className="absolute -right-4 -top-4 opacity-20 sm:right-8 sm:top-6 sm:opacity-40" animate={{ y: [0, -10, 0], rotate: [0, 4, 0] }} transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}>
            <TripIcon value={data.trip.emoji} className="h-32 w-32 sm:h-40 sm:w-40" strokeWidth={1.4} />
          </motion.div>
        </>
      )}

      <div className="relative">
        <div className="flex items-start justify-between gap-3">
          <p className="text-sm font-semibold text-white/80">Hola, {firstName(me.name)}</p>
          <WeatherChip />
        </div>

        {phase.phase === "upcoming" ? (
          <div className="mt-6">
            <p className="text-sm font-semibold uppercase tracking-widest text-white/70">{phase.daysLeft === 0 ? "¡Es hoy!" : "Faltan"}</p>
            {phase.daysLeft > 0 ? (
              <p className="font-display text-7xl font-bold leading-none drop-shadow sm:text-8xl">
                <CountUp to={phase.daysLeft} />
                <span className="ml-2 text-3xl sm:text-4xl">{phase.daysLeft === 1 ? "día" : "días"}</span>
              </p>
            ) : null}
            <p className="mt-3 text-lg font-semibold">
              para {data.trip.name} · {fmtDate(data.trip.start_date, { weekday: "long", day: "numeric", month: "long" })}
            </p>
            <p className="text-sm text-white/75">
              {phase.totalDays} días{countries ? ` · ${countries} ${countries === 1 ? "país" : "países"}` : ""}
            </p>
          </div>
        ) : phase.phase === "ongoing" ? (
          <div className="mt-5 flex items-center gap-5">
            <div className="relative shrink-0">
              <ProgressRing value={phase.progress} />
              <div className="absolute inset-0 grid place-items-center text-center">
                <div>
                  <p className="font-display text-4xl font-bold leading-none">
                    <CountUp to={phase.dayNumber} />
                  </p>
                  <p className="text-[11px] font-semibold text-white/80">de {phase.totalDays}</p>
                </div>
              </div>
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold uppercase tracking-widest text-white/70">Día {phase.dayNumber} del viaje</p>
              <p className="font-display text-2xl font-bold leading-tight sm:text-3xl">{fmtDayLong(today)}</p>
              {dest ? (
                <p className="mt-2 inline-flex items-center gap-2 rounded-full bg-white/20 px-3 py-1.5 text-sm font-semibold backdrop-blur">
                  <Flag code={dest.country_code} size={14} /> Hoy en {dest.city || countryName(dest.country_code)}
                </p>
              ) : null}
              <p className="mt-2 text-sm text-white/80">
                {phase.totalDays - phase.dayNumber === 0 ? "Último día, ¡disfrútalo!" : `Quedan ${phase.totalDays - phase.dayNumber} días`}
              </p>
            </div>
          </div>
        ) : phase.phase === "past" ? (
          <div className="mt-6">
            <p className="text-sm font-semibold uppercase tracking-widest text-white/70">Viaje completado</p>
            <p className="font-display text-4xl font-bold sm:text-5xl">¡Qué viaje!</p>
            <p className="mt-2 text-white/80">
              {phase.totalDays} días · {countries} {countries === 1 ? "país" : "países"} · {data.places.filter((p) => p.visited).length} lugares visitados
            </p>
          </div>
        ) : (
          <div className="mt-6">
            <p className="font-display text-3xl font-bold">{data.trip.name}</p>
            <p className="mt-1 text-white/80">Define las fechas para ver la cuenta regresiva y el plan día por día.</p>
            {canEdit ? (
              <Button variant="secondary" className="mt-4" onClick={() => go("ajustes")}>
                Poner fechas
              </Button>
            ) : null}
          </div>
        )}
      </div>
    </motion.section>
  );
}

function DayStrip() {
  const { data, go } = useTrip();
  const days = tripDays(data);
  const today = todayISO();
  useEffect(() => {
    document.getElementById(`strip-${today}`)?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [today]);
  if (!days.length) return null;
  return (
    <section>
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-0">
        {days.map((d, i) => {
          const dest = destinationOn(data, d);
          const past = d < today;
          const isToday = d === today;
          const n = activitiesOn(data, d).length;
          return (
            <motion.button
              id={`strip-${d}`}
              key={d}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(i * 0.025, 0.5) }}
              whileTap={{ scale: 0.95 }}
              onClick={() => go("itinerario", { day: d })}
              className={cn(
                "relative flex w-16 shrink-0 flex-col items-center gap-1 rounded-2xl py-2.5 text-center transition",
                isToday ? "animate-pulse-ring bg-ink-900 text-white" : past ? "bg-white/60 text-ink-300" : "bg-white text-ink-700 shadow-soft"
              )}
              style={dest?.color && !isToday ? { boxShadow: `inset 0 -3px 0 ${dest.color}` } : undefined}
            >
              <span className="text-[10px] font-bold uppercase tracking-wide opacity-70">{fmtWeekday(d)}</span>
              <span className="font-display text-xl font-bold leading-none">{Number(d.slice(8))}</span>
              {past ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : dest ? <Flag code={dest.country_code} size={10} /> : <span className="h-2.5" />}
              {n > 0 && !past ? <span className={cn("absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full", isToday ? "bg-brand-400" : "bg-brand-500")} /> : null}
              <span className="sr-only">Día {i + 1}</span>
            </motion.button>
          );
        })}
      </div>
    </section>
  );
}

function SetupChecklist() {
  const { data, go, canEdit } = useTrip();
  const steps = [
    { done: !!data.trip.start_date, label: "Fechas del viaje", tab: "ajustes" as const },
    { done: data.destinations.length > 0, label: "Países y ciudades", tab: "ruta" as const },
    { done: data.flights.length > 0, label: "Vuelos", tab: "vuelos" as const },
    { done: data.lodgings.length > 0, label: "Hospedaje", tab: "hospedaje" as const },
    { done: data.places.length > 0, label: "Lugares para comer y visitar", tab: "lugares" as const },
    { done: data.documents.length > 0, label: "Boletos y reservaciones", tab: "boletos" as const },
    { done: (data.travel_docs ?? []).some((d) => d.kind === "passport" || d.kind === "insurance"), label: "Pasaportes y seguro de viaje", tab: "documentos" as const },
    { done: data.checklist.length > 0, label: "Checklist antes de salir", tab: "checklist" as const },
    { done: data.members.length > 1, label: "Invitar a tu acompañante", tab: "ajustes" as const },
  ];
  const done = steps.filter((s) => s.done).length;
  if (!canEdit || done === steps.length) return null;
  return (
    <motion.section variants={itemVariants} className="card p-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold">Arma tu viaje</h2>
          <p className="text-sm text-ink-400">
            {done} de {steps.length} listos
          </p>
        </div>
        <div className="h-2 w-28 overflow-hidden rounded-full bg-ink-900/5">
          <motion.div className="h-full rounded-full bg-brand-500" initial={{ width: 0 }} animate={{ width: `${(done / steps.length) * 100}%` }} transition={{ duration: 0.8 }} />
        </div>
      </div>
      <div className="mt-4 grid gap-1.5 sm:grid-cols-2">
        {steps.map((s) => (
          <button
            key={s.label}
            onClick={() => go(s.tab)}
            className={cn("flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition", s.done ? "text-ink-300" : "bg-sand-100 text-ink-700 hover:bg-sand-200")}
          >
            {s.done ? <Check className="h-4.5 w-4.5 text-emerald-500" /> : <CircleDashed className="h-4.5 w-4.5 text-brand-500" />}
            <span className={s.done ? "line-through" : ""}>{s.label}</span>
            {!s.done ? <ArrowRight className="ml-auto h-4 w-4 text-ink-300" /> : null}
          </button>
        ))}
      </div>
    </motion.section>
  );
}

function ListGlyph({ list, className, color }: { list: ListKey; className?: string; color?: string }) {
  const Icon = LISTS[list].icon;
  return <Icon className={className} style={color ? { color } : undefined} />;
}

/** "JPY 34,500" → "¥34.5 mil" para que quepa en las tarjetas */
function compactMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("es-MX", { style: "currency", currency, notation: amount >= 10_000 ? "compact" : "standard", maximumFractionDigits: amount >= 10_000 ? 1 : 0 }).format(amount);
  } catch {
    return money(amount, currency, true);
  }
}

function Card({ title, icon, action, children, className }: { title: string; icon: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <motion.section variants={itemVariants} className={cn("card p-5", className)}>
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-bold text-ink-800">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-sand-100 text-ink-600">{icon}</span>
          {title}
        </h2>
        {action}
      </div>
      {children}
    </motion.section>
  );
}

function TodayPlan({ onAdd, onEdit, onEvent }: { onAdd: (day: string) => void; onEdit: (a: Activity) => void; onEvent: (e: TripEvent) => void }) {
  const { data, go, canEdit, toggle } = useTrip();
  const today = todayISO();
  const days = tripDays(data);
  const phase = tripPhase(data.trip.start_date, data.trip.end_date, today);
  const day = phase.phase === "ongoing" ? today : phase.phase === "upcoming" ? days[0] : days.includes(today) ? today : null;
  if (!day) return null;
  const events = dayEvents(data, day);
  const title = day === today ? "Plan de hoy" : `Primer día · ${fmtDate(day, { weekday: "short", day: "numeric", month: "short" })}`;

  return (
    <Card
      title={title}
      icon={<CalendarDays className="h-4.5 w-4.5" />}
      action={
        <button onClick={() => go("itinerario", { day })} className="text-xs font-semibold text-brand-600 hover:underline">
          Ver día completo
        </button>
      }
    >
      {events.length ? (
        <ol className="relative flex flex-col gap-1">
          {events.map((e, i) => {
            const key = `${e.kind}-${i}`;
            if (e.kind === "activity") {
              const a = e.activity;
              return (
                <li key={key} className="flex items-center gap-3 rounded-2xl p-2 transition hover:bg-sand-100">
                  <IconTile icon={(CATEGORIES[a.category] ?? CATEGORIES.other).icon} color={(CATEGORIES[a.category] ?? CATEGORIES.other).color} size="md" className={a.done ? "opacity-50" : ""} />
                  <button className="min-w-0 flex-1 text-left" onClick={() => onEdit(a)}>
                    <p className="text-xs font-bold text-brand-600">{a.start_time ? fmtTime(a.start_time) : "Sin hora"}</p>
                    <p className={cn("truncate text-[15px] font-semibold", a.done ? "text-ink-300 line-through" : "text-ink-800")}>{a.title}</p>
                  </button>
                  <TicketButton activity={a} onMany={() => onEdit(a)} hideEmpty className="!px-2.5 !py-1" />
                  <CheckCircle checked={a.done} disabled={!canEdit} onToggle={() => toggle("activities", a.id, "done", !a.done)} />
                </li>
              );
            }
            const info = eventInfo(e, true);
            return (
              <li key={key}>
                <button onClick={() => onEvent(e)} className="flex w-full items-center gap-3 rounded-2xl bg-sky-50/70 p-2 text-left transition hover:bg-sky-100/70">
                  <IconTile icon={info.icon} color="#0284c7" size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-sky-700">{e.time ? fmtTime(e.time) : "Sin hora"}</p>
                    <p className="truncate text-[15px] font-semibold text-sky-900">{info.text}</p>
                  </div>
                  <ChevronRight className="mr-1 h-4.5 w-4.5 shrink-0 text-sky-700/50" />
                </button>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="rounded-2xl bg-sand-100 px-4 py-5 text-center text-sm text-ink-400">Nada planeado todavía. ¡Día libre o hora de planear!</p>
      )}
      {canEdit ? (
        <Button variant="soft" size="sm" className="mt-3 w-full" onClick={() => onAdd(day)}>
          <Plus className="h-4 w-4" /> Agregar al día
        </Button>
      ) : null}
    </Card>
  );
}

/** "¿Listos para salir?": progreso del checklist y lo más urgente */
function ChecklistCard({ pending }: { pending: ChecklistItem[] }) {
  const { data, go, canEdit, toggle } = useTrip();
  const phase = tripPhase(data.trip.start_date, data.trip.end_date);
  const before = phase.phase === "upcoming" || phase.phase === "undated" || (phase.phase === "ongoing" && phase.dayNumber === 1);
  const soon = phase.phase === "upcoming" && phase.daysLeft <= 3;

  if (!before) {
    // Durante el viaje solo importan los pendientes
    const todo = pending.filter((c) => c.list === "todo");
    if (!todo.length) return null;
    return (
      <Card title={`Pendientes (${todo.length})`} icon={<ListTodo className="h-4.5 w-4.5" />} action={<button onClick={() => go("checklist", { list: "todo" })} className="text-xs font-semibold text-brand-600 hover:underline">Ver lista</button>}>
        <ul className="flex flex-col gap-1">
          {todo.slice(0, 5).map((c) => (
            <li key={c.id} className="flex items-center gap-2.5 py-1 text-sm text-ink-700">
              <CheckCircle checked={c.done} disabled={!canEdit} onToggle={() => toggle("checklist", c.id, "done", true)} />
              <span className="flex-1 truncate">{c.text}</span>
            </li>
          ))}
        </ul>
      </Card>
    );
  }

  if (!data.checklist.length) {
    if (!canEdit) return null;
    return (
      <motion.button variants={itemVariants} onClick={() => go("checklist")} className="card flex items-center gap-4 p-5 text-left transition hover:shadow-lift">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-[linear-gradient(135deg,#ff7a55,#e3441c)] text-white shadow-soft">
          <DoorOpen className="h-7 w-7" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold text-ink-900">Que nada se quede en casa</span>
          <span className="block text-sm text-ink-400">Arma tu checklist de salida y la maleta con plantillas hechas para tu viaje.</span>
        </span>
        <ArrowRight className="h-5 w-5 text-ink-300" />
      </motion.button>
    );
  }

  const order: ListKey[] = soon ? ["departure", "packing", "todo"] : ["todo", "packing", "departure"];
  const urgent = order.map((l) => pending.filter((c) => c.list === l)).find((l) => l.length) ?? [];
  return (
    <Card
      title="¿Listos para salir?"
      icon={<Luggage className="h-4.5 w-4.5" />}
      action={
        <button onClick={() => go("checklist")} className="text-xs font-semibold text-brand-600 hover:underline">
          Abrir checklist
        </button>
      }
    >
      <div className="grid grid-cols-3 gap-2">
        {LIST_ORDER.map((l) => {
          const items = data.checklist.filter((c) => c.list === l);
          const done = items.filter((c) => c.done).length;
          return (
            <button key={l} onClick={() => go("checklist", { list: l })} className="flex flex-col items-center gap-1.5 rounded-2xl bg-sand-100 p-3 transition hover:bg-sand-200">
              <Ring value={items.length ? done / items.length : 0} size={44} stroke={5} color={LISTS[l].color}>
                <ListGlyph list={l} className="h-4.5 w-4.5" color={LISTS[l].color} />
              </Ring>
              <span className="text-xs font-bold text-ink-700">{LISTS[l].short}</span>
              <span className="text-[11px] font-semibold text-ink-400">{items.length ? `${done}/${items.length}` : "—"}</span>
            </button>
          );
        })}
      </div>
      {urgent.length ? (
        <ul className="mt-3 flex flex-col gap-0.5">
          {urgent.slice(0, 4).map((c) => (
            <li key={c.id} className="flex items-center gap-2.5 py-1 text-sm text-ink-700">
              <CheckCircle checked={c.done} disabled={!canEdit} onToggle={() => toggle("checklist", c.id, "done", true)} />
              <span className="flex-1 truncate">{c.text}</span>
              <ListGlyph list={c.list} className="h-3.5 w-3.5 text-ink-300" />
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 rounded-2xl bg-emerald-50 px-4 py-3 text-center text-sm font-semibold text-emerald-700">¡Todo listo!</p>
      )}
      {soon && pending.some((c) => c.list === "departure") ? (
        <Button className="mt-3 w-full" onClick={() => go("checklist", { modo: "salida" })}>
          <DoorOpen className="h-4.5 w-4.5" /> Modo salida
        </Button>
      ) : null}
    </Card>
  );
}

export function TodayView() {
  const { data, go, canEdit, me } = useTrip();
  const now = useNow(30_000);
  const today = todayISO();
  const flight = nextFlight(data, now);
  // Próximo tren: solo si sale hoy o mañana (o va en camino)
  const train = (() => {
    const t = nextTrain(data, now);
    if (!t) return undefined;
    const d = datePart(t.depart_at)!;
    return d <= addDays(today, 1) ? t : undefined;
  })();
  const trainEd = useEditor<Train>();
  const lodging = lodgingOn(data, today) ?? (tripPhase(data.trip.start_date, data.trip.end_date).phase === "upcoming" ? data.lodgings[0] : undefined);
  const pinned = data.notes.filter((n) => n.pinned);
  const pending = data.checklist.filter((c) => !c.done);
  const actEd = useEditor<Activity>();
  const detail = useActivityDetail();
  const flightEd = useEditor<Flight>();
  const pack = useRepack();
  const events = useEventSheet();
  // Durante el viaje: baños y dónde dejar la maleta, a un toque
  const traveling = tripDays(data).includes(today);
  const nearby = useNearbyServices(today);

  const spent = useMemo(() => {
    const byCur = new Map<string, number>();
    for (const e of data.expenses) byCur.set(e.currency, (byCur.get(e.currency) ?? 0) + e.amount);
    const currency = byCur.has(data.trip.currency) ? data.trip.currency : (Array.from(byCur.keys())[0] ?? data.trip.currency);
    return { total: byCur.get(currency) ?? 0, currency, others: Math.max(0, byCur.size - 1) };
  }, [data.expenses, data.trip.currency]);

  const visited = data.places.filter((p) => p.visited).length;

  return (
    <div className="flex flex-col gap-5">
      <Hero />
      <PushPrompt />
      <DocsAlertCard />
      <RepackBanner onRepack={pack.repack} busy={pack.busy} />
      <NearbyCard />
      {traveling ? <NearbyServiceButtons onOpen={nearby.open} /> : null}
      {nearby.element}
      <DayStrip />
      {tripDays(data).includes(today) || data.checklist.some((c) => c.day === today) ? <DayTasks day={today} overdue /> : null}
      <motion.div variants={listVariants} initial="hidden" animate="show" className="grid gap-5 lg:grid-cols-2">
        <SetupChecklist />

        {flight ? (
          <motion.div variants={itemVariants}>
            <NextFlightHero flight={flight} compact onEdit={canEdit ? () => flightEd.openEdit(flight) : undefined} />
          </motion.div>
        ) : null}

        {train ? (
          <motion.section variants={itemVariants} className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 px-1">
              <h2 className="flex min-w-0 items-center gap-2 text-base font-bold text-ink-800">
                {createElement(trainMode(train).icon, { className: "h-4.5 w-4.5", style: { color: trainMode(train).color } })}
                {datePart(train.depart_at) === today ? `Hoy tomas el ${trainMode(train).label.toLowerCase()}` : `Mañana tomas el ${trainMode(train).label.toLowerCase()}`}
              </h2>
              <button onClick={() => go("trenes", { train: String(train.id) })} className="shrink-0 text-xs font-semibold text-brand-600 hover:underline">
                Ver todos
              </button>
            </div>
            <TrainCard train={train} onEdit={canEdit ? () => trainEd.openEdit(train) : undefined} />
          </motion.section>
        ) : null}

        {lodging ? (
          <motion.section variants={itemVariants} className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 px-1">
              <h2 className="flex min-w-0 items-center gap-2 text-base font-bold text-ink-800">
                <BedDouble className="h-4.5 w-4.5 text-blue-600" /> {lodgingOn(data, today) ? "Esta noche duermes en" : "Tu primer hospedaje"}
              </h2>
              <button onClick={() => go("hospedaje")} className="shrink-0 text-xs font-semibold text-brand-600 hover:underline">
                Ver todos
              </button>
            </div>
            <LodgingCard lodging={lodging} />
          </motion.section>
        ) : null}

        <TodayPlan onAdd={(day) => actEd.openNew({ day })} onEdit={detail.openDetail} onEvent={events.openEvent} />

        {pinned.length ? (
          <Card
            title="Importante"
            icon={<Pin className="h-4.5 w-4.5" />}
            action={
              <button onClick={() => go("notas")} className="text-xs font-semibold text-brand-600 hover:underline">
                Todas las notas
              </button>
            }
          >
            <div className="flex flex-col gap-2">
              {pinned.slice(0, 3).map((n) => (
                <button key={n.id} onClick={() => go("notas", { note: String(n.id) })} className={cn("rounded-2xl p-3.5 text-left ring-1 ring-ink-900/5", NOTE_COLORS[n.color ?? "yellow"])}>
                  {n.title ? <p className="font-bold text-ink-800">{n.title}</p> : null}
                  <p className="line-clamp-3 whitespace-pre-line text-sm text-ink-600">{n.content}</p>
                </button>
              ))}
            </div>
          </Card>
        ) : null}

        <ChecklistCard pending={pending} />

        <motion.section variants={itemVariants} className="grid grid-cols-3 gap-3 lg:col-span-2">
          {[
            { label: "Gastado", value: compactMoney(spent.total, spent.currency), sub: spent.others ? spent.currency + " · +" + spent.others + " más" : spent.currency, tab: "gastos" as const, icon: Wallet, color: "#16a34a" },
            { label: "Visitados", value: visited + "/" + data.places.length, sub: "visitados", tab: "lugares" as const, icon: MapPin, color: "#f95d35" },
            { label: "Documentos", value: String(data.documents.length), sub: "boletos y más", tab: "boletos" as const, icon: FileText, color: "#7c3aed" },
          ].map((st) => (
            <button key={st.label} onClick={() => go(st.tab)} className="card flex flex-col items-start gap-2 p-3.5 text-left transition hover:-translate-y-0.5 hover:shadow-lift sm:p-4">
              <span className="grid h-9 w-9 place-items-center rounded-xl" style={{ background: st.color + "18", color: st.color }}>
                <st.icon className="h-4.5 w-4.5" />
              </span>
              <span className="w-full">
                <span className="block font-display text-lg font-bold leading-tight text-ink-900 sm:text-2xl">{st.value}</span>
                <span className="block truncate text-[11px] font-semibold text-ink-400">
                  {st.label}
                </span>
              </span>
            </button>
          ))}
        </motion.section>

        {data.activity.length ? (
          <Card
            title="Actividad reciente"
            icon={<History className="h-4.5 w-4.5" />}
            className="lg:col-span-2"
            action={
              <button onClick={() => go("actividad")} className="text-xs font-semibold text-brand-600 hover:underline">
                Historial
              </button>
            }
          >
            <ul className="flex flex-col gap-3">
              {data.activity.slice(0, 4).map((l) => (
                <li key={l.id} className="flex items-start gap-3 text-sm">
                  <Avatar name={l.user_name ?? "?"} color={l.user_color} size="xs" className="mt-0.5" />
                  <p className="min-w-0 flex-1 text-ink-600">
                    <span className="font-semibold text-ink-800">{firstName(l.user_name) || "Alguien"}</span>{l.user_id === me.id ? <span className="text-ink-300"> (tú)</span> : null} {l.summary}
                  </p>
                  <span className="shrink-0 text-xs text-ink-300">{relativeTime(parseUTC(l.created_at), now)}</span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </motion.div>

      <ActivityForm key={`a${actEd.key}`} open={actEd.open} onClose={actEd.close} item={actEd.item} />
      {detail.element}
      <FlightForm key={`f${flightEd.key}`} open={flightEd.open} onClose={flightEd.close} item={flightEd.item} />
      {pack.element}
      {events.element}
      <TrainForm key={`tt${trainEd.key}`} open={trainEd.open} onClose={trainEd.close} item={trainEd.item} />
    </div>
  );
}

/** Aviso en Hoy si un documento está vencido o vence antes/durante el viaje */
function DocsAlertCard() {
  const { data, go } = useTrip();
  const urgent = docAlerts(data).filter((a) => a.level !== "info");
  if (!urgent.length) return null;
  const danger = urgent.some((a) => a.level === "danger");
  return (
    <button
      onClick={() => go("documentos")}
      className={cn("flex w-full items-center gap-3 rounded-3xl p-4 text-left ring-1 transition", danger ? "bg-rose-50 ring-rose-200 hover:bg-rose-100/70" : "bg-amber-50 ring-amber-200 hover:bg-amber-100/70")}
    >
      <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-2xl", danger ? "bg-rose-100 text-rose-600" : "bg-amber-100 text-amber-700")}>
        <AlertTriangle className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block font-bold", danger ? "text-rose-900" : "text-amber-900")}>Revisa tus documentos</span>
        <span className={cn("block text-xs", danger ? "text-rose-800/80" : "text-amber-900/80")}>
          {urgent[0].text}
          {urgent.length > 1 ? ` y ${urgent.length - 1} más` : ""}
        </span>
      </span>
      <ChevronRight className={cn("h-5 w-5 shrink-0", danger ? "text-rose-400" : "text-amber-500")} />
    </button>
  );
}
