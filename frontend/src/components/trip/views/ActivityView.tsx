"use client";

import { History, LogOut, type LucideIcon, Mail, Paperclip, PartyPopper, Pencil, Plus, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import { useMemo, useState } from "react";
import { LOCALE, parseUTC, toISODate, todayISO, addDays, fmtDayLong } from "@/lib/dates";
import { cn, firstName } from "@/lib/format";
import { Avatar, EmptyState, IconTile, SectionHeader } from "@/components/ui/Bits";
import { useTrip } from "../TripContext";

const ACTION_ICON: Record<string, { icon: LucideIcon; color: string }> = {
  create: { icon: Plus, color: "#16a34a" },
  update: { icon: Pencil, color: "#2563eb" },
  delete: { icon: Trash2, color: "#e11d48" },
  upload: { icon: Paperclip, color: "#7c3aed" },
  join: { icon: PartyPopper, color: "#f95d35" },
  leave: { icon: LogOut, color: "#64748b" },
  invite: { icon: Mail, color: "#0d9488" },
};

export function ActivityView() {
  const { data, me } = useTrip();
  const [who, setWho] = useState<number | "all">("all");

  const groups = useMemo(() => {
    const list = data.activity.filter((l) => who === "all" || l.user_id === who);
    const g = new Map<string, typeof list>();
    for (const l of list) {
      const k = toISODate(parseUTC(l.created_at));
      g.set(k, [...(g.get(k) ?? []), l]);
    }
    return Array.from(g.entries());
  }, [data.activity, who]);

  const today = todayISO();
  const yesterday = addDays(today, -1);
  const dayLabel = (d: string) => (d === today ? "Hoy" : d === yesterday ? "Ayer" : fmtDayLong(d));
  const time = (s: string) => new Intl.DateTimeFormat(LOCALE, { hour: "numeric", minute: "2-digit" }).format(parseUTC(s));

  return (
    <div>
      <SectionHeader title="Historial" subtitle="Todo lo que se ha agregado y cambiado en el viaje" />
      {data.members.length > 1 ? (
        <div className="mb-5 flex gap-1.5">
          <button onClick={() => setWho("all")} className={cn("rounded-full px-3.5 py-1.5 text-sm font-semibold", who === "all" ? "bg-ink-900 text-white" : "bg-white text-ink-500 ring-1 ring-ink-900/5")}>
            Todos
          </button>
          {data.members.map((m) => (
            <button
              key={m.id}
              onClick={() => setWho(m.id)}
              className={cn("flex items-center gap-1.5 rounded-full py-1 pl-1 pr-3.5 text-sm font-semibold", who === m.id ? "bg-ink-900 text-white" : "bg-white text-ink-500 ring-1 ring-ink-900/5")}
            >
              <Avatar name={m.name} color={m.color} size="xs" /> {m.id === me.id ? "Yo" : firstName(m.name)}
            </button>
          ))}
        </div>
      ) : null}

      {!groups.length ? (
        <EmptyState icon={History} title="Nada por aquí todavía" text="Cada cambio que hagan en el viaje quedará registrado aquí." />
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map(([day, list]) => (
            <section key={day}>
              <h3 className="mb-2 px-1 text-sm font-bold text-ink-500">{dayLabel(day)}</h3>
              <div className="card divide-y divide-ink-900/5">
                {list.map((l, i) => (
                  <motion.div key={l.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i * 0.02, 0.3) }} className="flex items-start gap-3 px-4 py-3">
                    <div className="relative">
                      <Avatar name={l.user_name ?? "?"} color={l.user_color} size="sm" />
                      {ACTION_ICON[l.action] ? (
                        <IconTile icon={ACTION_ICON[l.action].icon} color={ACTION_ICON[l.action].color} tone="solid" size="xs" className="absolute -bottom-1.5 -right-1.5 h-4.5 w-4.5 rounded-full ring-2 ring-white" iconClassName="h-2.5 w-2.5" />
                      ) : null}
                    </div>
                    <p className="min-w-0 flex-1 pt-1 text-sm text-ink-600">
                      <span className="font-bold text-ink-800">{l.user_name ?? "Alguien"}</span>{l.user_id === me.id ? <span className="text-ink-300"> (tú)</span> : null} {l.summary}
                    </p>
                    <span className="shrink-0 pt-1 text-xs text-ink-300">{time(l.created_at)}</span>
                  </motion.div>
                ))}
              </div>
            </section>
          ))}
          {data.activity.length >= 200 ? <p className="text-center text-xs text-ink-300">Se muestran los últimos 200 movimientos.</p> : null}
        </div>
      )}
    </div>
  );
}
