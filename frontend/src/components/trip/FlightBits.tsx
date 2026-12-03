"use client";

/** Piezas visuales de vuelos: logo de aerolínea, foto del destino y "próximo vuelo" con cuenta regresiva. */
import { motion } from "motion/react";
import { Armchair, Building2, DoorOpen, Luggage, Navigation, Pencil, Plane, Ticket } from "lucide-react";
import { createElement, useState } from "react";
import { datePart, fmtDate, fmtTime, parseDateTime } from "@/lib/dates";
import { landmarkForText, landmarkPhotos } from "@/lib/covers";
import { cn } from "@/lib/format";
import { destinationOn, docsFor } from "@/lib/trip";
import type { Flight } from "@/lib/types";
import { useNow } from "@/components/ui/hooks";
import { useToast } from "@/components/ui/Toast";
import { openDocument } from "./Attachments";
import { useTrip } from "./TripContext";

/** Código IATA de la aerolínea a partir del número de vuelo ("KE 2104" → "KE") */
export const airlineCode = (f: Pick<Flight, "flight_number">) => f.flight_number?.trim().match(/^([A-Z0-9]{2})\s?\d/i)?.[1]?.toUpperCase() ?? null;

export function AirlineLogo({ flight, className }: { flight: Flight; className?: string }) {
  const code = airlineCode(flight);
  const [failed, setFailed] = useState(false);
  return (
    <span className={cn("grid shrink-0 place-items-center overflow-hidden rounded-xl bg-white text-sky-600 shadow-soft ring-1 ring-ink-900/5", className ?? "h-10 w-10")}>
      {code && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`https://pics.avs.io/96/96/${code}.png`} alt={flight.airline ?? code} className="h-[78%] w-[78%] object-contain" onError={() => setFailed(true)} loading="lazy" />
      ) : (
        <Plane className="h-1/2 w-1/2" />
      )}
    </span>
  );
}

/** Foto del destino del vuelo: la ciudad de llegada si la conocemos; si no, el destino de ese día */
export function useFlightPhoto(flight: Flight): string | null {
  const { data } = useTrip();
  const byText = landmarkForText(flight.to_city);
  if (byText) return byText.url;
  const day = datePart(flight.arrive_at) ?? datePart(flight.depart_at);
  const dest = day ? destinationOn(data, day) : undefined;
  return dest ? (landmarkPhotos([{ country_code: dest.country_code, city: dest.city }])[0]?.url ?? null) : null;
}

export const plusDays = (f: Flight) => {
  const a = datePart(f.arrive_at);
  const d = datePart(f.depart_at);
  return a && d && a !== d ? Math.round((parseDateTime(a).getTime() - parseDateTime(d).getTime()) / 86_400_000) : 0;
};

export const DETAIL_ICONS = { terminal: Building2, gate: DoorOpen, seats: Armchair, baggage: Luggage } as const;

/* --------------------------- Próximo vuelo --------------------------- */

