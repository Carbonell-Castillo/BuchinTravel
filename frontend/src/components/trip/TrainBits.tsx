"use client";

/** Tarjeta de tren/bus/ferry estilo boleto y su foto de destino. */
import { motion } from "motion/react";
import { Armchair, Check, Navigation, Pencil, Route, SquareStack, Star, TrainTrack } from "lucide-react";
import { createElement } from "react";
import { countdown, datePart, fmtDate, fmtTime, parseDateTime } from "@/lib/dates";
import { landmarkForText, landmarkPhotos } from "@/lib/covers";
import { cn } from "@/lib/format";
import { stationAt, trainMode, transitUrl } from "@/lib/trains";
import { destinationOn } from "@/lib/trip";
import type { Train } from "@/lib/types";
import { useNow } from "@/components/ui/hooks";
import { Attachments } from "./Attachments";
import { Passengers } from "./Passengers";
import { CopyChip } from "./cards";
import { useTrip } from "./TripContext";

const cardPhoto = (u: string) => (u.includes("/thumb/") ? u.replace(/\/\d+px-/, "/960px-") : u);

/** Foto de la ciudad de llegada (atracción curada) o del destino de ese día */
export function useTrainPhoto(t: Train): string | null {
  const { data } = useTrip();
  const byText = landmarkForText(t.to_city) ?? landmarkForText(t.to_station);
  if (byText) return byText.url;
  const day = datePart(t.arrive_at) ?? datePart(t.depart_at);
  const dest = day ? destinationOn(data, day) : undefined;
  return dest ? (landmarkPhotos([{ country_code: dest.country_code, city: dest.city }])[0]?.url ?? null) : null;
}

