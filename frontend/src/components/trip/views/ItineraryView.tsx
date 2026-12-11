"use client";

import { AnimatePresence, motion } from "motion/react";
import { BedDouble, CalendarDays, Check, ChevronRight, CloudSun, Lightbulb, LogIn, LogOut, Moon, Plane, PlaneLanding, Plus, Ticket, Umbrella } from "lucide-react";
import { dayCoords, useWeather, weatherInfo } from "@/lib/weather";
import { useEffect, useState } from "react";
import { countryName } from "@/lib/countries";
import { diffDays, fmtDate, fmtDayLong, fmtTime, fmtWeekday, todayISO } from "@/lib/dates";
import { CATEGORIES } from "@/lib/theme";
import { activityCoords, dayEvents, destinationOn, docsFor, eventInfo, lodgingOn, shortStation, tripDays, type DayEvent } from "@/lib/trip";
import { trainMode } from "@/lib/trains";
import { cn } from "@/lib/format";
import type { Activity } from "@/lib/types";
import { Badge, EmptyState, Flag, Segmented, SectionHeader } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { TripMap, type MapMarker } from "@/components/map";
import { useGeo } from "../Geo";
import { useEventSheet, type TripEvent } from "../EventSheet";
import { AirlineLogo } from "../FlightBits";
import { ActivityCard } from "../cards";
import { useActivityDetail } from "../ActivityDetail";
import { QuickAdd } from "../QuickAdd";
import { ActivityForm } from "../forms";
import { useEditor } from "../useEditor";
import { useTrip } from "../TripContext";
import { DayTasks } from "../DayTasks";
import { DayChat } from "../DayChat";
import { useStationCoords } from "../useStationCoords";
import { stationMarkers, trainsOn } from "@/lib/stations";
import { NearbyServiceButtons, useNearbyServices } from "../NearbyServices";

function DayStatus({ day }: { day: string }) {
  const today = todayISO();
  if (day === today) return <Badge className="bg-brand-500 text-white">Hoy</Badge>;
  if (day < today)
    return (
      <Badge className="bg-emerald-50 text-emerald-700">
        <Check className="h-3 w-3" /> Vivido
      </Badge>
    );
  const n = diffDays(today, day);
  return <Badge>{n === 1 ? "Mañana" : `En ${n} días`}</Badge>;
}

/** Hora de la línea de tiempo: "1:00" grande y "p.m." abajo */
/** Pronóstico del día (Open-Meteo, hasta 16 días adelante) */
function DayWeather({ day }: { day: string }) {
  const { data } = useTrip();
  const w = useWeather(dayCoords(data, day), day);
  if (!w) return null;
  const info = weatherInfo(w.code);
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-1 text-xs font-bold text-sky-800" title={info.label}>
      <info.icon className="h-4 w-4" /> {w.max}° / {w.min}°
      {w.rain != null && w.rain >= 30 ? (
        <span className="inline-flex items-center gap-0.5 text-sky-600">
          <Umbrella className="h-3 w-3" /> {w.rain}%
        </span>
      ) : null}
    </span>
  );
}

function TimeLabel({ time }: { time: string | null }) {
  const label = time ? fmtTime(time) : "";
  const [hm, ...rest] = label.split(/\s+/);
  return (
    <div className="pt-2.5 text-right">
      {label ? (
        <>
          <p className="font-display text-[15px] font-bold leading-none text-ink-800 sm:text-base">{hm}</p>
          <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-400">{rest.join(" ")}</p>
        </>
      ) : (
        <p className="text-[11px] font-semibold text-ink-300">Sin hora</p>
      )}
    </div>
  );
}

function EventLabel({ e }: { e: Exclude<DayEvent, { kind: "activity" }> }) {
  const info = eventInfo(e);
  return (
    <>
      <info.icon className="h-4 w-4 shrink-0" />
      <span className="truncate">{info.text}</span>
    </>
  );
}

function CatIcon({ category, className }: { category: Activity["category"]; className?: string }) {
  const cat = CATEGORIES[category] ?? CATEGORIES.other;
  return <cat.icon className={className} style={{ color: cat.color }} />;
}

