"use client";

import { motion } from "motion/react";
import { Globe2 } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { countryName, countryOptions, COUNTRY_CURRENCY, CURRENCIES } from "@/lib/countries";
import { fmtDate, fmtWeekday, LOCALE, todayISO } from "@/lib/dates";
import { CATEGORIES, PLACE_CATEGORY_ORDER } from "@/lib/theme";
import { destinationOn, tripDays } from "@/lib/trip";
import { cn, firstName } from "@/lib/format";
import type { Category } from "@/lib/types";
import { Avatar, Flag } from "@/components/ui/Bits";
import { Field } from "@/components/ui/Field";
import { Picker, type PickerOption } from "@/components/ui/Picker";
import { useTrip } from "./TripContext";

/* ------------------------------- País ------------------------------- */

const POPULAR = ["MX", "US", "ES", "JP", "FR", "IT", "CO", "AR", "PE", "CA", "GB", "DE", "KR", "TH", "BR", "CL", "PT", "GR"];

export function CountryPicker({ label = "País", value, onChange, error }: { label?: string; value: string; onChange: (v: string) => void; error?: string | null }) {
  const options = useMemo<PickerOption<string>[]>(() => {
    const all = countryOptions();
    return [
      ...POPULAR.map((c) => ({ value: c, label: countryName(c), icon: <Flag code={c} size={14} />, group: "Frecuentes", keywords: c })),
      ...all.map((c) => ({ value: c.code, label: c.name, icon: <Flag code={c.code} size={14} />, group: "Todos los países", keywords: c.code })),
    ];
  }, []);
  return <Picker label={label} value={value} onChange={(v) => v && onChange(v)} options={options} searchable placeholder="Busca un país…" error={error} icon={<Globe2 className="h-4.5 w-4.5" />} />;
}

/* ------------------------------ Moneda ------------------------------ */

let currencyNames: Intl.DisplayNames | null = null;
export function currencyLabel(code: string): string {
  try {
    currencyNames ??= new Intl.DisplayNames([LOCALE], { type: "currency" });
    const n = currencyNames.of(code) ?? code;
    return n.charAt(0).toUpperCase() + n.slice(1);
  } catch {
    return code;
  }
}
export function currencySymbol(code: string): string {
  try {
    return new Intl.NumberFormat(LOCALE, { style: "currency", currency: code, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((p) => p.type === "currency")?.value ?? code;
  } catch {
    return code;
  }
}

export function CurrencyPicker({ label = "Moneda", value, onChange, suggested = [], hint, className }: { label?: string; value: string; onChange: (v: string) => void; suggested?: string[]; hint?: React.ReactNode; className?: string }) {
  const options = useMemo<PickerOption<string>[]>(() => {
    const sug = Array.from(new Set(suggested.filter(Boolean)));
    const icon = (c: string) => <span className="grid h-6 min-w-6 place-items-center rounded-md bg-sand-100 px-1 text-[11px] font-bold text-ink-600">{currencySymbol(c)}</span>;
    return [
      ...sug.map((c) => ({ value: c, label: `${c} · ${currencyLabel(c)}`, icon: icon(c), group: "De tu viaje" })),
      ...CURRENCIES.filter((c) => !sug.includes(c)).map((c) => ({ value: c, label: `${c} · ${currencyLabel(c)}`, icon: icon(c), group: sug.length ? "Otras monedas" : undefined })),
    ];
  }, [suggested]);
  return <Picker label={label} value={value} onChange={(v) => v && onChange(v)} options={options} searchable hint={hint} className={className} />;
}

/** Monedas probables del viaje: la principal y la de cada país visitado */
export function useTripCurrencies(): string[] {
  const { data } = useTrip();
  return useMemo(
    () => Array.from(new Set([data.trip.currency, ...data.destinations.map((d) => COUNTRY_CURRENCY[d.country_code]).filter(Boolean)])),
    [data.trip.currency, data.destinations]
  );
}

/* ------------------------------ Destino ------------------------------ */

export function DestinationChips({ value, onChange, label = "Destino" }: { value: string; onChange: (v: string) => void; label?: string }) {
  const { data } = useTrip();
  if (!data.destinations.length) return null;
  const chip = (active: boolean) =>
    cn("flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold transition", active ? "bg-ink-900 text-white shadow-soft" : "bg-sand-50 text-ink-600 ring-1 ring-ink-100 hover:bg-white");
  return (
    <Field label={label}>
      <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 py-0.5 sm:flex-wrap">
        <button type="button" onClick={() => onChange("")} className={chip(value === "")}>
          <Globe2 className="h-4 w-4" /> Ninguno
        </button>
        {data.destinations.map((d) => (
          <button key={d.id} type="button" onClick={() => onChange(String(d.id))} className={chip(value === String(d.id))}>
            <Flag code={d.country_code} size={12} /> {d.city || countryName(d.country_code)}
          </button>
        ))}
      </div>
    </Field>
  );
}

/* ------------------------------ Persona ------------------------------ */

export function MemberChips({ value, onChange, label, allowNone, noneLabel = "Nadie" }: { value: string; onChange: (v: string) => void; label?: string; allowNone?: boolean; noneLabel?: string }) {
  const { data, me } = useTrip();
  return (
    <Field label={label}>
      <div className="flex flex-wrap gap-2">
        {allowNone ? (
          <button type="button" onClick={() => onChange("")} className={cn("rounded-full px-3.5 py-2 text-sm font-semibold transition", value === "" ? "bg-ink-900 text-white" : "bg-sand-50 text-ink-600 ring-1 ring-ink-100")}>
            {noneLabel}
          </button>
        ) : null}
        {data.members.map((m) => {
          const active = value === String(m.id);
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onChange(String(m.id))}
              className={cn("flex items-center gap-2 rounded-full py-1 pl-1 pr-3.5 text-sm font-semibold transition", active ? "bg-ink-900 text-white shadow-soft" : "bg-sand-50 text-ink-600 ring-1 ring-ink-100 hover:bg-white")}
            >
              <Avatar name={m.name} color={m.color} size="xs" className="ring-0" />
              {m.id === me.id ? "Yo" : firstName(m.name)}
            </button>
          );
        })}
      </div>
    </Field>
  );
}

