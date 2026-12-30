/**
 * Cómo se divide un gasto y quién le debe a quién.
 *
 * expenses.split (JSON):
 *   {"mode":"equal","members":[7,8]}          → partes iguales entre esas personas
 *   {"mode":"amounts","amounts":{"7":120,"8":80}} → cada quien su monto
 *   null + shared                              → partes iguales entre todos (como antes)
 */
import type { Expense, Member } from "./types";

export type SplitMode = "equal" | "amounts";

export interface Split {
  mode: SplitMode;
  members: number[];
  amounts: Record<number, number>;
}

export function parseSplit(e: Pick<Expense, "split" | "shared">, members: Member[]): Split | null {
  if (!e.shared) return null;
  const all = members.map((m) => m.id);
  if (!e.split) return { mode: "equal", members: all, amounts: {} };
  try {
    const j = JSON.parse(e.split) as { mode?: string; members?: number[]; amounts?: Record<string, number> };
    if (j.mode === "amounts" && j.amounts) {
      const amounts = Object.fromEntries(Object.entries(j.amounts).map(([k, v]) => [Number(k), Number(v) || 0]));
      return { mode: "amounts", members: Object.keys(amounts).map(Number).filter((id) => all.includes(id)), amounts };
    }
    const ids = (j.members ?? []).map(Number).filter((id) => all.includes(id));
    return { mode: "equal", members: ids.length ? ids : all, amounts: {} };
  } catch {
    return { mode: "equal", members: all, amounts: {} };
  }
}

/** Parte de cada persona del valor `value` del gasto (ya convertido a la moneda que se muestra) */
export function sharesOf(e: Pick<Expense, "split" | "shared" | "amount">, members: Member[], value = e.amount): Map<number, number> {
  const out = new Map<number, number>();
  const s = parseSplit(e, members);
  if (!s) return out;
  if (s.mode === "amounts") {
    const total = Object.values(s.amounts).reduce((a, b) => a + b, 0) || e.amount || 1;
    for (const [id, v] of Object.entries(s.amounts)) out.set(Number(id), (v / total) * value);
  } else {
    const n = s.members.length || 1;
    for (const id of s.members) out.set(id, value / n);
  }
  return out;
}

/** Texto corto: "Entre todos", "Solo Sofía", "Bryan $120 · Sofía $80" */
export function splitLabel(e: Pick<Expense, "split" | "shared" | "amount" | "currency">, members: Member[], fmt: (n: number) => string): string | null {
  const s = parseSplit(e, members);
  if (!s || members.length < 2) return null;
  const name = (id: number) => members.find((m) => m.id === id)?.name.split(" ")[0] ?? "?";
  if (s.mode === "amounts") return Object.entries(s.amounts).filter(([, v]) => v > 0).map(([id, v]) => `${name(Number(id))} ${fmt(v)}`).join(" · ");
  if (s.members.length === members.length) return null; // partes iguales entre todos: lo de siempre
  return s.members.length === 1 ? `Solo ${name(s.members[0])}` : `Entre ${s.members.map(name).join(" y ")}`;
}

export interface Transfer {
  from: number;
  to: number;
  amount: number;
}

/**
 * Saldo de cada persona (pagó − le toca) y transferencias mínimas para quedar a mano.
 * `rows` trae el valor de cada gasto ya en la moneda que se muestra.
 */
export function settle(rows: (Expense & { value: number })[], members: Member[]) {
  const net = new Map<number, number>(members.map((m) => [m.id, 0]));
  const owed = new Map<number, number>(members.map((m) => [m.id, 0]));
  /** Lo que cada quien pagó de gastos compartidos (los personales no cuentan) */
  const paid = new Map<number, number>(members.map((m) => [m.id, 0]));
  let sharedTotal = 0;
  /** Compartidos que pagó alguien que ya no está en el viaje: no se pueden saldar */
  let orphan = 0;
  for (const e of rows) {
    const shares = sharesOf(e, members, e.value);
    if (!shares.size) continue;
    if (e.paid_by == null || !net.has(e.paid_by)) {
      orphan++;
      continue;
    }
    sharedTotal += e.value;
    net.set(e.paid_by, (net.get(e.paid_by) ?? 0) + e.value);
    paid.set(e.paid_by, (paid.get(e.paid_by) ?? 0) + e.value);
    for (const [id, v] of shares) {
      net.set(id, (net.get(id) ?? 0) - v);
      owed.set(id, (owed.get(id) ?? 0) + v);
    }
  }
  // Transferencias: el que más debe le paga al que más le deben, hasta quedar en cero
  const debt = [...net].filter(([, v]) => v < -0.005).map(([id, v]) => ({ id, v: -v })).sort((a, b) => b.v - a.v);
  const cred = [...net].filter(([, v]) => v > 0.005).map(([id, v]) => ({ id, v })).sort((a, b) => b.v - a.v);
  const transfers: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debt.length && j < cred.length) {
    const amt = Math.min(debt[i].v, cred[j].v);
    if (amt > 0.005) transfers.push({ from: debt[i].id, to: cred[j].id, amount: amt });
    debt[i].v -= amt;
    cred[j].v -= amt;
    if (debt[i].v <= 0.005) i++;
    if (cred[j].v <= 0.005) j++;
  }
  return { net, owed, paid, sharedTotal, transfers, orphan };
}

export interface MemberBudget {
  total?: number;
  daily?: number;
}

/** Presupuesto por persona del viaje; null = el presupuesto es del grupo */
export function parseMemberBudgets(raw: string | null | undefined): Map<number, MemberBudget> | null {
  if (!raw) return null;
  try {
    const j = JSON.parse(raw) as Record<string, { total?: number; daily?: number }>;
    const out = new Map<number, MemberBudget>();
    for (const [k, v] of Object.entries(j)) {
      const total = Number(v?.total) || 0;
      const daily = Number(v?.daily) || 0;
      if (total || daily) out.set(Number(k), { ...(total ? { total } : {}), ...(daily ? { daily } : {}) });
    }
    return out.size ? out : null;
  } catch {
    return null;
  }
}

/** Parte que le toca a una persona de un gasto (el total si es personal y lo pagó ella) */
export function partOf(e: Pick<Expense, "split" | "shared" | "amount" | "paid_by">, members: Member[], id: number, value = e.amount): number {
  return e.shared ? (sharesOf(e, members, value).get(id) ?? 0) : e.paid_by === id ? value : 0;
}
