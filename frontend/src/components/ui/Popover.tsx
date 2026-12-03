"use client";

import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, X } from "lucide-react";
import { forwardRef, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/format";
import { Field } from "./Field";
import { useMediaQuery, useMounted } from "./hooks";
import { Sheet } from "./Sheet";

/**
 * Panel flotante anclado a un campo. En escritorio aparece junto al campo
 * (se voltea hacia arriba si no cabe); en móvil se abre como hoja inferior.
 */
export function Popover({
  anchor,
  open,
  onClose,
  children,
  width,
  mobileTitle,
  className,
}: {
  anchor: React.RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  /** "anchor" = mismo ancho que el campo; número = ancho fijo mínimo */
  width?: "anchor" | number;
  mobileTitle?: React.ReactNode;
  className?: string;
}) {
  const mounted = useMounted();
  const desktop = useMediaQuery("(min-width: 640px)");
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number; up: boolean } | null>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);


  useLayoutEffect(() => {
    if (!open || !desktop) return;
    const place = () => {
      const a = anchor.current;
      if (!a) return;
      const r = a.getBoundingClientRect();
      const h = panel.current?.offsetHeight ?? 320;
      const w = Math.max(width === "anchor" || width == null ? r.width : 0, typeof width === "number" ? width : 0, 220);
      const below = window.innerHeight - r.bottom;
      const up = below < h + 16 && r.top > below;
      const left = Math.min(Math.max(8, r.left), window.innerWidth - w - 8);
      const top = up ? Math.max(8, r.top - h - 8) : r.bottom + 8;
      setPos((p) => (p && p.top === top && p.left === left && p.width === w && p.up === up ? p : { top, left, width: w, up }));
    };
    place();
    const ro = new ResizeObserver(place);
    if (panel.current) ro.observe(panel.current);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (panel.current?.contains(t) || anchor.current?.contains(t)) return;
      onCloseRef.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation(); // no cierres también la hoja de atrás
        onCloseRef.current();
      }
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open, desktop, anchor, width]);

  if (!mounted) return null;

  if (!desktop) {
    return (
      <Sheet open={open} onClose={onClose} title={mobileTitle} size="sm">
        {children}
      </Sheet>
    );
  }

  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div
          ref={panel}
          initial={{ opacity: 0, scale: 0.97, y: pos?.up ? 6 : -6 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.97 }}
          transition={{ duration: 0.14 }}
          style={pos ? { position: "fixed", top: pos.top, left: pos.left, width: pos.width } : { position: "fixed", top: -9999, left: -9999, visibility: "hidden" }}
          className={cn("z-[1200] overflow-hidden rounded-2xl bg-white shadow-lift ring-1 ring-ink-900/10", pos?.up ? "origin-bottom" : "origin-top", className)}
          role="dialog"
        >
          {children}
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}

/** Botón con apariencia de campo de formulario, para abrir selectores. */
export const FieldButton = forwardRef<
  HTMLButtonElement,
  {
    icon?: React.ReactNode;
    children?: React.ReactNode;
    placeholder?: string;
    onClick: () => void;
    onClear?: () => void;
    open?: boolean;
    error?: boolean;
    className?: string;
    disabled?: boolean;
    id?: string;
  }
>(function FieldButton({ icon, children, placeholder, onClick, onClear, open, error, className, disabled, id }, ref) {
  const empty = children == null || children === "" || children === false;
  return (
    <div className={cn("relative", className)}>
      <button
        ref={ref}
        id={id}
        type="button"
        disabled={disabled}
        onClick={onClick}
        aria-expanded={open}
        className={cn(
          "field flex min-h-[50px] items-center gap-2.5 text-left",
          open ? "border-brand-400 bg-white ring-4 ring-brand-100" : "",
          error ? "border-rose-300" : "",
          onClear && !empty ? "pr-16" : "pr-10"
        )}
      >
        {icon ? <span className="flex shrink-0 items-center text-ink-400">{icon}</span> : null}
        <span className={cn("min-w-0 flex-1 truncate", empty ? "text-ink-300" : "text-ink-900")}>{empty ? placeholder : children}</span>
      </button>
      {onClear && !empty && !disabled ? (
        <button
          type="button"
          onClick={onClear}
          className="absolute right-9 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-ink-300 hover:bg-ink-900/5 hover:text-ink-700"
          aria-label="Quitar"
        >
          <X className="h-4 w-4" />
        </button>
      ) : null}
      <ChevronDown className={cn("pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400 transition", open ? "rotate-180" : "")} />
    </div>
  );
});

/** Envoltura estándar: etiqueta + ayuda/error alrededor de un FieldButton. */
export function PickerField({ label, hint, error, children, className }: { label?: React.ReactNode; hint?: React.ReactNode; error?: string | null; children: React.ReactNode; className?: string }) {
  return (
    <Field label={label} hint={hint} error={error} className={className}>
      {children}
    </Field>
  );
}
