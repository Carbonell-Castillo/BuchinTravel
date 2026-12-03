"use client";

import { AnimatePresence, motion } from "motion/react";
import { Circle, CircleCheck, LayoutGrid, MapPin, Plus, Search, Sparkles, UtensilsCrossed, X } from "lucide-react";
import { useMemo, useState } from "react";
import { countryName } from "@/lib/countries";
import { CATEGORIES, PLACE_CATEGORY_ORDER } from "@/lib/theme";
import { cn } from "@/lib/format";
import type { Activity, Category, Place } from "@/lib/types";
import { EmptyState, Flag, SectionHeader } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { PlaceCard } from "../cards";
import { ActivityForm, PlaceForm } from "../forms";
import { useEditor } from "../useEditor";
import { useTrip } from "../TripContext";

/* ------------------------------ Filtros ------------------------------ */

const FADE = "[mask-image:linear-gradient(to_right,transparent,black_12px,black_calc(100%-24px),transparent)]";
const chipBase = "relative inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold outline-none transition focus-visible:ring-2 focus-visible:ring-brand-300 focus-visible:ring-offset-2";

function PlaceFilters({
  q,
  setQ,
  cat,
  setCat,
  dest,
  setDest,
  status,
  setStatus,
  shown,
}: {
  q: string;
  setQ: (v: string) => void;
  cat: "all" | Category;
  setCat: (v: "all" | Category) => void;
  dest: string;
  setDest: (v: string) => void;
  status: "all" | "todo" | "done";
  setStatus: (v: "all" | "todo" | "done") => void;
  shown: number;
}) {
  const { data } = useTrip();
  const cats = PLACE_CATEGORY_ORDER.filter((c) => data.places.some((p) => p.category === c));
  const visited = data.places.filter((p) => p.visited).length;
  const active = (cat !== "all" ? 1 : 0) + (dest !== "all" ? 1 : 0) + (status !== "all" ? 1 : 0) + (q.trim() ? 1 : 0);
  const clear = () => {
    setQ("");
    setCat("all");
    setDest("all");
    setStatus("all");
  };
  const STATUS = [
    { v: "all" as const, label: "Todos", icon: LayoutGrid, n: data.places.length },
    { v: "todo" as const, label: "Pendientes", icon: Circle, n: data.places.length - visited },
    { v: "done" as const, label: "Visitados", icon: CircleCheck, n: visited },
  ];

  return (
    <div className="mb-5 flex flex-col gap-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        {/* Búsqueda */}
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-ink-300" />
          <input
            className="h-12 w-full rounded-2xl bg-white pl-11 pr-10 text-[15px] shadow-soft outline-none ring-1 ring-ink-900/5 transition placeholder:text-ink-300 focus:ring-2 focus:ring-brand-300"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por nombre, nota o dirección…"
          />
          {q ? (
            <button onClick={() => setQ("")} className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-ink-400 hover:bg-ink-900/5" aria-label="Borrar búsqueda">
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>
        {/* Estado */}
        <div className="grid grid-cols-3 gap-1 rounded-2xl bg-white p-1 shadow-soft ring-1 ring-ink-900/5 sm:flex">
          {STATUS.map((o) => {
            const on = status === o.v;
            return (
              <button
                key={o.v}
                onClick={() => setStatus(o.v)}
                className={cn(
                  "relative flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold outline-none transition sm:text-sm",
                  on ? (o.v === "done" ? "text-white" : "text-white") : "text-ink-500 hover:text-ink-900"
                )}
              >
                {on ? (
                  <motion.span
                    layoutId="place-status"
                    className={cn("absolute inset-0 rounded-xl", o.v === "done" ? "bg-emerald-500" : o.v === "todo" ? "bg-brand-500" : "bg-ink-900")}
                    transition={{ type: "spring", stiffness: 500, damping: 36 }}
                  />
                ) : null}
                <o.icon className="relative h-4 w-4" />
                <span className="relative">{o.label}</span>
                <span className={cn("relative rounded-full px-1.5 text-[10px]", on ? "bg-white/25" : "bg-ink-900/5")}>{o.n}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Categorías */}
      <div className={cn("no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 sm:mx-0 sm:px-0", FADE)}>
        <button onClick={() => setCat("all")} className={cn(chipBase, cat === "all" ? "bg-ink-900 text-white shadow-soft" : "bg-white text-ink-600 ring-1 ring-ink-900/5 hover:ring-ink-900/15")}>
          <Sparkles className="h-4 w-4" /> Todo
        </button>
        {cats.map((c) => {
          const meta = CATEGORIES[c];
          const on = cat === c;
          const n = data.places.filter((p) => p.category === c).length;
          return (
            <motion.button
              key={c}
              whileTap={{ scale: 0.95 }}
              onClick={() => setCat(on ? "all" : c)}
              className={cn(chipBase, "pl-1.5", on ? "text-white shadow-soft" : "bg-white text-ink-700 ring-1 ring-ink-900/5 hover:ring-ink-900/15")}
              style={on ? { background: meta.color } : undefined}
            >
              <span className="grid h-7 w-7 place-items-center rounded-full" style={on ? { background: "rgb(255 255 255 / .22)" } : { background: meta.color + "18", color: meta.color }}>
                <meta.icon className="h-4 w-4" />
              </span>
              {meta.label}
              <span className={cn("text-xs", on ? "text-white/80" : "text-ink-300")}>{n}</span>
            </motion.button>
          );
        })}
      </div>

      {/* Destinos */}
      {data.destinations.length > 1 ? (
        <div className={cn("no-scrollbar -mx-4 flex items-center gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:px-0", FADE)}>
          <MapPin className="mr-0.5 h-4 w-4 shrink-0 text-ink-300" />
          {[{ id: "all", label: "Todos los destinos", code: null as string | null }, ...data.destinations.map((d) => ({ id: String(d.id), label: d.city || countryName(d.country_code), code: d.country_code }))].map((d) => {
            const on = dest === d.id;
            const n = d.id === "all" ? data.places.length : data.places.filter((p) => String(p.destination_id) === d.id).length;
            return (
              <button
                key={d.id}
                onClick={() => setDest(on && d.id !== "all" ? "all" : d.id)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold outline-none transition focus-visible:ring-2 focus-visible:ring-brand-300",
                  on ? "bg-ink-900 text-white" : "bg-transparent text-ink-500 ring-1 ring-ink-900/10 hover:bg-white"
                )}
              >
                {d.code ? <Flag code={d.code} size={10} /> : null}
                {d.label}
                <span className={on ? "text-white/60" : "text-ink-300"}>{n}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Resumen */}
      <AnimatePresence initial={false}>
        {active ? (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="flex items-center justify-between overflow-hidden px-1 text-xs"
          >
            <span className="font-semibold text-ink-500">
              Mostrando {shown} de {data.places.length} · {active} {active === 1 ? "filtro" : "filtros"}
            </span>
            <button onClick={clear} className="inline-flex items-center gap-1 font-bold text-brand-600 hover:underline">
              <X className="h-3.5 w-3.5" /> Limpiar
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export function PlacesView() {
  const { data, canEdit, go, param } = useTrip();
  const placeEd = useEditor<Place>();
  const actEd = useEditor<Activity>();
  const [cat, setCat] = useState<"all" | Category>("all");
  const [dest, setDest] = useState<string>(param("dest") ?? "all");
  const [status, setStatus] = useState<"all" | "todo" | "done">("all");
  const [q, setQ] = useState("");

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data.places.filter(
      (p) =>
        (cat === "all" || p.category === cat) &&
        (dest === "all" || String(p.destination_id) === dest) &&
        (status === "all" || (status === "done" ? p.visited : !p.visited)) &&
        (!s || p.name.toLowerCase().includes(s) || (p.notes ?? "").toLowerCase().includes(s) || (p.address ?? "").toLowerCase().includes(s))
    );
  }, [data.places, cat, dest, status, q]);

  const visited = data.places.filter((p) => p.visited).length;

  return (
    <div>
      <SectionHeader
        title="Lugares y comida"
        subtitle={data.places.length ? `${data.places.length} guardados · ${visited} visitados` : "Restaurantes, cafés, bares y atracciones"}
        action={
          canEdit ? (
            <Button onClick={() => placeEd.openNew(dest !== "all" ? { destination_id: Number(dest) } : undefined)}>
              <Plus className="h-4.5 w-4.5" /> Lugar
            </Button>
          ) : null
        }
      />

      {!data.places.length ? (
        <EmptyState
          icon={UtensilsCrossed}
          title="Guarda lugares que no te quieres perder"
          text="Restaurantes recomendados, cafés bonitos, museos, miradores… Agrégalos con ubicación para verlos en el mapa y sumarlos al itinerario."
          action={
            canEdit ? (
              <Button onClick={() => placeEd.openNew()}>
                <Plus className="h-4.5 w-4.5" /> Guardar primer lugar
              </Button>
            ) : null
          }
        />
      ) : (
        <>
          <PlaceFilters
            q={q}
            setQ={setQ}
            cat={cat}
            setCat={setCat}
            dest={dest}
            setDest={setDest}
            status={status}
            setStatus={setStatus}
            shown={filtered.length}
          />

          {filtered.length ? (
            <motion.div layout className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <AnimatePresence initial={false}>
                {filtered.map((p) => (
                  <motion.div key={p.id} layout initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }}>
                    <PlaceCard
                      place={p}
                      onEdit={() => placeEd.openEdit(p)}
                      onPlan={() => actEd.openNew({ title: p.name, place_id: p.id, category: p.category })}
                      onMap={() => go("mapa", { focus: `p${p.id}` })}
                    />
                  </motion.div>
                ))}
              </AnimatePresence>
            </motion.div>
          ) : (
            <p className="card px-6 py-10 text-center text-sm text-ink-400">Ningún lugar coincide con los filtros.</p>
          )}
        </>
      )}

      {canEdit ? (
        <motion.button
          whileTap={{ scale: 0.9 }}
          onClick={() => placeEd.openNew(dest !== "all" ? { destination_id: Number(dest) } : undefined)}
          className="fixed bottom-24 right-4 z-30 grid h-14 w-14 place-items-center rounded-full bg-brand-500 text-white shadow-[0_12px_30px_-8px_rgb(249_93_53/0.8)] sm:hidden"
          aria-label="Agregar lugar"
        >
          <Plus className="h-6 w-6" />
        </motion.button>
      ) : null}

      <PlaceForm key={`p${placeEd.key}`} open={placeEd.open} onClose={placeEd.close} item={placeEd.item} />
      <ActivityForm key={`a${actEd.key}`} open={actEd.open} onClose={actEd.close} item={actEd.item} />
    </div>
  );
}
