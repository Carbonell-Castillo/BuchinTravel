"use client";

import { motion } from "motion/react";
import { BedDouble, Earth, MapPin, Pencil, Plus } from "lucide-react";
import { countryName } from "@/lib/countries";
import { diffDays, fmtRange, todayISO } from "@/lib/dates";
import { cn } from "@/lib/format";
import type { Destination } from "@/lib/types";
import { Badge, EmptyState, Flag, itemVariants, listVariants, SectionHeader } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { DestinationForm } from "../forms";
import { useEditor } from "../useEditor";
import { useTrip } from "../TripContext";

export function RouteView() {
  const { data, canEdit, go, param } = useTrip();
  const ed = useEditor<Destination>();
  const today = todayISO();
  const welcome = param("welcome") === "1";

  const days = (d: Destination) => (d.start_date ? diffDays(d.start_date, d.end_date ?? d.start_date) + 1 : null);
  const countries = Array.from(new Set(data.destinations.map((d) => d.country_code)));
  const totalDays = data.destinations.reduce((s, d) => s + (days(d) ?? 0), 0);

  // Días por país
  const perCountry = countries.map((c) => ({
    code: c,
    days: data.destinations.filter((d) => d.country_code === c).reduce((s, d) => s + (days(d) ?? 0), 0),
    color: data.destinations.find((d) => d.country_code === c)?.color ?? "#94a3b8",
  }));

  return (
    <div>
      <SectionHeader
        title="Países y ruta"
        subtitle={countries.length ? `${countries.length} ${countries.length === 1 ? "país" : "países"} · ${data.destinations.length} destinos` : "Organiza tu viaje por país y ciudad"}
        action={
          canEdit ? (
            <Button onClick={() => ed.openNew()}>
              <Plus className="h-4.5 w-4.5" /> Destino
            </Button>
          ) : null
        }
      />

      {welcome && !data.destinations.length ? (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="mb-5 rounded-3xl bg-ink-900 p-5 text-white">
          <p className="text-lg font-bold">¡Tu viaje está creado!</p>
          <p className="mt-1 text-sm text-white/70">Empieza agregando los países y ciudades que visitarás. Después vienen vuelos, hospedajes y el plan de cada día.</p>
        </motion.div>
      ) : null}

      {!data.destinations.length ? (
        <EmptyState
          icon={Earth}
          title="¿A dónde van?"
          text="Agrega cada país (y ciudad) con sus fechas. Así cada día del itinerario sabrá dónde estás y podrás filtrar lugares por país."
          action={
            canEdit ? (
              <Button onClick={() => ed.openNew()}>
                <Plus className="h-4.5 w-4.5" /> Agregar primer destino
              </Button>
            ) : null
          }
        />
      ) : (
        <>
          {totalDays > 0 ? (
            <div className="card mb-5 p-5">
              <p className="mb-3 text-sm font-bold text-ink-500">Días por país</p>
              <div className="flex h-4 overflow-hidden rounded-full bg-ink-900/5">
                {perCountry
                  .filter((c) => c.days)
                  .map((c, i) => (
                    <motion.div
                      key={c.code}
                      initial={{ width: 0 }}
                      animate={{ width: `${(c.days / totalDays) * 100}%` }}
                      transition={{ duration: 0.8, delay: i * 0.1 }}
                      style={{ background: c.color }}
                      title={`${countryName(c.code)}: ${c.days} días`}
                    />
                  ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
                {perCountry.map((c) => (
                  <span key={c.code} className="flex items-center gap-1.5 text-sm font-semibold text-ink-700">
                    <Flag code={c.code} size={13} /> {countryName(c.code)}
                    <span className="font-medium text-ink-400">{c.days ? `${c.days} d` : "—"}</span>
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          <motion.ol variants={listVariants} initial="hidden" animate="show" className="relative flex flex-col gap-4 pl-8 before:absolute before:bottom-6 before:left-[13px] before:top-6 before:w-0.5 before:bg-[repeating-linear-gradient(to_bottom,rgb(18_24_38/0.15)_0_6px,transparent_6px_12px)]">
            {data.destinations.map((d, i) => {
              const n = days(d);
              const current = d.start_date && d.start_date <= today && (d.end_date ?? d.start_date) >= today;
              const past = d.end_date && d.end_date < today;
              const places = data.places.filter((p) => p.destination_id === d.id);
              const lodgings = data.lodgings.filter((l) => l.destination_id === d.id);
              return (
                <motion.li key={d.id} variants={itemVariants} className="relative">
                  <span
                    className={cn("absolute -left-8 top-6 grid h-7 w-7 place-items-center rounded-full text-xs font-bold text-white ring-4 ring-sand-100", current ? "animate-pulse-ring" : "")}
                    style={{ background: d.color ?? "#94a3b8" }}
                  >
                    {i + 1}
                  </span>
                  <div className={cn("card overflow-hidden", past ? "opacity-75" : "", current ? "ring-2 ring-brand-300" : "")}>
                    <div className="flex items-start gap-4 p-5">
                      <Flag code={d.country_code} size={34} className="mt-1 rounded-md" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            {current ? <Badge className="mb-1 bg-brand-500 text-white">Estás aquí</Badge> : null}
                            <h3 className="truncate text-xl font-bold">{d.city || countryName(d.country_code)}</h3>
                            {d.city ? <p className="text-sm font-medium text-ink-400">{countryName(d.country_code)}</p> : null}
                          </div>
                          {canEdit ? (
                            <button onClick={() => ed.openEdit(d)} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-300 hover:bg-ink-900/5 hover:text-ink-700" aria-label="Editar">
                              <Pencil className="h-4 w-4" />
                            </button>
                          ) : null}
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-semibold">
                          <span className="rounded-full bg-sand-100 px-3 py-1.5 text-ink-600">{fmtRange(d.start_date, d.end_date)}</span>
                          {n ? <span className="rounded-full bg-sand-100 px-3 py-1.5 text-ink-600">{n} {n === 1 ? "día" : "días"}</span> : null}
                          <button onClick={() => go("lugares", { dest: String(d.id) })} className="inline-flex items-center gap-1.5 rounded-full bg-sand-100 px-3 py-1.5 text-ink-600 hover:bg-sand-200">
                            <MapPin className="h-3.5 w-3.5" /> {places.length} lugares
                          </button>
                          {lodgings.length ? <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-sand-100 px-3 py-1.5 text-ink-600"><BedDouble className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{lodgings.map((l) => l.name).join(", ")}</span></span> : null}
                        </div>
                        {d.notes ? <p className="mt-3 whitespace-pre-line text-sm text-ink-500">{d.notes}</p> : null}
                      </div>
                    </div>
                  </div>
                </motion.li>
              );
            })}
          </motion.ol>
        </>
      )}

      <DestinationForm key={ed.key} open={ed.open} onClose={ed.close} item={ed.item} />
    </div>
  );
}
