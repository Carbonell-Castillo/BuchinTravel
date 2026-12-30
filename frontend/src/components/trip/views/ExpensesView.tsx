"use client";

import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, ArrowRightLeft, CalendarDays, ChevronRight, HandCoins, Pencil, PieChart, Plus, Search, Target, Users, Wallet, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { addDays, diffDays, eachDay, fmtDate, fmtDayLong, fmtWeekday, todayISO, tripPhase } from "@/lib/dates";
import { EXPENSE_CATEGORIES } from "@/lib/theme";
import { cn, firstName, money } from "@/lib/format";
import { convert, useRates } from "@/lib/rates";
import { parseMemberBudgets, partOf as partOfExpense, settle, sharesOf, splitLabel } from "@/lib/expenses";
import type { Expense, ExpenseCategory } from "@/lib/types";
import { Avatar, EmptyState, IconTile, SectionHeader } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { ExpenseForm } from "../forms";
import { useEditor } from "../useEditor";
import { useTrip } from "../TripContext";
import { api } from "@/lib/api";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { currencySymbol } from "../pickers";

const ALL = "__all";
const CAT_KEYS = Object.keys(EXPENSE_CATEGORIES) as ExpenseCategory[];

/** Gasto con su valor en la moneda que se está viendo */
type Row = Expense & { value: number };

/* ------------------------------ Gasto por día ------------------------------ */

