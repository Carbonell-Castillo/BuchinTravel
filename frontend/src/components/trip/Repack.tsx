"use client";

/**
 * "Volver a empacar": desmarcar la maleta y la salida con un toque cuando cambian de destino,
 * con "Deshacer" en lugar de confirmación.
 */
import { AnimatePresence, motion } from "motion/react";
import { Check, Luggage, RotateCcw, Undo2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "@/lib/api";
import { addDays, todayISO, tripPhase } from "@/lib/dates";
import { countryName } from "@/lib/countries";
import { destinationOn } from "@/lib/trip";
import type { Destination, TripBundle } from "@/lib/types";
import type { ListKey } from "@/lib/checklist";
import { Flag } from "@/components/ui/Bits";
import { useMounted } from "@/components/ui/hooks";
import { useToast } from "@/components/ui/Toast";
import { useTrip } from "./TripContext";

export const PACK_LISTS: ListKey[] = ["packing", "departure"];

/** ¿Cambian de destino hoy o mañana? (durante el viaje) */
export function nextMove(b: TripBundle, today = todayISO()): { day: string; when: "hoy" | "mañana"; from: Destination; to: Destination } | null {
  if (tripPhase(b.trip.start_date, b.trip.end_date, today).phase !== "ongoing") return null;
  for (const [offset, when] of [
    [0, "hoy"],
    [1, "mañana"],
  ] as const) {
    const day = addDays(today, offset);
    const from = destinationOn(b, addDays(day, -1));
    const to = destinationOn(b, day);
    if (from && to && from.id !== to.id) return { day, when, from, to };
  }
  return null;
}

const placeName = (d: Destination) => d.city || countryName(d.country_code);

/* ------------------------------ Hook ------------------------------ */

export function useRepack() {
  const { data, refresh } = useTrip();
  const toast = useToast();
  const mounted = useMounted();
  const [undo, setUndo] = useState<{ ids: number[]; n: number } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!undo) return;
    const t = window.setTimeout(() => setUndo(null), 9000);
    return () => window.clearTimeout(t);
  }, [undo]);

  const repack = async (lists: ListKey[]) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await api<{ updated: number; ids: number[] }>("checklist.php?action=reset", { method: "POST", body: { trip_id: data.trip.id, lists } });
      await refresh();
      if (r.updated) setUndo({ ids: r.ids, n: r.updated });
      else toast.info("No había nada marcado");
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    if (!undo) return;
    const ids = undo.ids;
    setUndo(null);
    try {
      await api("checklist.php?action=mark", { method: "POST", body: { trip_id: data.trip.id, ids, done: true } });
      await refresh();
    } catch (e) {
      toast.error(e);
    }
  };

  const element = mounted
    ? createPortal(
        <div className="pointer-events-none fixed inset-x-3 bottom-[5.6rem] z-[1100] flex justify-center lg:bottom-6">
          <AnimatePresence>
            {undo ? (
              <motion.div
                initial={{ opacity: 0, y: 20, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.96 }}
                className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl bg-ink-900 px-4 py-3 text-white shadow-lift"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-500">
                  <Check className="h-5 w-5" strokeWidth={3} />
                </span>
                <p className="min-w-0 flex-1 text-sm font-semibold">
                  {undo.n} {undo.n === 1 ? "elemento desmarcado" : "elementos desmarcados"}
                  <span className="block text-xs font-medium text-white/60">Listo para volver a empacar</span>
                </p>
                <button onClick={restore} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold hover:bg-white/20">
                  <Undo2 className="h-3.5 w-3.5" /> Deshacer
                </button>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>,
        document.body
      )
    : null;

  return { repack, busy, element };
}

/* --------------------- Aviso de cambio de destino --------------------- */

export function RepackBanner({ onRepack, busy }: { onRepack: (lists: ListKey[]) => void; busy?: boolean }) {
  const { data, canEdit } = useTrip();
  const move = nextMove(data);
  const key = move ? `bt_repack_${data.trip.id}_${move.day}` : null;
  const [dismissed, setDismissed] = useState(() => (key ? localStorage.getItem(key) === "1" : false));
  const done = data.checklist.filter((c) => PACK_LISTS.includes(c.list) && c.done).length;
  if (!move || !canEdit || !done || dismissed) return null;

  const hide = () => {
    if (key) localStorage.setItem(key, "1");
    setDismissed(true);
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="relative overflow-hidden rounded-[28px] bg-[linear-gradient(135deg,#38bdf8,#2563eb)] p-5 text-white shadow-lift"
    >
      <Luggage className="absolute -right-5 -top-5 h-32 w-32 text-white/10" strokeWidth={1.3} />
      <button onClick={hide} className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full text-white/70 hover:bg-white/15" aria-label="Ahora no">
        <X className="h-4 w-4" />
      </button>
      <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white/80">
        <Flag code={move.from.country_code} size={11} /> {placeName(move.from)} <span aria-hidden>→</span> <Flag code={move.to.country_code} size={11} /> {placeName(move.to)}
      </p>
      <h3 className="mt-1.5 pr-8 font-display text-2xl font-bold leading-tight">
        {move.when === "hoy" ? `Hoy llegan a ${placeName(move.to)}` : `Mañana se van a ${placeName(move.to)}`}
      </h3>
      <p className="mt-1 text-sm text-white/85">¿Volver a empacar? Desmarca la maleta y la salida para revisar todo otra vez y que nada se quede en el hotel.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          onClick={() => {
            onRepack(PACK_LISTS);
            hide();
          }}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-2xl bg-white px-4 py-2.5 text-sm font-bold text-blue-700 shadow-soft transition hover:bg-white/90 disabled:opacity-60"
        >
          <RotateCcw className="h-4 w-4" /> Volver a empacar ({done})
        </button>
        <button onClick={hide} className="rounded-2xl bg-white/15 px-4 py-2.5 text-sm font-semibold hover:bg-white/25">
          Ahora no
        </button>
      </div>
    </motion.section>
  );
}