function CountBox({ value, label }: { value: number; label: string }) {
  return (
    <div className="min-w-[3.5rem] rounded-2xl bg-white/15 px-2.5 py-2 text-center ring-1 ring-white/20 backdrop-blur-md">
      <motion.p key={value} initial={{ y: -6, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="font-display text-2xl font-bold leading-none sm:text-3xl">
        {value}
      </motion.p>
      <p className="mt-1 text-[10px] font-bold uppercase tracking-wider text-white/70">{label}</p>
    </div>
  );
}

export function NextFlightHero({ flight, onEdit, compact }: { flight: Flight; onEdit?: () => void; compact?: boolean }) {
  const { data } = useTrip();
  const toast = useToast();
  const now = useNow(30_000);
  const photo = useFlightPhoto(flight);
  const dep = parseDateTime(flight.depart_at);
  const ms = dep.getTime() - now.getTime();
  const boarding = ms <= 0;
  const days = Math.max(0, Math.floor(ms / 86_400_000));
  const hours = Math.max(0, Math.floor((ms % 86_400_000) / 3_600_000));
  const mins = Math.max(0, Math.floor((ms % 3_600_000) / 60_000));
  const docs = docsFor(data, "flights", flight.id);
  const extra = plusDays(flight);
  const airport = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${flight.from_code} airport ${flight.from_city ?? ""}`)}`;

  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="relative overflow-hidden rounded-[28px] text-white shadow-lift"
      style={{
        background: photo
          ? 'linear-gradient(to top, rgb(8 20 40 / .92), rgb(8 20 40 / .55) 50%, rgb(8 20 40 / .35)), url("' + photo.replace(/"/g, "%22") + '") center / cover no-repeat, #0c4a6e'
          : "linear-gradient(135deg, #0ea5e9, #1e3a8a)",
      }}
    >
      <div className={cn("relative flex flex-col gap-4 p-5", compact ? "" : "sm:p-7")}>
        {/* Encabezado */}
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold uppercase tracking-wider ring-1 ring-white/20 backdrop-blur-md">
            <Plane className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{boarding ? "¡Abordando!" : <><span className="min-[420px]:hidden">Vuelo</span><span className="hidden min-[420px]:inline">Próximo vuelo</span></>}</span>
          </span>
          <div className="flex min-w-0 items-center gap-2">
            <AirlineLogo flight={flight} className="h-9 w-9" />
            <div className="text-right leading-tight">
              <p className="max-w-[7rem] truncate text-sm font-bold min-[400px]:max-w-[9rem]">{flight.airline || "Vuelo"}</p>
              {flight.flight_number ? <p className="font-mono text-xs font-bold text-white/70">{flight.flight_number}</p> : null}
            </div>
            {onEdit ? (
              <button onClick={onEdit} className="ml-1 grid h-8 w-8 place-items-center rounded-full bg-white/15 hover:bg-white/25" aria-label="Editar vuelo">
                <Pencil className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Ruta */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <div className="min-w-0">
            <p className="font-display text-[2rem] font-bold leading-none tracking-wide min-[380px]:text-4xl sm:text-5xl">{flight.from_code}</p>
            <p className="mt-1 truncate text-xs font-semibold text-white/75">{flight.from_city}</p>
            <p className="mt-1 text-sm font-bold">{fmtTime(flight.depart_at)}</p>
          </div>
          <div className="flex w-12 items-center min-[380px]:w-16 sm:w-28">
            <span className="h-1.5 w-1.5 rounded-full bg-white/60" />
            <span className="flex-1 border-t-2 border-dashed border-white/40" />
            <motion.span animate={{ x: [0, 4, 0] }} transition={{ duration: 2.5, repeat: Infinity }}>
              <Plane className="h-5 w-5 rotate-45 fill-white" />
            </motion.span>
            <span className="flex-1 border-t-2 border-dashed border-white/40" />
            <span className="h-1.5 w-1.5 rounded-full bg-white" />
          </div>
          <div className="min-w-0 text-right">
            <p className="font-display text-[2rem] font-bold leading-none tracking-wide min-[380px]:text-4xl sm:text-5xl">{flight.to_code}</p>
            <p className="mt-1 truncate text-xs font-semibold text-white/75">{flight.to_city}</p>
            {flight.arrive_at ? (
              <p className="mt-1 text-sm font-bold">
                {fmtTime(flight.arrive_at)}
                {extra ? <sup className="ml-0.5 text-[10px] text-amber-300">+{extra}</sup> : null}
              </p>
            ) : null}
          </div>
        </div>

        {/* Cuenta regresiva */}
        {!boarding ? (
          <div className="flex flex-wrap items-end gap-2">
            {days ? <CountBox value={days} label={days === 1 ? "día" : "días"} /> : null}
            <CountBox value={hours} label="h" />
            <CountBox value={mins} label="min" />
            <p className="ml-1 pb-1 text-sm font-semibold first-letter:uppercase text-white/80">{fmtDate(datePart(flight.depart_at), { weekday: "long", day: "numeric", month: "long" })}</p>
          </div>
        ) : null}

        {/* Datos clave */}
        {flight.terminal || flight.gate || flight.seats ? (
          <div className="flex flex-wrap gap-2 text-sm">
            {(["terminal", "gate", "seats"] as const).map((k) =>
              flight[k] ? (
                <span key={k} className="inline-flex items-center gap-1.5 rounded-xl bg-black/25 px-3 py-1.5 font-semibold backdrop-blur-md">
                  {createElement(DETAIL_ICONS[k], { className: "h-4 w-4 text-white/70" })}
                  <span className="text-white/60">{k === "terminal" ? "Terminal" : k === "gate" ? "Puerta" : "Asientos"}</span> {flight[k]}
                </span>
              ) : null
            )}
          </div>
        ) : null}

        {/* Acciones */}
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => (docs.length ? openDocument(docs[0], toast.error) : toast.info("Adjunta el pase de abordar en la tarjeta del vuelo"))}
            className={cn("inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold transition", docs.length ? "bg-white text-ink-900 hover:bg-white/90" : "bg-white/15 text-white/80 hover:bg-white/20")}
          >
            <Ticket className="h-4.5 w-4.5" /> {docs.length ? "Pase de abordar" : "Sin pase aún"}
          </button>
          <a href={airport} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-2 rounded-2xl bg-brand-500 px-4 py-3 text-sm font-bold transition hover:bg-brand-600">
            <Navigation className="h-4.5 w-4.5" /> Al aeropuerto
          </a>
        </div>
      </div>
    </motion.section>
  );
}