export const durationLabel = (t: Train) => {
  if (!t.arrive_at) return null;
  const m = Math.round((parseDateTime(t.arrive_at).getTime() - parseDateTime(t.depart_at).getTime()) / 60_000);
  if (m <= 0) return null;
  const h = Math.floor(m / 60);
  return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`;
};

const DETAILS = [
  ["platform", "Andén", TrainTrack],
  ["car", "Coche", SquareStack],
  ["seats", "Asiento", Armchair],
  ["seat_class", "Clase", Star],
] as const;

export function TrainCard({ train, onEdit, compact }: { train: Train; onEdit?: () => void; compact?: boolean }) {
  const now = useNow(30_000);
  const mode = trainMode(train);
  const dep = parseDateTime(train.depart_at);
  const past = (train.arrive_at ? parseDateTime(train.arrive_at) : dep).getTime() < now.getTime();
  const onboard = !past && dep.getTime() <= now.getTime();
  const soon = !past && !onboard && dep.getTime() - now.getTime() < 1000 * 60 * 60 * 48;
  const photo = useTrainPhoto(train);
  const duration = durationLabel(train);
  const arrDay = datePart(train.arrive_at);
  const details = DETAILS.filter(([k]) => train[k]);
  const toStation = `https://www.google.com/maps/dir/?${new URLSearchParams({ api: "1", destination: stationAt(train, "from"), travelmode: "transit" })}`;

  return (
    <motion.div layout className={cn("card relative overflow-hidden", past ? "opacity-75" : "")}>
      {/* Franja con la foto del destino */}
      <div
        className={cn("relative flex h-20 items-center gap-3 px-4", past ? "saturate-50" : "")}
        style={{ background: photo ? `linear-gradient(90deg, rgb(6 30 25 / .88), rgb(6 30 25 / .35)), url("${cardPhoto(photo).replace(/"/g, "%22")}") center / cover no-repeat, ${mode.color}` : mode.gradient }}
      >
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white shadow-soft" style={{ color: mode.color }}>
          {createElement(mode.icon, { className: "h-6 w-6" })}
        </span>
        <div className="min-w-0 flex-1 text-white">
          <p className="truncate text-[15px] font-bold leading-tight">{train.operator || mode.label}</p>
          <p className="truncate text-xs font-bold tracking-wide text-white/75">{train.number || mode.label}</p>
        </div>
        {past ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-white">
            <Check className="h-3 w-3" strokeWidth={3} /> Hecho
          </span>
        ) : onboard ? (
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold shadow-soft" style={{ color: mode.color }}>
            <span className="h-1.5 w-1.5 animate-pulse rounded-full" style={{ background: mode.color }} /> En camino
          </span>
        ) : soon ? (
          <span className="shrink-0 whitespace-nowrap rounded-full bg-brand-500 px-2.5 py-1 text-[11px] font-bold text-white shadow-soft">En {countdown(dep, now)}</span>
        ) : null}
        {onEdit ? (
          <button onClick={onEdit} className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25" aria-label="Editar">
            <Pencil className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {/* Ruta: estaciones */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 px-5 pb-4 pt-4">
        <div className="min-w-0">
          <p className="font-display text-2xl font-bold leading-tight text-ink-900 [overflow-wrap:anywhere] line-clamp-2 sm:text-[26px]">{train.from_station}</p>
          {train.from_city ? <p className="mt-0.5 truncate text-xs font-medium text-ink-400">{train.from_city}</p> : null}
          <p className="mt-2 text-base font-bold text-ink-800">{fmtTime(train.depart_at)}</p>
          <p className="text-xs first-letter:uppercase text-ink-400">{fmtDate(datePart(train.depart_at), { weekday: "short", day: "numeric", month: "short" })}</p>
        </div>
        <div className="flex w-12 flex-col items-center gap-1 sm:w-20">
          <div className="relative flex w-full items-center">
            <span className="h-2 w-2 rounded-full border-2 border-ink-300" />
            <span className="flex-1 border-t-2 border-dashed border-ink-200" />
            {createElement(mode.icon, { className: "h-5 w-5", style: { color: mode.color } })}
            <span className="flex-1 border-t-2 border-dashed border-ink-200" />
            <span className="h-2 w-2 rounded-full bg-ink-300" />
          </div>
          {duration ? <span className="whitespace-nowrap text-[10px] font-bold text-ink-400">{duration}</span> : null}
        </div>
        <div className="min-w-0 text-right">
          <p className="font-display text-2xl font-bold leading-tight text-ink-900 [overflow-wrap:anywhere] line-clamp-2 sm:text-[26px]">{train.to_station}</p>
          {train.to_city ? <p className="mt-0.5 truncate text-xs font-medium text-ink-400">{train.to_city}</p> : null}
          {train.arrive_at ? (
            <>
              <p className="mt-2 text-base font-bold text-ink-800">{fmtTime(train.arrive_at)}</p>
              <p className="text-xs first-letter:uppercase text-ink-400">{fmtDate(arrDay, { weekday: "short", day: "numeric", month: "short" })}</p>
            </>
          ) : null}
        </div>
      </div>

      {!compact ? (
        <>
          <div className="relative flex items-center">
            <span className="absolute -left-3 h-6 w-6 rounded-full bg-sand-100" />
            <span className="mx-5 flex-1 border-t-2 border-dotted border-ink-100" />
            <span className="absolute -right-3 h-6 w-6 rounded-full bg-sand-100" />
          </div>
          <div className="flex flex-col gap-3 px-5 pb-4 pt-4">
            {details.length ? (
              <div className={cn("grid gap-2", details.length >= 3 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2")}>
                {details.map(([k, label, Icon]) => (
                  <div key={k} className="rounded-2xl bg-sand-100 px-3 py-2.5">
                    <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-ink-400">
                      <Icon className="h-3.5 w-3.5" /> {label}
                    </p>
                    <p className="mt-0.5 truncate font-bold text-ink-900">{train[k]}</p>
                  </div>
                ))}
              </div>
            ) : null}
            {train.notes ? <p className="whitespace-pre-line text-sm text-ink-500">{train.notes}</p> : null}
            <div className="flex flex-wrap items-center gap-2">
              {train.booking_ref ? <CopyChip value={train.booking_ref} label="Reserva" /> : null}
              <Attachments entityType="trains" entityId={train.id} category="transport" compact className="ml-auto" />
            </div>
            <Passengers kind="train" parentId={train.id} />
          </div>
          {/* Acciones */}
          <div className="grid grid-cols-2 divide-x divide-ink-900/5 border-t border-ink-900/5">
            <a href={toStation} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 py-3 text-xs font-bold text-brand-600 transition hover:bg-brand-50">
              <Navigation className="h-4 w-4" /> A la estación
            </a>
            <a href={transitUrl(train)} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 py-3 text-xs font-semibold text-ink-500 transition hover:bg-sand-50 hover:text-ink-900">
              <Route className="h-4 w-4" /> Ruta y horarios
            </a>
          </div>
        </>
      ) : null}
    </motion.div>
  );
}
