"use client";

import { AnimatePresence, motion } from "motion/react";
import { BedDouble, CalendarCheck, CalendarPlus, Check, ChevronRight, Circle, CircleCheck, Copy, ExternalLink, LogIn, LogOut, type LucideIcon, Map as MapIcon, MapPin, Moon, Navigation, Pencil, Phone, Plane, Star, Ticket } from "lucide-react";
import { AirlineLogo, DETAIL_ICONS, plusDays, useFlightPhoto } from "./FlightBits";
import { landmarkPhotos } from "@/lib/covers";
import { usePlacePhoto } from "@/lib/covers";
import { createElement, useRef, useState } from "react";
import { countdown, datePart, diffDays, fmtDate, fmtTime, nights, parseDateTime, todayISO } from "@/lib/dates";
import { countryName } from "@/lib/countries";
import { CATEGORIES } from "@/lib/theme";
import { activityAddress, activityCoords, activityDocs, docsFor } from "@/lib/trip";
import { cn, directionsUrl, money } from "@/lib/format";
import { bookingPlatform, platformIcon } from "@/lib/booking";
import type { Activity, Flight, Lodging, Place } from "@/lib/types";
import { Badge, Flag } from "@/components/ui/Bits";
import { useNow } from "@/components/ui/hooks";
import { ACCEPT, Attachments, openDocument, useUploader } from "./Attachments";
import { RouteBadge } from "./RouteGuide";
import { Passengers } from "./Passengers";
import { useToast } from "@/components/ui/Toast";
import { useTrip } from "./TripContext";
import { useGeo } from "./Geo";
import { fmtDistance } from "@/lib/geo";

export function CopyChip({ value, label }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        navigator.clipboard?.writeText(value).then(() => {
          setDone(true);
          window.setTimeout(() => setDone(false), 1500);
        });
      }}
      className="inline-flex items-center gap-1.5 rounded-lg bg-ink-900/5 px-2 py-1 font-mono text-xs font-bold tracking-wider text-ink-700 transition hover:bg-ink-900/10"
      title="Copiar"
    >
      {label ? <span className="font-sans font-semibold tracking-normal text-ink-400">{label}</span> : null}
      {value}
      {done ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3 text-ink-300" />}
    </button>
  );
}

export function DirectionsLink({ lat, lng, address, className, label = "Cómo llegar" }: { lat: number | null; lng: number | null; address?: string | null; className?: string; label?: string }) {
  const url = directionsUrl(lat, lng, address);
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      onClick={(e) => e.stopPropagation()}
      className={cn("inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 transition hover:bg-brand-100", className)}
    >
      <Navigation className="h-3.5 w-3.5" /> {label}
    </a>
  );
}

/* ------------------------------ Pase de abordar ------------------------------ */

