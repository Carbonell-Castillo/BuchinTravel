"use client";

import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, ArrowLeftRight, BedDouble, ChevronDown, CircleCheck, ClipboardPaste, Clock, ExternalLink, Link2, Coffee, Lightbulb, MapPin, Moon, Paperclip, Pin, Star, Sun, Sunrise, Ticket, UtensilsCrossed, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { countryName, COUNTRY_CURRENCY } from "@/lib/countries";
import { addDays, fmtDate, fmtTime, nights, timePart, todayISO, toInputDateTime } from "@/lib/dates";
import { addMinutes, guessCategory, guessExpenseCategory, minutesBetween, overlaps } from "@/lib/guess";
import { CATEGORIES, DEST_COLORS, EXPENSE_CATEGORIES, NOTE_COLORS } from "@/lib/theme";
import { activitiesOn, destinationOn, tripDays } from "@/lib/trip";
import { bookingPlatform, parseBookingLink, platformIcon, type ParsedBooking } from "@/lib/booking";
import { geocode, isMapsLink, resolveMapsLink, type MapsPlace } from "@/lib/maps";
import { Spinner } from "@/components/ui/Spinner";
import { cn, money } from "@/lib/format";
import type { Activity, Category, Destination, Expense, ExpenseCategory, Flight, Lodging, Note, Place, Train, TrainMode, TripDocument } from "@/lib/types";
import { api } from "@/lib/api";
import { convert, useRates } from "@/lib/rates";
import { useToast } from "@/components/ui/Toast";
import { TRAIN_MODES } from "@/lib/trains";
import { StationField, type StationValue } from "./StationField";
import { Avatar, Flag, IconTile } from "@/components/ui/Bits";
import { parseSplit, type SplitMode } from "@/lib/expenses";
import { DateField, DateRangeField, DateTimeField, TimeField } from "@/components/ui/DatePicker";
import { ChipSelect, Field, Input, Switch, Textarea } from "@/components/ui/Field";
import { ACCEPT, Attachments, DocIcon, openDocument, useUploader } from "./Attachments";
import { FormSheet, fieldErr } from "./FormSheet";
import { LocationPicker, type LocationValue } from "./LocationPicker";
import { CategoryGrid, CountryPicker, CurrencyPicker, currencySymbol, DayChips, DestinationChips, MemberChips, useTripCurrencies } from "./pickers";
import { useTrip } from "./TripContext";

export interface FormProps<T> {
  open: boolean;
  onClose: () => void;
  item: Partial<T> | null;
  /** Se llama con el registro guardado (p. ej. para vincular un boleto) */
  onSaved?: (row: unknown) => void | Promise<unknown>;
}

const num = (v: string) => (v.trim() === "" ? null : Number(v));

/** Centro aproximado para el mapa del selector: el último punto guardado del viaje */
function useFallbackCenter(): [number, number] | undefined {
  const { data } = useTrip();
  return useMemo(() => {
    const pts = [...data.places, ...data.lodgings].filter((p) => p.lat != null && p.lng != null);
    const p = pts[pts.length - 1];
    return p ? [p.lat!, p.lng!] : undefined;
  }, [data.places, data.lodgings]);
}

/** Sección plegable para los campos opcionales */
function More({ title, children, defaultOpen }: { title: string; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(!!defaultOpen);
  return (
    <div className="rounded-2xl ring-1 ring-ink-100">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between px-4 py-3 text-sm font-semibold text-ink-600">
        {title}
        <ChevronDown className={cn("h-4 w-4 transition", open ? "rotate-180" : "")} />
      </button>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="flex flex-col gap-4 px-4 pb-4">{children}</div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
function MoneyInput({ label, value, onChange, currency, big }: { label: string; value: string; onChange: (v: string) => void; currency: string; big?: boolean }) {
  const sym = currencySymbol(currency);
  return (
    <Field label={label}>
      <label className={cn("field flex cursor-text items-center gap-2 focus-within:border-brand-300 focus-within:ring-4 focus-within:ring-brand-100", big ? "py-3" : "")}>
        <span className={cn("shrink-0 font-bold text-ink-400", big ? "text-xl" : "text-sm")}>{sym}</span>
        <input
          type="number"
          inputMode="decimal"
          step="0.01"
          min="0"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="0"
          className={cn("w-full min-w-0 bg-transparent outline-none placeholder:text-ink-300", big ? "font-display text-3xl font-bold" : "")}
        />
      </label>
    </Field>
  );
}

/* ------------------------------ Destino ------------------------------ */

export function DestinationForm({ open, onClose, item, onSaved }: FormProps<Destination>) {
  const { data } = useTrip();
  const [f, setF] = useState({
    country_code: item?.country_code ?? "",
    city: item?.city ?? "",
    start_date: item?.start_date ?? "",
    end_date: item?.end_date ?? "",
    color: item?.color ?? DEST_COLORS[data.destinations.length % DEST_COLORS.length],
    notes: item?.notes ?? "",
  });
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));
  return (
    <FormSheet
      onSaved={onSaved}
      open={open}
      onClose={onClose}
      type="destinations"
      id={item?.id}
      title={item?.id ? "Editar destino" : "Agregar destino"}
      subtitle="Un país (y ciudad) con las fechas en que estarás ahí."
      what={`el destino ${f.city || countryName(f.country_code)}`}
      build={() => f}
    >
      {(err) => (
        <>
          {f.country_code ? (
            <motion.div layout className="flex items-center gap-4 rounded-3xl p-4 text-white shadow-soft" style={{ background: `linear-gradient(135deg, ${f.color}, ${f.color}cc)` }}>
              <Flag code={f.country_code} size={36} className="rounded-md ring-2 ring-white/60" />
              <div className="min-w-0">
                <p className="truncate font-display text-xl font-bold">{f.city || countryName(f.country_code)}</p>
                <p className="text-sm text-white/85">{f.city ? countryName(f.country_code) : ""}</p>
              </div>
            </motion.div>
          ) : null}
          <CountryPicker value={f.country_code} onChange={(v) => set("country_code", v)} error={fieldErr(err, "country_code")} />
          <Input label="Ciudad o región" value={f.city} onChange={(e) => set("city", e.target.value)} placeholder="Ej. Tokio, Toscana, Riviera Maya" />
          <DateRangeField
            label="¿Cuándo estarás ahí?"
            start={f.start_date || null}
            end={f.end_date || null}
            min={data.trip.start_date}
            max={data.trip.end_date}
            onChange={(s, e) => setF((p) => ({ ...p, start_date: s ?? "", end_date: e ?? "" }))}
            error={fieldErr(err, "end_date")}
          />
          <Field label="Color en el calendario">
            <div className="flex flex-wrap gap-2">
              {DEST_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => set("color", c)}
                  className={cn("h-9 w-9 rounded-full transition", f.color === c ? "scale-110 ring-4 ring-ink-900/15" : "")}
                  style={{ background: c }}
                  aria-label={c}
                />
              ))}
            </div>
          </Field>
          <Textarea label="Notas" value={f.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Visa, enchufes, propinas, frases útiles…" />
        </>
      )}
    </FormSheet>
  );
}
/* ------------------------------- Vuelo ------------------------------- */

