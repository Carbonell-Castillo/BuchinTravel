"use client";

import { motion } from "motion/react";
import { Plane, Plus, Sparkles } from "lucide-react";
import { useEffect } from "react";
import { parseDateTime } from "@/lib/dates";
import type { Flight } from "@/lib/types";
import { EmptyState, itemVariants, listVariants, SectionHeader } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { useNow } from "@/components/ui/hooks";
import { FlightCard } from "../cards";
import { NextFlightHero } from "../FlightBits";
import { FlightForm } from "../forms";
import { useEditor } from "../useEditor";
import { useAiImport } from "../AiImport";
import { useTrip } from "../TripContext";

export function FlightsView() {
  const { data, canEdit, param } = useTrip();
  const focus = Number(param("flight")) || null;

  // Llegando desde el itinerario (?flight=ID): lleva al boleto y lo resalta
  useEffect(() => {
    if (!focus) return;
    const t = window.setTimeout(() => document.getElementById(`flight-${focus}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 250);
    return () => window.clearTimeout(t);
  }, [focus]);
  const ring = (f: Flight) => (f.id === focus ? "rounded-[30px] ring-4 ring-brand-300 ring-offset-2 ring-offset-sand-100 transition" : "");
  const ed = useEditor<Flight>();
  const ai = useAiImport();
  const now = useNow(60_000);
  const isPast = (f: Flight) => parseDateTime(f.arrive_at ?? f.depart_at).getTime() < now.getTime();
  const upcoming = data.flights.filter((f) => !isPast(f)).sort((a, b) => a.depart_at.localeCompare(b.depart_at));
  const past = data.flights.filter(isPast);

  return (
    <div>
      <SectionHeader
        title="Vuelos"
        subtitle={data.flights.length ? `${upcoming.length} por volar${past.length ? ` · ${past.length} ${past.length === 1 ? "volado" : "volados"}` : ""}` : "Tus boletos de avión, en orden"}
        action={
          canEdit ? (
            <>
              <Button variant="secondary" onClick={() => ai.pick("flight")}>
                <Sparkles className="h-4 w-4 text-brand-500" /> Desde boleto
              </Button>
              <Button onClick={() => ed.openNew()}>
                <Plus className="h-4.5 w-4.5" /> Vuelo
              </Button>
            </>
          ) : null
        }
      />
      {!data.flights.length ? (
        <EmptyState
          icon={Plane}
          title="Sin vuelos todavía"
          text="Registra cada vuelo con su hora, terminal, asientos y adjunta el boleto o pase de abordar para tenerlo a la mano en el aeropuerto."
          action={
            canEdit ? (
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={() => ai.pick("flight")}>
                  <Sparkles className="h-4.5 w-4.5" /> Subir boleto y que Claude lo llene
                </Button>
                <Button variant="secondary" onClick={() => ed.openNew()}>
                  <Plus className="h-4.5 w-4.5" /> A mano
                </Button>
              </div>
            ) : null
          }
        />
      ) : (
        <div className="flex flex-col gap-8">
          {upcoming[0] ? <NextFlightHero flight={upcoming[0]} /> : null}
          {upcoming.length ? (
            <section>
              <h2 className="mb-3 flex items-center gap-2 px-1 text-sm font-bold uppercase tracking-wider text-ink-400">
                Por volar <span className="rounded-full bg-ink-900/5 px-2 py-0.5 text-[11px]">{upcoming.length}</span>
              </h2>
            <motion.div variants={listVariants} initial="hidden" animate="show" className="grid gap-4 md:grid-cols-2">
              {upcoming.map((f) => (
                <motion.div key={f.id} id={`flight-${f.id}`} variants={itemVariants} className={ring(f)}>
                  <FlightCard flight={f} onEdit={canEdit ? () => ed.openEdit(f) : undefined} />
                </motion.div>
              ))}
            </motion.div>
            </section>
          ) : null}
          {past.length ? (
            <section>
              <h2 className="mb-3 flex items-center gap-2 px-1 text-sm font-bold uppercase tracking-wider text-ink-400">
                Ya volados <span className="rounded-full bg-ink-900/5 px-2 py-0.5 text-[11px]">{past.length}</span>
              </h2>
              <div className="grid gap-4 md:grid-cols-2">
                {past.map((f) => (
                  <div key={f.id} id={`flight-${f.id}`} className={ring(f)}>
                    <FlightCard flight={f} onEdit={canEdit ? () => ed.openEdit(f) : undefined} />
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      )}
      <FlightForm key={ed.key} open={ed.open} onClose={ed.close} item={ed.item} />
      {ai.element}
    </div>
  );
}
