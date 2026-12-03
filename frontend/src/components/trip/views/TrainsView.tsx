"use client";

import { motion } from "motion/react";
import { ArrowRight, Lightbulb, Plus, Sparkles, TrainFront } from "lucide-react";
import { useEffect, useMemo } from "react";
import { addDays, datePart, fmtDate, parseDateTime } from "@/lib/dates";
import { countryName } from "@/lib/countries";
import { TRAIN_MODES } from "@/lib/trains";
import type { Destination, Train } from "@/lib/types";
import { EmptyState, Flag, itemVariants, listVariants, SectionHeader } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { useNow } from "@/components/ui/hooks";
import { TrainCard } from "../TrainBits";
import { TrainForm } from "../forms";
import { useEditor } from "../useEditor";
import { useAiImport } from "../AiImport";
import { useTrip } from "../TripContext";

const placeName = (d: Destination) => d.city || countryName(d.country_code);

/** Cambios de ciudad sin vuelo ni tren registrado: "¿Cómo van de Tokio a Kioto?" */
function useMissingLegs() {
  const { data } = useTrip();
  return useMemo(() => {
    const dests = data.destinations.filter((d) => d.start_date).sort((a, b) => a.start_date!.localeCompare(b.start_date!));
    const moves = [...data.flights.map((f) => datePart(f.depart_at)), ...(data.trains ?? []).map((t) => datePart(t.depart_at))];
    const legs: { from: Destination; to: Destination; day: string }[] = [];
    for (let i = 1; i < dests.length; i++) {
      const from = dests[i - 1];
      const to = dests[i];
      const day = to.start_date!;
      if (from.id === to.id || (from.city ?? "") === (to.city ?? "") && from.country_code === to.country_code) continue;
      if (moves.some((m) => m === day || m === addDays(day, -1))) continue;
      legs.push({ from, to, day });
    }
    return legs;
  }, [data.destinations, data.flights, data.trains]);
}

