"use client";

/**
 * Chat del día: un botón flotante en el itinerario que abre a Claude enfocado en el día que estás viendo.
 * Cada día tiene su propia conversación; Claude puede proponer actividades, cambios de hora o quitar cosas,
 * y tú apruebas cada cambio. En el celular se abre como panel desde abajo; en pantallas grandes, flotando a la derecha.
 */
import { AnimatePresence, motion } from "motion/react";
import { Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { fmtDate } from "@/lib/dates";
import { AssistantView } from "./views/AssistantView";

export function DayChat({ day }: { day: string }) {
  const [open, setOpen] = useState(false);

  // Escape cierra; en el celular se bloquea el scroll de atrás mientras está abierto
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector("[role=dialog]") && setOpen(false);
    window.addEventListener("keydown", onKey);
    const small = window.matchMedia("(max-width: 639px)").matches;
    const prev = document.body.style.overflow;
    if (small) document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  return (
    <>
      <AnimatePresence>
        {!open ? (
          <motion.button
            key="fab"
            initial={{ opacity: 0, scale: 0.8, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.8 }}
            whileTap={{ scale: 0.92 }}
            onClick={() => setOpen(true)}
            className="group fixed bottom-24 left-4 z-30 sm:left-auto flex h-14 items-center gap-2 rounded-full bg-[linear-gradient(135deg,#ff7a55,#c026d3)] pl-4 pr-4 text-white shadow-[0_14px_34px_-10px_rgb(192_38_211/0.75)] ring-4 ring-white/60 sm:bottom-6 sm:right-6 sm:pr-5"
            aria-label={`Hablar con Claude sobre el ${fmtDate(day, { weekday: "long", day: "numeric", month: "long" })}`}
          >
            <span className="relative grid h-6 w-6 place-items-center">
              <motion.span className="absolute inset-0 rounded-full bg-white/30" animate={{ scale: [1, 1.6, 1], opacity: [0.6, 0, 0.6] }} transition={{ duration: 2.4, repeat: Infinity }} />
              <Sparkles className="relative h-5 w-5" />
            </span>
            <span className="hidden text-sm font-bold sm:inline">Mi día con Claude</span>
          </motion.button>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {open ? (
          <>
            <motion.div
              key="backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOpen(false)}
              className="fixed inset-0 z-[890] bg-ink-900/35 backdrop-blur-[2px] sm:bg-ink-900/10 sm:backdrop-blur-0"
            />
            <motion.section
              key="panel"
              role="complementary"
              aria-label="Chat del día con Claude"
              initial={{ opacity: 0, y: 40, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 40, scale: 0.98 }}
              transition={{ type: "spring", stiffness: 380, damping: 34 }}
              className="fixed inset-x-0 bottom-0 z-[900] flex h-[88dvh] flex-col overflow-hidden rounded-t-[2rem] bg-sand-50 shadow-[0_-20px_60px_-20px_rgb(15_23_42/0.45)] ring-1 ring-ink-900/10 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:h-[min(46rem,calc(100dvh-3rem))] sm:w-[27rem] sm:rounded-[2rem]"
            >
              {/* Asa (celular): tocarla cierra */}
              <button onClick={() => setOpen(false)} className="mx-auto mt-2 h-1.5 w-12 shrink-0 rounded-full bg-ink-200 sm:hidden" aria-label="Cerrar chat" />
              <div className="min-h-0 flex-1">
                <AssistantView key={day} day={day} embedded onClose={() => setOpen(false)} />
              </div>
            </motion.section>
          </>
        ) : null}
      </AnimatePresence>
    </>
  );
}
