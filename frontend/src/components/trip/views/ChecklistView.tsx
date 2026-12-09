"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { CalendarDays, Check, DoorOpen, Eye, EyeOff, LayoutTemplate, MoreHorizontal, Plus, RotateCcw, Sparkles, Trash2, X } from "lucide-react";
import { createElement, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "@/lib/api";
import { aiChecklist, useAiStatus, type AiChecklistResult } from "@/lib/ai";
import { LIST_ORDER, LISTS, normalizeText, templatesFor, type ListKey } from "@/lib/checklist";
import { sectionIcon } from "@/lib/icons";
import { PACK_LISTS, RepackBanner, useRepack } from "../Repack";
import { countdown, fmtDate, parseDateTime, todayISO, tripPhase } from "@/lib/dates";
import { nextFlight, tripDays } from "@/lib/trip";
import { cn, firstName } from "@/lib/format";
import type { ChecklistItem } from "@/lib/types";
import { Avatar, EmptyState, SectionHeader } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/Confirm";
import { Sheet } from "@/components/ui/Sheet";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { useMounted } from "@/components/ui/hooks";
import { useTrip } from "../TripContext";

/* ------------------------------ Utilidades ------------------------------ */

export function Ring({ value, size = 56, stroke = 6, color = "#f95d35", track = "rgb(18 24 38 / 0.08)", children }: { value: number; size?: number; stroke?: number; color?: string; track?: string; children?: React.ReactNode }) {
  const r = size / 2 - stroke / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={c}
          initial={false}
          animate={{ strokeDashoffset: c * (1 - Math.min(1, Math.max(0, value))) }}
          transition={{ type: "spring", stiffness: 120, damping: 20 }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

function stats(items: ChecklistItem[]) {
  const done = items.filter((i) => i.done).length;
  return { done, total: items.length, pct: items.length ? done / items.length : 0 };
}

function useBulk() {
  const { data, refresh } = useTrip();
  const toast = useToast();
  return async (items: { list: ListKey; section: string | null; text: string; assigned_to?: number | null }[]) => {
    if (!items.length) return false;
    try {
      await api("checklist.php?action=bulk", { method: "POST", body: { trip_id: data.trip.id, items } });
      await refresh();
      toast.success(items.length === 1 ? "Agregado" : `${items.length} elementos agregados`);
      return true;
    } catch (e) {
      toast.error(e);
      return false;
    }
  };
}

/* ------------------------------ Íconos ------------------------------- */

function ListIcon({ list, className, strokeWidth }: { list: ListKey; className?: string; strokeWidth?: number }) {
  const Icon = LISTS[list].icon;
  return <Icon className={className} strokeWidth={strokeWidth} />;
}

/** Nombre de sección con su ícono; vacío = "General" */
function SectionLabel({ name, as: Tag = "span", className }: { name: string | null; as?: "span" | "h3"; className?: string }) {
  return (
    <Tag className={cn("inline-flex items-center gap-1.5", className)}>
      {createElement(sectionIcon(name), { className: "h-[1.1em] w-[1.1em] shrink-0 opacity-80" })}
      {name || "General"}
    </Tag>
  );
}

/* ------------------------------ Confeti ------------------------------ */

function Confetti() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 46 }, (_, i) => ({
        id: i,
        x: (i * 37) % 100,
        delay: (i % 10) * 0.08,
        rot: (i * 53) % 360,
        dur: 2.2 + ((i * 7) % 10) / 10,
        color: ["#f95d35", "#2563eb", "#16a34a", "#c026d3", "#f59e0b", "#0ea5e9"][i % 6],
        shape: i % 3,
      })),
    []
  );
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {pieces.map((p) => (
        <motion.span
          key={p.id}
          className="absolute top-0"
          style={{ left: `${p.x}%` }}
          initial={{ y: -40, rotate: 0, opacity: 1 }}
          animate={{ y: "110vh", rotate: p.rot + 360, opacity: [1, 1, 0.8] }}
          transition={{ duration: p.dur, delay: p.delay, ease: "easeIn" }}
        >
          <span className={cn("block", p.shape === 0 ? "h-3 w-2 rounded-sm" : p.shape === 1 ? "h-2.5 w-2.5 rounded-full" : "h-1.5 w-4 rounded-full")} style={{ background: p.color }} />
        </motion.span>
      ))}
    </div>
  );
}

/* ---------------------------- Modo salida ---------------------------- */

