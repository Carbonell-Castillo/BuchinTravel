"use client";

import { AnimatePresence, motion } from "motion/react";
import { CalendarDays, ChevronLeft, ChevronRight, Clock } from "lucide-react";
import { createContext, useContext, useMemo, useRef, useState } from "react";
import { addDays, diffDays, fmtDate, fmtTime, LOCALE, parseDate, toISODate, todayISO } from "@/lib/dates";
import { cn } from "@/lib/format";
import { Button } from "./Button";
import { FieldButton, PickerField, Popover } from "./Popover";

/* ------------------------------------------------------------------ */
/*  Pistas del viaje: pintan los días del viaje en todos los calendarios */
/* ------------------------------------------------------------------ */

export interface CalendarHintsValue {
  tripStart?: string | null;
  tripEnd?: string | null;
  /** Color del destino de ese día (para un puntito) */
  colorOf?: (iso: string) => string | undefined;
}

export const CalendarHints = createContext<CalendarHintsValue>({});

const WEEKDAYS = ["L", "M", "M", "J", "V", "S", "D"];

function monthLabel(y: number, m: number) {
  const s = new Intl.DateTimeFormat(LOCALE, { month: "long", year: "numeric" }).format(new Date(y, m, 1));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/* ------------------------------ Calendario ------------------------------ */

export function Calendar({
  value,
  range,
  onPick,
  min,
  max,
}: {
  value?: string | null;
  range?: { start: string | null; end: string | null };
  onPick: (iso: string) => void;
  min?: string | null;
  max?: string | null;
}) {
  const hints = useContext(CalendarHints);
  const today = todayISO();
  const initial = parseDate(value || range?.start || (min && min > today ? min : null) || hints.tripStart || today);
  const [cursor, setCursor] = useState({ y: initial.getFullYear(), m: initial.getMonth() });
  const [dir, setDir] = useState(0);
  const [hover, setHover] = useState<string | null>(null);

  const go = (delta: number) => {
    setDir(delta);
    setCursor(({ y, m }) => {
      const d = new Date(y, m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  };

  const cells = useMemo(() => {
    const first = new Date(cursor.y, cursor.m, 1);
    const offset = (first.getDay() + 6) % 7;
    const start = toISODate(new Date(cursor.y, cursor.m, 1 - offset));
    return Array.from({ length: 42 }, (_, i) => addDays(start, i));
  }, [cursor]);

  const rs = range?.start ?? null;
  const re = range?.end ?? (rs && hover && hover > rs ? hover : null);
  const tripMonth = hints.tripStart ? parseDate(hints.tripStart) : null;
  const showGoTrip = tripMonth && (tripMonth.getFullYear() !== cursor.y || tripMonth.getMonth() !== cursor.m);

  return (
    <div className="select-none p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <button type="button" onClick={() => go(-1)} className="grid h-9 w-9 place-items-center rounded-xl text-ink-500 hover:bg-ink-900/5" aria-label="Mes anterior">
          <ChevronLeft className="h-5 w-5" />
        </button>
        <div className="flex flex-col items-center">
          <span className="font-display text-[15px] font-bold text-ink-900">{monthLabel(cursor.y, cursor.m)}</span>
          {showGoTrip ? (
            <button
              type="button"
              onClick={() => {
                setDir(tripMonth!.getTime() > new Date(cursor.y, cursor.m, 1).getTime() ? 1 : -1);
                setCursor({ y: tripMonth!.getFullYear(), m: tripMonth!.getMonth() });
              }}
              className="text-[11px] font-semibold text-brand-600 hover:underline"
            >
              Ir a las fechas del viaje
            </button>
          ) : null}
        </div>
        <button type="button" onClick={() => go(1)} className="grid h-9 w-9 place-items-center rounded-xl text-ink-500 hover:bg-ink-900/5" aria-label="Mes siguiente">
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>
      <div className="grid grid-cols-7 pb-1">
        {WEEKDAYS.map((w, i) => (
          <span key={i} className="text-center text-[11px] font-bold text-ink-300">
            {w}
          </span>
        ))}
      </div>
      <div className="relative overflow-hidden">
        <AnimatePresence mode="popLayout" initial={false} custom={dir}>
          <motion.div
            key={`${cursor.y}-${cursor.m}`}
            custom={dir}
            initial={{ x: dir * 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: dir * -40, opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="grid grid-cols-7 gap-y-1"
            onMouseLeave={() => setHover(null)}
          >
            {cells.map((iso) => {
              const d = parseDate(iso);
              const outside = d.getMonth() !== cursor.m;
              const disabled = (min && iso < min) || (max && iso > max);
              const isSel = value === iso || rs === iso || (range?.end ?? null) === iso;
              const inRange = rs && re && iso > rs && iso < re;
              const isStart = rs === iso && !!re;
              const isEnd = re === iso && !!rs && re !== rs;
              const inTrip = hints.tripStart && iso >= hints.tripStart && iso <= (hints.tripEnd ?? hints.tripStart);
              const dot = hints.colorOf?.(iso);
              return (
                <div key={iso} className={cn("relative flex h-10 items-center justify-center", inRange ? "bg-brand-100" : "", isStart ? "rounded-l-full bg-gradient-to-r from-transparent from-50% to-brand-100 to-50%" : "", isEnd ? "rounded-r-full bg-gradient-to-l from-transparent from-50% to-brand-100 to-50%" : "")}>
                  <button
                    type="button"
                    disabled={!!disabled}
                    onClick={() => onPick(iso)}
                    onMouseEnter={() => setHover(iso)}
                    className={cn(
                      "relative grid h-10 w-10 place-items-center rounded-full text-sm transition",
                      // Un solo color de texto y de fondo por estado (en Tailwind 4 el orden de clases no decide)
                      isSel
                        ? "bg-brand-500 font-bold text-white shadow-[0_6px_14px_-6px_rgb(249_93_53/0.9)]"
                        : disabled
                          ? "cursor-not-allowed text-ink-200 line-through decoration-ink-200/80"
                          : cn(outside ? "text-ink-300" : "text-ink-800", inTrip && !inRange ? "bg-sand-100 font-semibold hover:bg-sand-200" : "hover:bg-ink-900/5"),
                      iso === today && !isSel ? "ring-1 ring-ink-900/40" : ""
                    )}
                  >
                    {d.getDate()}
                    {dot && !isSel ? <span className="absolute bottom-1 h-1 w-1 rounded-full" style={{ background: dot }} /> : null}
                  </button>
                </div>
              );
            })}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/* -------------------------------- Hora -------------------------------- */

const QUICK_TIMES = ["08:00", "09:00", "10:00", "12:00", "13:00", "15:00", "17:00", "19:00", "20:00", "21:00"];

export function TimePanel({ value, onChange, compact }: { value: string | null; onChange: (v: string) => void; compact?: boolean }) {
  const [h24, m] = value ? value.split(":").map(Number) : [NaN, NaN];
  const has = !Number.isNaN(h24);
  const pm = has ? h24 >= 12 : false;
  const h12 = has ? ((h24 + 11) % 12) + 1 : null;
  const set = (h: number, min: number, isPm: boolean) => {
    const hh = (h % 12) + (isPm ? 12 : 0);
    onChange(`${String(hh).padStart(2, "0")}:${String(min).padStart(2, "0")}`);
  };
  return (
    <div className={cn("flex flex-col gap-3", compact ? "p-3" : "p-4")}>
      <div className="flex items-center justify-between">
        <span className="font-display text-3xl font-bold tabular-nums text-ink-900">{has ? fmtTime(value) : "—:—"}</span>
        <div className="flex rounded-xl bg-sand-100 p-1">
          {[false, true].map((isPm) => (
            <button
              key={String(isPm)}
              type="button"
              onClick={() => set(h12 ?? 9, has ? m : 0, isPm)}
              className={cn("rounded-lg px-3 py-1.5 text-sm font-bold transition", has && pm === isPm ? "bg-white text-ink-900 shadow-soft" : "text-ink-400")}
            >
              {isPm ? "p. m." : "a. m."}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-ink-300">Hora</p>
        <div className="grid grid-cols-6 gap-1.5">
          {[12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((h) => (
            <button
              key={h}
              type="button"
              onClick={() => set(h, has ? m : 0, has ? pm : !(h >= 7 && h <= 11))}
              className={cn("h-10 rounded-xl text-sm font-semibold transition", h12 === h ? "bg-ink-900 text-white" : "bg-sand-50 text-ink-700 ring-1 ring-ink-100 hover:bg-white")}
            >
              {h}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-ink-300">Minutos</p>
        <div className="grid grid-cols-6 gap-1.5">
          {[0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map((min) => (
            <button
              key={min}
              type="button"
              onClick={() => set(h12 ?? 9, min, has ? pm : false)}
              className={cn("h-9 rounded-xl text-sm font-semibold tabular-nums transition", has && m === min ? "bg-ink-900 text-white" : "bg-sand-50 text-ink-700 ring-1 ring-ink-100 hover:bg-white")}
            >
              :{String(min).padStart(2, "0")}
            </button>
          ))}
        </div>
      </div>
      {!compact ? (
        <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1">
          {QUICK_TIMES.map((t) => (
            <button key={t} type="button" onClick={() => onChange(t)} className={cn("shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition", value === t ? "bg-brand-500 text-white" : "bg-brand-50 text-brand-700 hover:bg-brand-100")}>
              {fmtTime(t)}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------ Campos ------------------------------ */

interface BaseProps {
  label?: React.ReactNode;
  hint?: React.ReactNode;
  error?: string | null;
  placeholder?: string;
  className?: string;
  clearable?: boolean;
}

const longDate = (iso: string) => fmtDate(iso, { weekday: "short", day: "numeric", month: "short", year: "numeric" });

export function DateField({ label, hint, error, placeholder = "Elegir fecha", className, clearable, value, onChange, min, max }: BaseProps & { value: string | null; onChange: (v: string | null) => void; min?: string | null; max?: string | null }) {
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const today = todayISO();
  return (
    <PickerField label={label} hint={hint} error={error} className={className}>
      <FieldButton ref={anchor} icon={<CalendarDays className="h-4.5 w-4.5" />} placeholder={placeholder} open={open} error={!!error} onClick={() => setOpen((o) => !o)} onClear={clearable ? () => onChange(null) : undefined}>
        {value ? longDate(value) : null}
      </FieldButton>
      <Popover anchor={anchor} open={open} onClose={() => setOpen(false)} width={320} mobileTitle={label ?? "Fecha"}>
        <Calendar
          value={value}
          min={min}
          max={max}
          onPick={(iso) => {
            onChange(iso);
            setOpen(false);
          }}
        />
        <div className="flex items-center justify-between border-t border-ink-900/5 px-3 py-2">
          <button type="button" disabled={(!!min && today < min) || (!!max && today > max)} onClick={() => { onChange(today); setOpen(false); }} className="rounded-lg px-2.5 py-1.5 text-sm font-semibold text-brand-600 hover:bg-brand-50 disabled:opacity-40">
            Hoy
          </button>
          {clearable && value ? (
            <button type="button" onClick={() => { onChange(null); setOpen(false); }} className="rounded-lg px-2.5 py-1.5 text-sm font-semibold text-ink-400 hover:bg-ink-900/5">
              Quitar fecha
            </button>
          ) : null}
        </div>
      </Popover>
    </PickerField>
  );
}

export function DateRangeField({
  label,
  hint,
  error,
  placeholder = "Elegir fechas",
  className,
  start,
  end,
  onChange,
  min,
  max,
  unit = "días",
}: BaseProps & { start: string | null; end: string | null; onChange: (start: string | null, end: string | null) => void; min?: string | null; max?: string | null; unit?: "días" | "noches" }) {
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<{ start: string | null; end: string | null }>({ start, end });
  const count = start && end ? diffDays(start, end) + (unit === "días" ? 1 : 0) : null;

  const pick = (iso: string) => {
    if (!draft.start || draft.end) {
      setDraft({ start: iso, end: null });
      return;
    }
    const [s, e] = iso < draft.start ? [iso, draft.start] : [draft.start, iso];
    setDraft({ start: s, end: e });
    onChange(s, e);
    window.setTimeout(() => setOpen(false), 220);
  };

  const shown = start ? (end && end !== start ? `${fmtDate(start, { day: "numeric", month: "short" })} → ${longDate(end)}` : longDate(start)) : null;

  return (
    <PickerField label={label} hint={count != null && !error ? `${count} ${count === 1 ? unit.slice(0, -1) : unit}` : hint} error={error} className={className}>
      <FieldButton
        ref={anchor}
        icon={<CalendarDays className="h-4.5 w-4.5" />}
        placeholder={placeholder}
        open={open}
        error={!!error}
        onClick={() => {
          setDraft({ start, end });
          setOpen((o) => !o);
        }}
        onClear={() => onChange(null, null)}
      >
        {shown}
      </FieldButton>
      <Popover anchor={anchor} open={open} onClose={() => setOpen(false)} width={340} mobileTitle={label ?? "Fechas"}>
        <div className="flex items-center gap-2 border-b border-ink-900/5 px-4 py-3 text-sm">
          <span className={cn("rounded-lg px-2.5 py-1 font-semibold", !draft.start || draft.end ? "bg-brand-50 text-brand-700" : "text-ink-500")}>{draft.start ? fmtDate(draft.start, { day: "numeric", month: "short" }) : "Inicio"}</span>
          <ChevronRight className="h-4 w-4 text-ink-300" />
          <span className={cn("rounded-lg px-2.5 py-1 font-semibold", draft.start && !draft.end ? "bg-brand-50 text-brand-700" : "text-ink-500")}>{draft.end ? fmtDate(draft.end, { day: "numeric", month: "short" }) : "Fin"}</span>
          <span className="ml-auto text-xs text-ink-400">{draft.start && !draft.end ? "Ahora elige el final" : "Elige el inicio"}</span>
        </div>
        <Calendar range={draft} min={min} max={max} onPick={pick} />
      </Popover>
    </PickerField>
  );
}

export function TimeField({ label, hint, error, placeholder = "Sin hora", className, clearable = true, value, onChange }: BaseProps & { value: string | null; onChange: (v: string | null) => void }) {
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <PickerField label={label} hint={hint} error={error} className={className}>
      <FieldButton ref={anchor} icon={<Clock className="h-4.5 w-4.5" />} placeholder={placeholder} open={open} error={!!error} onClick={() => setOpen((o) => !o)} onClear={clearable ? () => onChange(null) : undefined}>
        {value ? fmtTime(value) : null}
      </FieldButton>
      <Popover anchor={anchor} open={open} onClose={() => setOpen(false)} width={320} mobileTitle={label ?? "Hora"}>
        <TimePanel value={value} onChange={(v) => onChange(v)} />
        <div className="border-t border-ink-900/5 p-2">
          <Button size="sm" className="w-full" onClick={() => setOpen(false)}>
            Listo
          </Button>
        </div>
      </Popover>
    </PickerField>
  );
}

/** Fecha + hora en un solo campo. Valor: 'YYYY-MM-DDTHH:MM' */
export function DateTimeField({
  label,
  hint,
  error,
  placeholder = "Elegir fecha y hora",
  className,
  clearable,
  value,
  onChange,
  min,
  max,
  defaultTime = "12:00",
}: BaseProps & { value: string; onChange: (v: string) => void; min?: string | null; max?: string | null; defaultTime?: string }) {
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const date = value ? value.slice(0, 10) : null;
  const time = value ? value.slice(11, 16) : null;
  return (
    <PickerField label={label} hint={hint} error={error} className={className}>
      <FieldButton ref={anchor} icon={<CalendarDays className="h-4.5 w-4.5" />} placeholder={placeholder} open={open} error={!!error} onClick={() => setOpen((o) => !o)} onClear={clearable ? () => onChange("") : undefined}>
        {date ? `${fmtDate(date, { weekday: "short", day: "numeric", month: "short" })} · ${fmtTime(time)}` : null}
      </FieldButton>
      <Popover anchor={anchor} open={open} onClose={() => setOpen(false)} width={600} mobileTitle={label ?? "Fecha y hora"}>
        <div className="grid sm:grid-cols-[1fr_1fr] sm:divide-x sm:divide-ink-900/5">
          <Calendar value={date} min={min} max={max} onPick={(iso) => onChange(`${iso}T${time ?? defaultTime}`)} />
          <TimePanel compact value={time} onChange={(t) => onChange(`${date ?? min ?? todayISO()}T${t}`)} />
        </div>
        <div className="border-t border-ink-900/5 p-2">
          <Button size="sm" className="w-full" disabled={!date} onClick={() => setOpen(false)}>
            Listo
          </Button>
        </div>
      </Popover>
    </PickerField>
  );
}
