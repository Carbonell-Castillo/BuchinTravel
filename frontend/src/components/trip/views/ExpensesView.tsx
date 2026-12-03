"use client";

import { motion } from "motion/react";
import { ArrowRight, Plus, Wallet } from "lucide-react";
import { useMemo, useState } from "react";
import { fmtDayLong } from "@/lib/dates";
import { EXPENSE_CATEGORIES } from "@/lib/theme";
import { cn, firstName, money } from "@/lib/format";
import type { Expense, ExpenseCategory } from "@/lib/types";
import { Avatar, EmptyState, IconTile, SectionHeader } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { ExpenseForm } from "../forms";
import { useEditor } from "../useEditor";
import { useTrip } from "../TripContext";

export function ExpensesView() {
  const { data, canEdit, me } = useTrip();
  const ed = useEditor<Expense>();
  const currencies = Array.from(new Set(data.expenses.map((e) => e.currency)));
  const [cur, setCur] = useState<string>(currencies.includes(data.trip.currency) ? data.trip.currency : (currencies[0] ?? data.trip.currency));

  const stats = useMemo(() => {
    const list = data.expenses.filter((e) => e.currency === cur);
    const total = list.reduce((s, e) => s + e.amount, 0);
    const byCat = (Object.keys(EXPENSE_CATEGORIES) as ExpenseCategory[])
      .map((c) => ({ c, total: list.filter((e) => e.category === c).reduce((s, e) => s + e.amount, 0) }))
      .filter((x) => x.total > 0)
      .sort((a, b) => b.total - a.total);
    // Balance de gastos compartidos (partes iguales)
    const n = data.members.length;
    const paid = new Map<number, number>(data.members.map((m) => [m.id, 0]));
    let sharedTotal = 0;
    for (const e of list) {
      if (!e.shared || n < 2) continue;
      sharedTotal += e.amount;
      if (e.paid_by != null) paid.set(e.paid_by, (paid.get(e.paid_by) ?? 0) + e.amount);
    }
    const share = n ? sharedTotal / n : 0;
    const net = data.members.map((m) => ({ m, net: (paid.get(m.id) ?? 0) - share }));
    const debtor = net.filter((x) => x.net < -0.005).sort((a, b) => a.net - b.net)[0];
    const creditor = net.filter((x) => x.net > 0.005).sort((a, b) => b.net - a.net)[0];
    const perPerson = data.members.map((m) => ({ m, total: list.filter((e) => e.paid_by === m.id).reduce((s, e) => s + e.amount, 0) }));
    return { list, total, byCat, debtor, creditor, perPerson };
  }, [data.expenses, data.members, cur]);

  const grouped = useMemo(() => {
    const g = new Map<string, Expense[]>();
    for (const e of stats.list) {
      const k = e.spent_on ?? "sin-fecha";
      g.set(k, [...(g.get(k) ?? []), e]);
    }
    return Array.from(g.entries());
  }, [stats.list]);

  return (
    <div>
      <SectionHeader
        title="Gastos"
        subtitle="Lleva la cuenta y quién le debe a quién"
        action={
          canEdit ? (
            <Button onClick={() => ed.openNew()}>
              <Plus className="h-4.5 w-4.5" /> Gasto
            </Button>
          ) : null
        }
      />

      {!data.expenses.length ? (
        <EmptyState
          icon={Wallet}
          title="Sin gastos registrados"
          text="Anota cada gasto, en la moneda que sea. Si viajan dos, calculamos automáticamente quién le debe a quién."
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
          {currencies.length > 1 ? (
            <div className="flex flex-wrap gap-1.5">
              {currencies.map((c) => (
                <button key={c} onClick={() => setCur(c)} className={cn("rounded-full px-3.5 py-1.5 text-sm font-bold transition", c === cur ? "bg-ink-900 text-white" : "bg-white text-ink-500 ring-1 ring-ink-900/5")}>
                  {c}
                </button>
              ))}
            </div>
          ) : null}

          <div className="grid gap-4 md:grid-cols-[1.2fr_1fr]">
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="rounded-[28px] bg-ink-900 p-6 text-white shadow-lift">
              <p className="text-sm font-semibold text-white/60">Total gastado</p>
              <p className="mt-1 font-display text-4xl font-bold sm:text-5xl">{money(stats.total, cur)}</p>
              <p className="mt-1 text-sm text-white/50">{stats.list.length} gastos</p>
              {stats.byCat.length ? (
                <>
                  <div className="mt-5 flex h-3 overflow-hidden rounded-full bg-white/10">
                    {stats.byCat.map((x, i) => (
                      <motion.div key={x.c} initial={{ width: 0 }} animate={{ width: `${(x.total / stats.total) * 100}%` }} transition={{ delay: i * 0.08, duration: 0.6 }} style={{ background: EXPENSE_CATEGORIES[x.c].color }} />
                    ))}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
                    {stats.byCat.map((x) => (
                      <span key={x.c} className="flex items-center gap-1.5 text-xs font-semibold text-white/80">
                        <span className="h-2 w-2 rounded-full" style={{ background: EXPENSE_CATEGORIES[x.c].color }} />
                        {EXPENSE_CATEGORIES[x.c].label} {Math.round((x.total / stats.total) * 100)}%
                      </span>
                    ))}
                  </div>
                </>
              ) : null}
            </motion.div>

            {data.members.length > 1 ? (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }} className="card flex flex-col p-6">
                <p className="text-sm font-bold text-ink-500">Cuentas claras</p>
                {stats.debtor && stats.creditor ? (
                  <div className="my-auto py-4">
                    <div className="flex items-center justify-center gap-3">
                      <Avatar name={stats.debtor.m.name} color={stats.debtor.m.color} size="lg" />
                      <div className="flex flex-col items-center">
                        <span className="font-display text-xl font-bold text-ink-900">{money(Math.min(-stats.debtor.net, stats.creditor.net), cur)}</span>
                        <ArrowRight className="h-5 w-5 text-brand-500" />
                      </div>
                      <Avatar name={stats.creditor.m.name} color={stats.creditor.m.color} size="lg" />
                    </div>
                    <p className="mt-3 text-center text-sm text-ink-500">
                      <b className="text-ink-800">{stats.debtor.m.id === me.id ? "Tú le debes" : `${firstName(stats.debtor.m.name)} le debe`}</b> a{" "}
                      <b className="text-ink-800">{stats.creditor.m.id === me.id ? "ti" : firstName(stats.creditor.m.name)}</b>
                    </p>
                  </div>
                ) : (
                  <p className="my-auto py-6 text-center text-sm font-semibold text-emerald-600">¡Están a mano!</p>
                )}
                <div className="mt-auto flex flex-col gap-1.5 border-t border-ink-900/5 pt-3">
                  {stats.perPerson.map((p) => (
                    <div key={p.m.id} className="flex items-center justify-between text-sm">
                      <span className="flex items-center gap-2 font-semibold text-ink-700">
                        <Avatar name={p.m.name} color={p.m.color} size="xs" /> {p.m.id === me.id ? "Tú pagaste" : `${firstName(p.m.name)} pagó`}
                      </span>
                      <span className="font-bold text-ink-900">{money(p.total, cur)}</span>
                    </div>
                  ))}
                </div>
              </motion.div>
            ) : null}
          </div>

          <div className="flex flex-col gap-4">
            {grouped.map(([day, list]) => (
              <section key={day}>
                <div className="mb-2 flex items-center justify-between px-1">
                  <h3 className="text-sm font-bold text-ink-500">{day === "sin-fecha" ? "Sin fecha" : fmtDayLong(day)}</h3>
                  <span className="text-xs font-bold text-ink-400">{money(list.reduce((s, e) => s + e.amount, 0), cur)}</span>
                </div>
                <div className="card divide-y divide-ink-900/5 overflow-hidden">
                  {list.map((e) => {
                    const c = EXPENSE_CATEGORIES[e.category] ?? EXPENSE_CATEGORIES.other;
                    const payer = data.members.find((m) => m.id === e.paid_by);
                    return (
                      <button key={e.id} onClick={() => canEdit && ed.openEdit(e)} className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-sand-50">
                        <IconTile icon={c.icon} color={c.color} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] font-semibold text-ink-800">{e.title}</span>
                          <span className="block truncate text-xs text-ink-400">
                            {payer ? (payer.id === me.id ? "Pagaste tú" : `Pagó ${firstName(payer.name)}`) : ""}
                            {e.shared && data.members.length > 1 ? " · compartido" : data.members.length > 1 ? " · personal" : ""}
                          </span>
                        </span>
                        <span className="shrink-0 font-display text-base font-bold text-ink-900">{money(e.amount, e.currency)}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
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

      <ExpenseForm key={ed.key} open={ed.open} onClose={ed.close} item={ed.item} />
    </div>
  );
}