/** Vuelo, llegada o check-in en la línea de tiempo: se toca para ver el boleto y cómo llegar */
function EventRow({ e, onOpen }: { e: TripEvent; onOpen: () => void }) {
  const { data } = useTrip();
  const flight = "flight" in e ? e.flight : null;
  const lodging = "lodging" in e ? e.lodging : null;
  const train = "train" in e ? e.train : null;
  const tm = train ? trainMode(train) : null;
  const docs = flight ? docsFor(data, "flights", flight.id).length : train ? docsFor(data, "trains", train.id).length : 0;
  const tone = flight
    ? "bg-sky-50 text-sky-900 ring-sky-100 hover:bg-sky-100/70"
    : train
      ? "text-ink-900 hover:brightness-[0.98]"
    : e.kind === "stay"
      ? "bg-indigo-50 text-indigo-900 ring-indigo-100 hover:bg-indigo-100/70"
      : e.kind === "check-out" ? "bg-amber-50 text-amber-900 ring-amber-100 hover:bg-amber-100/70" : "bg-blue-50 text-blue-900 ring-blue-100 hover:bg-blue-100/70";
  const Icon = e.kind === "train-dep" ? tm!.icon : e.kind === "train-arr" ? tm!.arrive : e.kind === "flight-dep" ? Plane : e.kind === "flight-arr" ? PlaneLanding : e.kind === "check-in" ? LogIn : e.kind === "stay" ? Moon : LogOut;
  const title =
    e.kind === "train-dep"
      ? `${shortStation(train!.from_station)} → ${shortStation(train!.to_station)}`
      : e.kind === "train-arr"
        ? `Llegas a ${train!.to_station}`
        : e.kind === "flight-dep"
      ? `Vuelo ${flight!.from_code} → ${flight!.to_code}`
      : e.kind === "flight-arr"
        ? `Llegas a ${flight!.to_city || flight!.to_code}`
        : e.kind === "stay"
          ? `Esta noche · ${lodging!.name}`
          : `${e.kind === "check-in" ? "Check-in" : "Check-out"} · ${lodging!.name}`;
  const sub =
    e.kind === "train-dep"
      ? [train!.number || tm!.label, train!.platform ? `Andén ${train!.platform}` : null, train!.car ? `Coche ${train!.car}` : null, train!.seats ? `Asiento ${train!.seats}` : null].filter(Boolean).join(" · ")
      : e.kind === "train-arr"
        ? "Cómo llegar de la estación al hospedaje"
        : e.kind === "flight-dep"
      ? [flight!.flight_number, flight!.terminal ? `Terminal ${flight!.terminal}` : null, flight!.gate ? `Puerta ${flight!.gate}` : null].filter(Boolean).join(" · ") || flight!.airline
      : e.kind === "flight-arr"
        ? "Cómo llegar del aeropuerto al hospedaje"
        : e.kind === "check-in"
          ? `Cómo llegar${lodging!.address ? ` · ${lodging!.address}` : ""}`
          : e.kind === "stay"
            ? "Cómo volver al hospedaje"
            : "Revisa que nada se quede · tu siguiente parada";
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.98 }}
      onClick={onOpen}
      className={cn("flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left ring-1 transition", tone)}
      style={tm ? { background: `color-mix(in srgb, ${tm.color} 9%, white)`, ["--tw-ring-color" as string]: `color-mix(in srgb, ${tm.color} 22%, white)` } : undefined}
    >
      {flight ? (
        <span className="relative">
          <AirlineLogo flight={flight} className="h-10 w-10" />
          <span className="absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full bg-sky-500 text-white ring-2 ring-white">
            <Icon className="h-3 w-3" />
          </span>
        </span>
      ) : (
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white shadow-soft" style={tm ? { color: tm.color } : undefined}>
          <Icon className="h-5 w-5" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 block text-[15px] font-bold leading-snug [overflow-wrap:anywhere]">{title}</span>
        {sub ? <span className="line-clamp-2 block text-xs font-medium opacity-70 sm:line-clamp-1">{sub}</span> : null}
      </span>
      {(flight || train) && docs ? (
        <span className="hidden shrink-0 items-center gap-1 rounded-full bg-white px-2 py-1 text-[11px] font-bold text-sky-700 shadow-soft sm:inline-flex" style={tm ? { color: tm.color } : undefined}>
          <Ticket className="h-3.5 w-3.5" /> Boleto
        </span>
      ) : null}
      <ChevronRight className="h-4.5 w-4.5 shrink-0 opacity-50" />
    </motion.button>
  );
}