export function FlightCard({ flight, onEdit, compact }: { flight: Flight; onEdit?: () => void; compact?: boolean }) {
  const now = useNow(30_000);
  const dep = parseDateTime(flight.depart_at);
  const past = (flight.arrive_at ? parseDateTime(flight.arrive_at) : dep).getTime() < now.getTime();
  const soon = !past && dep.getTime() - now.getTime() < 1000 * 60 * 60 * 72;
  const arrDay = datePart(flight.arrive_at);
  const extra = plusDays(flight);
  const photo = useFlightPhoto(flight);
  const details = (
    [
      ["terminal", "Terminal"],
      ["gate", "Puerta"],
      ["seats", "Asientos"],
      ["baggage", "Equipaje"],
    ] as const
  ).filter(([k]) => flight[k]);

  return (
    <motion.div layout className={cn("card relative overflow-hidden", past ? "opacity-75" : "")}>
      {/* Franja con la foto del destino */}
      <div
        className={cn("relative flex h-20 items-center gap-3 px-4", past ? "saturate-50" : "")}
        style={{
          background: photo
            ? 'linear-gradient(90deg, rgb(8 20 40 / .85), rgb(8 20 40 / .35)), url("' + cardPhoto(photo).replace(/"/g, "%22") + '") center / cover no-repeat, #0c4a6e'
            : "linear-gradient(135deg, #0ea5e9, #1e3a8a)",
        }}
      >
        <AirlineLogo flight={flight} className="h-11 w-11" />
        <div className="min-w-0 flex-1 text-white">
          <p className="truncate text-[15px] font-bold leading-tight">{flight.airline || "Vuelo"}</p>
          {flight.flight_number ? <p className="font-mono text-xs font-bold tracking-wider text-white/75">{flight.flight_number}</p> : null}
        </div>
        {past ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-white">
            <Check className="h-3 w-3" strokeWidth={3} /> Volado
          </span>
        ) : soon ? (
          <span className="shrink-0 whitespace-nowrap rounded-full bg-brand-500 px-2.5 py-1 text-[11px] font-bold text-white shadow-soft">En {countdown(dep, now)}</span>
        ) : null}
        {onEdit ? (
          <button onClick={onEdit} className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25" aria-label="Editar vuelo">
            <Pencil className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {/* Ruta */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-5 pb-4 pt-4">
        <div className="min-w-0">
          <p className="font-display text-4xl font-bold leading-none tracking-wide text-ink-900">{flight.from_code}</p>
          <p className="mt-1 truncate text-xs font-medium text-ink-400">{flight.from_city}</p>
          <p className="mt-2 text-base font-bold text-ink-800">{fmtTime(flight.depart_at)}</p>
          <p className="text-xs first-letter:uppercase text-ink-400">{fmtDate(datePart(flight.depart_at), { weekday: "short", day: "numeric", month: "short" })}</p>
        </div>
        <div className="flex w-14 flex-col items-center gap-1 sm:w-24">
          <div className="relative flex w-full items-center text-ink-200">
            <span className="h-2 w-2 rounded-full border-2 border-ink-300" />
            <span className="flex-1 border-t-2 border-dashed border-ink-200" />
            <Plane className="h-5 w-5 rotate-45 fill-brand-500 text-brand-500" />
            <span className="flex-1 border-t-2 border-dashed border-ink-200" />
            <span className="h-2 w-2 rounded-full bg-ink-300" />
          </div>
          {extra ? <span className="rounded-full bg-amber-50 px-1.5 text-[10px] font-bold text-amber-700">+{extra} día</span> : null}
        </div>
        <div className="min-w-0 text-right">
          <p className="font-display text-4xl font-bold leading-none tracking-wide text-ink-900">{flight.to_code}</p>
          <p className="mt-1 truncate text-xs font-medium text-ink-400">{flight.to_city}</p>
          {flight.arrive_at ? (
            <>
              <p className="mt-2 text-base font-bold text-ink-800">{fmtTime(flight.arrive_at)}</p>
              <p className="text-xs first-letter:uppercase text-ink-400">{fmtDate(arrDay, { weekday: "short", day: "numeric", month: "short" })}</p>
            </>
          ) : null}
        </div>
      </div>

      {!compact ? (
        <>
          {/* Perforación del boleto */}
          <div className="relative flex items-center">
            <span className="absolute -left-3 h-6 w-6 rounded-full bg-sand-100" />
            <span className="mx-5 flex-1 border-t-2 border-dotted border-ink-100" />
            <span className="absolute -right-3 h-6 w-6 rounded-full bg-sand-100" />
          </div>
          <div className="flex flex-col gap-3 px-5 pb-5 pt-4">
            {details.length ? (
              <div className={cn("grid gap-2", details.length >= 3 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2")}>
                {details.map(([k, label]) => (
                  <div key={k} className="rounded-2xl bg-sand-100 px-3 py-2.5">
                    <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-ink-400">
                      {createElement(DETAIL_ICONS[k], { className: "h-3.5 w-3.5" })} {label}
                    </p>
                    <p className="mt-0.5 truncate font-bold text-ink-900">{flight[k]}</p>
                  </div>
                ))}
              </div>
            ) : null}
            {flight.notes ? <p className="whitespace-pre-line text-sm text-ink-500">{flight.notes}</p> : null}
            <div className="flex flex-wrap items-center gap-2">
              {flight.booking_ref ? <CopyChip value={flight.booking_ref} label="PNR" /> : null}
              <Attachments entityType="flights" entityId={flight.id} category="flight" compact className="ml-auto" />
            </div>
            <Passengers kind="flight" parentId={flight.id} />
          </div>
        </>
      ) : null}
    </motion.div>
  );
}

/* --------------------------------- Hospedaje -------------------------------- */

/** Foto para un hospedaje: la del hotel si Wikipedia la tiene; si no, la atracción de su ciudad */
function useLodgingPhoto(lodging: Lodging, city: string | null, country: string | null): string | null {
  const own = usePlacePhoto(lodging.name, city);
  if (own) return own;
  if (!country) return null;
  return landmarkPhotos([{ country_code: country, city }])[0]?.url ?? null;
}

export function lodgingStatus(lodging: Lodging, today = todayISO()): { key: "now" | "next" | "past" | "undated"; label: string; days?: number } {
  const ci = datePart(lodging.check_in);
  const co = datePart(lodging.check_out) ?? ci;
  if (!ci) return { key: "undated", label: "Sin fecha" };
  if (co && co <= today && ci < today) return { key: "past", label: "Ya pasó" };
  if (ci <= today) return { key: "now", label: "Esta noche" };
  const d = diffDays(today, ci);
  return { key: "next", label: d === 1 ? "Mañana" : "En " + d + " días", days: d };
}

export function LodgingCard({ lodging, onEdit }: { lodging: Lodging; onEdit?: () => void }) {
  const { data, go } = useTrip();
  const toast = useToast();
  const dest = data.destinations.find((d) => d.id === lodging.destination_id);
  const n = nights(lodging.check_in, lodging.check_out);
  const ci = datePart(lodging.check_in);
  const co = datePart(lodging.check_out);
  const status = lodgingStatus(lodging);
  const photo = useLodgingPhoto(lodging, dest?.city ?? null, dest?.country_code ?? null);
  const dist = useGeo().distanceTo(lodging.lat, lodging.lng);
  const directions = directionsUrl(lodging.lat, lodging.lng, lodging.address);
  const day = (d: string | null) => (d ? fmtDate(d, { weekday: "short", day: "numeric", month: "short" }) : "—");
  const platform = bookingPlatform(lodging.url);

  return (
    <motion.div layout className={cn("card group flex h-full flex-col overflow-hidden", status.key === "now" ? "ring-2 ring-brand-400" : "", status.key === "past" ? "opacity-75" : "")}>
      {/* Portada */}
      <div
        className={cn("relative h-40 overflow-hidden sm:h-44", status.key === "past" ? "saturate-50" : "")}
        style={{
          background: photo
            ? 'linear-gradient(to top, rgb(15 23 42 / .85), rgb(15 23 42 / .15) 60%, rgb(15 23 42 / .3)), url("' + cardPhoto(photo).replace(/"/g, "%22") + '") center / cover no-repeat, #1e40af'
            : "linear-gradient(135deg, #3b82f6, #1e3a8a)",
        }}
      >
        {photo ? null : <BedDouble className="absolute -right-4 -top-4 h-32 w-32 text-white/15" strokeWidth={1.3} />}
        <div className="absolute inset-x-3 top-3 flex items-start justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold shadow-soft",
                status.key === "now" ? "bg-brand-500 text-white" : status.key === "past" ? "bg-black/40 text-white" : "bg-white/95 text-blue-700"
              )}
            >
              {status.key === "now" ? <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" /> : <BedDouble className="h-3.5 w-3.5" />}
              {status.key === "now" ? "Hospedándote aquí" : status.label}
            </span>
            {n != null ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-black/35 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-md">
                <Moon className="h-3.5 w-3.5" /> {n} {n === 1 ? "noche" : "noches"}
              </span>
            ) : null}
            {platform && lodging.url ? (
              <a
                href={lodging.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full bg-white/95 py-1 pl-1 pr-2.5 text-[11px] font-bold shadow-soft transition hover:bg-white"
                style={{ color: platform.color }}
                title={`Abrir en ${platform.label}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={platformIcon(platform)} alt="" className="h-4 w-4 rounded" loading="lazy" />
                {platform.label}
              </a>
            ) : null}
          </div>
          {onEdit ? (
            <button onClick={onEdit} className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-black/25 text-white backdrop-blur-md transition hover:bg-black/45" aria-label="Editar hospedaje">
              <Pencil className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
        <div className="absolute inset-x-4 bottom-3 text-white">
          <h3 className="line-clamp-2 font-display text-xl font-bold leading-tight drop-shadow sm:text-2xl">{lodging.name}</h3>
          <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-semibold text-white/90">
            {dest ? (
              <span className="inline-flex items-center gap-1.5">
                <Flag code={dest.country_code} size={11} /> {dest.city || countryName(dest.country_code)}
              </span>
            ) : null}
            {dist != null ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-500 px-2 py-0.5 text-white">
                <Navigation className="h-3 w-3" /> {fmtDistance(dist)}
              </span>
            ) : null}
          </p>
        </div>
      </div>

      {/* Estancia */}
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="grid grid-cols-2 items-stretch gap-2 sm:grid-cols-[1fr_auto_1fr]">
          <div className="rounded-2xl bg-sand-100 px-3 py-2.5">
            <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-emerald-700">
              <LogIn className="h-3 w-3" /> Check-in
            </p>
            <p className="mt-0.5 text-[15px] font-bold first-letter:uppercase text-ink-900">{day(ci)}</p>
            {lodging.check_in && lodging.check_in.length > 10 ? <p className="text-xs font-medium text-ink-400">{fmtTime(lodging.check_in)}</p> : null}
          </div>
          <div className="hidden place-items-center text-ink-300 sm:grid">
            <ChevronRight className="h-5 w-5" />
          </div>
          <div className="rounded-2xl bg-sand-100 px-3 py-2.5 text-right">
            <p className="flex items-center justify-end gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-700">
              Check-out <LogOut className="h-3 w-3" />
            </p>
            <p className="mt-0.5 text-[15px] font-bold first-letter:uppercase text-ink-900">{day(co)}</p>
            {lodging.check_out && lodging.check_out.length > 10 ? <p className="text-xs font-medium text-ink-400">{fmtTime(lodging.check_out)}</p> : null}
          </div>
        </div>

        {lodging.address ? (
          <button
            type="button"
            onClick={() => navigator.clipboard?.writeText(lodging.address!).then(() => toast.success("Dirección copiada"))}
            className="flex items-start gap-1.5 text-left text-sm text-ink-500 hover:text-ink-800"
            title="Copiar dirección"
          >
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-ink-300" /> <span className="line-clamp-2">{lodging.address}</span>
          </button>
        ) : null}
        {lodging.notes ? <p className="line-clamp-2 whitespace-pre-line text-sm text-ink-500">{lodging.notes}</p> : null}

        <div className="mt-auto flex flex-wrap items-center gap-1.5">
          {lodging.confirmation ? <CopyChip value={lodging.confirmation} label="Conf." /> : null}
          {lodging.cost != null ? <Badge className="bg-ink-900/5 text-ink-600">{money(lodging.cost, data.trip.currency)}</Badge> : null}
          <Attachments entityType="lodgings" entityId={lodging.id} category="lodging" compact className="ml-auto" />
        </div>
      </div>

      {/* Acciones */}
      <div className="flex divide-x divide-ink-900/5 border-t border-ink-900/5">
        {directions ? <ActionButton icon={Navigation} label="Cómo llegar" href={directions} active activeClass="text-brand-600 hover:bg-brand-50" /> : null}
        {lodging.phone ? <ActionButton icon={Phone} label="Llamar" href={"tel:" + lodging.phone.replace(/\s/g, "")} /> : null}
        {lodging.lat != null ? <ActionButton icon={MapIcon} label="Mapa" onClick={() => go("mapa", { focus: "l" + lodging.id })} /> : null}
        {lodging.url ? <ActionButton icon={ExternalLink} label={platform && platform.key !== "web" ? platform.label : "Reserva"} href={lodging.url} /> : null}
      </div>
    </motion.div>
  );
}

/* --------------------------------- Actividad -------------------------------- */

export function CheckCircle({ checked, onToggle, disabled }: { checked: boolean; onToggle: () => void; disabled?: boolean }) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.85 }}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={cn(
        "grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 transition-colors",
        checked ? "border-emerald-500 bg-emerald-500 text-white" : "border-ink-200 bg-white text-transparent hover:border-emerald-400"
      )}
      aria-label={checked ? "Marcar como pendiente" : "Marcar como hecho"}
    >
      <motion.span initial={false} animate={{ scale: checked ? 1 : 0.4, opacity: checked ? 1 : 0 }}>
        <Check className="h-4 w-4" strokeWidth={3} />
      </motion.span>
    </motion.button>
  );
}

/** Botón para abrir la entrada directo (o subirla si aún no hay). */
export function TicketButton({ activity, onMany, className, hideEmpty }: { activity: Activity; onMany?: () => void; className?: string; hideEmpty?: boolean }) {
  const { data, canEdit } = useTrip();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const { upload, progress } = useUploader();
  const docs = activityDocs(data, activity);
  const base = "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition";
  if (docs.length === 1)
    return (
      <button type="button" onClick={(e) => { e.stopPropagation(); openDocument(docs[0], toast.error); }} className={cn(base, "bg-ink-900 text-white hover:bg-ink-800", className)}>
        <Ticket className="h-3.5 w-3.5" /> Abrir entrada
      </button>
    );
  if (docs.length > 1)
    return (
      <button type="button" onClick={(e) => { e.stopPropagation(); onMany?.(); }} className={cn(base, "bg-ink-900 text-white hover:bg-ink-800", className)}>
        <Ticket className="h-3.5 w-3.5" /> {docs.length} entradas
      </button>
    );
  if (!canEdit || hideEmpty) return null;
  return (
    <>
      <button
        type="button"
        disabled={progress != null}
        onClick={(e) => { e.stopPropagation(); input.current?.click(); }}
        className={cn(base, "border border-dashed border-ink-200 font-semibold text-ink-500 hover:border-brand-300 hover:text-brand-600", className)}
      >
        <Ticket className="h-3.5 w-3.5" /> {progress != null ? `Subiendo ${progress}%` : "Agregar entrada"}
      </button>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) upload(files, { category: "entry", entity_type: "activities", entity_id: activity.id, label: files.length === 1 ? `Entrada · ${activity.title}` : undefined });
        }}
      />
    </>
  );
}

const PHOTO_ACTIVITY = new Set(["sight", "museum", "nature", "tour", "shopping"]);

/** Duración legible: "45 min", "2 h", "1 h 30" */
function durationLabel(start: string | null, end: string | null): string | null {
  if (!start || !end) return null;
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const m = toMin(end) - toMin(start);
  if (m <= 0) return null;
  if (m < 60) return m + " min";
  return m % 60 ? Math.floor(m / 60) + " h " + (m % 60) : m / 60 + " h";
}

export function ActivityCard({ activity, onOpen, index }: { activity: Activity; onOpen?: () => void; index?: number }) {
  const { data, canEdit, toggle } = useTrip();
  const cat = CATEGORIES[activity.category] ?? CATEGORIES.other;
  const place = activity.place_id ? data.places.find((p) => p.id === activity.place_id) : undefined;
  const coords = activityCoords(data, activity);
  const address = activityAddress(data, activity);
  const dest = data.destinations.find((d) => d.start_date && d.start_date <= activity.day && activity.day <= (d.end_date ?? d.start_date));
  const query = place?.name ?? (PHOTO_ACTIVITY.has(activity.category) ? activity.title : null);
  const photo = usePlacePhoto(query, dest?.city ?? null);
  const dur = durationLabel(activity.start_time, activity.end_time);
  const directions = coords ? directionsUrl(coords.lat, coords.lng) : null;

  return (
    <motion.div
      layout
      onClick={onOpen}
      className={cn(
        "card group flex min-h-24 cursor-pointer flex-col overflow-hidden sm:flex-row transition hover:-translate-y-0.5 hover:shadow-lift",
        activity.done ? "bg-emerald-50/40" : ""
      )}
    >
      {/* Imagen o color de la categoría */}
      <div
        className={cn("relative w-full shrink-0 overflow-hidden sm:h-auto sm:w-32", photo ? "h-36" : "h-14", activity.done ? "grayscale-[.6]" : "")}
        style={{
          background: photo
            ? 'url("' + cardPhoto(photo).replace(/"/g, "%22") + '") center / cover no-repeat, ' + cat.color
            : "linear-gradient(145deg, " + cat.color + ", color-mix(in srgb, " + cat.color + " 60%, #0f172a))",
        }}
      >
        {photo ? null : (
          <cat.icon className="absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 text-white/90 sm:h-10 sm:w-10 transition duration-300 group-hover:scale-110" strokeWidth={1.8} />
        )}
        {index != null ? (
          <span className="absolute left-2 top-2 grid h-6 min-w-6 place-items-center rounded-full bg-white px-1.5 text-[11px] font-bold text-ink-900 shadow-soft">{index}</span>
        ) : null}
        <AnimatePresence>
          {activity.done ? (
            <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} className="absolute inset-0 grid place-items-center bg-emerald-500/35">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-emerald-500 text-white shadow-lift">
                <Check className="h-6 w-6" strokeWidth={3} />
              </span>
            </motion.span>
          ) : null}
        </AnimatePresence>
      </div>

      {/* Contenido */}
      <div className="flex min-w-0 flex-1 flex-col gap-1 p-4">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-x-1.5 text-xs font-bold uppercase sm:text-[11px] tracking-wide" style={{ color: cat.color }}>
              <cat.icon className="h-3.5 w-3.5" /> {cat.label}
              {dur ? <span className="font-semibold normal-case tracking-normal text-ink-400">· {dur}</span> : null}
            </p>
            <h4 className={cn("mt-0.5 line-clamp-2 text-[17px] font-bold sm:text-base leading-snug text-ink-900", activity.done ? "text-ink-400 line-through decoration-ink-300" : "")}>{activity.title}</h4>
          </div>
          <CheckCircle checked={activity.done} disabled={!canEdit} onToggle={() => toggle("activities", activity.id, "done", !activity.done)} />
        </div>
        {place && place.name !== activity.title ? (
          <p className="flex items-center gap-1 text-xs font-medium text-ink-500">
            <MapPin className="h-3 w-3 shrink-0 text-ink-300" /> <span className="truncate">{place.name}</span>
          </p>
        ) : !place && address ? (
          <p className="flex items-center gap-1 text-xs text-ink-400">
            <MapPin className="h-3 w-3 shrink-0" /> <span className="truncate">{address}</span>
          </p>
        ) : null}
        {activity.notes ? <p className="line-clamp-1 whitespace-pre-line text-sm text-ink-500">{activity.notes}</p> : null}
        <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1.5" onClick={(e) => e.stopPropagation()}>
          <TicketButton activity={activity} onMany={onOpen} hideEmpty={!PHOTO_ACTIVITY.has(activity.category)} className="!px-2.5 !py-1" />
          {activity.route ? (
            <button type="button" onClick={onOpen} title="Ver cómo llegar" className="rounded-full">
              <RouteBadge raw={activity.route} className="py-1" />
            </button>
          ) : null}
          {activity.cost != null ? <Badge className="bg-ink-900/5 text-ink-600">{money(activity.cost, data.trip.currency)}</Badge> : null}
          <span className="ml-auto flex items-center gap-1">
            {directions ? (
              <a
                href={directions}
                target="_blank"
                rel="noreferrer"
                className="grid h-8 w-8 place-items-center rounded-full bg-brand-50 text-brand-600 transition hover:bg-brand-100"
                aria-label="Cómo llegar"
                title="Cómo llegar"
              >
                <Navigation className="h-4 w-4" />
              </a>
            ) : null}
            <button
              type="button"
              onClick={onOpen}
              className="grid h-8 w-8 place-items-center rounded-full bg-ink-900/5 text-ink-500 transition hover:bg-ink-900/10 hover:text-ink-900"
              aria-label="Ver detalles"
              title="Ver detalles"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </span>
        </div>
      </div>
    </motion.div>
  );
}

/* ----------------------------------- Lugar ---------------------------------- */

/** Miniatura de 960 px (solo si la URL ya es una miniatura: la original es más grande) */
const TICKET_CATEGORIES = new Set(["sight", "museum", "tour"]);

const cardPhoto = (u: string) => (u.includes("/thumb/") ? u.replace(/\/\d+px-/, "/960px-") : u);

function ActionButton({
  icon: Icon,
  label,
  onClick,
  href,
  active,
  activeClass = "text-emerald-600",
  disabled,
}: {
  icon: LucideIcon;
  label: string;
  onClick?: () => void;
  href?: string | null;
  active?: boolean;
  activeClass?: string;
  disabled?: boolean;
}) {
  const cls = cn(
    "flex flex-1 flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold transition disabled:opacity-40",
    active ? activeClass : "text-ink-500 hover:bg-sand-50 hover:text-ink-900"
  );
  const inner = (
    <>
      <Icon className="h-[18px] w-[18px]" strokeWidth={active ? 2.6 : 2} />
      {label}
    </>
  );
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className={cls} onClick={(e) => e.stopPropagation()}>
      {inner}
    </a>
  ) : (
    <motion.button type="button" whileTap={{ scale: 0.92 }} onClick={onClick} disabled={disabled} className={cls}>
      {inner}
    </motion.button>
  );
}

export function PlaceCard({ place, onEdit, onPlan, onMap }: { place: Place; onEdit?: () => void; onPlan?: () => void; onMap?: () => void }) {
  const { data, canEdit, toggle } = useTrip();
  const cat = CATEGORIES[place.category] ?? CATEGORIES.other;
  const dest = data.destinations.find((d) => d.id === place.destination_id);
  const planned = data.activities.filter((a) => a.place_id === place.id).sort((a, b) => a.day.localeCompare(b.day));
  const dist = useGeo().distanceTo(place.lat, place.lng);
  const photo = usePlacePhoto(place.name, dest?.city ?? null);
  const directions = directionsUrl(place.lat, place.lng, place.address);

  return (
    <motion.div layout className="card group flex h-full flex-col overflow-hidden">
      {/* Portada */}
      <div
        className={cn("relative h-40 overflow-hidden transition sm:h-44", place.visited ? "saturate-[.65]" : "")}
        style={{
          background: photo
            ? 'linear-gradient(to top, rgb(15 23 42 / .82), rgb(15 23 42 / .15) 55%, rgb(15 23 42 / .25)), url("' + cardPhoto(photo).replace(/"/g, "%22") + '") center / cover no-repeat, ' + cat.color
            : "linear-gradient(135deg, " + cat.color + ", color-mix(in srgb, " + cat.color + " 55%, #0f172a))",
        }}
      >
        {photo ? null : (
          <>
            <div className="absolute inset-0 opacity-15 [background-image:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:16px_16px]" />
            <cat.icon className="absolute -right-4 -top-3 h-32 w-32 text-white/15 transition duration-500 group-hover:rotate-6 group-hover:scale-110" strokeWidth={1.3} />
          </>
        )}

        <div className="absolute inset-x-3 top-3 flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold shadow-soft" style={{ color: cat.color }}>
              <cat.icon className="h-3.5 w-3.5" /> {cat.label}
            </span>
            {place.must_go ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-amber-950 shadow-soft">
                <Star className="h-3.5 w-3.5 fill-amber-950" /> Imperdible
              </span>
            ) : null}
          </div>
          {canEdit && onEdit ? (
            <button
              onClick={onEdit}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-black/25 text-white backdrop-blur-md transition hover:bg-black/45"
              aria-label="Editar lugar"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>

        <AnimatePresence>
          {place.visited ? (
            <motion.span
              initial={{ scale: 0.5, opacity: 0, rotate: -12 }}
              animate={{ scale: 1, opacity: 1, rotate: -6 }}
              exit={{ scale: 0.5, opacity: 0 }}
              className="absolute right-3 top-12 inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-white shadow-soft"
            >
              <Check className="h-3.5 w-3.5" strokeWidth={3} /> Visitado
            </motion.span>
          ) : null}
        </AnimatePresence>

        <div className="absolute inset-x-4 bottom-3 text-white">
          <h4 className="line-clamp-2 font-display text-xl font-bold leading-tight drop-shadow">{place.name}</h4>
          <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-semibold text-white/90">
            {dest ? (
              <span className="inline-flex items-center gap-1.5">
                <Flag code={dest.country_code} size={11} /> {dest.city || countryName(dest.country_code)}
              </span>
            ) : null}
            {place.price_level ? (
              <span className="tracking-wider">
                {"$".repeat(place.price_level)}
                <span className="text-white/40">{"$".repeat(4 - place.price_level)}</span>
              </span>
            ) : null}
            {dist != null ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-500 px-2 py-0.5 text-white">
                <Navigation className="h-3 w-3" /> {fmtDistance(dist)}
              </span>
            ) : null}
          </p>
        </div>
      </div>

      {/* Detalles */}
      <div className="flex flex-1 flex-col gap-2 px-4 pb-3 pt-3">
        {place.visited && place.rating ? (
          <p className="flex gap-0.5">
            {Array.from({ length: 5 }).map((_, i) => (
              <Star key={i} className={cn("h-4 w-4", i < place.rating! ? "fill-amber-400 text-amber-400" : "text-ink-200")} />
            ))}
          </p>
        ) : null}
        {place.address ? (
          <p className="flex items-start gap-1.5 text-xs text-ink-400">
            <MapPin className="mt-px h-3.5 w-3.5 shrink-0" /> <span className="line-clamp-1">{place.address}</span>
          </p>
        ) : null}
        {place.notes ? <p className="line-clamp-2 whitespace-pre-line text-sm leading-snug text-ink-600">{place.notes}</p> : null}
        <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
          {planned.length ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-700">
              <CalendarCheck className="h-3.5 w-3.5" /> {planned.map((a) => fmtDate(a.day)).join(" · ")}
            </span>
          ) : null}
          {place.url ? (
            <a
              href={place.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-full bg-ink-900/5 px-2.5 py-1 text-[11px] font-bold text-ink-600 hover:bg-ink-900/10"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Sitio web
            </a>
          ) : null}
          {/* Entradas: solo donde tiene sentido (atracciones, museos, tours) o si ya hay alguna */}
          {TICKET_CATEGORIES.has(place.category) || docsFor(data, "places", place.id).length ? (
            <Attachments entityType="places" entityId={place.id} category="entry" compact className="ml-auto" />
          ) : null}
        </div>
      </div>

      {/* Acciones */}
      <div className="flex divide-x divide-ink-900/5 border-t border-ink-900/5">
        <ActionButton
          icon={place.visited ? CircleCheck : Circle}
          label={place.visited ? "Visitado" : "¿Ya fueron?"}
          active={place.visited}
          disabled={!canEdit}
          onClick={() => toggle("places", place.id, "visited", !place.visited)}
        />
        {canEdit && onPlan ? (
          <ActionButton icon={planned.length ? CalendarCheck : CalendarPlus} label={planned.length ? "Planeado" : "Planear"} active={!!planned.length} activeClass="text-teal-600" onClick={onPlan} />
        ) : null}
        {place.lat != null && onMap ? <ActionButton icon={MapIcon} label="Mapa" onClick={onMap} /> : null}
        {directions ? <ActionButton icon={Navigation} label="Ir" href={directions} active activeClass="text-brand-600 hover:bg-brand-50" /> : null}
      </div>
    </motion.div>
  );
}
