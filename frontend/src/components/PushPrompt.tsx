"use client";

/** Tarjeta para activar las notificaciones (aparece si están apagadas; se puede descartar) */
import { AnimatePresence, motion } from "motion/react";
import { BellRing, X } from "lucide-react";
import { useEffect, useState } from "react";
import { enablePush, pushState, sendTestPush } from "@/lib/push";
import { useToast } from "./ui/Toast";

const KEY = "bt_push_prompt_closed";

export function PushPrompt() {
  const toast = useToast();
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    const closed = Number(localStorage.getItem(KEY) ?? 0);
    if (Date.now() - closed < 14 * 24 * 3600_000) return;
    pushState().then((s) => alive && setShow(s === "off"));
    return () => {
      alive = false;
    };
  }, []);

  const close = () => {
    localStorage.setItem(KEY, String(Date.now()));
    setShow(false);
  };

  const enable = async () => {
    setBusy(true);
    try {
      const s = await enablePush();
      if (s === "on") {
        toast.success("¡Listo! Te avisaremos de vuelos, trenes y planes");
        await sendTestPush().catch(() => {});
        setShow(false);
      } else if (s === "denied") {
        toast.info("Bloqueaste las notificaciones. Puedes activarlas en Ajustes → Apps → BuchinTravel.");
        close();
      }
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {show ? (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, height: 0, marginTop: 0 }}
          className="relative flex flex-wrap items-center gap-3 overflow-hidden rounded-3xl bg-[linear-gradient(135deg,#0f172a,#1e293b)] p-4 pr-11 text-white shadow-soft"
        >
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/10">
            <BellRing className="h-5 w-5 text-brand-300" />
          </span>
          <div className="min-w-[11rem] flex-1">
            <p className="font-bold leading-tight">Activa los avisos del viaje</p>
            <p className="text-xs text-white/70">Te avisamos antes de volar, del tren, cuándo salir a tus planes y si tu acompañante cambia algo.</p>
          </div>
          <button onClick={enable} disabled={busy} className="ml-auto shrink-0 rounded-full bg-brand-500 px-4 py-2 text-xs font-bold text-white transition hover:bg-brand-600 disabled:opacity-60">
            {busy ? "…" : "Activar"}
          </button>
          <button onClick={close} className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full text-white/60 hover:bg-white/10 hover:text-white" aria-label="Ahora no">
            <X className="h-4 w-4" />
          </button>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