function DepartureMode({ open, onClose }: { open: boolean; onClose: () => void }) {
  const mounted = useMounted();
  const { data, toggle } = useTrip();
  const [list, setList] = useState<ListKey>("departure");
  const items = data.checklist.filter((c) => c.list === list);
  const pending = items.filter((c) => !c.done);
  const s = stats(items);
  const allDone = items.length > 0 && pending.length === 0;
  const flight = nextFlight(data);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!mounted) return null;
  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[1050] flex flex-col bg-[linear-gradient(160deg,#121826,#1c2433_55%,#3a1d17)] text-white">
          {allDone ? <Confetti key={list} /> : null}
          <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col overflow-hidden px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))]">
            <div className="flex items-center justify-between">
              <div className="flex rounded-full bg-white/10 p-1">
                {(["departure", "packing"] as ListKey[]).map((l) => (
                  <button key={l} onClick={() => setList(l)} className={cn("relative rounded-full px-4 py-2 text-sm font-bold transition", list === l ? "text-ink-900" : "text-white/70")}>
                    {list === l ? <motion.span layoutId="dm-tab" className="absolute inset-0 rounded-full bg-white" /> : null}
                    <span className="relative inline-flex items-center gap-1.5">
                      <ListIcon list={l} className="h-4 w-4" /> {LISTS[l].short}
                    </span>
                  </button>
                ))}
              </div>
              <button onClick={onClose} className="grid h-11 w-11 place-items-center rounded-full bg-white/10 hover:bg-white/20" aria-label="Cerrar">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-6 flex items-center gap-4">
              <Ring value={s.pct} size={76} stroke={8} color="#ff7a55" track="rgb(255 255 255 / 0.12)">
                <span className="font-display text-lg font-bold">{Math.round(s.pct * 100)}%</span>
              </Ring>
              <div>
                <h2 className="font-display text-3xl font-bold leading-tight">{allDone ? "¡Todo listo!" : list === "departure" ? "Antes de salir" : "¿Ya va en la maleta?"}</h2>
                <p className="text-sm text-white/70">
                  {allDone ? "Buen viaje" : `${pending.length} ${pending.length === 1 ? "pendiente" : "pendientes"} · toca cada uno al terminarlo`}
                  {flight && !allDone ? ` · tu vuelo sale en ${countdown(parseDateTime(flight.depart_at))}` : ""}
                </p>
              </div>
            </div>

            <div className="no-scrollbar mt-6 flex-1 overflow-y-auto pb-6">
              {items.length === 0 ? (
                <p className="mt-10 text-center text-white/60">Esta lista está vacía. Ciérrala y agrega elementos o una plantilla.</p>
              ) : allDone ? (
                <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="mt-10 flex flex-col items-center text-center">
                  <motion.div animate={{ y: [0, -14, 0], rotate: [0, 8, 0] }} transition={{ duration: 2.4, repeat: Infinity }} className="grid h-32 w-32 place-items-center rounded-[40px] text-white shadow-lift" style={{ background: LISTS[list].gradient }}>
                    <ListIcon list={list} className="h-16 w-16" strokeWidth={1.7} />
                  </motion.div>
                  <p className="mt-6 max-w-xs text-lg text-white/80">{list === "departure" ? "La casa está lista. ¡A disfrutar el viaje!" : "La maleta está completa. Nada se queda."}</p>
                  <Button className="mt-8" size="lg" onClick={onClose}>
                    Cerrar
                  </Button>
                </motion.div>
              ) : (
                <ul className="flex flex-col gap-2.5">
                  <AnimatePresence initial={false}>
                    {pending.map((c) => (
                      <motion.li key={c.id} layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 120, transition: { duration: 0.25 } }}>
                        <button
                          onClick={() => toggle("checklist", c.id, "done", true)}
                          className="flex w-full items-center gap-4 rounded-3xl bg-white/[0.07] px-5 py-4 text-left ring-1 ring-white/10 transition hover:bg-white/[0.12] active:scale-[0.98]"
                        >
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border-2 border-white/40" />
                          <span className="min-w-0 flex-1">
                            <span className="block text-lg font-semibold leading-snug">{c.text}</span>
                            {c.section ? (
                              <SectionLabel name={c.section} className="text-xs text-white/50" />
                            ) : null}
                          </span>
                        </button>
                      </motion.li>
                    ))}
                  </AnimatePresence>
                  {s.done ? <p className="mt-3 text-center text-sm text-white/40">✓ {s.done} ya {s.done === 1 ? "está listo" : "están listos"}</p> : null}
                </ul>
              )}
            </div>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}

/* ------------------------------ Plantillas ------------------------------ */

