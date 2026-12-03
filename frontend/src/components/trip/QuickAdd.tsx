"use client";

import { AnimatePresence, motion } from "motion/react";
import { Check, Clock, CornerDownLeft, MapPin, Plus, SlidersHorizontal } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { fmtTime } from "@/lib/dates";
import { guessCategory, parseQuickAdd } from "@/lib/guess";
import { CATEGORIES } from "@/lib/theme";
import { cn } from "@/lib/format";
import type { Activity } from "@/lib/types";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { useTrip } from "./TripContext";

/**
 * Agregado rápido al itinerario: escribe "13:00 ramen en Ichiran" y Enter.
 * Detecta la hora, adivina la categoría y sugiere vincular un lugar guardado.
 */
export function QuickAdd({ day, onMore }: { day: string; onMore: (prefill: Partial<Activity>) => void }) {
  const { data, save } = useTrip();
  const toast = useToast();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [linkPlace, setLinkPlace] = useState(true);
  const input = useRef<HTMLInputElement>(null);

  const parsed = parseQuickAdd(text);
  const place = useMemo(() => {
    const q = parsed.title.toLowerCase();
    if (q.length < 3) return null;
    return data.places.find((p) => q.includes(p.name.toLowerCase()) || p.name.toLowerCase().includes(q)) ?? null;
  }, [parsed.title, data.places]);
  const category = (linkPlace && place?.category) || guessCategory(parsed.title) || "other";
  const cat = CATEGORIES[category];

  const build = (): Partial<Activity> => ({
    day,
    title: parsed.title,
    start_time: parsed.time,
    category,
    place_id: linkPlace && place ? place.id : null,
  });

  const submit = async () => {
    if (!parsed.title.trim() || busy) return;
    setBusy(true);
    try {
      await save("activities", build() as Record<string, unknown>);
      toast.success(`${parsed.title} agregado`);
      setText("");
      input.current?.focus();
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  const active = text.trim().length > 0;

  return (
    <div className={cn("rounded-3xl bg-white p-2 shadow-soft ring-1 transition", active ? "ring-brand-300" : "ring-ink-900/5")}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex items-center gap-2"
      >
        <motion.span key={category + String(active)} initial={{ scale: 0.7 }} animate={{ scale: 1 }} className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-2xl", active ? "" : "bg-sand-100 text-ink-400")} style={active ? { background: `${cat.color}18`, color: cat.color } : undefined}>
          {active ? <cat.icon className="h-5 w-5" strokeWidth={2.2} /> : <Plus className="h-5 w-5" />}
        </motion.span>
        <input
          ref={input}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Agrega algo… ej. 13:00 ramen en Ichiran"
          className="min-w-0 flex-1 bg-transparent py-2 text-[15px] text-ink-900 outline-none placeholder:text-ink-300"
          aria-label="Agregar actividad rápida"
        />
        <button
          type="button"
          onClick={() => onMore(active ? build() : { day })}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-ink-400 transition hover:bg-ink-900/5 hover:text-ink-800"
          title="Más detalles"
          aria-label="Abrir con más detalles"
        >
          <SlidersHorizontal className="h-4.5 w-4.5" />
        </button>
        <button
          type="submit"
          disabled={!active || busy}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-500 text-white shadow-soft transition hover:bg-brand-600 disabled:bg-ink-100 disabled:text-ink-300 disabled:shadow-none"
          aria-label="Agregar"
        >
          {busy ? <Spinner className="h-4 w-4" /> : <CornerDownLeft className="h-4.5 w-4.5" />}
        </button>
      </form>
      <AnimatePresence initial={false}>
        {active ? (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-1.5 px-2 pb-1 pt-2 text-xs font-semibold">
              <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1", parsed.time ? "bg-ink-900 text-white" : "bg-sand-100 text-ink-400")}><Clock className="h-3.5 w-3.5" /> {parsed.time ? fmtTime(parsed.time) : "Sin hora · escribe 13:00 al inicio"}</span>
              <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-1" style={{ background: `${cat.color}18`, color: cat.color }}>
                <cat.icon className="h-3.5 w-3.5" /> {cat.label}
              </span>
              {place ? (
                <button type="button" onClick={() => setLinkPlace((v) => !v)} className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 transition", linkPlace ? "bg-teal-50 text-teal-700 ring-1 ring-teal-200" : "bg-sand-100 text-ink-400 line-through")}>
                  <MapPin className="h-3.5 w-3.5" /> {place.name} {linkPlace ? <Check className="h-3.5 w-3.5" /> : null}
                </button>
              ) : null}
              <span className="ml-auto hidden text-ink-300 sm:inline">Enter para agregar</span>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