export function FlightForm({ open, onClose, item, onSaved }: FormProps<Flight>) {
  const { data } = useTrip();
  const [f, setF] = useState({
    from_code: item?.from_code ?? "",
    from_city: item?.from_city ?? "",
    to_code: item?.to_code ?? "",
    to_city: item?.to_city ?? "",
    depart_at: toInputDateTime(item?.depart_at),
    arrive_at: toInputDateTime(item?.arrive_at),
    airline: item?.airline ?? "",
    flight_number: item?.flight_number ?? "",
    terminal: item?.terminal ?? "",
    gate: item?.gate ?? "",
    seats: item?.seats ?? "",
    booking_ref: item?.booking_ref ?? "",
    baggage: item?.baggage ?? "",
    notes: item?.notes ?? "",
  });
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));
  const swap = () => setF((p) => ({ ...p, from_code: p.to_code, from_city: p.to_city, to_code: p.from_code, to_city: p.from_city }));
  const code = (k: "from_code" | "to_code", placeholder: string, aria: string) => (
    <input
      className="w-full bg-transparent text-center font-display text-4xl font-bold uppercase tracking-widest text-ink-900 outline-none placeholder:text-ink-200"
      value={f[k]}
      onChange={(e) => set(k, e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
      placeholder={placeholder}
      maxLength={4}
      required
      aria-label={aria}
    />
  );
  return (
    <FormSheet
      onSaved={onSaved}
      open={open}
      onClose={onClose}
      type="flights"
      id={item?.id}
      title={item?.id ? "Editar vuelo" : "Agregar vuelo"}
      subtitle="Usa la hora local que aparece en tu boleto."
      what={`el vuelo ${f.flight_number || `${f.from_code} → ${f.to_code}`}`}
      build={() => f}
    >
      {(err) => (
        <>
          <div className="relative grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-3xl bg-[linear-gradient(135deg,#f6f3ee,#eef6ff)] p-4 ring-1 ring-ink-100">
            <div className="flex flex-col items-center gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-ink-400">Desde</span>
              {code("from_code", "MEX", "Código de aeropuerto de origen")}
              <input className="w-full bg-transparent text-center text-sm text-ink-600 outline-none placeholder:text-ink-300" value={f.from_city} onChange={(e) => set("from_city", e.target.value)} placeholder="Ciudad" />
            </div>
            <button type="button" onClick={swap} className="grid h-10 w-10 place-items-center rounded-full bg-white text-brand-500 shadow-soft transition hover:rotate-180" aria-label="Invertir origen y destino">
              <ArrowLeftRight className="h-4.5 w-4.5" />
            </button>
            <div className="flex flex-col items-center gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-ink-400">Hacia</span>
              {code("to_code", "MAD", "Código de aeropuerto de destino")}
              <input className="w-full bg-transparent text-center text-sm text-ink-600 outline-none placeholder:text-ink-300" value={f.to_city} onChange={(e) => set("to_city", e.target.value)} placeholder="Ciudad" />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <DateTimeField label="Salida (hora local)" value={f.depart_at} onChange={(v) => set("depart_at", v)} defaultTime="10:00" error={fieldErr(err, "depart_at")} />
            <DateTimeField label="Llegada (hora local)" value={f.arrive_at} onChange={(v) => set("arrive_at", v)} min={f.depart_at ? f.depart_at.slice(0, 10) : data.trip.start_date} defaultTime="12:00" clearable />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Aerolínea" value={f.airline} onChange={(e) => set("airline", e.target.value)} placeholder="Aeroméxico" />
            <Input label="No. de vuelo" value={f.flight_number} onChange={(e) => set("flight_number", e.target.value.toUpperCase())} placeholder="AM 001" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Input label="Terminal" value={f.terminal} onChange={(e) => set("terminal", e.target.value)} placeholder="1" />
            <Input label="Puerta" value={f.gate} onChange={(e) => set("gate", e.target.value)} placeholder="B12" />
            <Input label="Asientos" value={f.seats} onChange={(e) => set("seats", e.target.value)} placeholder="23A, 23B" />
          </div>
          <More title="Reservación, equipaje y notas" defaultOpen={!!(f.booking_ref || f.baggage || f.notes)}>
            <div className="grid grid-cols-2 gap-3">
              <Input label="Reservación (PNR)" value={f.booking_ref} onChange={(e) => set("booking_ref", e.target.value.toUpperCase())} placeholder="ABC123" />
              <Input label="Equipaje" value={f.baggage} onChange={(e) => set("baggage", e.target.value)} placeholder="1 maleta 23 kg" />
            </div>
            <Textarea label="Notas" value={f.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Escala, check-in en línea, llegar 3 h antes…" rows={2} />
          </More>
          {!item?.id ? <p className="flex items-start gap-1.5 px-1 text-xs text-ink-400"><Lightbulb className="h-3.5 w-3.5 shrink-0 text-amber-500" /> Después de guardar podrás adjuntar el boleto o pase de abordar (PDF o foto).</p> : null}
        </>
      )}
    </FormSheet>
  );
}

/* ----------------------------- Hospedaje ----------------------------- */

/* ------------------------------- Tren / bus / ferry ------------------------------- */

export function TrainForm({ open, onClose, item, onSaved }: FormProps<Train>) {
  const { data } = useTrip();
  const [f, setF] = useState({
    mode: (item?.mode ?? "train") as TrainMode,
    operator: item?.operator ?? "",
    number: item?.number ?? "",
    depart_at: toInputDateTime(item?.depart_at),
    arrive_at: toInputDateTime(item?.arrive_at),
    platform: item?.platform ?? "",
    car: item?.car ?? "",
    seats: item?.seats ?? "",
    seat_class: item?.seat_class ?? "",
    booking_ref: item?.booking_ref ?? "",
    notes: item?.notes ?? "",
  });
  const [from, setFrom] = useState<StationValue>({ station: item?.from_station ?? "", city: item?.from_city ?? "", lat: item?.from_lat ?? null, lng: item?.from_lng ?? null });
  const [to, setTo] = useState<StationValue>({ station: item?.to_station ?? "", city: item?.to_city ?? "", lat: item?.to_lat ?? null, lng: item?.to_lng ?? null });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const mode = TRAIN_MODES[f.mode];
  const day = f.depart_at ? f.depart_at.slice(0, 10) : null;
  // Sugerencias de estaciones dentro de los países del viaje
  const countries = Array.from(new Set(data.destinations.map((d) => d.country_code)));
  // Sugerencia: de la ciudad de hoy a la de mañana según los destinos
  const destFrom = day ? destinationOn(data, addDays(day, -1)) ?? destinationOn(data, day) : undefined;
  const destTo = day ? destinationOn(data, day) : undefined;
  const swap = () => {
    setFrom(to);
    setTo(from);
  };
  return (
    <FormSheet
      onSaved={onSaved}
      open={open}
      onClose={onClose}
      type="trains"
      id={item?.id}
      title={item?.id ? `Editar ${mode.label.toLowerCase()}` : "Agregar tren o traslado"}
      subtitle="Usa la hora local que aparece en tu boleto."
      what={`el ${mode.label.toLowerCase()} ${f.number || `${from.station} → ${to.station}`}`}
      build={() => ({
        ...f,
        from_station: from.station,
        from_city: from.city,
        from_lat: from.lat,
        from_lng: from.lng,
        to_station: to.station,
        to_city: to.city,
        to_lat: to.lat,
        to_lng: to.lng,
      })}
    >
      {(err) => (
        <>
          <ChipSelect
            value={f.mode}
            onChange={(v) => set("mode", v)}
            options={(Object.keys(TRAIN_MODES) as TrainMode[]).map((k) => ({ value: k, label: TRAIN_MODES[k].label, icon: TRAIN_MODES[k].icon }))}
          />
          <div className="relative grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2 rounded-3xl p-4 ring-1 ring-ink-100" style={{ background: `linear-gradient(135deg, #f6f3ee, color-mix(in srgb, ${mode.color} 10%, white))` }}>
            <StationField label="Desde" value={from} onChange={setFrom} placeholder={f.mode === "ferry" ? "Puerto" : "Estación"} countryCodes={countries} />
            <button type="button" onClick={swap} className="mt-6 grid h-10 w-10 place-items-center rounded-full bg-white text-brand-500 shadow-soft transition hover:rotate-180" aria-label="Invertir origen y destino">
              <ArrowLeftRight className="h-4.5 w-4.5" />
            </button>
            <StationField label="Hacia" value={to} onChange={setTo} placeholder={f.mode === "ferry" ? "Puerto" : "Estación"} countryCodes={countries} align="right" />
          </div>
          {fieldErr(err, "from_station") || fieldErr(err, "to_station") ? <p className="-mt-2 px-1 text-sm text-rose-600">{fieldErr(err, "from_station") || fieldErr(err, "to_station")}</p> : null}
          {!from.city && !to.city && destFrom && destTo && destFrom.id !== destTo.id ? (
            <button
              type="button"
              onClick={() => {
                setFrom((v) => ({ ...v, city: destFrom.city || countryName(destFrom.country_code) }));
                setTo((v) => ({ ...v, city: destTo.city || countryName(destTo.country_code) }));
              }}
              className="-mt-1 inline-flex items-center gap-1.5 self-start rounded-full bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-100"
            >
              <Lightbulb className="h-3.5 w-3.5" /> Ese día van de {destFrom.city || countryName(destFrom.country_code)} a {destTo.city || countryName(destTo.country_code)}
            </button>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <DateTimeField label="Salida (hora local)" value={f.depart_at} onChange={(v) => set("depart_at", v)} defaultTime="09:00" error={fieldErr(err, "depart_at")} />
            <DateTimeField label="Llegada (hora local)" value={f.arrive_at} onChange={(v) => set("arrive_at", v)} min={day ?? data.trip.start_date} defaultTime="12:00" clearable error={fieldErr(err, "arrive_at")} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Compañía" value={f.operator} onChange={(e) => set("operator", e.target.value)} placeholder={f.mode === "bus" ? "ALSA, ADO…" : f.mode === "ferry" ? "Naviera" : "JR, Renfe, Korail…"} />
            <Input label={f.mode === "bus" ? "No. de bus" : f.mode === "ferry" ? "Barco" : "Tren"} value={f.number} onChange={(e) => set("number", e.target.value)} placeholder={f.mode === "highspeed" ? "Nozomi 225" : "Número o nombre"} />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Input label={f.mode === "bus" ? "Andén" : f.mode === "ferry" ? "Muelle" : "Andén / vía"} value={f.platform} onChange={(e) => set("platform", e.target.value)} placeholder="14" />
            <Input label={f.mode === "ferry" ? "Cubierta" : "Coche"} value={f.car} onChange={(e) => set("car", e.target.value)} placeholder="7" />
            <Input label="Asientos" value={f.seats} onChange={(e) => set("seats", e.target.value)} placeholder="12A, 12B" />
          </div>
          <More title="Clase, reservación y notas" defaultOpen={!!(f.seat_class || f.booking_ref || f.notes)}>
            <div className="grid grid-cols-2 gap-3">
              <Input label="Clase" value={f.seat_class} onChange={(e) => set("seat_class", e.target.value)} placeholder="Turista, Green Car…" />
              <Input label="Reservación" value={f.booking_ref} onChange={(e) => set("booking_ref", e.target.value.toUpperCase())} placeholder="ABC123" />
            </div>
            <Textarea label="Notas" value={f.notes} onChange={(e) => set("notes", e.target.value)} placeholder="JR Pass, asiento reservado, cambiar en Nagoya…" rows={2} />
          </More>
          {!item?.id ? (
            <p className="flex items-start gap-1.5 px-1 text-xs text-ink-400">
              <Lightbulb className="h-3.5 w-3.5 shrink-0 text-amber-500" /> Escribe la estación y elige la sugerencia para ubicarla en el mapa. Después de guardar puedes adjuntar el boleto.
            </p>
          ) : null}
        </>
      )}
    </FormSheet>
  );
}

/** Enlace de Airbnb, Booking… arriba del formulario: se pega y llena nombre y fechas */
function BookingLinkField({
  value,
  onChange,
  onParsed,
  onMaps,
  error,
}: {
  value: string;
  onChange: (v: string) => void;
  onParsed: (b: ParsedBooking) => void;
  onMaps: (m: MapsPlace) => void;
  error?: string | null;
}) {
  const [filled, setFilled] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const platform = bookingPlatform(value);
  const apply = (text: string) => {
    // Enlace de Google Maps: llena la ubicación (no es el enlace de la reserva)
    if (isMapsLink(text)) {
      setBusy(true);
      setFilled(null);
      resolveMapsLink(text)
        .then((m) => {
          if (m) {
            onMaps(m);
            setFilled(m.lat != null ? `Ubicación${m.name ? ` de «${m.name}»` : ""} tomada de Google Maps` : null);
          } else setFilled(null);
        })
        .finally(() => setBusy(false));
      return;
    }
    const b = parseBookingLink(text);
    if (!b) {
      onChange(text.trim());
      setFilled(null);
      return;
    }
    onParsed(b);
    const got = [b.name ? "nombre" : null, b.checkIn ? "fechas" : null].filter(Boolean);
    setFilled(got.length ? `Tomamos ${got.join(" y ")} del enlace` : null);
  };
  const paste = async () => {
    try {
      const t = await navigator.clipboard.readText();
      if (t) apply(t);
    } catch {
      /* sin permiso para leer el portapapeles */
    }
  };
  return (
    <div className={cn("rounded-2xl p-3 ring-1 transition", platform ? "bg-white ring-2" : "bg-sand-50 ring-ink-100")} style={platform ? { ["--tw-ring-color" as string]: `color-mix(in srgb, ${platform.color} 45%, transparent)` } : undefined}>
      <div className="mb-2 flex items-center gap-2">
        {platform ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={platformIcon(platform)} alt="" className="h-6 w-6 rounded-md bg-white" />
        ) : (
          <span className="grid h-6 w-6 place-items-center rounded-md bg-white text-ink-400 shadow-soft">
            <Link2 className="h-3.5 w-3.5" />
          </span>
        )}
        <p className="min-w-0 flex-1 text-sm font-bold text-ink-800">{platform ? `Reserva en ${platform.label}` : "Enlace de la reserva o de Maps"}</p>
        {busy ? <Spinner className="h-4 w-4 text-ink-300" /> : null}
        {value ? (
          <a href={value} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-brand-600 hover:underline">
            Abrir <ExternalLink className="h-3 w-3" />
          </a>
        ) : null}
      </div>
      <div className="flex gap-2">
        <input
          type="url"
          inputMode="url"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setFilled(null);
          }}
          onPaste={(e) => {
            const t = e.clipboardData.getData("text");
            if (t) {
              e.preventDefault();
              apply(t);
            }
          }}
          onBlur={() => {
            const b = value ? parseBookingLink(value) : null;
            if (b && b.url !== value) apply(value);
          }}
          placeholder="Pega el enlace de Airbnb, Booking o Google Maps"
          className="h-11 min-w-0 flex-1 rounded-xl bg-white px-3 text-sm text-ink-800 ring-1 ring-ink-100 outline-none placeholder:text-ink-300 focus:ring-2 focus:ring-brand-300"
        />
        {value ? (
          <button type="button" onClick={() => apply("")} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white text-ink-400 ring-1 ring-ink-100 hover:text-ink-700" aria-label="Quitar enlace">
            <X className="h-4 w-4" />
          </button>
        ) : (
          <button type="button" onClick={paste} className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-ink-900 px-3.5 text-sm font-bold text-white hover:bg-ink-800">
            <ClipboardPaste className="h-4 w-4" /> Pegar
          </button>
        )}
      </div>
      {error ? <p className="mt-1.5 px-1 text-sm text-rose-600">{error}</p> : filled ? (
        <p className="mt-1.5 flex items-center gap-1 px-1 text-xs font-semibold text-emerald-700">
          <CircleCheck className="h-3.5 w-3.5" /> {filled}
        </p>
      ) : !value ? (
        <p className="mt-1.5 px-1 text-xs text-ink-400">Llenamos por ti el nombre, las fechas o la ubicación que traiga el enlace.</p>
      ) : null}
    </div>
  );
}

export function LodgingForm({ open, onClose, item, onSaved }: FormProps<Lodging>) {
  const { data } = useTrip();
  const center = useFallbackCenter();
  const [f, setF] = useState({
    name: item?.name ?? "",
    destination_id: item?.destination_id ? String(item.destination_id) : "",
    check_in: toInputDateTime(item?.check_in),
    check_out: toInputDateTime(item?.check_out),
    confirmation: item?.confirmation ?? "",
    phone: item?.phone ?? "",
    url: item?.url ?? "",
    cost: item?.cost != null ? String(item.cost) : "",
    notes: item?.notes ?? "",
  });
  const [loc, setLoc] = useState<LocationValue>({ address: item?.address ?? "", lat: item?.lat ?? null, lng: item?.lng ?? null });
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));
  const dest = data.destinations.find((d) => String(d.id) === f.destination_id);
  const n = nights(f.check_in || null, f.check_out || null);

  const pickDest = (v: string) => {
    const d = data.destinations.find((x) => String(x.id) === v);
    setF((p) => ({
      ...p,
      destination_id: v,
      // Propone las fechas del destino si aún no hay
      check_in: p.check_in || (d?.start_date ? `${d.start_date}T15:00` : ""),
      check_out: p.check_out || (d?.end_date ? `${d.end_date}T11:00` : ""),
    }));
  };

  return (
    <FormSheet
      onSaved={onSaved}
      open={open}
      onClose={onClose}
      type="lodgings"
      id={item?.id}
      title={item?.id ? "Editar hospedaje" : "Agregar hospedaje"}
      what={`el hospedaje ${f.name}`}
      build={() => ({ ...f, ...loc, cost: num(f.cost), destination_id: f.destination_id || null })}
    >
      {(err) => (
        <>
          <BookingLinkField
            value={f.url}
            error={fieldErr(err, "url")}
            onChange={(v) => set("url", v)}
            onMaps={(m) => {
              if (m.lat != null) setLoc({ address: m.address ?? loc.address, lat: m.lat, lng: m.lng });
              if (m.name) setF((p) => ({ ...p, name: p.name || m.name! }));
            }}
            onParsed={(b) =>
              setF((p) => ({
                ...p,
                url: b.url,
                name: p.name || b.name || "",
                destination_id: p.destination_id || (b.checkIn ? String(destinationOn(data, b.checkIn)?.id ?? "") : ""),
                check_in: b.checkIn ? `${b.checkIn}T${p.check_in.match(/[T ](\d{2}:\d{2})/)?.[1] ?? "15:00"}` : p.check_in,
                check_out: b.checkOut ? `${b.checkOut}T${p.check_out.match(/[T ](\d{2}:\d{2})/)?.[1] ?? "11:00"}` : p.check_out,
              }))
            }
          />
          <Input label="Nombre" value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Hotel, Airbnb, casa de…" required error={fieldErr(err, "name")} />
          <DestinationChips value={f.destination_id} onChange={pickDest} />
          <div className="grid gap-3 sm:grid-cols-2">
            <DateTimeField label="Check-in" value={f.check_in} onChange={(v) => set("check_in", v)} defaultTime="15:00" clearable />
            <DateTimeField label="Check-out" value={f.check_out} onChange={(v) => set("check_out", v)} min={f.check_in ? f.check_in.slice(0, 10) : null} defaultTime="11:00" clearable error={fieldErr(err, "check_out")} />
          </div>
          {n != null ? (
            <p className="-mt-1 flex items-center gap-1.5 px-1 text-sm font-semibold text-ink-500">
              <Moon className="h-4 w-4" /> {n} {n === 1 ? "noche" : "noches"}
            </p>
          ) : null}
          <LocationPicker value={loc} onChange={setLoc} onName={(n) => setF((p) => ({ ...p, name: p.name || n }))} countryCode={dest?.country_code} fallbackCenter={center} icon={BedDouble} color="#2563eb" placeholderQuery={f.name || undefined} />
          <More title="Confirmación, contacto y costo" defaultOpen={!!(f.confirmation || f.phone || f.cost)}>
            <div className="grid grid-cols-2 gap-3">
              <Input label="Confirmación" value={f.confirmation} onChange={(e) => set("confirmation", e.target.value)} placeholder="HMX12345" />
              <Input label="Teléfono" type="tel" value={f.phone} onChange={(e) => set("phone", e.target.value)} placeholder="+81 3 1234 5678" />
            </div>
            <MoneyInput label={`Costo total (${data.trip.currency})`} value={f.cost} onChange={(v) => set("cost", v)} currency={data.trip.currency} />
          </More>
          <Textarea label="Notas" value={f.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Código de la puerta, wifi, desayuno incluido…" rows={2} />
        </>
      )}
    </FormSheet>
  );
}

