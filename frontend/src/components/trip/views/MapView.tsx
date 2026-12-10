"use client";

import { BedDouble, CalendarDays, CircleCheck, Earth, LocateFixed, type LucideIcon, MapPin, TrainFront, X } from "lucide-react";
import { motion } from "motion/react";
import { useMemo, useState } from "react";
import { countryName } from "@/lib/countries";
import { datePart, fmtDate, fmtTime, fmtWeekday, todayISO } from "@/lib/dates";
import { trainMode } from "@/lib/trains";
import { CATEGORIES } from "@/lib/theme";
import { activitiesOn, activityCoords, destinationOn, lodgingOn, tripDays } from "@/lib/trip";
import { cn } from "@/lib/format";
import { Flag } from "@/components/ui/Bits";
import { Picker } from "@/components/ui/Picker";
import { TripMap, type MapMarker } from "@/components/map";
import { useGeo } from "../Geo";
import { useTrip } from "../TripContext";

type Layer = "places" | "lodgings" | "activities" | "trains";

export function MapView() {
  const { data, param, go } = useTrip();
  const days = tripDays(data);
  const [layers, setLayers] = useState<Record<Layer, boolean>>({ places: true, lodgings: true, activities: true, trains: true });
  const [dest, setDest] = useState("all");
  const [day, setDay] = useState(param("day") ?? "all");
  const [focus, setFocus] = useState<string | null>(param("focus"));
  const geo = useGeo();
  const [locate, setLocate] = useState(0);

  const { markers, route } = useMemo(() => {
    const out: MapMarker[] = [];
    let route: [number, number][] | undefined;
    const inDest = (destId: number | null) => dest === "all" || String(destId) === dest;

    if (day !== "all") {
      // Ruta de un día: actividades numeradas + hospedaje de esa noche
      let i = 0;
      route = [];
      for (const a of activitiesOn(data, day)) {
        const c = activityCoords(data, a);
        if (!c) continue;
        const cat = CATEGORIES[a.category] ?? CATEGORIES.other;
        out.push({ id: `a${a.id}`, lat: c.lat, lng: c.lng, icon: cat.icon, color: cat.color, title: a.title, subtitle: a.start_time ? fmtTime(a.start_time) : undefined, kindLabel: `Paso ${++i}`, num: i });
        route.push([c.lat, c.lng]);
      }
      // Estaciones de los trenes de ese día
      for (const t of data.trains ?? []) {
        if (datePart(t.depart_at) !== day && datePart(t.arrive_at) !== day) continue;
        const m = trainMode(t);
        if (datePart(t.depart_at) === day && t.from_lat != null && t.from_lng != null) out.push({ id: `ts${t.id}`, lat: t.from_lat, lng: t.from_lng, icon: m.icon, color: m.color, title: t.from_station, subtitle: `Sale ${fmtTime(t.depart_at)}${t.platform ? ` · andén ${t.platform}` : ""}`, kindLabel: m.label });
        if (datePart(t.arrive_at ?? t.depart_at) === day && t.to_lat != null && t.to_lng != null) out.push({ id: `te${t.id}`, lat: t.to_lat, lng: t.to_lng, icon: m.icon, color: m.color, title: t.to_station, subtitle: t.arrive_at ? `Llega ${fmtTime(t.arrive_at)}` : undefined, kindLabel: m.label });
      }
      const l = lodgingOn(data, day);
      if (l?.lat != null && l.lng != null) out.push({ id: `l${l.id}`, lat: l.lat, lng: l.lng, icon: BedDouble, color: "#1e40af", title: l.name, subtitle: l.address ?? undefined, kindLabel: "Hospedaje" });
      return { markers: out, route };
    }

    if (layers.places)
      for (const p of data.places) {
        if (p.lat == null || p.lng == null || !inDest(p.destination_id)) continue;
        const cat = CATEGORIES[p.category] ?? CATEGORIES.other;
        out.push({ id: `p${p.id}`, lat: p.lat, lng: p.lng, icon: p.visited ? CircleCheck : cat.icon, color: cat.color, title: p.name, subtitle: p.address ?? undefined, kindLabel: cat.label + (p.must_go ? " · Imperdible" : "") });
      }
    if (layers.lodgings)
      for (const l of data.lodgings) {
        if (l.lat == null || l.lng == null || !inDest(l.destination_id)) continue;
        out.push({ id: `l${l.id}`, lat: l.lat, lng: l.lng, icon: BedDouble, color: "#1e40af", title: l.name, subtitle: l.address ?? undefined, kindLabel: "Hospedaje" });
      }
    if (layers.trains)
      for (const t of data.trains ?? []) {
        const m = trainMode(t);
        const when = fmtDate(t.depart_at.slice(0, 10), { weekday: "short", day: "numeric", month: "short" });
        if (t.from_lat != null && t.from_lng != null) out.push({ id: `ts${t.id}`, lat: t.from_lat, lng: t.from_lng, icon: m.icon, color: m.color, title: t.from_station, subtitle: `${when} · sale ${fmtTime(t.depart_at)} hacia ${t.to_station}`, kindLabel: m.label });
        if (t.to_lat != null && t.to_lng != null) out.push({ id: `te${t.id}`, lat: t.to_lat, lng: t.to_lng, icon: m.icon, color: m.color, title: t.to_station, subtitle: `${when} · llegada desde ${t.from_station}`, kindLabel: m.label });
      }
    if (layers.activities)
      for (const a of data.activities) {
        if (a.lat == null || a.lng == null) continue; // las ligadas a un lugar ya aparecen como lugar
        if (dest !== "all") {
          const d = data.destinations.find((x) => String(x.id) === dest);
          if (!d || !d.start_date || a.day < d.start_date || a.day > (d.end_date ?? d.start_date)) continue;
        }
        const cat = CATEGORIES[a.category] ?? CATEGORIES.other;
        out.push({ id: `a${a.id}`, lat: a.lat, lng: a.lng, icon: cat.icon, color: cat.color, title: a.title, subtitle: fmtDate(a.day, { weekday: "short", day: "numeric", month: "short" }), kindLabel: "Actividad" });
      }
    return { markers: out, route };
  }, [data, layers, dest, day]);

  const withoutCoords = data.places.filter((p) => p.lat == null).length;

  const layerBtn = (k: Layer, Icon: LucideIcon, label: string) => (
    <button
      onClick={() => setLayers((l) => ({ ...l, [k]: !l[k] }))}
      disabled={day !== "all"}
      className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold shadow-soft transition disabled:opacity-40", layers[k] ? "bg-ink-900 text-white" : "bg-white text-ink-500")}
    >
      <Icon className="h-3.5 w-3.5" /> {label}
    </button>
  );

  return (
    <div className="flex flex-col lg:h-dvh lg:flex-row">
      {/* Panel */}
      <aside className="order-2 flex flex-col gap-4 px-4 pb-28 pt-4 lg:order-1 lg:h-dvh lg:w-96 lg:shrink-0 lg:overflow-y-auto lg:border-r lg:border-ink-900/5 lg:bg-white/60 lg:pb-6 lg:pt-8">
        <div className="hidden lg:block">
          <h1 className="text-2xl font-bold">Mapa</h1>
          <p className="text-sm text-ink-400">{markers.length} puntos en el mapa</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Picker
            label="Día"
            value={day}
            onChange={(v) => setDay(v ?? "all")}
            width={280}
            options={[
              { value: "all", label: "Todos los días", icon: <CalendarDays className="h-4 w-4 text-ink-400" /> },
              ...days.map((d, i) => {
                const de = destinationOn(data, d);
                return {
                  value: d,
                  label: `Día ${i + 1} · ${fmtWeekday(d)} ${fmtDate(d)}`,
                  hint: d === todayISO() ? "Hoy" : de ? de.city || countryName(de.country_code) : undefined,
                  icon: de ? <Flag code={de.country_code} size={12} /> : <CalendarDays className="h-4 w-4 text-ink-300" />,
                };
              }),
            ]}
          />
          <Picker
            label="Destino"
            value={dest}
            onChange={(v) => setDest(v ?? "all")}
            disabled={day !== "all"}
            width={260}
            options={[
              { value: "all", label: "Todos", icon: <Earth className="h-4 w-4 text-ink-400" /> },
              ...data.destinations.map((d) => ({ value: String(d.id), label: d.city || countryName(d.country_code), icon: <Flag code={d.country_code} size={12} /> })),
            ]}
          />
        </div>

        <ul className="flex flex-col gap-1.5">
          {markers.map((m) => (
            <li key={m.id}>
              <motion.button
                whileTap={{ scale: 0.98 }}
                onClick={() => {
                  setFocus(m.id);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className={cn("flex w-full items-center gap-3 rounded-2xl p-2.5 text-left transition", focus === m.id ? "bg-white shadow-soft ring-1 ring-brand-200" : "hover:bg-white/80")}
              >
                <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-xl" style={{ background: `${m.color}1a`, color: m.color }}>
                  <m.icon className="h-5 w-5" strokeWidth={2.1} />
                  {m.num != null ? <span className="absolute -right-1 -top-1 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-ink-900 px-1 text-[10px] font-bold text-white">{m.num}</span> : null}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-ink-800">{m.title}</span>
                  <span className="block truncate text-xs text-ink-400">{m.kindLabel}</span>
                </span>
              </motion.button>
            </li>
          ))}
        </ul>
        {!markers.length ? (
          <p className="rounded-2xl bg-white px-4 py-6 text-center text-sm text-ink-400">
            {day !== "all" ? "Este día no tiene actividades con ubicación." : "Agrega ubicaciones a tus lugares y hospedajes para verlos aquí."}
          </p>
        ) : null}
        {withoutCoords ? (
          <button onClick={() => go("lugares")} className="text-left text-xs text-ink-400 hover:text-ink-700">
            {withoutCoords} {withoutCoords === 1 ? "lugar no tiene" : "lugares no tienen"} ubicación todavía →
          </button>
        ) : null}
      </aside>

      {/* Mapa */}
      <div className="relative order-1 h-[58dvh] lg:order-2 lg:h-dvh lg:flex-1">
        <TripMap markers={markers} route={route} focusId={focus} onSelect={setFocus} className="h-full w-full" me={geo.pos} locateTrigger={locate} buttonsClassName="bottom-[9.5rem] right-2.5" />
        <button
          onClick={() => {
            if (geo.status === "off") geo.setEnabled(true);
            setLocate((n) => n + 1);
          }}
          className={cn(
            "absolute bottom-24 right-2.5 z-[500] grid h-11 w-11 place-items-center rounded-2xl bg-white shadow-soft transition hover:bg-sand-50",
            geo.status === "on" ? "text-sky-600" : "text-ink-500"
          )}
          aria-label="Mi ubicación"
          title={geo.status === "denied" ? "El navegador bloqueó la ubicación" : "Mi ubicación"}
        >
          {geo.status === "asking" ? <LocateFixed className="h-5 w-5 animate-pulse" /> : <LocateFixed className="h-5 w-5" />}
        </button>
        <div className="no-scrollbar pointer-events-none absolute inset-x-0 top-3 z-[500] flex gap-2 overflow-x-auto px-3">
          <div className="pointer-events-auto flex gap-2">
            {layerBtn("places", MapPin, "Lugares")}
            {layerBtn("lodgings", BedDouble, "Hospedaje")}
            {layerBtn("activities", CalendarDays, "Actividades")}
            {(data.trains ?? []).some((t) => t.from_lat != null || t.to_lat != null) ? layerBtn("trains", TrainFront, "Estaciones") : null}
            {day !== "all" ? (
              <button onClick={() => setDay("all")} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-brand-500 px-3.5 py-2 text-xs font-bold text-white shadow-soft">
                Ruta del día <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        </div>
        {dest !== "all" ? (
          <div className="pointer-events-none absolute bottom-4 left-3 z-[500] flex items-center gap-2 rounded-full bg-white/90 px-3 py-1.5 text-xs font-bold shadow-soft backdrop-blur">
            <Flag code={data.destinations.find((d) => String(d.id) === dest)?.country_code} size={11} />
            {data.destinations.find((d) => String(d.id) === dest)?.city}
          </div>
        ) : null}
      </div>
    </div>
  );
}
