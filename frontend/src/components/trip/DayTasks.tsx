"use client";

/**
 * Pendientes de un día del viaje: "el día 3, lo primero: comprar la tarjeta de transporte".
 * Lista numerada en orden, se marcan con un toque y se agregan en una línea. Sugiere tareas
 * según el día (llegada a una ciudad nueva, vuelo, check-out…).
 */
import { AnimatePresence, motion } from "motion/react";
import { Check, CornerDownLeft, ListTodo, Plus, X } from "lucide-react";
import { useMemo, useState } from "react";
import { addDays, datePart, fmtDate, todayISO } from "@/lib/dates";
import { cn } from "@/lib/format";
import { destinationOn } from "@/lib/trip";
import type { ChecklistItem, TripBundle } from "@/lib/types";
import { useToast } from "@/components/ui/Toast";
import { useTrip } from "./TripContext";

/** Ideas de pendientes para ese día según lo que pasa en él */
function suggestionsFor(b: TripBundle, day: string, existing: Set<string>): string[] {
  const out: string[] = [];
  const dest = destinationOn(b, day);
  const prev = destinationOn(b, addDays(day, -1));
  const arriving = dest && (dest.start_date === day || (prev && prev.id !== dest.id));
  if (arriving) {
    out.push("Comprar la tarjeta de transporte", "Sacar efectivo local", "Activar la eSIM / datos");
  }
  for (const f of b.flights) {
    if (datePart(f.depart_at) === addDays(day, 1)) out.push(`Check-in en línea del vuelo ${f.flight_number || `${f.from_code} → ${f.to_code}`}`);
    if (datePart(f.depart_at) === day) out.push("Descargar el pase de abordar");
  }
  for (const t of b.trains ?? []) if (datePart(t.depart_at) === day) out.push(`Tener a la mano el boleto del ${t.number || "tren"}`);
  for (const l of b.lodgings) if (datePart(l.check_out) === day) out.push(`Hacer maletas y revisar el cuarto (${l.name})`);
  for (const a of b.activities) if (a.day === addDays(day, 1) && a.start_time) out.push(`Confirmar ${a.title} de mañana`);
  if (!out.length) out.push("Reservar restaurante para la cena", "Cargar el power bank");
  return Array.from(new Set(out)).filter((t) => !existing.has(t.toLowerCase())).slice(0, 4);
}

export function DayTasks({ day, overdue = false, className }: { day: string; overdue?: boolean; className?: string }) {
  const { data, canEdit, save, toggle } = useTrip();
  const toast = useToast();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const today = todayISO();

  const items = useMemo(() => {
    const mine = data.checklist.filter((c) => c.day === day);
    const late = overdue ? data.checklist.filter((c) => c.day && c.day < day && !c.done) : [];
    const order = (a: ChecklistItem, b: ChecklistItem) => (a.day ?? "").localeCompare(b.day ?? "") || a.sort_order - b.sort_order || a.id - b.id;
    return [...late.sort(order), ...mine.sort(order)];
  }, [data.checklist, day, overdue]);
  const pending = items.filter((c) => !c.done).length;
  const ideas = canEdit ? suggestionsFor(data, day, new Set(items.map((c) => c.text.toLowerCase()))) : [];

  if (!items.length && !canEdit) return null;

  const add = async (t: string) => {
    const v = t.trim();
    if (!v) return;
    setBusy(true);
    try {
      const max = Math.max(0, ...data.checklist.map((c) => c.sort_order));
      await save("checklist", { list: "todo", text: v, day, sort_order: max + 1 });
      setText("");
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={cn("card overflow-hidden", className)}>
      <div className="flex items-center gap-3 px-4 pb-2 pt-3.5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-600">
          <ListTodo className="h-4.5 w-4.5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-bold leading-tight text-ink-900">Pendientes {day === today ? "de hoy" : "del día"}</h3>
          <p className="text-xs text-ink-400">{items.length ? (pending ? `${pending} por hacer · en orden` : "¡Todo listo! 🎉") : "Lo que hay que resolver ese día, en orden"}</p>
        </div>
        {items.length ? (
          <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-xs font-bold", pending ? "bg-violet-50 text-violet-700" : "bg-emerald-50 text-emerald-700")}>
            {items.length - pending}/{items.length}
          </span>
        ) : null}
      </div>

      {items.length ? (
        <ol className="flex flex-col px-2 pb-1">
          <AnimatePresence initial={false}>
            {items.map((c, i) => (
              <motion.li key={c.id} layout initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} className="flex items-center gap-3 rounded-2xl px-2 py-2 hover:bg-sand-50">
                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={() => toggle("checklist", c.id, "done", !c.done)}
                  className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold transition", c.done ? "bg-emerald-500 text-white" : "border-2 border-violet-200 text-violet-500 hover:border-violet-400")}
                  aria-label={c.done ? "Desmarcar" : "Marcar como hecho"}
                >
                  {c.done ? <Check className="h-4 w-4" strokeWidth={3} /> : i + 1}
                </button>
                <span className={cn("min-w-0 flex-1 text-sm font-semibold [overflow-wrap:anywhere]", c.done ? "text-ink-300 line-through" : "text-ink-800")}>{c.text}</span>
                {c.day && c.day < day ? (
                  <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">{fmtDate(c.day, { day: "numeric", month: "short" })}</span>
                ) : null}
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
      ) : null}

      {canEdit ? (
        <div className="border-t border-ink-900/5 px-3 py-2.5">
          {adding || items.length ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void add(text);
              }}
              className="flex items-center gap-2"
            >
              <Plus className="ml-1 h-4 w-4 shrink-0 text-ink-300" />
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Agregar pendiente…"
                maxLength={255}
                autoFocus={adding}
                className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-ink-900 outline-none placeholder:text-ink-300"
              />
              {text.trim() ? (
                <button type="submit" disabled={busy} className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-violet-600 text-white disabled:opacity-60" aria-label="Agregar">
                  <CornerDownLeft className="h-4 w-4" />
                </button>
              ) : adding && !items.length ? (
                <button type="button" onClick={() => setAdding(false)} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-300 hover:bg-sand-100" aria-label="Cancelar">
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </form>
          ) : (
            <button onClick={() => setAdding(true)} className="flex w-full items-center gap-2 px-1 py-1.5 text-sm font-semibold text-violet-700">
              <Plus className="h-4 w-4" /> Agregar pendiente para este día
            </button>
          )}
          {ideas.length ? (
            <div className="no-scrollbar -mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
              {ideas.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => add(t)}
                  disabled={busy}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-700 transition hover:bg-violet-100 disabled:opacity-60"
                >
                  <Plus className="h-3 w-3" /> {t}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
