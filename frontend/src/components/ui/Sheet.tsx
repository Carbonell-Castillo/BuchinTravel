"use client";

import { AnimatePresence, motion, useDragControls } from "motion/react";
import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/format";
import { useMediaQuery, useMounted } from "./hooks";

/**
 * Modal adaptable: en móvil es una hoja inferior que se cierra arrastrando
 * hacia abajo; en escritorio es un diálogo centrado.
 */
export function Sheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  const mounted = useMounted();
  const desktop = useMediaQuery("(min-width: 640px)");
  const controls = useDragControls();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    // Enfoca el primer campo del formulario al abrir (solo escritorio, para no abrir el teclado en móvil)
    const t = window.setTimeout(() => {
      if (window.matchMedia("(min-width: 640px)").matches) {
        panelRef.current?.querySelector<HTMLElement>("input:not([type=hidden]):not([type=file]),textarea,select")?.focus();
      }
    }, 180);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
      window.clearTimeout(t);
    };
  }, [open]);

  if (!mounted) return null;

  const width = { sm: "sm:max-w-md", md: "sm:max-w-xl", lg: "sm:max-w-2xl", xl: "sm:max-w-4xl" }[size];

  return createPortal(
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-[1000] flex items-end justify-center sm:items-center sm:p-6">
          <motion.div
            className="absolute inset-0 bg-ink-950/40 backdrop-blur-[3px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            className={cn(
              "relative flex max-h-[94dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-white shadow-lift sm:max-h-[88dvh] sm:rounded-[28px]",
              width
            )}
            initial={desktop ? { opacity: 0, scale: 0.96, y: 16 } : { y: "100%" }}
            animate={desktop ? { opacity: 1, scale: 1, y: 0 } : { y: 0 }}
            exit={desktop ? { opacity: 0, scale: 0.97, y: 10 } : { y: "100%" }}
            transition={{ type: "spring", damping: 32, stiffness: 380 }}
            drag={desktop ? false : "y"}
            dragControls={controls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.7 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 110 || info.velocity.y > 500) onClose();
            }}
          >
            {/* Asa para arrastrar (móvil) */}
            <div
              className="flex touch-none justify-center pb-1 pt-3 sm:hidden"
              onPointerDown={(e) => controls.start(e)}
            >
              <div className="h-1.5 w-11 rounded-full bg-ink-200" />
            </div>
            {!title ? (
              <button
                type="button"
                onClick={onClose}
                className="absolute right-4 top-4 z-10 hidden h-9 w-9 place-items-center rounded-full bg-white/90 text-ink-500 shadow-soft transition hover:text-ink-900 sm:grid"
                aria-label="Cerrar"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            ) : null}
            {title ? (
              <div
                className="flex items-start justify-between gap-4 px-5 pb-3 pt-1 sm:px-7 sm:pt-6"
                onPointerDown={(e) => !desktop && controls.start(e)}
              >
                <div className="min-w-0">
                  <h2 className="text-xl font-bold text-ink-900 sm:text-2xl">{title}</h2>
                  {subtitle ? <p className="mt-0.5 text-sm text-ink-400">{subtitle}</p> : null}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="-mr-1 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink-900/5 text-ink-500 transition hover:bg-ink-900/10 hover:text-ink-900"
                  aria-label="Cerrar"
                >
                  <X className="h-4.5 w-4.5" />
                </button>
              </div>
            ) : null}
            <div className="flex-1 overflow-y-auto overscroll-contain px-5 pb-5 sm:px-7 sm:pb-6">{children}</div>
            {footer ? (
              <div className="safe-bottom border-t border-ink-900/5 bg-white/90 px-5 pt-3 backdrop-blur sm:px-7 sm:pb-5">{footer}</div>
            ) : null}
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}