/* ----------------------------- Categoría ----------------------------- */

export function CategoryGrid({ value, onChange, label = "Tipo", layoutId = "cat-grid" }: { value: Category; onChange: (v: Category) => void; label?: string; layoutId?: string }) {
  return (
    <Field label={label}>
      <div className="grid grid-cols-5 gap-1.5">
        {PLACE_CATEGORY_ORDER.map((c) => {
          const cat = CATEGORIES[c];
          const active = c === value;
          return (
            <motion.button
              key={c}
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={() => onChange(c)}
              className={cn("relative flex flex-col items-center gap-1 rounded-2xl px-1 py-2.5 text-center transition", active ? "" : "hover:bg-sand-100")}
            >
              {active ? (
                <motion.span layoutId={layoutId} className="absolute inset-0 rounded-2xl ring-2" style={{ background: `${cat.color}14`, boxShadow: `inset 0 0 0 2px ${cat.color}` }} transition={{ type: "spring", stiffness: 500, damping: 36 }} />
              ) : null}
              <span className="relative grid h-9 w-9 place-items-center rounded-xl" style={{ background: active ? cat.color : `${cat.color}18`, color: active ? "#fff" : cat.color }}>
                <cat.icon className="h-5 w-5" strokeWidth={2.1} />
              </span>
              <span className={cn("relative line-clamp-1 text-[11px] font-semibold", active ? "text-ink-900" : "text-ink-500")}>{cat.label.split(" ")[0]}</span>
            </motion.button>
          );
        })}
      </div>
    </Field>
  );
}

/* ---------------------------- Días del viaje ---------------------------- */

export function DayChips({ value, onChange, label = "¿Qué día?" }: { value: string; onChange: (v: string) => void; label?: string }) {
  const { data } = useTrip();
  const days = tripDays(data);
  const today = todayISO();
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = strip.current;
    const el = box?.querySelector<HTMLElement>(`[data-day="${value}"]`);
    if (box && el) box.scrollTo({ left: el.offsetLeft - box.clientWidth / 2 + el.clientWidth / 2, behavior: "smooth" });
  }, [value]);
  return (
    <Field label={label}>
      <div ref={strip} className="no-scrollbar relative -mx-1 flex gap-1.5 overflow-x-auto px-1 py-1">
        {days.map((d, i) => {
          const dest = destinationOn(data, d);
          const active = d === value;
          const count = data.activities.filter((a) => a.day === d).length;
          return (
            <motion.button
              key={d}
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => onChange(d)}
              data-day={d}
              className={cn(
                "relative flex w-[4.25rem] shrink-0 flex-col items-center gap-0.5 rounded-2xl py-2 transition",
                active ? "bg-ink-900 text-white shadow-soft" : d < today ? "bg-sand-50 text-ink-300 ring-1 ring-ink-100" : "bg-sand-50 text-ink-700 ring-1 ring-ink-100 hover:bg-white"
              )}
              style={dest?.color && !active ? { boxShadow: `inset 0 -3px 0 ${dest.color}` } : undefined}
            >
              <span className="text-[10px] font-bold uppercase opacity-70">Día {i + 1}</span>
              <span className="font-display text-lg font-bold leading-none">{Number(d.slice(8))}</span>
              <span className="text-[10px] font-semibold opacity-70">{fmtWeekday(d)}</span>
              {dest ? <Flag code={dest.country_code} size={9} className="mt-0.5" /> : null}
              {count ? <span className={cn("absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full", active ? "bg-brand-400" : "bg-brand-500")} /> : null}
            </motion.button>
          );
        })}
      </div>
      {value && !days.includes(value) ? <p className="px-1 text-xs font-semibold text-amber-600">Fuera de las fechas del viaje: {fmtDate(value, { weekday: "long", day: "numeric", month: "long" })}</p> : null}
    </Field>
  );
}