function DayDetail({ day, index, onAdd, onEdit, onEvent }: { day: string; index: number; onAdd: (d: Partial<Activity>) => void; onEdit: (a: Activity) => void; onEvent: (e: TripEvent) => void }) {
  const { data, canEdit, save } = useTrip();
  const geoPos = useGeo().pos;
  const toast = useToast();
  const dest = destinationOn(data, day);
  const lodging = lodgingOn(data, day);
  const events = dayEvents(data, day);
  const station = useStationCoords();
  const acts = events.filter((e): e is Extract<DayEvent, { kind: "activity" }> => e.kind === "activity").map((e) => e.activity);
  const doneCount = acts.filter((a) => a.done).length;
  // "Esta noche · Cómo volver al hospedaje" al final del día. También el día del check-in:
  // es común dejar las maletas, salir y regresar en la noche.
  const stay: TripEvent | null = lodging ? { kind: "stay", time: null, lodging, day } : null;

  // Numeración de pines: solo actividades con ubicación
  const numbered = new Map<number, number>();
  let pin = 0;
  for (const a of acts) if (activityCoords(data, a)) numbered.set(a.id, ++pin);

  const markers: MapMarker[] = acts.flatMap((a) => {
    const c = activityCoords(data, a);
    if (!c) return [];
    const cat = CATEGORIES[a.category] ?? CATEGORIES.other;
    return [{ id: `a${a.id}`, lat: c.lat, lng: c.lng, icon: cat.icon, color: cat.color, title: a.title, subtitle: a.start_time ? fmtTime(a.start_time) : undefined, kindLabel: cat.label, num: numbered.get(a.id) }];
  });
  if (lodging?.lat != null && lodging.lng != null) {
    markers.push({ id: `l${lodging.id}`, lat: lodging.lat, lng: lodging.lng, icon: BedDouble, color: "#1e40af", title: lodging.name, kindLabel: "Hospedaje" });
  }
  // Estaciones de los trenes del día: de dónde sales y a dónde llegas, con tus boletos y cómo llegar
  for (const t of trainsOn(data, day)) markers.push(...stationMarkers(data, t, station, day));
  const route = acts.map((a) => activityCoords(data, a)).filter(Boolean).map((c) => [c!.lat, c!.lng] as [number, number]);

  // Ideas: lugares guardados en este destino que aún no están en el itinerario
  const ideas = data.places.filter((p) => p.category !== "restroom" && p.category !== "luggage" && !p.visited && !data.activities.some((a) => a.place_id === p.id) && (!dest || !p.destination_id || p.destination_id === dest.id)).slice(0, 6);

  const quickAdd = async (placeId: number) => {
    const p = data.places.find((x) => x.id === placeId)!;
    try {
      await save("activities", { day, title: p.name, category: p.category, place_id: p.id });
      toast.success(`${p.name} agregado al día ${index + 1}`);
    } catch (e) {
      toast.error(e);
    }
  };

  return (
    <div className="grid gap-5 md:grid-cols-[1fr_minmax(0,290px)] lg:grid-cols-[1fr_minmax(0,380px)]">
      <div className="flex min-w-0 flex-col gap-3">
        <div className="card flex flex-wrap items-center justify-between gap-3 p-5" style={dest?.color ? { boxShadow: `inset 4px 0 0 ${dest.color}` } : undefined}>
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-widest text-ink-300">Día {index + 1}</p>
            <h2 className="text-xl font-bold sm:text-2xl">{fmtDayLong(day)}</h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-ink-500">
              {dest ? (
                <span className="flex items-center gap-1.5 font-semibold">
                  <Flag code={dest.country_code} size={13} /> {dest.city || countryName(dest.country_code)}
                </span>
              ) : null}
              {lodging ? (
                <button
                  onClick={() => onEvent(stay ?? { kind: "stay", time: null, lodging, day })}
                  className="flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                >
                  <BedDouble className="h-3.5 w-3.5" /> {lodging.name}
                  <ChevronRight className="h-3 w-3 opacity-60" />
                </button>
              ) : null}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {acts.length ? <span className="text-xs font-semibold text-ink-400">{doneCount}/{acts.length} hechas</span> : null}
            <DayStatus day={day} />
            <DayWeather day={day} />
          </div>
        </div>

        {/* Pendientes del día (antes de la línea de tiempo: suele ser lo primero que hay que resolver) */}
        <DayTasks day={day} />

        {events.length || stay ? (
          <div className="relative flex flex-col gap-3 before:absolute before:bottom-6 before:left-[calc(2.75rem+0.5rem+5px)] before:top-6 before:w-0.5 before:rounded-full before:bg-ink-900/10 sm:before:left-[calc(4rem+0.5rem+5px)]">
            <AnimatePresence initial={false}>
              {events.map((e) => (
                <motion.div
                  key={e.kind === "activity" ? `a${e.activity.id}` : `${e.kind}-${"flight" in e ? e.flight.id : "train" in e ? e.train.id : e.lodging.id}`}
                  layout
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 10 }}
                  className="relative grid grid-cols-[2.75rem_12px_minmax(0,1fr)] gap-x-2 sm:grid-cols-[4rem_12px_minmax(0,1fr)]"
                >
                  <TimeLabel time={e.time} />
                  <span
                    className={cn(
                      "relative z-10 mt-4 h-3 w-3 rounded-full ring-4 ring-sand-100",
                      e.kind === "activity" ? (e.activity.done ? "bg-emerald-500" : "bg-brand-500") : "train" in e ? "bg-emerald-600" : "bg-sky-500"
                    )}
                  />
                  {e.kind === "activity" ? <ActivityCard activity={e.activity} index={numbered.get(e.activity.id)} onOpen={() => onEdit(e.activity)} /> : <EventRow e={e} onOpen={() => onEvent(e)} />}
                </motion.div>
              ))}
            </AnimatePresence>
            {stay ? (
              <div className="relative grid grid-cols-[2.75rem_12px_minmax(0,1fr)] gap-x-2 sm:grid-cols-[4rem_12px_minmax(0,1fr)]">
                <div className="pt-3 text-right">
                  <Moon className="ml-auto h-4 w-4 text-indigo-400" />
                </div>
                <span className="relative z-10 mt-4 h-3 w-3 rounded-full bg-indigo-400 ring-4 ring-sand-100" />
                <EventRow e={stay} onOpen={() => onEvent(stay)} />
              </div>
            ) : null}
          </div>
        ) : (
          <EmptyState
            icon={CloudSun}
            title="Día libre"
            text="Aún no hay planes para este día. Agrega actividades, comidas o visitas."
            action={
              canEdit ? (
                <Button onClick={() => onAdd({ day })}>
                  <Plus className="h-4.5 w-4.5" /> Agregar actividad
                </Button>
              ) : null
            }
          />
        )}

        {canEdit ? <QuickAdd day={day} onMore={onAdd} /> : null}

        {canEdit && ideas.length ? (
          <div className="mt-2">
            <p className="mb-2 flex items-center gap-1.5 px-1 text-sm font-bold text-ink-500"><Lightbulb className="h-4 w-4 text-amber-500" /> Ideas de tus lugares guardados</p>
            <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
              {ideas.map((p) => (
                <button
                  key={p.id}
                  onClick={() => quickAdd(p.id)}
                  className="inline-flex shrink-0 items-center gap-2 rounded-full bg-white px-3.5 py-2 text-sm font-semibold text-ink-700 shadow-soft ring-1 ring-ink-900/5 transition hover:ring-brand-300"
                >
                  <CatIcon category={p.category} className="h-4 w-4" /> {p.name}
                  <Plus className="h-3.5 w-3.5 text-brand-500" />
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {markers.length ? (
        <div className="md:sticky md:top-6 md:self-start">
          <TripMap markers={markers} route={route} me={geoPos} className="h-72 rounded-3xl shadow-soft ring-1 ring-ink-900/5 md:h-[calc(100dvh-8rem)] md:max-h-[560px]" />
          <p className="mt-2 px-1 text-xs text-ink-400">Los números siguen el orden del día.</p>
        </div>
      ) : null}
    </div>
  );
}

function AllDays({ days, onEdit, onEvent }: { days: string[]; onEdit: (a: Activity) => void; onEvent: (e: TripEvent) => void }) {
  const { data, go } = useTrip();
  return (
    <div className="flex flex-col gap-4">
      {days.map((d, i) => {
        const dest = destinationOn(data, d);
        const ev = dayEvents(data, d);
        return (
          <motion.section key={d} initial={{ opacity: 0, y: 10 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-40px" }} className="card p-5">
            <button onClick={() => go("itinerario", { day: d, view: "day" })} className="flex w-full items-center justify-between gap-3 text-left">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-ink-300">Día {i + 1}</p>
                <h3 className="text-lg font-bold">{fmtDayLong(d)}</h3>
              </div>
              <div className="flex items-center gap-2">
                {dest ? <Flag code={dest.country_code} size={14} /> : null}
                <DayStatus day={d} />
              </div>
            </button>
            {ev.length ? (
              <ul className="mt-3 flex flex-col gap-1">
                {ev.map((e, j) => (
                  <li key={j} className="flex items-center gap-3 rounded-xl px-2 py-1.5 text-sm hover:bg-sand-100">
                    <span className="w-[4.5rem] shrink-0 whitespace-nowrap text-right text-xs font-bold text-ink-400">{e.time ? fmtTime(e.time) : "—"}</span>
                    {e.kind === "activity" ? (
                      <button onClick={() => onEdit(e.activity)} className={cn("flex min-w-0 flex-1 items-center gap-2 text-left font-semibold", e.activity.done ? "text-ink-300 line-through" : "text-ink-700")}>
                        <CatIcon category={e.activity.category} className="h-4 w-4 shrink-0" />
                        <span className="truncate">{e.activity.title}</span>
                      </button>
                    ) : (
                      <button onClick={() => onEvent(e)} className="flex min-w-0 flex-1 items-center gap-2 text-left font-semibold text-sky-800">
                        <EventLabel e={e} />
                        <ChevronRight className="ml-auto h-4 w-4 shrink-0 opacity-40" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-ink-300">Día libre</p>
            )}
          </motion.section>
        );
      })}
    </div>
  );
}

export function ItineraryView() {
  const { data, canEdit, param, go } = useTrip();
  const days = tripDays(data);
  const today = todayISO();
  const view = param("view") === "all" ? "all" : "day";
  const requested = param("day");
  const initial = requested && days.includes(requested) ? requested : days.includes(today) ? today : (days.find((d) => d >= today) ?? days[0]);
  const [selected, setSelected] = useState(initial);
  const ed = useEditor<Activity>();
  const detail = useActivityDetail();
  const events = useEventSheet();
  const focusActivity = param("activity");

  useEffect(() => {
    if (requested && days.includes(requested)) queueMicrotask(() => setSelected(requested));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requested]);

  // Abre el detalle si se llega con ?activity=ID (p. ej. desde Hoy)
  const { openDetail } = detail;
  useEffect(() => {
    const id = Number(focusActivity);
    if (id && data.activities.some((a) => a.id === id)) queueMicrotask(() => openDetail(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusActivity, openDetail]);

  useEffect(() => {
    if (selected) document.getElementById(`chip-${selected}`)?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [selected, view]);

  if (!days.length) {
    return (
      <>
        <SectionHeader title="Itinerario" />
        <EmptyState
          icon={CalendarDays}
          title="Primero, las fechas"
          text="Define cuándo sales y cuándo regresas para armar el plan día por día."
          action={
            canEdit ? (
              <Button onClick={() => go("ajustes")}>Poner fechas del viaje</Button>
            ) : null
          }
        />
      </>
    );
  }

  const idx = Math.max(0, days.indexOf(selected ?? days[0]));
  const day = days[idx];

  return (
    <ItineraryBody day={day} idx={idx} days={days} view={view} today={today} setSelected={setSelected} ed={ed} detail={detail} events={events} />
  );
}

/** Cuerpo del itinerario (separado para poder usar hooks que dependen del día elegido) */
function ItineraryBody({
  day,
  idx,
  days,
  view,
  today,
  setSelected,
  ed,
  detail,
  events,
}: {
  day: string;
  idx: number;
  days: string[];
  view: "all" | "day";
  today: string;
  setSelected: (d: string) => void;
  ed: ReturnType<typeof useEditor<Activity>>;
  detail: ReturnType<typeof useActivityDetail>;
  events: ReturnType<typeof useEventSheet>;
}) {
  const { data, canEdit, go } = useTrip();
  const nearby = useNearbyServices(day);

  return (
    <div>
      <SectionHeader
        title="Itinerario"
        subtitle={`${days.length} días · ${data.activities.length} actividades planeadas`}
        action={
          <>
            <Segmented
              layoutId="itin-view"
              value={view}
              onChange={(v) => go("itinerario", { view: v, day })}
              options={[
                { value: "day", label: "Por día" },
                { value: "all", label: "Todo" },
              ]}
            />
            {canEdit ? (
              <Button onClick={() => ed.openNew({ day })} className="hidden sm:inline-flex">
                <Plus className="h-4.5 w-4.5" /> Actividad
              </Button>
            ) : null}
          </>
        }
      />

      {view === "all" ? (
        <AllDays days={days} onEdit={detail.openDetail} onEvent={events.openEvent} />
      ) : (
        <>
          <div className="no-scrollbar -mx-4 mb-5 flex gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-0">
            {days.map((d, i) => {
              const dest = destinationOn(data, d);
              const active = d === day;
              const isToday = d === today;
              const count = data.activities.filter((a) => a.day === d).length;
              return (
                <button
                  id={`chip-${d}`}
                  key={d}
                  onClick={() => setSelected(d)}
                  className={cn(
                    "relative flex shrink-0 flex-col items-start rounded-2xl px-3.5 py-2.5 text-left transition",
                    active ? "text-white" : d < today ? "bg-white/60 text-ink-400" : "bg-white text-ink-700 shadow-soft"
                  )}
                >
                  {active ? <motion.span layoutId="day-chip" className="absolute inset-0 rounded-2xl bg-ink-900" transition={{ type: "spring", stiffness: 500, damping: 38 }} /> : null}
                  <span className="relative flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide opacity-70">
                    Día {i + 1}
                    {isToday ? <span className="h-1.5 w-1.5 rounded-full bg-brand-500" /> : null}
                  </span>
                  <span className="relative flex items-center gap-1.5 text-sm font-bold">
                    {fmtWeekday(d)} {fmtDate(d)}
                    {dest ? <Flag code={dest.country_code} size={10} /> : null}
                  </span>
                  {count ? <span className="relative text-[11px] font-medium opacity-60">{count} {count === 1 ? "plan" : "planes"}</span> : <span className="relative text-[11px] font-medium opacity-40">libre</span>}
                </button>
              );
            })}
          </div>
          <NearbyServiceButtons onOpen={nearby.open} className="mb-4" />
          <AnimatePresence mode="wait">
            <motion.div key={day} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.2 }}>
              <DayDetail day={day} index={idx} onAdd={ed.openNew} onEdit={detail.openDetail} onEvent={events.openEvent} />
            </motion.div>
          </AnimatePresence>
        </>
      )}

      {canEdit ? (
        <motion.button
          whileTap={{ scale: 0.9 }}
          onClick={() => ed.openNew({ day })}
          className="fixed bottom-24 right-4 z-30 grid h-14 w-14 place-items-center rounded-full bg-brand-500 text-white shadow-[0_12px_30px_-8px_rgb(249_93_53/0.8)] sm:hidden"
          aria-label="Agregar actividad"
        >
          <Plus className="h-6 w-6" />
        </motion.button>
      ) : null}

      <ActivityForm key={ed.key} open={ed.open} onClose={ed.close} item={ed.item} />
      {detail.element}
      {events.element}
      {nearby.element}
      <DayChat day={day} />
    </div>
  );
}