function DailyChart({ days, cur, today, limit = 0, who }: { days: { day: string; total: number }[]; cur: string; today: string; limit?: number; who?: string }) {
  const [hover, setHover] = useState<string | null>(null);
  const max = Math.max(...days.map((d) => d.total), limit, 1);
  const over = limit ? days.filter((d) => d.total > limit).length : 0;
  const spent = days.filter((d) => d.total > 0);
  const avg = spent.length ? spent.reduce((s, d) => s + d.total, 0) / spent.length : 0;
  const top = spent.reduce<{ day: string; total: number } | null>((a, d) => (!a || d.total > a.total ? d : a), null);
  const active = days.find((d) => d.day === hover) ?? null;

  return (
    <div className="card flex flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-sm font-bold text-ink-500">
            <CalendarDays className="h-4 w-4" /> Gasto por día{who ? ` · ${who}` : ""}
          </p>
          <p className="mt-0.5 text-xs text-ink-400">
            Promedio {money(avg, cur, true)} por día con gastos{top ? ` · el más alto: ${fmtWeekday(top.day)} ${fmtDate(top.day)}` : ""}
          </p>
          {limit ? (
            <p className={cn("mt-0.5 text-xs font-semibold", over ? "text-rose-500" : "text-emerald-600")}>
              {over ? `${over} ${over === 1 ? "día" : "días"} arriba del presupuesto diario` : "Todos los días dentro del presupuesto diario"}
            </p>
          ) : null}
        </div>
        <AnimatePresence mode="wait">
          {active ? (
            <motion.div key={active.day} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="shrink-0 rounded-xl bg-ink-900 px-3 py-1.5 text-right text-white">
              <p className="text-[11px] font-semibold first-letter:uppercase text-white/60">{fmtDate(active.day, { weekday: "short", day: "numeric", month: "short" })}</p>
              <p className="font-display text-sm font-bold">{money(active.total, cur)}</p>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>

      <div className="no-scrollbar -mx-1 mt-4 overflow-x-auto px-1">
        <div className="relative flex h-36 items-end gap-0.5" style={{ minWidth: days.length * 22 }}>
          {/* Promedio: línea fina y recesiva */}
          {avg ? (
            <div className="pointer-events-none absolute inset-x-0 border-t border-ink-900/10" style={{ bottom: `${(avg / max) * 100}%` }}>
              <span className="absolute -top-4 right-0 text-[10px] font-semibold text-ink-400">promedio</span>
            </div>
          ) : null}
          {/* Presupuesto diario: línea punteada */}
          {limit ? (
            <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-rose-400/70" style={{ bottom: `${(limit / max) * 100}%` }}>
              <span className="absolute -top-4 left-0 text-[10px] font-semibold text-rose-500">presupuesto</span>
            </div>
          ) : null}
          {days.map((d, i) => (
            <button
              key={d.day}
              type="button"
              onMouseEnter={() => setHover(d.day)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(d.day)}
              onBlur={() => setHover(null)}
              onClick={() => setHover((h) => (h === d.day ? null : d.day))}
              className="group flex h-full min-w-[20px] flex-1 items-end justify-center"
              aria-label={`${fmtDayLong(d.day)}: ${money(d.total, cur)}`}
            >
              <motion.span
                initial={{ height: 0 }}
                animate={{ height: d.total ? `${Math.max(4, (d.total / max) * 100)}%` : 2 }}
                transition={{ delay: i * 0.02, duration: 0.5 }}
                className={cn(
                  "w-full max-w-[24px] rounded-t-[4px] transition-colors",
                  !d.total ? "bg-ink-900/5" : hover === d.day ? "bg-[#1b64be]" : limit && d.total > limit ? "bg-rose-400" : d.day === today ? "bg-brand-500" : "bg-[#257de0]"
                )}
              />
            </button>
          ))}
        </div>
        <div className="mt-1.5 flex gap-0.5" style={{ minWidth: days.length * 22 }}>
          {days.map((d, i) => (
            <span key={d.day} className={cn("min-w-[20px] flex-1 text-center text-[10px] font-semibold", d.day === today ? "text-brand-600" : "text-ink-300")}>
              {i === 0 || i === days.length - 1 || d.day === today || days.length <= 10 || i % Math.ceil(days.length / 8) === 0 ? Number(d.day.slice(8)) : ""}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------ Categorías ------------------------------ */

function CategoryList({ byCat, total, cur, filter, onFilter }: { byCat: { c: ExpenseCategory; total: number; n: number }[]; total: number; cur: string; filter: ExpenseCategory | null; onFilter: (c: ExpenseCategory | null) => void }) {
  return (
    <div className="card flex flex-col p-5">
      <p className="flex items-center gap-1.5 text-sm font-bold text-ink-500">
        <PieChart className="h-4 w-4" /> ¿En qué se va?
      </p>
      <div className="mt-3 flex flex-col gap-1">
        {byCat.map((x, i) => {
          const c = EXPENSE_CATEGORIES[x.c];
          const pct = total ? x.total / total : 0;
          const on = filter === x.c;
          return (
            <button
              key={x.c}
              onClick={() => onFilter(on ? null : x.c)}
              className={cn("flex items-center gap-3 rounded-2xl p-2 text-left transition", on ? "bg-sand-100 ring-1 ring-ink-900/10" : "hover:bg-sand-50", filter && !on ? "opacity-50" : "")}
            >
              <IconTile icon={c.icon} color={c.color} size="md" />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-bold text-ink-800">{c.label}</span>
                  <span className="shrink-0 font-display text-sm font-bold text-ink-900">{money(x.total, cur)}</span>
                </span>
                <span className="mt-1.5 flex items-center gap-2">
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-900/5">
                    <motion.span className="block h-full rounded-full" style={{ background: c.color }} initial={{ width: 0 }} animate={{ width: `${pct * 100}%` }} transition={{ delay: i * 0.05, duration: 0.6 }} />
                  </span>
                  <span className="w-16 shrink-0 text-right text-[11px] font-semibold text-ink-400">
                    {Math.round(pct * 100)}% · {x.n}
                  </span>
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------ Detalle de cuentas ------------------------------ */

export type DetailTab = "shared" | "paid" | "personal";
type PaidKind = "all" | "shared" | "personal";
/** Qué abrir del detalle: persona, pestaña y (en Pagos) qué tipo */
type DetailOpen = { who: number; tab: DetailTab; paid?: PaidKind };
type Order = "new" | "old" | "high" | "low";

/**
 * Detalle de las cuentas de una persona:
 *  - Compartidos: cada gasto compartido, cómo mueve su saldo y el saldo acumulado (suma exacta al de la tarjeta)
 *  - Pagos: todo lo que salió de su bolsillo (compartido + personal), para ver de dónde sale "Pagaste"
 *  - Personales: lo que fue solo suyo
 */
function SettleDetailSheet({ open, onClose, rows, cur, focus, initialTab = "shared", initialPaid = "all", onEdit }: { open: boolean; onClose: () => void; rows: Row[]; cur: string; focus: number; initialTab?: DetailTab; initialPaid?: PaidKind; onEdit?: (e: Expense) => void }) {
  const { data, me } = useTrip();
  const members = data.members;
  const ids = new Set(members.map((m) => m.id));
  const [who, setWho] = useState(focus);
  const [tab, setTab] = useState<DetailTab>(initialTab);
  const [order, setOrder] = useState<Order>("new");
  const [paidKind, setPaidKind] = useState<PaidKind>(initialPaid);
  const name = (id: number | null) => (id === me.id ? "Tú" : id != null && ids.has(id) ? firstName(members.find((m) => m.id === id)?.name) : "Alguien que ya no está");
  const isMe = who === me.id;
  const whoLabel = isMe ? "ti" : name(who);

  const chrono = [...rows].sort((a, b) => (a.spent_on ?? "").localeCompare(b.spent_on ?? "") || a.id - b.id);
  /** Ordena una lista según el orden elegido (la base ya viene por fecha, de más antiguo a más reciente) */
  const sortBy = <T,>(list: T[], value: (x: T) => number): T[] =>
    order === "old" ? list : order === "new" ? [...list].reverse() : [...list].sort((x, y) => (order === "high" ? value(y) - value(x) : value(x) - value(y)));
  const isShared = (e: Row) => !!e.shared && e.paid_by != null && ids.has(e.paid_by) && sharesOf(e, members, e.value).size > 0;

  // Compartidos con el saldo acumulado (siempre calculado por fecha)
  const lines = chrono.filter(isShared).reduce<{ e: Row; parts: Map<number, number>; effect: number; run: number }[]>((acc, e) => {
    const parts = sharesOf(e, members, e.value);
    const effect = (e.paid_by === who ? e.value : 0) - (parts.get(who) ?? 0);
    acc.push({ e, parts, effect, run: (acc.at(-1)?.run ?? 0) + effect });
    return acc;
  }, []);
  const net = lines.at(-1)?.run ?? 0;
  const sharedShown = sortBy(lines, (l) => l.e.value);
  const showRun = order === "old" || order === "new";

  // Pagos: lo que pagó la persona
  const paidAll = chrono.filter((e) => e.paid_by === who);
  const paidShared = paidAll.filter(isShared);
  const paidPersonal = paidAll.filter((e) => !e.shared);
  const sum = (l: Row[]) => l.reduce((s, e) => s + e.value, 0);
  const paidShown = sortBy(paidKind === "shared" ? paidShared : paidKind === "personal" ? paidPersonal : paidAll.filter((e) => isShared(e) || !e.shared), (e) => e.value);

  // Personales
  const personal = sortBy(paidPersonal, (e) => e.value);
  const personalTotal = sum(paidPersonal);

  const byCurrency = (l: Row[]) => Array.from(l.reduce((m, e) => m.set(e.currency, (m.get(e.currency) ?? 0) + e.amount), new Map<string, number>()));
  const paidIn = (l: Row[]) => {
    const c = byCurrency(l);
    return c.length > 1 || (c[0] && c[0][0] !== cur) ? ` · pagado en ${c.map(([k, v]) => money(v, k)).join(" + ")}` : "";
  };
  const approx = (l: Row[]) => (l.some((e) => e.currency !== cur) ? "≈ " : "");
  const day = (e: Row) => (e.spent_on ? `${fmtDate(e.spent_on, { day: "numeric", month: "short" })} · ` : "");
  /** Monto original y conversión: "€23.50 · 1 EUR = 8.70 GTQ" */
  const original = (e: Row) =>
    e.currency !== cur ? (
      <span className="block text-[11px] font-semibold text-ink-400">
        {money(e.amount, e.currency)} · 1 {e.currency} = {(e.value / (e.amount || 1)).toLocaleString("es", { maximumFractionDigits: 4 })} {cur}
      </span>
    ) : null;
  const amountCol = (e: Row) => (
    <span className="shrink-0 text-right">
      <span className="block font-display text-sm font-bold text-ink-900">
        {e.currency !== cur ? "≈ " : ""}
        {money(e.value, cur)}
      </span>
      {original(e)}
    </span>
  );
  const sign = (v: number) => (Math.abs(v) < 0.005 ? "±" : v > 0 ? "+" : "−");
  const rowCls = "flex w-full gap-3 px-4 py-3 text-left transition hover:bg-sand-50 disabled:hover:bg-transparent";
  const empty = (t: string) => <p className="rounded-2xl bg-sand-100 px-4 py-6 text-center text-sm text-ink-400">{t}</p>;

  return (
    <Sheet open={open} onClose={onClose} title="Detalle de las cuentas" subtitle={`Montos en ${cur}. Toca un gasto para corregirlo.`} size="lg">
      <div className="flex flex-col gap-4">
        <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1">
          {members.map((m) => (
            <button key={m.id} type="button" onClick={() => setWho(m.id)} className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full py-1 pl-1 pr-3.5 text-sm font-bold transition", who === m.id ? "bg-ink-900 text-white" : "bg-sand-100 text-ink-500")}>
              <Avatar name={m.name} color={m.color} size="xs" /> {m.id === me.id ? "Tú" : firstName(m.name)}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-1 rounded-2xl bg-sand-100 p-1">
          {(
            [
              ["shared", "Compartidos", lines.length],
              ["paid", isMe ? "Pagaste" : "Pagó", paidShared.length + paidPersonal.length],
              ["personal", "Personales", paidPersonal.length],
            ] as const
          ).map(([k, label, n]) => (
            <button key={k} type="button" onClick={() => setTab(k)} className={cn("flex flex-col items-center rounded-xl py-1.5 text-sm font-bold leading-tight transition", tab === k ? "bg-white text-ink-900 shadow-soft" : "text-ink-500")}>
              {label}
              <span className="text-[11px] font-semibold text-ink-400">{n}</span>
            </button>
          ))}
        </div>

        {/* Resumen de la pestaña */}
        {tab === "shared" ? (
          <div className={cn("rounded-2xl p-4", Math.abs(net) < 0.005 ? "bg-sand-100" : net > 0 ? "bg-emerald-50" : "bg-rose-50")}>
            <p className="text-xs font-semibold text-ink-500">Saldo de {whoLabel}</p>
            <p className={cn("font-display text-2xl font-bold", Math.abs(net) < 0.005 ? "text-ink-700" : net > 0 ? "text-emerald-700" : "text-rose-600")}>
              {Math.abs(net) < 0.005 ? "A mano" : net > 0 ? `${isMe ? "Te deben" : "Le deben"} ${money(net, cur)}` : `${isMe ? "Debes" : "Debe"} ${money(-net, cur)}`}
            </p>
            <p className="mt-1 text-xs text-ink-500">
              {isMe ? "Pagaste" : "Pagó"} {money(sum(paidShared), cur)} de lo compartido − {isMe ? "te toca" : "le toca"} {money(lines.reduce((s, l) => s + (l.parts.get(who) ?? 0), 0), cur)}. Cada gasto suma lo que {isMe ? "pagaste" : "pagó"} y resta lo que {isMe ? "te toca" : "le toca"}.
            </p>
          </div>
        ) : tab === "paid" ? (
          <div className="rounded-2xl bg-sand-100 p-4">
            <p className="text-xs font-semibold text-ink-500">Lo que salió del bolsillo de {whoLabel}</p>
            <p className="font-display text-2xl font-bold text-ink-900">
              {approx(paidAll)}
              {money(sum(paidShared) + sum(paidPersonal), cur)}
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(
                [
                  ["shared", "Compartido", paidShared],
                  ["personal", "Personal", paidPersonal],
                ] as const
              ).map(([k, label, l]) => (
                <button key={k} type="button" onClick={() => setPaidKind((x) => (x === k ? "all" : k))} className={cn("rounded-xl px-3 py-2 text-left transition", paidKind === k ? "bg-ink-900 text-white" : "bg-white ring-1 ring-ink-900/5")}>
                  <span className={cn("block text-[11px] font-semibold", paidKind === k ? "text-white/60" : "text-ink-400")}>
                    {label} · {l.length}
                  </span>
                  <span className="font-display text-base font-bold">{money(sum(l), cur, true)}</span>
                </button>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-ink-400">
              El compartido es el &quot;{isMe ? "Pagaste" : "Pagó"}&quot; de Cuentas claras. Toca uno para ver solo esos{paidIn(paidAll)}.
            </p>
          </div>
        ) : (
          <div className="rounded-2xl bg-sand-100 p-4">
            <p className="text-xs font-semibold text-ink-500">Gastos personales de {whoLabel}</p>
            <p className="font-display text-2xl font-bold text-ink-900">
              {approx(paidPersonal)}
              {money(personalTotal, cur)}
            </p>
            <p className="mt-0.5 text-xs text-ink-500">
              {paidPersonal.length} {paidPersonal.length === 1 ? "gasto" : "gastos"}
              {paidIn(paidPersonal)}
            </p>
            <p className="mt-2 text-[11px] text-ink-400">No entran en las cuentas. Si alguno era de los dos o lo pagó una persona por otra, ábrelo y márcalo como compartido.</p>
          </div>
        )}

        {/* Orden */}
        <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1">
          {(
            [
              ["new", "Más recientes"],
              ["old", "Más antiguos"],
              ["high", "Mayor monto"],
              ["low", "Menor monto"],
            ] as const
          ).map(([k, label]) => (
            <button key={k} type="button" onClick={() => setOrder(k)} className={cn("shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition", order === k ? "bg-ink-900 text-white" : "bg-sand-100 text-ink-500")}>
              {label}
            </button>
          ))}
        </div>

        {tab === "shared" ? (
          sharedShown.length ? (
            <div className="card divide-y divide-ink-900/5 overflow-hidden">
              {sharedShown.map(({ e, parts, effect, run: acc }) => (
                <button key={e.id} type="button" onClick={() => onEdit?.(e)} disabled={!onEdit} className={cn(rowCls, "flex-col gap-1")}>
                  <span className="flex items-start justify-between gap-2">
                    <span className="min-w-0 truncate text-sm font-semibold text-ink-800">{e.title}</span>
                    {amountCol(e)}
                  </span>
                  <span className="text-[11px] text-ink-400">
                    {day(e)}
                    {e.paid_by === me.id ? "pagaste tú" : `pagó ${name(e.paid_by)}`} ·{" "}
                    {members
                      .filter((m) => (parts.get(m.id) ?? 0) > 0.005)
                      .map((m) => `${m.id === me.id ? "a ti" : `a ${firstName(m.name)}`} ${money(parts.get(m.id)!, cur, true)}`)
                      .join(" · ")}
                  </span>
                  <span className="flex items-center justify-between gap-2 text-xs">
                    <span className={cn("font-bold", Math.abs(effect) < 0.005 ? "text-ink-400" : effect > 0 ? "text-emerald-600" : "text-rose-500")}>
                      {sign(effect)} {money(Math.abs(effect), cur, true)}
                    </span>
                    {showRun ? (
                      <span className={cn("font-semibold", acc >= 0 ? "text-ink-500" : "text-rose-400")}>
                        saldo {acc < -0.005 ? "−" : ""}
                        {money(Math.abs(acc), cur, true)}
                      </span>
                    ) : null}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            empty("No hay gastos compartidos.")
          )
        ) : tab === "paid" ? (
          paidShown.length ? (
            <div className="card divide-y divide-ink-900/5 overflow-hidden">
              {paidShown.map((e) => {
                const c = EXPENSE_CATEGORIES[e.category] ?? EXPENSE_CATEGORIES.other;
                const sh = isShared(e);
                const mine = sh ? (sharesOf(e, members, e.value).get(who) ?? 0) : e.value;
                return (
                  <button key={e.id} type="button" onClick={() => onEdit?.(e)} disabled={!onEdit} className={cn(rowCls, "items-center")}>
                    <IconTile icon={c.icon} color={c.color} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink-800">{e.title}</span>
                      <span className="text-[11px] text-ink-400">
                        {day(e)}
                        <span className={cn("font-semibold", sh ? "text-brand-600" : "text-ink-500")}>{sh ? "compartido" : "personal"}</span>
                        {sh ? ` · ${isMe ? "te toca" : "le toca"} ${money(mine, cur, true)}` : ""}
                      </span>
                    </span>
                    {amountCol(e)}
                  </button>
                );
              })}
            </div>
          ) : (
            empty(`${isMe ? "No has pagado" : `${name(who)} no ha pagado`} gastos${paidKind === "all" ? "" : paidKind === "shared" ? " compartidos" : " personales"}.`)
          )
        ) : personal.length ? (
          <div className="card divide-y divide-ink-900/5 overflow-hidden">
            {personal.map((e) => {
              const c = EXPENSE_CATEGORIES[e.category] ?? EXPENSE_CATEGORIES.other;
              return (
                <button key={e.id} type="button" onClick={() => onEdit?.(e)} disabled={!onEdit} className={cn(rowCls, "items-center")}>
                  <IconTile icon={c.icon} color={c.color} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink-800">{e.title}</span>
                    <span className="text-[11px] text-ink-400">
                      {day(e)}
                      {c.label}
                    </span>
                  </span>
                  {amountCol(e)}
                </button>
              );
            })}
          </div>
        ) : (
          empty(`${isMe ? "No tienes" : `${name(who)} no tiene`} gastos personales.`)
        )}
      </div>
    </Sheet>
  );
}

/* ------------------------------ Cuánto gastó cada uno ------------------------------ */

type Spender = { m: { id: number; name: string; color: string }; personal: number; sharedPart: number; paid: number };

function SpendByPerson({ list, cur, person, onPick, onOpen }: { list: Spender[]; cur: string; person: number | null; onPick: (id: number) => void; onOpen: (d: DetailOpen) => void }) {
  const { me } = useTrip();
  const max = Math.max(...list.map((x) => x.personal + x.sharedPart), 1);
  return (
    <div className="card flex flex-col p-5">
      <p className="flex items-center gap-1.5 text-sm font-bold text-ink-500">
        <Wallet className="h-4 w-4" /> ¿Cuánto gastó cada uno?
      </p>
      <p className="mt-0.5 text-xs text-ink-400">Lo personal más su parte de lo compartido, sin importar quién pagó.</p>
      <div className="mt-4 flex flex-col gap-4">
        {list.map((x) => {
          const mine = x.m.id === me.id;
          const total = x.personal + x.sharedPart;
          return (
            <div key={x.m.id} className={cn("-m-2 flex flex-col gap-2 rounded-2xl p-2", person === x.m.id ? "bg-sand-100" : "")}>
              <button type="button" onClick={() => onPick(x.m.id)} className="flex items-center gap-2.5 text-left" aria-label={`Ver gastos de ${firstName(x.m.name)}`}>
                <Avatar name={x.m.name} color={x.m.color} size="sm" />
                <span className="min-w-0 flex-1 truncate text-sm font-bold text-ink-800">{mine ? "Tú gastaste" : `${firstName(x.m.name)} gastó`}</span>
                <span className="shrink-0 font-display text-xl font-bold text-ink-900">{money(total, cur)}</span>
              </button>
              <span className="flex h-2.5 gap-[2px] overflow-hidden rounded-full bg-ink-900/5" style={{ width: `${Math.max(8, (total / max) * 100)}%` }}>
                {x.sharedPart ? <motion.span initial={{ width: 0 }} animate={{ width: `${(x.sharedPart / total) * 100}%` }} transition={{ duration: 0.6 }} className="h-full" style={{ background: x.m.color }} /> : null}
                {x.personal ? <motion.span initial={{ width: 0 }} animate={{ width: `${(x.personal / total) * 100}%` }} transition={{ duration: 0.6 }} className="h-full opacity-45" style={{ background: x.m.color }} /> : null}
              </span>
              <span className="grid grid-cols-3 gap-1.5 text-[11px]">
                {(
                  [
                    ["Compartido", x.sharedPart, { who: x.m.id, tab: "shared" }],
                    ["Personal", x.personal, { who: x.m.id, tab: "personal" }],
                    [`${mine ? "Pagaste" : "Pagó"} en total`, x.paid, { who: x.m.id, tab: "paid", paid: "all" }],
                  ] as [string, number, DetailOpen][]
                ).map(([label, v, d]) => (
                  <button key={label} type="button" onClick={() => onOpen(d)} className="rounded-xl bg-white px-2.5 py-1.5 text-left ring-1 ring-ink-900/5 transition hover:ring-ink-900/15">
                    <span className="flex items-center justify-between gap-1 font-semibold text-ink-400">
                      {label} <ChevronRight className="h-3 w-3 shrink-0" />
                    </span>
                    <span className="font-bold text-ink-800">{money(v, cur, true)}</span>
                  </button>
                ))}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------ Vista ------------------------------ */

/** Barra de avance de un presupuesto (verde → ámbar → rojo) */
function budgetColor(pct: number) {
  return pct > 1 ? "#fb7185" : pct > 0.85 ? "#fbbf24" : "#34d399";
}

/** Gasto de cada persona (su parte) en total y hoy, ya en la moneda del viaje */
export type MemberSpend = { id: number; total: number; today: number };

function BudgetLine({ icon: Icon, label, spent, limit, cur, onEdit, small, children }: { icon: typeof Target; label: string; spent: number; limit: number; cur: string; onEdit?: () => void; small?: boolean; children?: React.ReactNode }) {
  const pct = limit ? spent / limit : 0;
  const color = budgetColor(pct);
  return (
    <div>
      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-white/70">
        <button onClick={onEdit} disabled={!onEdit} className="inline-flex min-w-0 items-center gap-1.5 hover:text-white disabled:hover:text-white/70">
          <Icon className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{label}</span>
          {onEdit ? <Pencil className="h-3 w-3 shrink-0 opacity-60" /> : null}
        </button>
        <span className="shrink-0 font-bold" style={{ color }}>
          {money(spent, cur, true)} / {money(limit, cur, true)}
        </span>
      </div>
      <div className={cn("mt-1.5 overflow-hidden rounded-full bg-white/10", small ? "h-1.5" : "h-2")}>
        <motion.div initial={{ width: 0 }} animate={{ width: `${Math.min(100, pct * 100)}%` }} transition={{ duration: 0.7 }} className="h-full rounded-full" style={{ background: color }} />
      </div>
      {children}
    </div>
  );
}

/** Presupuesto del viaje (del grupo o de cada persona): cuánto llevan, cuánto queda y cómo va hoy */
function BudgetBar({ total, todayTotal, perMember, onEdit }: { total: number; todayTotal: number; perMember: MemberSpend[]; onEdit?: () => void }) {
  const { data, me } = useTrip();
  const base = data.trip.currency;
  const budget = Number(data.trip.budget) || 0;
  const daily = Number(data.trip.daily_budget) || 0;
  const mine = parseMemberBudgets(data.trip.member_budgets);
  const today = todayISO();
  if (!budget && !daily && !mine) {
    return onEdit ? (
      <button onClick={onEdit} className="relative mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold text-white/85 transition hover:bg-white/20">
        <Target className="h-3.5 w-3.5" /> Fijar presupuesto
      </button>
    ) : null;
  }
  const phase = tripPhase(data.trip.start_date, data.trip.end_date, today);
  const daysLeft = phase.phase === "ongoing" ? phase.totalDays - phase.dayNumber + 1 : phase.phase === "upcoming" ? phase.totalDays : 0;
  // "Hoy" solo tiene sentido durante el viaje (o si el viaje no tiene fechas)
  const showToday = phase.phase === "ongoing" || phase.phase === "undated";

  const leftText = (spent: number, limit: number) => {
    const left = limit - spent;
    return left >= 0 ? (
      <>
        Quedan <b className="text-white">{money(left, base, true)}</b>
        {daysLeft > 0 ? (
          <>
            {" "}
            · <b className="text-white">{money(left / daysLeft, base, true)}</b> por día los {daysLeft} {daysLeft === 1 ? "día" : "días"} que faltan
          </>
        ) : null}
      </>
    ) : (
      <>
        Se pasaron por <b style={{ color: budgetColor(2) }}>{money(-left, base, true)}</b>
      </>
    );
  };
  const todayText = (spent: number, limit: number) => {
    const left = limit - spent;
    return left >= 0 ? (
      <>
        Hoy van <b className="text-white">{money(spent, base, true)}</b> · quedan <b className="text-white">{money(left, base, true)}</b> para hoy
      </>
    ) : (
      <>
        Hoy se pasaron por <b style={{ color: budgetColor(2) }}>{money(-left, base, true)}</b>
      </>
    );
  };

  // Presupuesto por persona: una tarjeta por cada quien (su parte de los gastos)
  if (mine) {
    const list = data.members.filter((m) => mine.has(m.id)).sort((a, b) => (a.id === me.id ? -1 : b.id === me.id ? 1 : 0));
    return (
      <div className="relative mt-5 flex flex-col gap-3">
        <p className="flex items-center gap-1.5 text-xs font-bold text-white/60">
          <Users className="h-3.5 w-3.5" /> Presupuesto por persona
        </p>
        {list.map((m) => {
          const b = mine.get(m.id)!;
          const sp = perMember.find((x) => x.id === m.id) ?? { total: 0, today: 0 };
          const who = m.id === me.id ? "Tú" : firstName(m.name);
          return (
            <div key={m.id} className="flex gap-2.5 rounded-2xl bg-white/5 p-3">
              <Avatar name={m.name} color={m.color} size="xs" />
              <div className="flex min-w-0 flex-1 flex-col gap-2.5">
                {b.total ? (
                  <BudgetLine icon={Target} label={`${who} · total`} spent={sp.total} limit={b.total} cur={base} onEdit={onEdit} small>
                    <p className="mt-1 text-[11px] text-white/70">{leftText(sp.total, b.total)}</p>
                  </BudgetLine>
                ) : null}
                {b.daily && showToday ? (
                  <BudgetLine icon={CalendarDays} label={`${who} · hoy`} spent={sp.today} limit={b.daily} cur={base} onEdit={onEdit} small>
                    <p className="mt-1 text-[11px] text-white/70">{todayText(sp.today, b.daily)}</p>
                  </BudgetLine>
                ) : b.daily ? (
                  <p className="text-xs font-semibold text-white/70">
                    {who} · {money(b.daily, base, true)} por día
                  </p>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="relative mt-5 flex flex-col gap-4">
      {budget ? (
        <BudgetLine icon={Target} label={`Presupuesto ${money(budget, base, true)}`} spent={total} limit={budget} cur={base} onEdit={onEdit}>
          <p className="mt-1.5 text-xs text-white/75">{leftText(total, budget)}</p>
        </BudgetLine>
      ) : null}
      {daily && showToday ? (
        <BudgetLine icon={CalendarDays} label={`Presupuesto diario ${money(daily, base, true)}`} spent={todayTotal} limit={daily} cur={base} onEdit={onEdit}>
          <p className="mt-1.5 text-xs text-white/75">{todayText(todayTotal, daily)}</p>
        </BudgetLine>
      ) : daily ? (
        <button onClick={onEdit} disabled={!onEdit} className="inline-flex items-center gap-1.5 self-start text-xs font-semibold text-white/70 hover:text-white disabled:hover:text-white/70">
          <CalendarDays className="h-3.5 w-3.5" /> Presupuesto diario {money(daily, base, true)}
          {onEdit ? <Pencil className="h-3 w-3 opacity-60" /> : null}
        </button>
      ) : null}
    </div>
  );
}

function MoneyInput({ value, onChange, cur, autoFocus, small }: { value: string; onChange: (v: string) => void; cur: string; autoFocus?: boolean; small?: boolean }) {
  return (
    <label className={cn("field flex cursor-text items-center gap-2 focus-within:border-brand-300 focus-within:ring-4 focus-within:ring-brand-100", small ? "py-2" : "py-3")}>
      <span className={cn("shrink-0 font-bold text-ink-400", small ? "text-base" : "text-xl")}>{currencySymbol(cur)}</span>
      <input autoFocus={autoFocus} type="number" inputMode="decimal" min="0" step="1" value={value} onChange={(e) => onChange(e.target.value)} placeholder="0" className={cn("w-full min-w-0 bg-transparent font-display font-bold outline-none placeholder:text-ink-300", small ? "text-lg" : "text-3xl")} />
      {small ? null : <span className="shrink-0 text-sm font-bold text-ink-400">{cur}</span>}
    </label>
  );
}

function BudgetSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, refresh, me } = useTrip();
  const toast = useToast();
  const base = data.trip.currency;
  const str = (v: number | string | null | undefined) => (v != null && Number(v) ? String(Number(v)) : "");
  const saved = parseMemberBudgets(data.trip.member_budgets);
  const solo = data.members.length < 2;
  const [mode, setMode] = useState<"group" | "person">(saved && !solo ? "person" : "group");
  const [total, setTotal] = useState(str(data.trip.budget));
  const [daily, setDaily] = useState(str(data.trip.daily_budget));
  const [per, setPer] = useState<Record<number, { total: string; daily: string }>>(() =>
    Object.fromEntries(data.members.map((m) => [m.id, { total: str(saved?.get(m.id)?.total), daily: str(saved?.get(m.id)?.daily) }]))
  );
  const [busy, setBusy] = useState(false);
  const phase = tripPhase(data.trip.start_date, data.trip.end_date, todayISO());
  const tripDays = phase.phase === "undated" ? 0 : phase.totalDays;
  const hasAny = Number(data.trip.budget) || Number(data.trip.daily_budget) || saved;
  const members = [...data.members].sort((a, b) => (a.id === me.id ? -1 : b.id === me.id ? 1 : 0));
  const setOne = (id: number, k: "total" | "daily", v: string) => setPer((p) => ({ ...p, [id]: { ...p[id], [k]: v } }));
  const copyToAll = () => {
    const first = per[members[0].id];
    setPer(Object.fromEntries(data.members.map((m) => [m.id, { ...first }])));
  };
  const perFilled = Object.values(per).some((v) => v.total.trim() || v.daily.trim());
  const num = (v: string) => (v.trim() === "" ? null : Number(v));

  const save = async (clear = false) => {
    setBusy(true);
    try {
      let body: Record<string, unknown>;
      if (clear) body = { budget: null, daily_budget: null, member_budgets: null };
      else if (mode === "person") {
        const json: Record<string, { total?: number; daily?: number }> = {};
        for (const [id, v] of Object.entries(per)) {
          const t = Number(v.total) || 0;
          const d = Number(v.daily) || 0;
          if (t || d) json[id] = { ...(t ? { total: t } : {}), ...(d ? { daily: d } : {}) };
        }
        body = { budget: null, daily_budget: null, member_budgets: JSON.stringify(json) };
      } else body = { budget: num(total), daily_budget: num(daily), member_budgets: null };
      await api(`trips.php?id=${data.trip.id}`, { method: "PUT", body });
      await refresh();
      toast.success(clear ? "Presupuesto quitado" : "Presupuesto guardado");
      onClose();
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Presupuesto"
      subtitle={`En ${base}. Los gastos en otras monedas se convierten. Puedes usar el total, el diario o los dos.`}
      size="sm"
      footer={
        <div className="flex items-center gap-2">
          {hasAny ? (
            <Button variant="ghost" className="text-rose-600 hover:bg-rose-50" onClick={() => save(true)} disabled={busy}>
              Quitar
            </Button>
          ) : null}
          <div className="flex-1" />
          <Button onClick={() => save()} loading={busy} disabled={mode === "person" ? !perFilled : !total.trim() && !daily.trim()}>
            Guardar
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {!solo ? (
          <div className="grid grid-cols-2 gap-1 rounded-2xl bg-sand-100 p-1">
            {(
              [
                ["group", "Para el grupo", Users],
                ["person", "Por persona", Target],
              ] as const
            ).map(([k, label, Icon]) => (
              <button
                key={k}
                type="button"
                onClick={() => setMode(k)}
                className={cn("inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-sm font-bold transition", mode === k ? "bg-white text-ink-900 shadow-soft" : "text-ink-500")}
              >
                <Icon className="h-4 w-4" /> {label}
              </button>
            ))}
          </div>
        ) : null}

        {mode === "group" ? (
          <>
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-ink-600">
                <Target className="h-4 w-4" /> Total del viaje
              </p>
              <MoneyInput value={total} onChange={setTotal} cur={base} autoFocus />
            </div>
            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-ink-600">
                <CalendarDays className="h-4 w-4" /> Por día
              </p>
              <MoneyInput value={daily} onChange={setDaily} cur={base} />
              {tripDays > 0 && daily.trim() && Number(daily) > 0 ? (
                <p className="mt-1.5 px-1 text-xs text-ink-400">
                  {tripDays} {tripDays === 1 ? "día" : "días"} × {money(Number(daily), base, true)} = {money(Number(daily) * tripDays, base, true)}
                  {!total.trim() ? (
                    <>
                      {" "}
                      ·{" "}
                      <button type="button" onClick={() => setTotal(String(Number(daily) * tripDays))} className="font-semibold text-brand-600 hover:underline">
                        Usarlo como total
                      </button>
                    </>
                  ) : null}
                </p>
              ) : null}
            </div>
          </>
        ) : (
          <>
            <p className="text-xs text-ink-500">Cada quien con su presupuesto. Se compara con lo que le toca a cada persona: sus gastos personales y su parte de los compartidos.</p>
            {members.map((m, i) => (
              <div key={m.id} className="rounded-2xl bg-sand-50 p-3 ring-1 ring-ink-900/5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-bold text-ink-800">
                    <Avatar name={m.name} color={m.color} size="xs" /> {m.id === me.id ? "Tú" : firstName(m.name)}
                  </span>
                  {i === 0 && (per[m.id]?.total.trim() || per[m.id]?.daily.trim()) ? (
                    <button type="button" onClick={copyToAll} className="text-xs font-semibold text-brand-600 hover:underline">
                      Mismo para todos
                    </button>
                  ) : null}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <p className="mb-1 text-[11px] font-semibold text-ink-500">Total del viaje</p>
                    <MoneyInput small value={per[m.id]?.total ?? ""} onChange={(v) => setOne(m.id, "total", v)} cur={base} />
                  </div>
                  <div>
                    <p className="mb-1 text-[11px] font-semibold text-ink-500">Por día</p>
                    <MoneyInput small value={per[m.id]?.daily ?? ""} onChange={(v) => setOne(m.id, "daily", v)} cur={base} />
                  </div>
                </div>
              </div>
            ))}
          </>
        )}
      </div>
    </Sheet>
  );
}

export function ExpensesView() {
  const { data, canEdit, me, param } = useTrip();
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [detail, setDetail] = useState<DetailOpen | null>(null);
  const ed = useEditor<Expense>();
  const today = todayISO();
  // Atajo "Registrar gasto" del ícono de la app (?new=1)
  const wantsNew = param("new") === "1";
  const openNew = ed.openNew;
  const opened = useRef(false);
  useEffect(() => {
    if (!wantsNew || !canEdit || opened.current) return;
    opened.current = true;
    queueMicrotask(() => openNew());
  }, [wantsNew, canEdit, openNew]);
  const base = data.trip.currency;
  const currencies = useMemo(() => Array.from(new Set(data.expenses.map((e) => e.currency))), [data.expenses]);
  const multi = currencies.length > 1 || (currencies.length === 1 && currencies[0] !== base);
  const rates = useRates(base, multi);
  const [picked, setPicked] = useState<string | null>(null);
  // Con varias monedas, por defecto todo junto en la moneda del viaje (si hay tipo de cambio)
  const cur = picked ?? (multi && rates ? ALL : currencies.includes(base) ? base : (currencies[0] ?? base));
  const viewCur = cur === ALL ? base : cur;
  const [filter, setFilter] = useState<ExpenseCategory | null>(null);
  const [query, setQuery] = useState("");
  // Filtro por persona: gastos que pagó o en los que le toca una parte
  const [person, setPerson] = useState<number | null>(null);

  const rows: Row[] = useMemo(() => {
    if (cur !== ALL) return data.expenses.filter((e) => e.currency === cur).map((e) => ({ ...e, value: e.amount }));
    return data.expenses.flatMap((e) => {
      const v = convert(e.amount, e.currency, base, rates);
      return v == null ? [] : [{ ...e, value: v }];
    });
  }, [data.expenses, cur, base, rates]);
  const missing = cur === ALL ? data.expenses.length - rows.length : 0;

  const stats = useMemo(() => {
    const total = rows.reduce((s, e) => s + e.value, 0);
    const byCat = CAT_KEYS.map((c) => {
      const list = rows.filter((e) => e.category === c);
      return { c, total: list.reduce((s, e) => s + e.value, 0), n: list.length };
    })
      .filter((x) => x.total > 0)
      .sort((a, b) => b.total - a.total);
    // Balance de gastos compartidos: cada gasto se divide según su reparto (iguales, entre algunos o por montos)
    const bal = data.members.length > 1 ? settle(rows, data.members) : { net: new Map<number, number>(), owed: new Map<number, number>(), paid: new Map<number, number>(), sharedTotal: 0, transfers: [], orphan: 0 };
    const sharedTotal = bal.sharedTotal;
    const share = 0;
    const who = (id: number) => data.members.find((m) => m.id === id)!;
    const t0 = bal.transfers[0];
    const debtor = t0 ? { m: who(t0.from), net: -t0.amount } : undefined;
    const creditor = t0 ? { m: who(t0.to), net: t0.amount } : undefined;
    const transfers = bal.transfers;
    const owed = bal.owed;
    // Cuentas claras: solo gastos compartidos. Lo personal se muestra aparte y no entra en el saldo.
    const perPerson = data.members.map((m) => ({
      m,
      paid: bal.paid.get(m.id) ?? 0,
      owes: bal.owed.get(m.id) ?? 0,
      net: bal.net.get(m.id) ?? 0,
      personal: rows.filter((e) => !e.shared && e.paid_by === m.id).reduce((s, e) => s + e.value, 0),
    }));
    const todayTotal = rows.filter((e) => e.spent_on === today).reduce((s, e) => s + e.value, 0);
    return { total, byCat, debtor, creditor, perPerson, share, sharedTotal, todayTotal, transfers, owed, orphan: bal.orphan };
  }, [rows, data.members, today]);

  // Parte de cada persona (total y hoy) para el presupuesto por persona
  const perMember = useMemo(
    () =>
      data.members.map((m) => ({
        id: m.id,
        total: rows.reduce((s, e) => s + partOfExpense(e, data.members, m.id, e.value), 0),
        today: rows.filter((e) => e.spent_on === today).reduce((s, e) => s + partOfExpense(e, data.members, m.id, e.value), 0),
      })),
    [rows, data.members, today]
  );
  const memberBudgets = useMemo(() => parseMemberBudgets(data.trip.member_budgets), [data.trip.member_budgets]);

  // Días del viaje (o con gastos) para la gráfica
  const daily = useMemo(() => {
    const dated = rows.filter((e) => e.spent_on);
    if (!dated.length) return [];
    const set = new Set<string>(dated.map((e) => e.spent_on!));
    if (data.trip.start_date) {
      const end = data.trip.end_date ?? data.trip.start_date;
      eachDay(data.trip.start_date, end < today ? end : today < data.trip.start_date ? data.trip.start_date : today).forEach((d) => set.add(d));
    }
    const sorted = Array.from(set).sort();
    const days = sorted.length > 1 ? eachDay(sorted[0], sorted[sorted.length - 1]) : sorted;
    // Con una persona elegida, la gráfica muestra su parte de cada día
    const val = (e: Row) => (person != null ? partOfExpense(e, data.members, person, e.value) : e.value);
    return days.slice(-45).map((day) => ({ day, total: dated.filter((e) => e.spent_on === day).reduce((s, e) => s + val(e), 0) }));
  }, [rows, data.trip.start_date, data.trip.end_date, today, person, data.members]);
  // Línea de presupuesto diario: el del grupo, o el de la persona elegida si es por persona
  const dailyLimit = viewCur !== base ? 0 : memberBudgets ? (person != null ? (memberBudgets.get(person)?.daily ?? 0) : 0) : person == null ? Number(data.trip.daily_budget) || 0 : 0;

  const phase = tripPhase(data.trip.start_date, data.trip.end_date, today);
  const daysSoFar = phase.phase === "ongoing" ? phase.dayNumber : phase.phase === "past" ? phase.totalDays : daily.filter((d) => d.total).length;
  const perDay = daysSoFar ? stats.total / daysSoFar : 0;

  /** Parte que le toca a una persona de un gasto (el total si es personal y lo pagó ella) */
  const partOf = (e: Row, id: number) => partOfExpense(e, data.members, id, e.value);
  const involves = (e: Row, id: number) => e.paid_by === id || partOf(e, id) > 0;

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(
      (e) =>
        (!filter || e.category === filter) &&
        (person == null || involves(e, person)) &&
        (!q || e.title.toLowerCase().includes(q) || (e.notes ?? "").toLowerCase().includes(q))
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, filter, query, person, data.members]);
  const personStats = useMemo(() => {
    if (person == null) return null;
    return {
      paid: visible.filter((e) => e.paid_by === person).reduce((s, e) => s + e.value, 0),
      part: visible.reduce((s, e) => s + partOf(e, person), 0),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, person, data.members]);
  const personName = (id: number) => (id === me.id ? "Tú" : firstName(data.members.find((m) => m.id === id)?.name));

  const grouped = useMemo(() => {
    const g = new Map<string, Row[]>();
    for (const e of [...visible].sort((a, b) => (b.spent_on ?? "").localeCompare(a.spent_on ?? "") || b.id - a.id)) {
      const k = e.spent_on ?? "sin-fecha";
      g.set(k, [...(g.get(k) ?? []), e]);
    }
    return Array.from(g.entries());
  }, [visible]);

  const dayNumber = (d: string) => (data.trip.start_date && d >= data.trip.start_date && d <= (data.trip.end_date ?? data.trip.start_date) ? diffDays(data.trip.start_date, d) + 1 : null);
  const dayLabel = (d: string) => (d === today ? "Hoy" : d === addDays(today, -1) ? "Ayer" : fmtDayLong(d));

  return (
    <div>
      <SectionHeader
        title="Gastos"
        subtitle={data.expenses.length ? `${data.expenses.length} ${data.expenses.length === 1 ? "gasto" : "gastos"}${currencies.length > 1 ? ` en ${currencies.length} monedas` : ""}` : "Lleva la cuenta y quién le debe a quién"}
        action={
          canEdit ? (
            <Button onClick={() => ed.openNew()} className="hidden sm:inline-flex">
              <Plus className="h-4.5 w-4.5" /> Gasto
            </Button>
          ) : null
        }
      />

      {!data.expenses.length ? (
        <EmptyState
          icon={Wallet}
          title="Sin gastos registrados"
          text="Anota cada gasto, en la moneda que sea. Te mostramos el total, cuánto gastan por día y, si viajan dos, quién le debe a quién."
          action={
            canEdit ? (
              <Button onClick={() => ed.openNew()}>
                <Plus className="h-4.5 w-4.5" /> Registrar gasto
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="flex flex-col gap-5">
          {/* Moneda */}
          {multi ? (
            <div className="no-scrollbar -mx-4 flex items-center gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:px-0">
              {rates ? (
                <button
                  onClick={() => setPicked(ALL)}
                  className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-bold transition", cur === ALL ? "bg-ink-900 text-white" : "bg-white text-ink-500 ring-1 ring-ink-900/5")}
                >
                  <ArrowRightLeft className="h-3.5 w-3.5" /> Todo en {base}
                </button>
              ) : null}
              {currencies.map((c) => (
                <button key={c} onClick={() => setPicked(c)} className={cn("shrink-0 rounded-full px-3.5 py-1.5 text-sm font-bold transition", c === cur ? "bg-ink-900 text-white" : "bg-white text-ink-500 ring-1 ring-ink-900/5")}>
                  Solo {c}
                </button>
              ))}
            </div>
          ) : null}

          {/* Resumen */}
          <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="relative overflow-hidden rounded-[28px] bg-ink-900 p-6 text-white shadow-lift">
              <Wallet className="absolute -right-6 -top-6 h-36 w-36 text-white/5" strokeWidth={1.2} />
              <div className="relative flex items-start justify-between gap-3">
                <p className="text-sm font-semibold text-white/60">{cur === ALL ? `Total gastado (aprox. en ${base})` : "Total gastado"}</p>
                {phase.phase === "ongoing" ? (
                  <span className="shrink-0 rounded-full bg-white/10 px-2.5 py-1 text-xs font-bold">Hoy {money(stats.todayTotal, viewCur, true)}</span>
                ) : null}
              </div>
              <p className="relative mt-1 font-display text-4xl font-bold sm:text-5xl">
                {cur === ALL ? "≈ " : ""}
                {money(stats.total, viewCur)}
              </p>
              <div className="relative mt-3 grid grid-cols-2 gap-2 sm:max-w-sm">
                <div className="rounded-2xl bg-white/10 px-3 py-2">
                  <p className="text-[11px] font-semibold text-white/60">Por día</p>
                  <p className="font-display text-lg font-bold">{perDay ? money(perDay, viewCur, true) : "—"}</p>
                </div>
                <div className="rounded-2xl bg-white/10 px-3 py-2">
                  <p className="text-[11px] font-semibold text-white/60">{data.members.length > 1 ? "Tu parte" : "Gastos"}</p>
                  <p className="font-display text-lg font-bold">{data.members.length > 1 ? money(perMember.find((x) => x.id === me.id)?.total ?? 0, viewCur, true) : rows.length}</p>
                </div>
              </div>
              {viewCur === base ? <BudgetBar total={stats.total} todayTotal={stats.todayTotal} perMember={perMember} onEdit={canEdit ? () => setBudgetOpen(true) : undefined} /> : null}
              {stats.byCat.length ? (
                <>
                  {/* Barra apilada con 2 px de separación entre categorías */}
                  <div className="relative mt-5 flex h-3 gap-[2px] overflow-hidden rounded-full">
                    {stats.byCat.map((x, i) => (
                      <motion.div key={x.c} initial={{ width: 0 }} animate={{ width: `${(x.total / stats.total) * 100}%` }} transition={{ delay: i * 0.08, duration: 0.6 }} style={{ background: EXPENSE_CATEGORIES[x.c].color }} title={EXPENSE_CATEGORIES[x.c].label} />
                    ))}
                  </div>
                  <div className="relative mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
                    {stats.byCat.map((x) => (
                      <span key={x.c} className="flex items-center gap-1.5 text-xs font-semibold text-white/80">
                        <span className="h-2 w-2 rounded-full" style={{ background: EXPENSE_CATEGORIES[x.c].color }} />
                        {EXPENSE_CATEGORIES[x.c].label} {Math.round((x.total / stats.total) * 100)}%
                      </span>
                    ))}
                  </div>
                </>
              ) : null}
              {missing ? <p className="relative mt-3 text-xs text-amber-300">{missing} gasto(s) sin tipo de cambio no se incluyen.</p> : null}
            </motion.div>

            {data.members.length > 1 ? (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }} className="card flex flex-col p-5">
                <p className="flex items-center gap-1.5 text-sm font-bold text-ink-500">
                  <HandCoins className="h-4 w-4" /> Cuentas claras
                </p>
                {stats.debtor && stats.creditor ? (
                  <div className="my-auto py-4">
                    <div className="flex items-center justify-center gap-3">
                      <Avatar name={stats.debtor.m.name} color={stats.debtor.m.color} size="lg" />
                      <div className="flex flex-col items-center">
                        <span className="font-display text-xl font-bold text-ink-900">{money(Math.min(-stats.debtor.net, stats.creditor.net), viewCur)}</span>
                        <ArrowRight className="h-5 w-5 text-brand-500" />
                      </div>
                      <Avatar name={stats.creditor.m.name} color={stats.creditor.m.color} size="lg" />
                    </div>
                    <p className="mt-3 text-center text-sm text-ink-500">
                      <b className="text-ink-800">{stats.debtor.m.id === me.id ? "Tú le debes" : `${firstName(stats.debtor.m.name)} le debe`}</b> a{" "}
                      <b className="text-ink-800">{stats.creditor.m.id === me.id ? "ti" : firstName(stats.creditor.m.name)}</b>
                    </p>
                    {/* Con 3 o más personas puede haber más de una transferencia */}
                    {stats.transfers.length > 1 ? (
                      <ul className="mt-2 flex flex-col gap-1 text-center text-xs text-ink-500">
                        {stats.transfers.slice(1).map((t) => (
                          <li key={`${t.from}-${t.to}`}>
                            {firstName(data.members.find((m) => m.id === t.from)?.name)} → {firstName(data.members.find((m) => m.id === t.to)?.name)}: <b className="text-ink-800">{money(t.amount, viewCur)}</b>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ) : (
                  <p className="my-auto py-6 text-center text-sm font-semibold text-emerald-600">¡Están a mano!</p>
                )}
                <div className="mt-auto flex flex-col gap-2 border-t border-ink-900/5 pt-3">
                  <p className="text-[11px] font-semibold text-ink-400">Solo gastos compartidos · lo personal no entra en las cuentas</p>
                  {stats.perPerson.map((p) => {
                    const mine = p.m.id === me.id;
                    const even = Math.abs(p.net) < 0.005;
                    const link = "font-semibold text-ink-600 underline decoration-ink-900/20 underline-offset-2 hover:text-brand-600";
                    return (
                      <div key={p.m.id} className={cn("-mx-1.5 flex items-start gap-2 rounded-xl px-1.5 py-1.5 text-sm", person === p.m.id ? "bg-sand-100" : "")}>
                        <Avatar name={p.m.name} color={p.m.color} size="xs" />
                        <span className="min-w-0 flex-1">
                          <button type="button" onClick={() => setDetail({ who: p.m.id, tab: "shared" })} className="flex w-full justify-between gap-2 text-left">
                            <span className="truncate font-semibold text-ink-700">{mine ? "Tú" : firstName(p.m.name)}</span>
                            <span className={cn("shrink-0 text-xs font-bold", even ? "text-ink-400" : p.net > 0 ? "text-emerald-600" : "text-rose-500")}>
                              {even ? "a mano" : p.net > 0 ? `${mine ? "te deben" : "le deben"} ${money(p.net, viewCur)}` : `${mine ? "debes" : "debe"} ${money(-p.net, viewCur)}`}
                            </span>
                          </button>
                          <span className="mt-0.5 flex flex-wrap gap-x-1.5 gap-y-0.5 text-[11px] text-ink-400">
                            <button type="button" onClick={() => setDetail({ who: p.m.id, tab: "paid", paid: "shared" })} className={link}>
                              {mine ? "Pagaste" : "Pagó"} {money(p.paid, viewCur)}
                            </button>
                            ·
                            <button type="button" onClick={() => setDetail({ who: p.m.id, tab: "shared" })} className={link}>
                              {mine ? "te toca" : "le toca"} {money(p.owes, viewCur)}
                            </button>
                            {p.personal ? (
                              <>
                                ·
                                <button type="button" onClick={() => setDetail({ who: p.m.id, tab: "personal" })} className={link}>
                                  personal {money(p.personal, viewCur)}
                                </button>
                              </>
                            ) : null}
                          </span>
                        </span>
                      </div>
                    );
                  })}
                  {stats.sharedTotal ? (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <p className="flex items-center gap-1.5 text-xs text-ink-400">
                        <Users className="h-3.5 w-3.5 shrink-0" /> Total compartido: {money(stats.sharedTotal, viewCur)}
                      </p>
                      <button type="button" onClick={() => setDetail({ who: me.id, tab: "shared" })} className="shrink-0 text-xs font-bold text-brand-600 hover:underline">
                        Ver detalle
                      </button>
                    </div>
                  ) : null}
                  {stats.orphan ? (
                    <p className="text-xs text-amber-600">
                      {stats.orphan} {stats.orphan === 1 ? "gasto compartido lo pagó" : "gastos compartidos los pagó"} alguien que ya no está en el viaje: no {stats.orphan === 1 ? "entra" : "entran"} en las cuentas.
                    </p>
                  ) : null}
                  {cur !== ALL && multi ? (
                    <p className="text-xs text-amber-600">Solo cuenta los gastos en {cur}. Elige &quot;Todo en {base}&quot; para saldar todo junto.</p>
                  ) : missing ? (
                    <p className="text-xs text-amber-600">{missing} gasto(s) sin tipo de cambio no entran en las cuentas.</p>
                  ) : null}
                </div>
              </motion.div>
            ) : stats.byCat.length ? (
              <CategoryList byCat={stats.byCat} total={stats.total} cur={viewCur} filter={filter} onFilter={setFilter} />
            ) : null}
          </div>

          {/* Cuánto gastó cada uno: personal + su parte de lo compartido */}
          {data.members.length > 1 ? (
            <SpendByPerson
              list={[...data.members]
                .sort((a, b) => (a.id === me.id ? -1 : b.id === me.id ? 1 : 0))
                .map((m) => {
                  const p = stats.perPerson.find((x) => x.m.id === m.id);
                  return { m, personal: p?.personal ?? 0, sharedPart: p?.owes ?? 0, paid: rows.filter((e) => e.paid_by === m.id).reduce((s, e) => s + e.value, 0) };
                })}
              cur={viewCur}
              person={person}
              onPick={(id) => setPerson((x) => (x === id ? null : id))}
              onOpen={setDetail}
            />
          ) : null}

          {/* Registro rápido por categoría */}
          {canEdit ? (
            <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
              {CAT_KEYS.map((k) => {
                const c = EXPENSE_CATEGORIES[k];
                return (
                  <motion.button
                    key={k}
                    whileTap={{ scale: 0.94 }}
                    onClick={() => ed.openNew({ category: k })}
                    className="flex shrink-0 items-center gap-2 rounded-2xl bg-white py-2 pl-2 pr-3.5 text-sm font-semibold text-ink-700 shadow-soft ring-1 ring-ink-900/5 transition hover:ring-ink-900/15"
                  >
                    <IconTile icon={c.icon} color={c.color} size="sm" />
                    {c.label}
                    <Plus className="h-3.5 w-3.5 text-ink-300" />
                  </motion.button>
                );
              })}
            </div>
          ) : null}

          {/* Categorías + días */}
          {data.members.length > 1 || daily.length > 1 ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {data.members.length > 1 && stats.byCat.length ? <CategoryList byCat={stats.byCat} total={stats.total} cur={viewCur} filter={filter} onFilter={setFilter} /> : null}
              {daily.length > 1 ? <DailyChart days={daily} cur={viewCur} today={today} limit={dailyLimit} who={person != null ? (person === me.id ? "tu parte" : `parte de ${personName(person)}`) : undefined} /> : null}
            </div>
          ) : null}

          {/* Lista */}
          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-300" />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar gasto…" className="h-11 w-full rounded-2xl bg-white pl-10 pr-9 text-sm shadow-soft ring-1 ring-ink-900/5 outline-none placeholder:text-ink-300 focus:ring-2 focus:ring-brand-300" />
                {query ? (
                  <button onClick={() => setQuery("")} className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-ink-400 hover:bg-ink-900/5" aria-label="Borrar búsqueda">
                    <X className="h-4 w-4" />
                  </button>
                ) : null}
              </div>
              {filter ? (
                <button onClick={() => setFilter(null)} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-2xl bg-ink-900 px-3.5 text-sm font-bold text-white">
                  {(() => {
                    const C = EXPENSE_CATEGORIES[filter].icon;
                    return <C className="h-4 w-4" />;
                  })()}
                  {EXPENSE_CATEGORIES[filter].label}
                  <X className="h-3.5 w-3.5 opacity-70" />
                </button>
              ) : null}
            </div>
            {/* Filtro por persona */}
            {data.members.length > 1 ? (
              <div className="no-scrollbar -mx-4 flex items-center gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
                <button
                  onClick={() => setPerson(null)}
                  className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-bold transition", person == null ? "bg-ink-900 text-white" : "bg-white text-ink-500 ring-1 ring-ink-900/5")}
                >
                  <Users className="h-3.5 w-3.5" /> Todos
                </button>
                {data.members.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setPerson((x) => (x === m.id ? null : m.id))}
                    className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full py-1 pl-1 pr-3.5 text-sm font-bold transition", person === m.id ? "bg-ink-900 text-white" : "bg-white text-ink-500 ring-1 ring-ink-900/5")}
                  >
                    <Avatar name={m.name} color={m.color} size="xs" />
                    {m.id === me.id ? "Tú" : firstName(m.name)}
                  </button>
                ))}
              </div>
            ) : null}
            {filter || query || person != null ? (
              <p className="px-1 text-xs font-semibold text-ink-400">
                {visible.length} {visible.length === 1 ? "gasto" : "gastos"} · {money(visible.reduce((s, e) => s + e.value, 0), viewCur)}
                {personStats && person != null ? (
                  <>
                    {" "}
                    · {personName(person)} {person === me.id ? "pagaste" : "pagó"} <b className="text-ink-700">{money(personStats.paid, viewCur)}</b> · {person === me.id ? "te toca" : "le toca"} <b className="text-ink-700">{money(personStats.part, viewCur)}</b>
                  </>
                ) : null}
              </p>
            ) : null}

            {grouped.length ? (
              grouped.map(([day, list]) => (
                <section key={day}>
                  <div className="mb-2 flex items-end justify-between gap-2 px-1">
                    <h3 className="text-sm font-bold text-ink-700">
                      {day === "sin-fecha" ? "Sin fecha" : dayLabel(day)}
                      {day !== "sin-fecha" && dayNumber(day) ? <span className="ml-2 text-xs font-semibold text-ink-400">Día {dayNumber(day)}</span> : null}
                    </h3>
                    <span className="text-xs font-bold text-ink-500">{money(list.reduce((s, e) => s + e.value, 0), viewCur)}</span>
                  </div>
                  <div className="card divide-y divide-ink-900/5 overflow-hidden">
                    {list.map((e) => {
                      const c = EXPENSE_CATEGORIES[e.category] ?? EXPENSE_CATEGORIES.other;
                      const payer = data.members.find((m) => m.id === e.paid_by);
                      const converted = cur === ALL && e.currency !== base;
                      return (
                        <motion.button layout key={e.id} onClick={() => canEdit && ed.openEdit(e)} className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-sand-50">
                          <IconTile icon={c.icon} color={c.color} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[15px] font-semibold text-ink-800">{e.title}</span>
                            <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-ink-400">
                              {payer && data.members.length > 1 ? <Avatar name={payer.name} color={payer.color} size="xs" /> : null}
                              <span className="truncate">
                                {c.label}
                                {payer && data.members.length > 1 ? ` · ${payer.id === me.id ? "pagaste tú" : `pagó ${firstName(payer.name)}`}` : ""}
                                {data.members.length > 1 ? (e.shared ? ` · ${splitLabel(e, data.members, (n) => money(n, e.currency, true)) ?? "a partes iguales"}` : " · personal") : ""}
                              </span>
                            </span>
                          </span>
                          <span className="shrink-0 text-right">
                            <span className="block font-display text-base font-bold text-ink-900">{money(e.amount, e.currency)}</span>
                            {converted ? <span className="block text-[11px] font-semibold text-ink-400">≈ {money(e.value, base)}</span> : null}
                            {person != null && e.shared && Math.abs(partOf(e, person) - e.value) > 0.005 ? (
                              <span className="block text-[11px] font-semibold text-brand-600">
                                {person === me.id ? "tu parte" : `parte de ${personName(person)}`} {money(partOf(e, person), viewCur)}
                              </span>
                            ) : null}
                          </span>
                        </motion.button>
                      );
                    })}
                  </div>
                </section>
              ))
            ) : (
              <p className="rounded-2xl bg-sand-100 px-4 py-6 text-center text-sm text-ink-400">Ningún gasto coincide.</p>
            )}
          </section>
        </div>
      )}

      {canEdit ? (
        <motion.button
          whileTap={{ scale: 0.9 }}
          onClick={() => ed.openNew()}
          className="fixed bottom-24 right-4 z-30 grid h-14 w-14 place-items-center rounded-full bg-brand-500 text-white shadow-[0_12px_30px_-8px_rgb(249_93_53/0.8)] sm:hidden"
          aria-label="Registrar gasto"
        >
          <Plus className="h-6 w-6" />
        </motion.button>
      ) : null}

      {budgetOpen ? <BudgetSheet open onClose={() => setBudgetOpen(false)} /> : null}
      {detail ? (
        <SettleDetailSheet
          key={`${detail.who}-${detail.tab}-${detail.paid ?? ""}`}
          open
          onClose={() => setDetail(null)}
          rows={rows}
          cur={viewCur}
          focus={detail.who}
          initialTab={detail.tab}
          initialPaid={detail.paid}
          onEdit={
            canEdit
              ? (e) => {
                  setDetail(null);
                  ed.openEdit(e);
                }
              : undefined
          }
        />
      ) : null}
      <ExpenseForm key={ed.key} open={ed.open} onClose={ed.close} item={ed.item} />
    </div>
  );
}