/* ------------------------------- Lugar ------------------------------- */

/** Etiquetas rápidas para baños y lugares para dejar la maleta (se guardan en la primera línea de las notas) */
const SERVICE_TAGS: Partial<Record<Category, string[]>> = {
  restroom: ["Gratis", "De pago", "Accesible", "Cambiador", "Limpio", "En estación", "En centro comercial", "Abierto 24 h"],
  luggage: ["Lockers", "Consigna", "En el hotel", "Servicio (Bounce, ecbo…)", "Maletas grandes", "Acepta tarjeta", "Abierto 24 h"],
};
const isService = (c: Category) => c === "restroom" || c === "luggage";

/** "Gratis · Accesible\nPiso 2" → etiquetas conocidas + el resto de la nota */
function splitServiceNotes(notes: string, category: Category): { tags: string[]; rest: string } {
  const known = SERVICE_TAGS[category] ?? [];
  const [first, ...more] = notes.split("\n");
  const parts = first.split(" · ").map((s) => s.trim()).filter(Boolean);
  if (parts.length && parts.every((p) => known.includes(p))) return { tags: parts, rest: more.join("\n") };
  return { tags: [], rest: notes };
}

export function PlaceForm({ open, onClose, item, onSaved }: FormProps<Place>) {
  const center = useFallbackCenter();
  const { data } = useTrip();
  const initialCat = (item?.category ?? "food") as Category;
  const [tags, setTags] = useState<string[]>(() => splitServiceNotes(item?.notes ?? "", initialCat).tags);
  const [f, setF] = useState({
    name: item?.name ?? "",
    category: (item?.category ?? "food") as Category,
    destination_id: item?.destination_id ? String(item.destination_id) : "",
    url: item?.url ?? "",
    price_level: item?.price_level ?? null,
    must_go: item?.must_go ?? false,
    visited: item?.visited ?? false,
    rating: item?.rating ?? null,
    notes: splitServiceNotes(item?.notes ?? "", initialCat).rest,
  });
  const [loc, setLoc] = useState<LocationValue>({ address: item?.address ?? "", lat: item?.lat ?? null, lng: item?.lng ?? null });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const dest = data.destinations.find((d) => String(d.id) === f.destination_id);
  const cat = CATEGORIES[f.category];
  const service = isService(f.category);
  const serviceTags = SERVICE_TAGS[f.category] ?? [];
  const location = (
    <LocationPicker
      value={loc}
      onChange={setLoc}
      onName={(n) => setF((p) => ({ ...p, name: p.name || n }))}
      countryCode={dest?.country_code}
      fallbackCenter={center}
      icon={cat.icon}
      color={cat.color}
      placeholderQuery={f.name || undefined}
      label={service ? "¿Dónde está?" : "Ubicación"}
    />
  );
  return (
    <FormSheet
      onSaved={onSaved}
      open={open}
      onClose={onClose}
      type="places"
      id={item?.id}
      title={item?.id ? "Editar lugar" : f.category === "restroom" ? "Guardar un baño" : f.category === "luggage" ? "Dónde dejar la maleta" : "Guardar lugar"}
      subtitle={service ? "Usa tu ubicación, pega el enlace de Google Maps o toca el mapa. Lo verás en el mapa y en \"Baños cerca\" / \"Guardar maleta\"." : "Restaurantes, cafés, atracciones… todo lo que no te quieres perder."}
      what={`el lugar ${f.name}`}
      build={() => ({
        ...f,
        ...loc,
        destination_id: f.destination_id || null,
        rating: f.visited ? f.rating : null,
        notes: service ? [tags.filter((t) => serviceTags.includes(t)).join(" · "), f.notes.trim()].filter(Boolean).join("\n") : f.notes,
      })}
    >
      {(err) => (
        <>
          {/* En baños y maletas lo importante es dónde está: la ubicación va primero */}
          {service ? location : null}
          <Input
            label="Nombre"
            value={f.name}
            onChange={(e) => set("name", e.target.value)}
            placeholder={f.category === "restroom" ? "Ej. Baño del centro comercial, piso 2" : f.category === "luggage" ? "Ej. Lockers salida sur de la estación" : "Ej. Ichiran Ramen Shibuya"}
            required
            error={fieldErr(err, "name")}
          />
          <CategoryGrid value={f.category} onChange={(v) => set("category", v)} layoutId="place-cat" />
          {service ? (
            <Field label="Detalles rápidos">
              <div className="flex flex-wrap gap-1.5">
                {serviceTags.map((t) => {
                  const on = tags.includes(t);
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTags((prev) => (on ? prev.filter((x) => x !== t) : [...prev, t]))}
                      className={cn("inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold ring-1 transition", on ? "bg-ink-900 text-white ring-ink-900" : "bg-white text-ink-600 ring-ink-900/10 hover:ring-brand-300")}
                    >
                      {on ? <CircleCheck className="h-3.5 w-3.5" /> : null}
                      {t}
                    </button>
                  );
                })}
              </div>
            </Field>
          ) : null}
          <DestinationChips value={f.destination_id} onChange={(v) => set("destination_id", v)} />
          {service ? null : location}
          {service ? null : (
          <Field label="Precio">
            <div className="flex gap-2">
              {[1, 2, 3, 4].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => set("price_level", f.price_level === n ? null : n)}
                  className={cn("h-10 flex-1 rounded-2xl text-sm font-bold transition", f.price_level === n ? "bg-ink-900 text-white" : "bg-sand-50 text-ink-400 ring-1 ring-ink-100 hover:bg-white")}
                >
                  {"$".repeat(n)}
                </button>
              ))}
            </div>
          </Field>
          )}
          {service ? null : (
          <div className="grid gap-2 sm:grid-cols-2">
            <Switch checked={f.must_go} onChange={(v) => set("must_go", v)} label={<span className="inline-flex items-center gap-1.5"><Star className="h-4 w-4 fill-amber-400 text-amber-400" /> Imperdible</span>} description="Aparece primero." />
            <Switch checked={f.visited} onChange={(v) => set("visited", v)} label={<span className="inline-flex items-center gap-1.5"><CircleCheck className="h-4 w-4 text-emerald-600" /> Ya fuimos</span>} />
          </div>
          )}
          {f.visited && !service ? (
            <Field label="¿Qué tal estuvo?">
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" onClick={() => set("rating", n)} className="p-1" aria-label={`${n} estrellas`}>
                    <Star className={cn("h-8 w-8 transition", (f.rating ?? 0) >= n ? "fill-amber-400 text-amber-400" : "text-ink-200")} />
                  </button>
                ))}
              </div>
            </Field>
          ) : null}
          {service ? null : <Input label="Enlace (Google Maps, web, Instagram…)" value={f.url} onChange={(e) => set("url", e.target.value)} placeholder="https://…" error={fieldErr(err, "url")} />}
          <Textarea
            label="Notas"
            value={f.notes}
            onChange={(e) => set("notes", e.target.value)}
            placeholder={f.category === "restroom" ? "Piso, junto a qué tienda, código de la puerta…" : f.category === "luggage" ? "Horario, precio por día, tamaño de los lockers…" : "Qué pedir, horario, reservar antes…"}
            rows={2}
          />
        </>
      )}
    </FormSheet>
  );
}