export function TrainsView() {
  const { data, canEdit, param } = useTrip();
  const ed = useEditor<Train>();
  const ai = useAiImport();
  const now = useNow(60_000);
  const trains = data.trains ?? [];
  const isPast = (t: Train) => parseDateTime(t.arrive_at ?? t.depart_at).getTime() < now.getTime();
  const upcoming = trains.filter((t) => !isPast(t)).sort((a, b) => a.depart_at.localeCompare(b.depart_at));
  const past = trains.filter(isPast).sort((a, b) => b.depart_at.localeCompare(a.depart_at));
  const legs = useMissingLegs();
  const focus = Number(param("train")) || null;

  // Llegando desde el itinerario (?train=ID): lleva al boleto y lo resalta
  useEffect(() => {
    if (!focus) return;
    const t = window.setTimeout(() => document.getElementById(`train-${focus}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 250);
    return () => window.clearTimeout(t);
  }, [focus]);
  const ring = (t: Train) => (t.id === focus ? "rounded-[30px] ring-4 ring-brand-300 ring-offset-2 ring-offset-sand-100" : "");

  // Próximos agrupados por día
  const byDay = useMemo(() => {
    const g = new Map<string, Train[]>();
    for (const t of upcoming) {
      const d = datePart(t.depart_at)!;
      g.set(d, [...(g.get(d) ?? []), t]);
    }
    return Array.from(g.entries());
  }, [upcoming]);

  const counts = (Object.keys(TRAIN_MODES) as Train["mode"][]).map((m) => [m, trains.filter((t) => t.mode === m).length] as const).filter(([, n]) => n);

  const suggestions =
    canEdit && legs.length ? (
      <section className="card p-5">
        <p className="flex items-center gap-2 text-sm font-bold text-ink-700">
          <Lightbulb className="h-4 w-4 text-amber-500" /> ¿Cómo se mueven entre ciudades?
        </p>
        <p className="mt-0.5 text-xs text-ink-400">Estos cambios de destino aún no tienen vuelo ni tren.</p>
        <div className="mt-3 flex flex-col gap-2">
          {legs.map((l) => (
            <button
              key={`${l.from.id}-${l.to.id}`}
              onClick={() => ed.openNew({ mode: "train", from_station: "", to_station: "", from_city: placeName(l.from), to_city: placeName(l.to), depart_at: `${l.day} 09:00` })}
              className="flex items-center gap-3 rounded-2xl bg-sand-50 px-3 py-2.5 text-left ring-1 ring-ink-900/5 transition hover:bg-white hover:ring-emerald-300"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
                <TrainFront className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 truncate text-[15px] font-bold text-ink-800">
                  <Flag code={l.from.country_code} size={11} /> {placeName(l.from)} <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-300" /> <Flag code={l.to.country_code} size={11} /> {placeName(l.to)}
                </span>
                <span className="block text-xs first-letter:uppercase text-ink-400">{fmtDate(l.day, { weekday: "long", day: "numeric", month: "long" })}</span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white">
                <Plus className="h-3.5 w-3.5" /> Agregar
              </span>
            </button>
          ))}
        </div>
      </section>
    ) : null;

  return (
    <div>
      <SectionHeader
        title="Trenes y traslados"
        subtitle={
          trains.length
            ? counts.map(([m, n]) => `${n} ${n === 1 ? TRAIN_MODES[m].label.toLowerCase() : TRAIN_MODES[m].plural}`).join(" · ")
            : "Trenes, buses y ferris entre ciudades o hacia tus lugares"
        }
        action={
          canEdit ? (
            <>
              <Button variant="secondary" onClick={() => ai.pick("transport")}>
                <Sparkles className="h-4 w-4 text-brand-500" /> Desde boleto
              </Button>
              <Button onClick={() => ed.openNew()}>
                <Plus className="h-4.5 w-4.5" /> Tren
              </Button>
            </>
          ) : null
        }
      />

      {!trains.length ? (
        <div className="flex flex-col gap-5">
          {suggestions}
          <EmptyState
            icon={TrainFront}
            title="Sin trenes todavía"
            text="Registra cada tren, bus o ferry con su estación, andén, coche y asiento. Aparecen en el itinerario con la ruta a la estación y de la estación a tu hotel."
            action={
              canEdit ? (
                <div className="flex flex-wrap justify-center gap-2">
                  <Button onClick={() => ai.pick("transport")}>
                    <Sparkles className="h-4.5 w-4.5" /> Subir boleto y que Claude lo llene
                  </Button>
                  <Button variant="secondary" onClick={() => ed.openNew()}>
                    <Plus className="h-4.5 w-4.5" /> A mano
                  </Button>
                </div>
              ) : null
            }
          />
        </div>
      ) : (
        <div className="flex flex-col gap-8">
          {suggestions}
          {byDay.map(([day, list]) => (
            <section key={day}>
              <h2 className="mb-3 flex items-center gap-2 px-1 text-sm font-bold uppercase tracking-wider text-ink-400">
                <span className="first-letter:uppercase">{fmtDate(day, { weekday: "long", day: "numeric", month: "long" })}</span>
                <span className="rounded-full bg-ink-900/5 px-2 py-0.5 text-[11px]">{list.length}</span>
              </h2>
              <motion.div variants={listVariants} initial="hidden" animate="show" className="grid gap-4 md:grid-cols-2">
                {list.map((t) => (
                  <motion.div key={t.id} id={`train-${t.id}`} variants={itemVariants} className={ring(t)}>
                    <TrainCard train={t} onEdit={canEdit ? () => ed.openEdit(t) : undefined} />
                  </motion.div>
                ))}
              </motion.div>
            </section>
          ))}
          {past.length ? (
            <section>
              <h2 className="mb-3 flex items-center gap-2 px-1 text-sm font-bold uppercase tracking-wider text-ink-400">
                Ya recorridos <span className="rounded-full bg-ink-900/5 px-2 py-0.5 text-[11px]">{past.length}</span>
              </h2>
              <div className="grid gap-4 md:grid-cols-2">
                {past.map((t) => (
                  <div key={t.id} id={`train-${t.id}`} className={ring(t)}>
                    <TrainCard train={t} onEdit={canEdit ? () => ed.openEdit(t) : undefined} />
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      )}

      {canEdit ? (
        <motion.button
          whileTap={{ scale: 0.9 }}
          onClick={() => ed.openNew()}
          className="fixed bottom-24 right-4 z-30 grid h-14 w-14 place-items-center rounded-full bg-brand-500 text-white shadow-[0_12px_30px_-8px_rgb(249_93_53/0.8)] sm:hidden"
          aria-label="Agregar tren"
        >
          <Plus className="h-6 w-6" />
        </motion.button>
      ) : null}

      <TrainForm key={ed.key} open={ed.open} onClose={ed.close} item={ed.item} />
      {ai.element}
    </div>
  );
}