function TemplatesSheet({ open, onClose, list }: { open: boolean; onClose: () => void; list: ListKey }) {
  const { data } = useTrip();
  const bulk = useBulk();
  const sections = useMemo(() => templatesFor(list, data), [list, data]);
  const existing = useMemo(() => new Set(data.checklist.filter((c) => c.list === list).map((c) => normalizeText(c.text))), [data.checklist, list]);
  const [sel, setSel] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);

  // Elementos ya ofrecidos desde que se abrió la hoja: el viaje se refresca solo cada cierto
  // tiempo y eso NO debe volver a marcar lo que el usuario quitó.
  const offered = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!open) {
      offered.current = null;
      return;
    }
    const first = offered.current === null;
    const seen = offered.current ?? new Set<string>();
    const fresh: string[] = [];
    sections.forEach((sec) =>
      sec.items.forEach((it) => {
        const k = `${sec.section}::${it}`;
        if (seen.has(k)) return;
        seen.add(k);
        // Preselecciona solo lo nuevo que aún no está en la lista
        if (!existing.has(normalizeText(it))) fresh.push(k);
      })
    );
    offered.current = seen;
    if (first) queueMicrotask(() => setSel(new Set(fresh)));
    else if (fresh.length) queueMicrotask(() => setSel((s) => new Set([...s, ...fresh])));
  }, [open, sections, existing]);

  const toggle = (k: string) => setSel((s) => {
    const n = new Set(s);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    return n;
  });

  const add = async () => {
    setBusy(true);
    const items = Array.from(sel).map((k) => {
      const [section, text] = k.split("::");
      return { list, section, text };
    });
    if (await bulk(items)) onClose();
    setBusy(false);
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Plantilla · ${LISTS[list].label}`}
      subtitle="Hecha para tu viaje. Quita lo que no aplique."
      size="md"
      footer={
        <Button className="w-full" onClick={add} loading={busy} disabled={!sel.size}>
          Agregar {sel.size} {sel.size === 1 ? "elemento" : "elementos"}
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        {sections.map((sec) => {
          const keys = sec.items.map((it) => `${sec.section}::${it}`);
          const allOn = keys.every((k) => sel.has(k) || existing.has(normalizeText(k.split("::")[1])));
          return (
            <section key={sec.section}>
              <div className="mb-2 flex items-center justify-between">
                <SectionLabel name={sec.section} as="h3" className="text-sm font-bold text-ink-700" />
                <button
                  type="button"
                  onClick={() => setSel((s) => {
                    const n = new Set(s);
                    keys.forEach((k) => (allOn ? n.delete(k) : !existing.has(normalizeText(k.split("::")[1])) && n.add(k)));
                    return n;
                  })}
                  className="text-xs font-semibold text-brand-600"
                >
                  {allOn ? "Quitar todos" : "Todos"}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {sec.items.map((it) => {
                  const k = `${sec.section}::${it}`;
                  const have = existing.has(normalizeText(it));
                  const on = sel.has(k);
                  return (
                    <button
                      key={k}
                      type="button"
                      disabled={have}
                      onClick={() => toggle(k)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-left text-sm font-medium transition",
                        have ? "bg-emerald-50 text-emerald-700" : on ? "bg-ink-900 text-white" : "bg-sand-50 text-ink-500 ring-1 ring-ink-100 hover:bg-white"
                      )}
                    >
                      {have || on ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                      {it}
                      {have ? <span className="text-[10px] opacity-70">ya está</span> : null}
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </Sheet>
  );
}

/* -------------------------- Sugerencias de Claude -------------------------- */

function AiSheet({ open, onClose, list }: { open: boolean; onClose: () => void; list: ListKey }) {
  const { data } = useTrip();
  const { status } = useAiStatus(data.trip.id);
  const bulk = useBulk();
  const [res, setRes] = useState<AiChecklistResult | null>(null);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const ask = async () => {
    setLoading(true);
    setError(null);
    setRes(null);
    try {
      const r = await aiChecklist(data.trip.id, list);
      setRes(r);
      setSel(new Set(r.items.map((_, i) => i)));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && status?.available && !res && !loading) queueMicrotask(ask);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, status?.available]);

  useEffect(() => {
    if (!open) queueMicrotask(() => setRes(null));
  }, [open]);

  const grouped = useMemo(() => {
    const g = new Map<string, { i: number; text: string }[]>();
    res?.items.forEach((it, i) => {
      const k = it.section ?? "General";
      g.set(k, [...(g.get(k) ?? []), { i, text: it.text }]);
    });
    return Array.from(g.entries());
  }, [res]);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`${LISTS[list].label} con Claude`}
      subtitle={res?.reason || "Una lista hecha a la medida de tus destinos, fechas y actividades."}
      size="md"
      footer={
        res?.items.length ? (
          <div className="flex gap-2">
            <Button variant="secondary" onClick={ask} loading={loading}>
              Otra idea
            </Button>
            <Button
              className="flex-1"
              loading={busy}
              disabled={!sel.size}
              onClick={async () => {
                setBusy(true);
                if (await bulk(res.items.filter((_, i) => sel.has(i)))) onClose();
                setBusy(false);
              }}
            >
              Agregar {sel.size}
            </Button>
          </div>
        ) : undefined
      }
    >
      {status && !status.available ? (
        <div className="rounded-2xl bg-sand-100 p-5 text-sm text-ink-600">
          Vincula tu API key de Claude en{" "}
          <Link href="/account/" className="font-semibold text-brand-600 hover:underline">
            Mi cuenta
          </Link>{" "}
          para generar listas a la medida de tu viaje. Mientras, usa la plantilla.
        </div>
      ) : loading || !status ? (
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <Spinner className="h-8 w-8 text-brand-500" />
          <p className="font-semibold text-ink-700">Claude está revisando tu viaje…</p>
          <p className="text-sm text-ink-400">Destinos, clima de la temporada, actividades y lo que ya tienes.</p>
        </div>
      ) : error ? (
        <div className="flex flex-col items-start gap-3">
          <p className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>
          <Button variant="secondary" size="sm" onClick={ask}>
            Reintentar
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {grouped.map(([section, its]) => (
            <section key={section}>
              <SectionLabel name={section} as="h3" className="mb-2 text-sm font-bold text-ink-700" />
              <div className="flex flex-col gap-1">
                {its.map(({ i, text }) => {
                  const on = sel.has(i);
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setSel((s) => {
                        const n = new Set(s);
                        if (n.has(i)) n.delete(i);
                        else n.add(i);
                        return n;
                      })}
                      className={cn("flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[15px] transition", on ? "bg-brand-50 text-ink-800" : "text-ink-400 hover:bg-sand-100")}
                    >
                      <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-md border-2", on ? "border-brand-500 bg-brand-500 text-white" : "border-ink-200")}>{on ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : null}</span>
                      {text}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </Sheet>
  );
}

/* ------------------------------ Fila ------------------------------ */

function ItemRow({ c }: { c: ChecklistItem }) {
  const { data, canEdit, toggle, save } = useTrip();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(c.text);
  const who = data.members.find((m) => m.id === c.assigned_to);

  const cycle = () => {
    const ids: (number | null)[] = [null, ...data.members.map((m) => m.id)];
    const next = ids[(ids.indexOf(c.assigned_to) + 1) % ids.length];
    save("checklist", { assigned_to: next }, c.id).catch(toast.error);
  };

  const commit = () => {
    setEditing(false);
    const v = text.trim();
    if (v && v !== c.text) save("checklist", { text: v }, c.id).catch(toast.error);
    else setText(c.text);
  };

  return (
    <motion.li layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="group">
      <div className="flex items-center gap-3 py-2">
        <motion.button
          whileTap={{ scale: 0.8 }}
          disabled={!canEdit}
          onClick={() => toggle("checklist", c.id, "done", !c.done)}
          className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 transition-colors", c.done ? "border-emerald-500 bg-emerald-500 text-white" : "border-ink-200 bg-white hover:border-emerald-400")}
          aria-label={c.done ? "Desmarcar" : "Marcar como listo"}
        >
          <motion.span initial={false} animate={{ scale: c.done ? 1 : 0 }}>
            <Check className="h-4 w-4" strokeWidth={3} />
          </motion.span>
        </motion.button>
        {editing ? (
          <input
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit();
              if (e.key === "Escape") {
                setText(c.text);
                setEditing(false);
              }
            }}
            className="min-w-0 flex-1 rounded-lg bg-sand-100 px-2 py-1 text-[15px] outline-none ring-2 ring-brand-200"
          />
        ) : (
          <button
            type="button"
            onClick={() => (canEdit ? setEditing(true) : undefined)}
            className={cn("min-w-0 flex-1 text-left text-[15px] leading-snug transition-colors", c.done ? "text-ink-300 line-through decoration-ink-200" : "text-ink-800")}
            title={canEdit ? "Toca para editar" : undefined}
          >
            {c.text}
          </button>
        )}
        {c.list === "todo" ? <DayChip c={c} /> : null}
        {data.members.length > 1 ? (
          <button disabled={!canEdit} onClick={cycle} title={who ? `${who.name}` : "Asignar a alguien"} className="shrink-0">
            {who ? (
              <Avatar name={who.name} color={who.color} size="xs" />
            ) : (
              <span className="grid h-6 w-6 place-items-center rounded-full border border-dashed border-ink-200 text-[10px] font-bold text-ink-300 opacity-60 group-hover:opacity-100">?</span>
            )}
          </button>
        ) : null}
        {canEdit ? (
          <DeleteButton id={c.id} label={c.text} />
        ) : null}
      </div>
    </motion.li>
  );
}

/** Día del viaje en que toca el pendiente (selector nativo: cómodo en el celular) */
function DayChip({ c }: { c: ChecklistItem }) {
  const { data, canEdit, save } = useTrip();
  const toast = useToast();
  const days = tripDays(data);
  const idx = c.day ? days.indexOf(c.day) : -1;
  const label = c.day ? `${idx >= 0 ? `Día ${idx + 1} · ` : ""}${fmtDate(c.day, { day: "numeric", month: "short" })}` : null;
  if (!canEdit && !c.day) return null;
  return (
    <label
      className={cn(
        "relative inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2 py-1 text-[11px] font-bold transition",
        c.day ? "bg-violet-50 text-violet-700" : "text-ink-300 opacity-70 hover:text-violet-600 sm:opacity-0 sm:group-hover:opacity-100"
      )}
      title={c.day ? "Cambiar el día" : "Asignar a un día del viaje"}
    >
      <CalendarDays className="h-3.5 w-3.5" />
      {label ? <span className="hidden min-[400px]:inline">{label}</span> : null}
      {canEdit ? (
        <select
          value={c.day ?? ""}
          onChange={(e) => save("checklist", { day: e.target.value || null }, c.id).catch(toast.error)}
          className="absolute inset-0 cursor-pointer opacity-0"
          aria-label="Día del pendiente"
        >
          <option value="">Sin día</option>
          {days.map((d, i) => (
            <option key={d} value={d}>
              Día {i + 1} · {fmtDate(d, { weekday: "short", day: "numeric", month: "short" })}
            </option>
          ))}
        </select>
      ) : null}
    </label>
  );
}

function DeleteButton({ id, label }: { id: number; label: string }) {
  const { remove } = useTrip();
  return (
    <button onClick={() => remove("checklist", id, `«${label}»`)} className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-ink-200 transition hover:bg-rose-50 hover:text-rose-600 sm:opacity-0 sm:group-hover:opacity-100" aria-label="Eliminar">
      <Trash2 className="h-4 w-4" />
    </button>
  );
}

/* ------------------------------ Vista ------------------------------ */

export function ChecklistView() {
  const { data, canEdit, me, param, refresh } = useTrip();
  const toast = useToast();
  const confirm = useConfirm();
  const bulk = useBulk();
  const pack = useRepack();
  const [list, setList] = useState<ListKey>((LIST_ORDER as string[]).includes(param("list") ?? "") ? (param("list") as ListKey) : "departure");
  const [who, setWho] = useState<"all" | "none" | number>("all");
  const [hideDone, setHideDone] = useState(false);
  const [text, setText] = useState("");
  const [section, setSection] = useState<string>("");
  const [newSection, setNewSection] = useState<string | null>(null);
  const [templates, setTemplates] = useState(false);
  const [ai, setAi] = useState(false);
  const [mode, setMode] = useState(param("modo") === "salida");
  const [menu, setMenu] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const all = data.checklist.filter((c) => c.list === list);
  const visible = all.filter((c) => (who === "all" ? true : who === "none" ? c.assigned_to == null : c.assigned_to === who)).filter((c) => !hideDone || !c.done);
  const sections = Array.from(new Set(all.map((c) => c.section ?? ""))).sort((a, b) => (a === "" ? 1 : b === "" ? -1 : 0));
  // En "Pendientes": primero los que tienen día (en orden del viaje), luego el resto por sección
  const allDays = tripDays(data);
  const dayKeys = list === "todo" ? Array.from(new Set(all.filter((c) => c.day).map((c) => c.day!))).sort() : [];
  const noDay = (c: ChecklistItem) => list !== "todo" || !c.day;
  const grouped = [
    ...dayKeys.map((d) => ["@day:" + d, visible.filter((c) => c.day === d)] as const),
    ...sections.map((s) => [s, visible.filter((c) => noDay(c) && (c.section ?? "") === s)] as const),
  ].filter(([, items]) => items.length);
  const groupAll = (key: string) => (key.startsWith("@day:") ? all.filter((c) => c.day === key.slice(5)) : all.filter((c) => noDay(c) && (c.section ?? "") === key));
  const today = todayISO();
  const st = stats(all);

  const phase = tripPhase(data.trip.start_date, data.trip.end_date);
  const readiness = stats(data.checklist.filter((c) => c.list !== "todo"));

  const add = async () => {
    const lines = text.split(/\n+/).map((l) => l.replace(/^[-*•\d.)\s]+/, "").trim()).filter(Boolean);
    if (!lines.length) return;
    const sec = (newSection ?? section).trim() || null;
    const ok = await bulk(lines.map((t) => ({ list, section: sec, text: t, assigned_to: typeof who === "number" ? who : null })));
    if (ok) {
      setText("");
      if (newSection) {
        setSection(newSection.trim());
        setNewSection(null);
      }
      input.current?.focus();
    }
  };

  const doAction = async (action: "clear") => {
    setMenu(false);
    const ok = await confirm({ title: "¿Quitar los elementos ya listos?", message: `Se borran los ${st.done} elementos marcados de «${LISTS[list].label}».`, confirmText: "Quitar", danger: true });
    if (!ok) return;
    try {
      await api(`checklist.php?action=${action}`, { method: "POST", body: { trip_id: data.trip.id, list } });
      await refresh();
      toast.success("Listo, lista más limpia");
    } catch (e) {
      toast.error(e);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <SectionHeader
        title="Checklist"
        subtitle="Que nada se quede en casa"
        action={
          all.length && (list === "departure" || list === "packing") ? (
            <Button onClick={() => setMode(true)}>
              <DoorOpen className="h-4.5 w-4.5" /> Modo salida
            </Button>
          ) : null
        }
      />

      <RepackBanner onRepack={pack.repack} busy={pack.busy} />

      {/* Estado general */}
      {data.checklist.some((c) => c.list !== "todo") ? (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-4 rounded-[28px] bg-ink-900 p-5 text-white shadow-lift">
          <Ring value={readiness.pct} size={68} stroke={7} color="#ff7a55" track="rgb(255 255 255 / 0.12)">
            <span className="font-display text-base font-bold">{Math.round(readiness.pct * 100)}%</span>
          </Ring>
          <div className="min-w-0 flex-1">
            <p className="font-display text-xl font-bold">{readiness.pct === 1 ? "¡Listos para salir!" : "¿Listos para salir?"}</p>
            <p className="text-sm text-white/70">
              {readiness.done} de {readiness.total} entre salida y maleta
              {phase.phase === "upcoming" ? ` · faltan ${phase.daysLeft} ${phase.daysLeft === 1 ? "día" : "días"}` : ""}
            </p>
          </div>
          {canEdit && readiness.done ? (
            <motion.button
              whileTap={{ scale: 0.95 }}
              onClick={() => pack.repack(PACK_LISTS)}
              disabled={pack.busy}
              className="flex shrink-0 flex-col items-center gap-1 rounded-2xl bg-white/10 px-3 py-2.5 text-[11px] font-bold ring-1 ring-white/15 transition hover:bg-white/20 disabled:opacity-60"
              title="Desmarca la maleta y la salida para el siguiente destino"
            >
              <RotateCcw className="h-5 w-5" />
              Volver a
              <br />
              empacar
            </motion.button>
          ) : null}
        </motion.div>
      ) : null}

      {/* Selector de listas */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {LIST_ORDER.map((l) => {
          const s = stats(data.checklist.filter((c) => c.list === l));
          const active = l === list;
          return (
            <motion.button
              key={l}
              whileTap={{ scale: 0.97 }}
              onClick={() => {
                setList(l);
                setSection("");
                setNewSection(null);
              }}
              className={cn("relative overflow-hidden rounded-3xl p-3 text-left transition sm:p-4", active ? "text-white shadow-lift" : "bg-white shadow-soft ring-1 ring-ink-900/5 hover:shadow-lift")}
            >
              {active ? <motion.span layoutId="list-bg" className="absolute inset-0" style={{ background: LISTS[l].gradient }} transition={{ type: "spring", stiffness: 400, damping: 34 }} /> : null}
              <span className="relative flex items-start justify-between gap-2">
                <span className={cn("grid h-10 w-10 place-items-center rounded-2xl sm:h-11 sm:w-11", active ? "bg-white/20" : "")} style={active ? undefined : { background: `${LISTS[l].color}14`, color: LISTS[l].color }}>
                  <ListIcon list={l} className="h-5 w-5 sm:h-6 sm:w-6" />
                </span>
                <Ring value={s.pct} size={30} stroke={4} color={active ? "#fff" : LISTS[l].color} track={active ? "rgb(255 255 255 / 0.25)" : undefined} />
              </span>
              <span className="relative mt-2 block text-sm font-bold sm:text-base">{LISTS[l].label}</span>
              <span className={cn("relative block text-xs font-semibold", active ? "text-white/80" : "text-ink-400")}>{s.total ? `${s.done}/${s.total} listos` : "Vacía"}</span>
            </motion.button>
          );
        })}
      </div>

      {/* Lista */}
      <section className="card p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <p className="w-full text-sm text-ink-400 sm:w-auto sm:min-w-0 sm:flex-1">{LISTS[list].description}</p>
          {canEdit ? (
            <>
              <Button size="sm" variant="secondary" onClick={() => setTemplates(true)}>
                <LayoutTemplate className="h-4 w-4" /> Plantilla
              </Button>
              <Button size="sm" variant="soft" onClick={() => setAi(true)}>
                <Sparkles className="h-4 w-4" /> Claude
              </Button>
              {st.done ? (
                <Button size="sm" variant="secondary" onClick={() => pack.repack([list])} disabled={pack.busy} title="Desmarcar todos los elementos de esta lista">
                  <RotateCcw className="h-4 w-4" /> Desmarcar
                  <span className="rounded-full bg-ink-900/5 px-1.5 text-[11px]">{st.done}</span>
                </Button>
              ) : null}
            </>
          ) : null}
          <div className="relative">
            <Button size="icon" variant="ghost" className="h-9 w-9" onClick={() => setMenu((m) => !m)} aria-label="Más opciones">
              <MoreHorizontal className="h-5 w-5" />
            </Button>
            <AnimatePresence>
              {menu ? (
                <motion.div
                  initial={{ opacity: 0, y: -4, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.97 }}
                  className="absolute right-0 top-11 z-30 w-56 rounded-2xl bg-white p-1.5 shadow-lift ring-1 ring-ink-900/5"
                  onMouseLeave={() => setMenu(false)}
                >
                  <button onClick={() => { setHideDone((h) => !h); setMenu(false); }} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-ink-700 hover:bg-sand-100">
                    {hideDone ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />} {hideDone ? "Mostrar los listos" : "Ocultar los listos"}
                  </button>
                  {canEdit ? (
                    <>
                      <button disabled={!st.done} onClick={() => doAction("clear")} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-40">
                        <Trash2 className="h-4 w-4" /> Quitar los listos
                      </button>
                    </>
                  ) : null}
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        </div>

        {data.members.length > 1 && all.length ? (
          <div className="no-scrollbar -mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1">
            {([["all", "Todos"], ["none", "Sin asignar"]] as const).map(([k, l]) => (
              <button key={k} onClick={() => setWho(k)} className={cn("shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition", who === k ? "bg-ink-900 text-white" : "bg-sand-100 text-ink-500")}>
                {l}
              </button>
            ))}
            {data.members.map((m) => (
              <button key={m.id} onClick={() => setWho(m.id)} className={cn("flex shrink-0 items-center gap-1.5 rounded-full py-1 pl-1 pr-3 text-xs font-semibold transition", who === m.id ? "bg-ink-900 text-white" : "bg-sand-100 text-ink-500")}>
                <Avatar name={m.name} color={m.color} size="xs" className="h-5 w-5 ring-0" /> {m.id === me.id ? "Lo mío" : `De ${firstName(m.name)}`}
              </button>
            ))}
          </div>
        ) : null}

        {/* Agregar */}
        {canEdit ? (
          <div className="mb-2 rounded-2xl bg-sand-50 p-2 ring-1 ring-ink-100">
            <div className="no-scrollbar mb-2 flex gap-1.5 overflow-x-auto px-1 pt-1">
              {[...sections.filter(Boolean), ""].map((s) => (
                <button
                  key={s || "general"}
                  onClick={() => {
                    setSection(s);
                    setNewSection(null);
                  }}
                  className={cn("inline-flex shrink-0 items-center rounded-full px-3 py-1 text-xs font-semibold transition", newSection == null && section === s ? "bg-ink-900 text-white" : "bg-white text-ink-500 ring-1 ring-ink-100")}
                >
                  <SectionLabel name={s} />
                </button>
              ))}
              {newSection != null ? (
                <input
                  autoFocus
                  value={newSection}
                  onChange={(e) => setNewSection(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && input.current?.focus()}
                  placeholder="Nombre de la sección"
                  maxLength={40}
                  className="w-40 shrink-0 rounded-full bg-white px-3 py-1 text-xs font-semibold outline-none ring-2 ring-brand-300"
                />
              ) : (
                <button onClick={() => setNewSection("")} className="shrink-0 rounded-full px-3 py-1 text-xs font-semibold text-brand-600 hover:bg-brand-50">
                  + Sección
                </button>
              )}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                add();
              }}
              className="flex gap-2"
            >
              <input
                ref={input}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onPaste={(e) => {
                  const t = e.clipboardData.getData("text");
                  if (t.includes("\n")) {
                    e.preventDefault();
                    setText(t);
                  }
                }}
                placeholder={list === "departure" ? "Ej. Cerrar la llave del gas" : list === "packing" ? "Ej. Cargador de la cámara" : "Ej. Reservar el tren a Kioto"}
                className="min-w-0 flex-1 rounded-xl bg-white px-4 py-3 text-[15px] outline-none ring-1 ring-ink-100 placeholder:text-ink-300 focus:ring-2 focus:ring-brand-300"
              />
              <Button type="submit" size="icon" className="h-12 w-12 shrink-0" disabled={!text.trim()} aria-label="Agregar">
                <Plus className="h-5 w-5" />
              </Button>
            </form>
            {text.includes("\n") ? <p className="px-2 pt-1.5 text-xs text-ink-400">Se agregarán {text.split(/\n+/).filter((l) => l.trim()).length} elementos.</p> : null}
          </div>
        ) : null}

        {/* Elementos por sección */}
        {all.length === 0 ? (
          <EmptyState
            className="mt-2 shadow-none ring-0"
            icon={LISTS[list].icon}
            title={list === "departure" ? "¿Qué no puede pasar antes de salir?" : list === "packing" ? "Arma tu maleta" : "Nada pendiente… aún"}
            text="Empieza con una plantilla hecha para tu viaje o pide a Claude una lista a la medida."
            action={
              canEdit ? (
                <div className="flex flex-wrap justify-center gap-2">
                  <Button onClick={() => setTemplates(true)}>
                    <LayoutTemplate className="h-4.5 w-4.5" /> Usar plantilla
                  </Button>
                  <Button variant="secondary" onClick={() => setAi(true)}>
                    <Sparkles className="h-4.5 w-4.5 text-brand-500" /> Con Claude
                  </Button>
                </div>
              ) : null
            }
          />
        ) : grouped.length === 0 ? (
          <p className="py-8 text-center text-sm text-ink-400">Nada por aquí con estos filtros.</p>
        ) : (
          <div className="flex flex-col divide-y divide-ink-900/5">
            {grouped.map(([sec, items]) => {
              const s = stats(groupAll(sec));
              const day = sec.startsWith("@day:") ? sec.slice(5) : null;
              return (
                <section key={sec || "general"} className="py-2">
                  <div className="flex items-center gap-2 pb-1 pt-2">
                    {day ? (
                      <h3 className="flex flex-1 items-center gap-1.5 text-sm font-bold text-violet-700">
                        <CalendarDays className="h-4 w-4" />
                        {allDays.includes(day) ? "Día " + (allDays.indexOf(day) + 1) + " · " : ""}
                        <span className="first-letter:uppercase">{fmtDate(day, { weekday: "short", day: "numeric", month: "short" })}</span>
                        {day === today ? <span className="rounded-full bg-brand-500 px-2 py-0.5 text-[10px] text-white">Hoy</span> : null}
                      </h3>
                    ) : (
                      <SectionLabel name={dayKeys.length && !sec ? "Cuando sea" : sec} as="h3" className="flex-1 text-sm font-bold text-ink-600" />
                    )}
                    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", s.pct === 1 ? "bg-emerald-50 text-emerald-700" : "bg-ink-900/5 text-ink-400")}>
                      {s.pct === 1 ? "Completo" : `${s.done}/${s.total}`}
                    </span>
                  </div>
                  <ul>
                    <AnimatePresence initial={false}>
                      {items.map((c) => (
                        <ItemRow key={c.id} c={c} />
                      ))}
                    </AnimatePresence>
                  </ul>
                </section>
              );
            })}
          </div>
        )}
        {data.members.length > 1 && all.length ? <p className="mt-2 text-[11px] text-ink-300">Toca el círculo de la derecha para asignar a alguien. Toca el texto para editarlo.</p> : null}
      </section>

      <TemplatesSheet open={templates} onClose={() => setTemplates(false)} list={list} />
      <AiSheet open={ai} onClose={() => setAi(false)} list={list} />
      <DepartureMode open={mode} onClose={() => setMode(false)} />
      {pack.element}
    </div>
  );
}