/* -------------------- Actividad (composer del itinerario) -------------------- */

const TIME_PRESETS = [
  { label: "Desayuno", icon: Coffee, time: "08:30" },
  { label: "Mañana", icon: Sunrise, time: "10:00" },
  { label: "Comida", icon: UtensilsCrossed, time: "14:00" },
  { label: "Tarde", icon: Sun, time: "17:00" },
  { label: "Cena", icon: Moon, time: "20:00" },
];
const DURATIONS = [30, 60, 90, 120, 180, 240];
const durLabel = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)}½ h` : `${m / 60} h`);

export function ActivityForm({
  open,
  onClose,
  item,
  onSaved,
  documentIds,
}: FormProps<Activity> & {
  /** Archivos ya subidos (p. ej. desde el asistente) que se vinculan al guardar */
  documentIds?: number[];
}) {
  const { data, refresh } = useTrip();
  const toast = useToast();
  const [linkDocs, setLinkDocs] = useState<number[]>(() => (documentIds ?? []).filter((id) => !data.documents.find((d) => d.id === id)?.entity_type));
  const pendingDocs = linkDocs.map((id) => data.documents.find((d) => d.id === id)).filter((d): d is TripDocument => !!d);
  const center = useFallbackCenter();
  const days = tripDays(data);
  const today = todayISO();
  const [f, setF] = useState({
    day: item?.day ?? (days.includes(today) ? today : (days.find((d) => d >= today) ?? days[0] ?? today)),
    start_time: timePart(item?.start_time) ?? "",
    end_time: timePart(item?.end_time) ?? "",
    title: item?.title ?? "",
    category: (item?.category ?? "sight") as Category,
    place_id: item?.place_id ? String(item.place_id) : "",
    cost: item?.cost != null ? String(item.cost) : "",
    notes: item?.notes ?? "",
  });
  const [catTouched, setCatTouched] = useState(!!item?.category);
  const [loc, setLoc] = useState<LocationValue>({ address: item?.address ?? "", lat: item?.lat ?? null, lng: item?.lng ?? null });
  const [otherDay, setOtherDay] = useState(!!item?.day && !days.includes(item.day));
  const [customTime, setCustomTime] = useState(!!f.start_time && !TIME_PRESETS.some((p) => p.time === f.start_time));
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const [tickets, setTickets] = useState<File[]>([]);
  const ticketInput = useRef<HTMLInputElement>(null);
  const { upload } = useUploader();

  const place = data.places.find((p) => String(p.id) === f.place_id);
  const dest = destinationOn(data, f.day);
  const cat = CATEGORIES[f.category];
  const dayIndex = days.indexOf(f.day);
  const duration = f.start_time && f.end_time ? minutesBetween(f.start_time, f.end_time) : null;
  const clashes = overlaps(activitiesOn(data, f.day), f.start_time || null, f.end_time || null, item?.id);

  // Lugares sugeridos: primero los del destino de ese día y los que no han visitado
  const suggestions = useMemo(() => {
    const q = f.title.trim().toLowerCase();
    return [...data.places]
      .filter((p) => !q || q.length < 2 || p.name.toLowerCase().includes(q))
      .sort((a, b) => Number(b.destination_id === dest?.id) - Number(a.destination_id === dest?.id) || Number(a.visited) - Number(b.visited) || Number(b.must_go) - Number(a.must_go))
      .slice(0, 12);
  }, [data.places, f.title, dest?.id]);

  const onTitle = (v: string) => {
    setF((p) => {
      const guess = !catTouched && !p.place_id ? guessCategory(v) : null;
      return { ...p, title: v, category: guess ?? p.category };
    });
  };

  const pickPlace = (p: Place) => {
    setF((prev) => ({ ...prev, place_id: String(p.id), title: prev.title && prev.title !== place?.name ? prev.title : p.name, category: p.category }));
    setCatTouched(true);
  };

  const setStart = (t: string | null) => {
    setF((p) => {
      const dur = p.start_time && p.end_time ? minutesBetween(p.start_time, p.end_time) : null;
      return { ...p, start_time: t ?? "", end_time: t ? (dur && dur > 0 ? addMinutes(t, dur) : p.end_time && p.end_time > t ? p.end_time : "") : "" };
    });
  };

  const whenLabel = [
    dayIndex >= 0 ? `Día ${dayIndex + 1}` : null,
    fmtDate(f.day, { weekday: "short", day: "numeric", month: "short" }),
    f.start_time ? `${fmtTime(f.start_time)}${f.end_time ? ` – ${fmtTime(f.end_time)}` : ""}` : "Sin hora",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <FormSheet
      open={open}
      onClose={onClose}
      type="activities"
      id={item?.id}
      size="lg"
      title={item?.id ? "Editar actividad" : "Nueva actividad"}
      what={`la actividad ${f.title}`}
      submitLabel={item?.id ? "Guardar cambios" : dayIndex >= 0 ? `Agregar al día ${dayIndex + 1}` : "Agregar al itinerario"}
      build={() => ({ ...f, ...(f.place_id ? { address: null, lat: null, lng: null } : loc), place_id: f.place_id || null, cost: num(f.cost) })}
      onSaved={async (row) => {
        const saved = row as Activity;
        // Dirección escrita sin elegir punto en el mapa: se ubica para que salga en el mapa
        if (saved?.id && saved.lat == null && !saved.place_id && saved.address?.trim()) {
          const d = destinationOn(data, saved.day);
          const at = await geocode([saved.address, d?.city ? `${saved.title}, ${d.city}` : null, d?.city ? `${saved.address}, ${d.city}` : null], d?.country_code);
          if (at) {
            try {
              await api(`resource.php?type=activities&id=${saved.id}`, { method: "PUT", body: at });
              await refresh();
            } catch {
              /* opcional */
            }
          }
        }
        // Entradas que ya estaban subidas (asistente, "Desde boleto"): se vinculan a la actividad
        if (pendingDocs.length && saved?.id) {
          for (const [n, d] of pendingDocs.entries()) {
            try {
              await api(`files.php?id=${d.id}`, {
                method: "PUT",
                body: { entity_type: "activities", entity_id: saved.id, category: "entry", label: `Entrada · ${saved.title}${pendingDocs.length > 1 ? ` (${n + 1})` : ""}`.slice(0, 150) },
              });
            } catch {
              /* el vínculo es opcional */
            }
          }
          await refresh();
        }
        if (tickets.length && saved?.id) {
          await upload(tickets, { category: "entry", entity_type: "activities", entity_id: saved.id, label: tickets.length === 1 ? `Entrada · ${saved.title}` : undefined });
        }
        await onSaved?.(row);
      }}
    >
      {(err) => (
        <>
          {/* Vista previa en vivo */}
          <motion.div layout className="relative overflow-hidden rounded-3xl p-4" style={{ background: `linear-gradient(135deg, ${cat.color}22, ${cat.color}08)` }}>
            <div className="flex items-center gap-3">
              <motion.div key={f.category} initial={{ scale: 0.6, rotate: -15 }} animate={{ scale: 1, rotate: 0 }} className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white shadow-soft" style={{ color: cat.color }}>
                <cat.icon className="h-7 w-7" strokeWidth={2.1} />
              </motion.div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold" style={{ color: cat.color }}>
                  {whenLabel}
                </p>
                <textarea
                  value={f.title}
                  onChange={(e) => onTitle(e.target.value.replace(/\n/g, " "))}
                  onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                  placeholder="¿Qué van a hacer?"
                  required
                  rows={1}
                  maxLength={160}
                  ref={(el) => {
                    if (el) {
                      el.style.height = "auto";
                      el.style.height = `${el.scrollHeight}px`;
                    }
                  }}
                  className="block w-full resize-none overflow-hidden bg-transparent font-display text-xl font-bold leading-tight text-ink-900 outline-none placeholder:text-ink-300 sm:text-2xl"
                  aria-label="Título de la actividad"
                />
                <p className="truncate text-xs font-medium text-ink-500">
                  {place || loc.address ? (
                    <span className="inline-flex max-w-full items-center gap-1">
                      <MapPin className="h-3 w-3 shrink-0" /> <span className="truncate">{place ? place.name : loc.address}</span>
                    </span>
                  ) : dest ? (
                    <span className="inline-flex items-center gap-1">
                      <Flag code={dest.country_code} size={10} /> {dest.city || countryName(dest.country_code)}
                    </span>
                  ) : (
                    "Sin ubicación"
                  )}
                </p>
              </div>
            </div>
            {fieldErr(err, "title") ? <p className="mt-2 text-xs font-semibold text-rose-600">{fieldErr(err, "title")}</p> : null}
          </motion.div>

          {/* Lugares guardados */}
          {data.places.length && !place ? (
            <Field label={f.title.trim().length >= 2 && suggestions.length ? "¿Es alguno de tus lugares?" : "O elige de tus lugares guardados"}>
              <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                {(suggestions.length ? suggestions : data.places.slice(0, 12)).map((p) => {
                  const pc = CATEGORIES[p.category] ?? CATEGORIES.other;
                  return (
                    <motion.button
                      key={p.id}
                      type="button"
                      whileTap={{ scale: 0.95 }}
                      onClick={() => pickPlace(p)}
                      className="flex w-40 shrink-0 items-center gap-2 rounded-2xl bg-white p-2 pr-3 text-left shadow-soft ring-1 ring-ink-900/5 transition hover:ring-brand-300"
                    >
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl" style={{ background: `${pc.color}18`, color: pc.color }}>
                        <pc.icon className="h-4.5 w-4.5" strokeWidth={2.1} />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-bold text-ink-800">{p.name}</span>
                        <span className="block truncate text-[11px] text-ink-400">{p.visited ? "Visitado" : p.must_go ? "Imperdible" : pc.label}</span>
                      </span>
                    </motion.button>
                  );
                })}
              </div>
            </Field>
          ) : null}

          <CategoryGrid
            value={f.category}
            onChange={(v) => {
              set("category", v);
              setCatTouched(true);
            }}
            layoutId="activity-cat"
          />

          {/* Día */}
          {days.length && !otherDay ? (
            <div>
              <DayChips value={f.day} onChange={(v) => set("day", v)} />
              <button type="button" onClick={() => setOtherDay(true)} className="mt-1 px-1 text-xs font-semibold text-ink-400 hover:text-ink-700">
                Otra fecha fuera del viaje…
              </button>
            </div>
          ) : (
            <DateField label="¿Qué día?" value={f.day} onChange={(v) => v && set("day", v)} error={fieldErr(err, "day")} />
          )}

          {/* Hora */}
          <Field label="¿A qué hora?">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setCustomTime(false);
                  setStart(null);
                }}
                className={cn("rounded-full px-3.5 py-2 text-sm font-semibold transition", !f.start_time && !customTime ? "bg-ink-900 text-white" : "bg-sand-50 text-ink-600 ring-1 ring-ink-100 hover:bg-white")}
              >
                Sin hora
              </button>
              {TIME_PRESETS.map((p) => (
                <button
                  key={p.time}
                  type="button"
                  onClick={() => {
                    setCustomTime(false);
                    setStart(p.time);
                  }}
                  className={cn("inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold transition", f.start_time === p.time && !customTime ? "bg-ink-900 text-white" : "bg-sand-50 text-ink-600 ring-1 ring-ink-100 hover:bg-white")}
                >
                  <p.icon className="h-4 w-4" /> {p.label} <span className="opacity-60">{fmtTime(p.time)}</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => setCustomTime(true)}
                className={cn("inline-flex items-center gap-1 rounded-full px-3.5 py-2 text-sm font-semibold transition", customTime ? "bg-ink-900 text-white" : "bg-sand-50 text-ink-600 ring-1 ring-ink-100 hover:bg-white")}
              >
                <Clock className="h-3.5 w-3.5" /> Otra hora
              </button>
            </div>
          </Field>
          {customTime || f.start_time ? (
            <div className="grid grid-cols-2 gap-3">
              <TimeField label="Empieza" value={f.start_time || null} onChange={setStart} clearable={false} placeholder="Elegir" />
              <TimeField label="Termina" value={f.end_time || null} onChange={(v) => set("end_time", v ?? "")} placeholder="Opcional" />
            </div>
          ) : null}
          {f.start_time ? (
            <Field label="Duración">
              <div className="flex flex-wrap gap-1.5">
                {DURATIONS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => set("end_time", addMinutes(f.start_time, m))}
                    className={cn("rounded-full px-3 py-1.5 text-xs font-semibold transition", duration === m ? "bg-brand-500 text-white" : "bg-brand-50 text-brand-700 hover:bg-brand-100")}
                  >
                    {durLabel(m)}
                  </button>
                ))}
              </div>
            </Field>
          ) : null}
          <AnimatePresence>
            {clashes.length ? (
              <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="flex items-start gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Se cruza con {clashes.map((c) => `«${c.title}» (${fmtTime(c.start_time)})`).join(", ")}. Puedes guardarlo igual.
                </span>
              </motion.p>
            ) : null}
          </AnimatePresence>

          {/* Ubicación */}
          {place ? (
            <Field label="¿Dónde?">
              <div className="flex items-center gap-3 rounded-2xl bg-sand-50 p-3 ring-1 ring-ink-100">
                <IconTile icon={CATEGORIES[place.category].icon} color={CATEGORIES[place.category].color} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-ink-800">{place.name}</p>
                  <p className="truncate text-xs text-ink-400">{place.address || "Lugar guardado"}</p>
                </div>
                <button type="button" onClick={() => set("place_id", "")} className="grid h-8 w-8 place-items-center rounded-full text-ink-400 hover:bg-ink-900/5" aria-label="Quitar lugar">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </Field>
          ) : (
            <LocationPicker label="¿Dónde?" value={loc} onChange={setLoc} countryCode={dest?.country_code} fallbackCenter={center} icon={cat.icon} color={cat.color} placeholderQuery={f.title || undefined} />
          )}

          {/* Entradas */}
          <Field label={<span className="inline-flex items-center gap-1.5"><Ticket className="h-4 w-4 text-teal-600" /> Entradas o boletos</span>} hint="PDF, foto o pase de Wallet. Los abres con un toque desde el itinerario.">
            {item?.id ? (
              <Attachments entityType="activities" entityId={item.id} category="entry" />
            ) : (
              <div className="flex flex-col gap-2">
                {pendingDocs.map((d) => (
                  <div key={d.id} className="flex items-center gap-3 rounded-2xl bg-sky-50 px-3 py-2.5 text-sm ring-1 ring-sky-100">
                    <DocIcon mime={d.mime} className="h-4 w-4 shrink-0 text-sky-600" />
                    <button type="button" onClick={() => openDocument(d, toast.error)} className="min-w-0 flex-1 truncate text-left font-semibold text-sky-800 hover:underline" title="Abrir">
                      {d.label}
                    </button>
                    <span className="hidden shrink-0 text-[11px] font-bold text-sky-600 sm:inline">Se adjunta al guardar</span>
                    <button type="button" onClick={() => setLinkDocs((p) => p.filter((x) => x !== d.id))} className="text-xs font-semibold text-rose-600">
                      Quitar
                    </button>
                  </div>
                ))}
                {tickets.map((t, i) => (
                  <div key={i} className="flex items-center gap-3 rounded-2xl bg-sand-100 px-3 py-2.5 text-sm">
                    <DocIcon mime={t.type} className="h-4 w-4 shrink-0 text-ink-400" />
                    <span className="min-w-0 flex-1 truncate font-semibold text-ink-700">{t.name}</span>
                    <button type="button" onClick={() => setTickets((p) => p.filter((_, j) => j !== i))} className="text-xs font-semibold text-rose-600">
                      Quitar
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => ticketInput.current?.click()}
                  className="flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-ink-200 px-4 py-3 text-sm font-semibold text-ink-500 transition hover:border-brand-300 hover:text-brand-600"
                >
                  <Paperclip className="h-4 w-4" /> {tickets.length || pendingDocs.length ? "Agregar otra" : "Adjuntar entrada"}
                </button>
                <input
                  ref={ticketInput}
                  type="file"
                  accept={ACCEPT}
                  multiple
                  hidden
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []);
                    e.target.value = "";
                    setTickets((p) => [...p, ...files]);
                  }}
                />
              </div>
            )}
          </Field>

          <More title="Costo y notas" defaultOpen={!!(f.cost || f.notes)}>
            <MoneyInput label={`Costo aprox. (${data.trip.currency})`} value={f.cost} onChange={(v) => set("cost", v)} currency={data.trip.currency} />
            <Textarea label="Notas" value={f.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Reservación, punto de encuentro, qué llevar…" rows={3} />
          </More>
        </>
      )}
    </FormSheet>
  );
}

/* -------------------------------- Nota -------------------------------- */

export function NoteForm({ open, onClose, item, onSaved }: FormProps<Note>) {
  const [f, setF] = useState({ title: item?.title ?? "", content: item?.content ?? "", color: item?.color ?? "yellow", pinned: item?.pinned ?? false });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  return (
    <FormSheet onSaved={onSaved} open={open} onClose={onClose} type="notes" id={item?.id} title={item?.id ? "Editar nota" : "Nueva nota"} what="esta nota" build={() => f}>
      {(err) => (
        <>
          <div className={cn("flex flex-col gap-2 rounded-3xl p-4 ring-1 ring-ink-900/5 transition-colors", NOTE_COLORS[f.color] ?? "bg-white")}>
            <input value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="Título" className="bg-transparent font-display text-xl font-bold text-ink-900 outline-none placeholder:text-ink-300" />
            <textarea
              value={f.content}
              onChange={(e) => set("content", e.target.value)}
              rows={8}
              placeholder="Escribe lo importante: números de emergencia, embajada, seguro, alergias, frases…"
              className="resize-y bg-transparent text-[15px] leading-relaxed text-ink-700 outline-none placeholder:text-ink-300"
            />
          </div>
          {fieldErr(err, "content") ? <p className="px-1 text-sm text-rose-600">{fieldErr(err, "content")}</p> : null}
          <Field label="Color">
            <div className="flex gap-2">
              {Object.entries(NOTE_COLORS).map(([k, cls]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => set("color", k)}
                  className={cn("h-9 w-9 rounded-full ring-1 ring-ink-900/10 transition", cls, f.color === k ? "scale-110 ring-4 ring-ink-900/20" : "")}
                  aria-label={k}
                />
              ))}
            </div>
          </Field>
          <Switch checked={f.pinned} onChange={(v) => set("pinned", v)} label={<span className="inline-flex items-center gap-1.5"><Pin className="h-4 w-4 text-brand-500" /> Fijar como importante</span>} description="Se muestra en la pantalla de Hoy." />
        </>
      )}
    </FormSheet>
  );
}

/* -------------------------------- Gasto ------------------------------- */

export function ExpenseForm({ open, onClose, item, onSaved }: FormProps<Expense>) {
  const { data, me } = useTrip();
  const today = todayISO();
  const base = data.trip.currency;
  const destToday = destinationOn(data, today);
  const suggested = (destToday && COUNTRY_CURRENCY[destToday.country_code]) || base;
  const currencies = useTripCurrencies();
  const [f, setF] = useState({
    title: item?.title ?? "",
    amount: item?.amount != null ? String(item.amount) : "",
    currency: item?.currency ?? suggested,
    category: (item?.category ?? "food") as ExpenseCategory,
    spent_on: item?.spent_on ?? today,
    paid_by: String(item?.paid_by ?? me.id),
    shared: item?.shared ?? data.members.length > 1,
    notes: item?.notes ?? "",
  });
  const [catTouched, setCatTouched] = useState(!!item?.id);
  const [otherCurrency, setOtherCurrency] = useState(false);
  // Reparto: entre quiénes y cómo (partes iguales o montos por persona)
  const allIds = data.members.map((m) => m.id);
  const initialSplit = parseSplit({ split: item?.split ?? null, shared: true }, data.members);
  const [splitMode, setSplitMode] = useState<SplitMode>(initialSplit?.mode ?? "equal");
  const [splitMembers, setSplitMembers] = useState<number[]>(initialSplit?.members ?? allIds);
  const [splitAmounts, setSplitAmounts] = useState<Record<number, string>>(() =>
    Object.fromEntries(Object.entries(initialSplit?.amounts ?? {}).map(([k, v]) => [Number(k), String(v)]))
  );
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const amount = Number(f.amount) || 0;
  const rates = useRates(base, f.currency !== base);
  const inBase = amount && f.currency !== base ? convert(amount, f.currency, base, rates) : null;
  const chips = Array.from(new Set([suggested, ...currencies, f.currency])).slice(0, 5);
  const yesterday = addDays(today, -1);
  const onTitle = (v: string) =>
    setF((p) => {
      const guess = !catTouched ? guessExpenseCategory(v) : null;
      return { ...p, title: v, category: guess ?? p.category };
    });
  return (
    <FormSheet
      onSaved={onSaved}
      open={open}
      onClose={onClose}
      type="expenses"
      id={item?.id}
      title={item?.id ? "Editar gasto" : "Registrar gasto"}
      what={`el gasto ${f.title}`}
      build={() => ({
        ...f,
        amount: num(f.amount),
        paid_by: f.paid_by || null,
        split: !f.shared
          ? null
          : splitMode === "amounts"
            ? JSON.stringify({ mode: "amounts", amounts: Object.fromEntries(splitMembers.map((id) => [id, Number(splitAmounts[id]) || 0])) })
            : // Siempre con la lista de personas: si alguien se une después, no le toca de gastos viejos
              JSON.stringify({ mode: "equal", members: splitMembers }),
      })}
    >
      {(err) => (
        <>
          {/* Monto y moneda */}
          <div className="rounded-3xl bg-[linear-gradient(135deg,#f6f3ee,#fff7ed)] p-4 ring-1 ring-ink-100">
            <MoneyInput label="¿Cuánto fue?" value={f.amount} onChange={(v) => set("amount", v)} currency={f.currency} big />
            <div className="no-scrollbar -mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
              {chips.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    set("currency", c);
                    setOtherCurrency(false);
                  }}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition",
                    f.currency === c && !otherCurrency ? "bg-ink-900 text-white shadow-soft" : "bg-white text-ink-600 ring-1 ring-ink-100 hover:ring-ink-300"
                  )}
                >
                  {c}
                  <span className={f.currency === c && !otherCurrency ? "text-white/60" : "text-ink-300"}>{currencySymbol(c) !== c ? currencySymbol(c) : ""}</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => setOtherCurrency((v) => !v)}
                className={cn("shrink-0 rounded-full px-3 py-1.5 text-xs font-bold ring-1 transition", otherCurrency ? "bg-ink-900 text-white ring-ink-900" : "bg-white text-ink-500 ring-ink-100 hover:ring-ink-300")}
              >
                Otra…
              </button>
            </div>
            {otherCurrency ? <CurrencyPicker label="Moneda" className="mt-3" value={f.currency} onChange={(v) => set("currency", v)} suggested={currencies} /> : null}
            {f.currency !== base ? (
              <p className="mt-2.5 px-1 text-xs font-semibold text-ink-500">
                {amount ? (inBase != null ? <>≈ {money(inBase, base)} {base} · tipo de cambio de hoy</> : "Buscando el tipo de cambio…") : `Se convierte a ${base} en el resumen de gastos.`}
              </p>
            ) : null}
            {fieldErr(err, "amount") ? <p className="mt-2 px-1 text-sm text-rose-600">{fieldErr(err, "amount")}</p> : null}
          </div>

          <Input label="Concepto" value={f.title} onChange={(e) => onTitle(e.target.value)} placeholder="Ej. Uber al hotel, cena, entradas…" required error={fieldErr(err, "title")} />
          <ChipSelect
            label="Categoría"
            value={f.category}
            onChange={(v) => {
              setCatTouched(true);
              set("category", v);
            }}
            options={(Object.keys(EXPENSE_CATEGORIES) as ExpenseCategory[]).map((c) => ({ value: c, label: EXPENSE_CATEGORIES[c].label, icon: EXPENSE_CATEGORIES[c].icon }))}
          />

          {/* Fecha: hoy / ayer / otra */}
          <Field label="Fecha">
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap gap-1.5">
                {[
                  [today, "Hoy"],
                  [yesterday, "Ayer"],
                ].map(([d, l]) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => set("spent_on", d)}
                    className={cn("rounded-full px-3.5 py-2 text-sm font-semibold transition", f.spent_on === d ? "bg-ink-900 text-white shadow-soft" : "bg-sand-50 text-ink-600 ring-1 ring-ink-100 hover:bg-white")}
                  >
                    {l}
                  </button>
                ))}
              </div>
              <DateField label="" value={f.spent_on || null} onChange={(v) => set("spent_on", v ?? "")} clearable />
            </div>
          </Field>

          {data.members.length > 1 ? (
            <>
              <MemberChips label="¿Quién pagó?" value={f.paid_by} onChange={(v) => set("paid_by", v)} />
              <Switch
                checked={f.shared}
                onChange={(v) => set("shared", v)}
                label="Gasto compartido"
                description={f.shared ? "Elige entre quiénes y cómo se divide." : "Solo lo paga quien lo pagó: no entra en las cuentas."}
              />
              {f.shared ? (
                <SplitEditor
                  amount={amount}
                  currency={f.currency}
                  base={base}
                  inBase={inBase}
                  mode={splitMode}
                  onMode={setSplitMode}
                  members={splitMembers}
                  onMembers={setSplitMembers}
                  amounts={splitAmounts}
                  onAmounts={setSplitAmounts}
                />
              ) : null}
            </>
          ) : null}
          <Textarea label="Notas" value={f.notes} onChange={(e) => set("notes", e.target.value)} rows={2} placeholder="Propina incluida, pagado en efectivo…" />
        </>
      )}
    </FormSheet>
  );
}


/* ------------------------------ Reparto de un gasto ------------------------------ */

function SplitEditor({
  amount,
  currency,
  base,
  inBase,
  mode,
  onMode,
  members,
  onMembers,
  amounts,
  onAmounts,
}: {
  amount: number;
  currency: string;
  base: string;
  inBase: number | null;
  mode: SplitMode;
  onMode: (m: SplitMode) => void;
  members: number[];
  onMembers: (ids: number[]) => void;
  amounts: Record<number, string>;
  onAmounts: (a: Record<number, string>) => void;
}) {
  const { data, me } = useTrip();
  const people = data.members;
  const name = (id: number) => (id === me.id ? "Yo" : (people.find((m) => m.id === id)?.name.split(" ")[0] ?? "?"));
  const sum = members.reduce((s, id) => s + (Number(amounts[id]) || 0), 0);
  const diff = Math.round((amount - sum) * 100) / 100;
  const each = members.length ? amount / members.length : 0;
  const ratio = amount && inBase != null ? inBase / amount : null;

  const toggle = (id: number) => {
    const next = members.includes(id) ? members.filter((x) => x !== id) : [...members, id];
    if (next.length) onMembers(people.map((m) => m.id).filter((x) => next.includes(x)));
  };
  // Reparte el total en partes iguales (el último absorbe los centavos)
  const evenly = () => {
    const n = members.length || 1;
    const part = Math.floor((amount / n) * 100) / 100;
    onAmounts(Object.fromEntries(members.map((id, i) => [id, String(i === n - 1 ? Math.round((amount - part * (n - 1)) * 100) / 100 : part)])));
  };

  return (
    <div className="flex flex-col gap-3 rounded-3xl bg-sand-50 p-4 ring-1 ring-ink-100">
      <div>
        <p className="mb-2 text-sm font-semibold text-ink-700">¿Entre quiénes?</p>
        <div className="flex flex-wrap gap-2">
          {people.map((m) => {
            const on = members.includes(m.id);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => toggle(m.id)}
                className={cn("flex items-center gap-2 rounded-full py-1 pl-1 pr-3.5 text-sm font-semibold transition", on ? "bg-ink-900 text-white shadow-soft" : "bg-white text-ink-400 ring-1 ring-ink-100 hover:text-ink-700")}
                aria-pressed={on}
              >
                <Avatar name={m.name} color={m.color} size="xs" className={cn("ring-0", on ? "" : "opacity-40 grayscale")} />
                {name(m.id)}
                {on ? <CircleCheck className="h-4 w-4 text-emerald-300" /> : null}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-white p-1 ring-1 ring-ink-100">
        {(
          [
            ["equal", "Partes iguales"],
            ["amounts", "Montos"],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              onMode(k);
              if (k === "amounts" && !members.some((id) => amounts[id])) evenly();
            }}
            className={cn("rounded-xl py-2 text-sm font-bold transition", mode === k ? "bg-ink-900 text-white" : "text-ink-500 hover:text-ink-800")}
          >
            {l}
          </button>
        ))}
      </div>

      {mode === "equal" ? (
        <p className="px-1 text-sm text-ink-600">
          {members.length === 1 ? (
            <>
              Todo le toca a <b>{name(members[0])}</b>
              {amount ? ` (${money(amount, currency)})` : ""}.
            </>
          ) : (
            <>
              A cada quien le toca <b>{money(each, currency)}</b>
              {ratio != null ? <span className="text-ink-400"> (≈ {money(each * ratio, base)})</span> : null}.
            </>
          )}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {members.map((id) => {
            const m = people.find((x) => x.id === id)!;
            return (
              <label key={id} className="field flex items-center gap-2.5 py-2">
                <Avatar name={m.name} color={m.color} size="xs" className="ring-0" />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink-700">{name(id)}</span>
                <span className="text-sm font-bold text-ink-300">{currencySymbol(currency)}</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={amounts[id] ?? ""}
                  onChange={(e) => onAmounts({ ...amounts, [id]: e.target.value })}
                  placeholder="0"
                  className="w-24 bg-transparent text-right font-bold text-ink-900 outline-none"
                  aria-label={`Parte de ${name(id)}`}
                />
              </label>
            );
          })}
          <div className="flex items-center justify-between gap-2 px-1 text-xs">
            <span className={cn("font-bold", Math.abs(diff) < 0.01 ? "text-emerald-600" : "text-amber-700")}>
              {Math.abs(diff) < 0.01 ? "✓ Suma el total" : diff > 0 ? `Faltan ${money(diff, currency)}` : `Sobran ${money(-diff, currency)}`}
            </span>
            <button type="button" onClick={evenly} className="font-semibold text-brand-600 hover:underline">
              Repartir igual
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
