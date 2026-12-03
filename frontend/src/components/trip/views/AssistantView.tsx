"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, CalendarDays, Check, Compass, KeyRound, ListChecks, type LucideIcon, MapPin, MessageCircle, RotateCcw, Search, Sparkles, StickyNote, Ticket, UtensilsCrossed } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { AI_MODEL_LABEL, aiChat, useAiStatus, type AiChatMessage, type AiProposal } from "@/lib/ai";
import { countryName } from "@/lib/countries";
import { addDays, fmtDate, fmtTime, todayISO, tripPhase } from "@/lib/dates";
import { CATEGORIES } from "@/lib/theme";
import { destinationOn, lodgingOn } from "@/lib/trip";
import { cn, firstName } from "@/lib/format";
import type { Activity, Place } from "@/lib/types";
import { Avatar, IconTile } from "@/components/ui/Bits";
import { Button, buttonClass } from "@/components/ui/Button";
import { Markdown } from "@/components/ui/Markdown";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { ActivityForm, PlaceForm } from "../forms";
import { useEditor } from "../useEditor";
import { useTrip } from "../TripContext";

const KIND: Record<AiProposal["kind"], { icon: LucideIcon; label: string }> = {
  place: { icon: MapPin, label: "Lugar" },
  activity: { icon: CalendarDays, label: "Al itinerario" },
  checklist: { icon: ListChecks, label: "Pendiente" },
  note: { icon: StickyNote, label: "Nota" },
};

function storageKey(tripId: number) {
  return `bt_ai_chat_${tripId}`;
}

function loadHistory(tripId: number): AiChatMessage[] {
  try {
    const raw = window.localStorage.getItem(storageKey(tripId));
    return raw ? (JSON.parse(raw) as AiChatMessage[]) : [];
  } catch {
    return [];
  }
}

function Proposal({ p, added, busy, onAdd }: { p: AiProposal; added: boolean; busy: boolean; onAdd: () => void }) {
  const { canEdit } = useTrip();
  const cat = CATEGORIES[p.category] ?? CATEGORIES.other;
  const k = KIND[p.kind];
  const meta = [
    p.kind === "checklist" ? (p.list === "packing" ? "Equipaje" : "Pendiente") : p.kind === "note" ? "Nota" : cat.label,
    p.day ? fmtDate(p.day, { weekday: "short", day: "numeric", month: "short" }) : "",
    p.start_time ? fmtTime(p.start_time) : "",
  ].filter(Boolean);
  return (
    <motion.div layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex items-start gap-3 rounded-2xl bg-white p-3 ring-1 ring-ink-900/5">
      {p.kind === "place" || p.kind === "activity" ? <IconTile icon={cat.icon} color={cat.color} /> : <IconTile icon={k.icon} color="#64748b" />}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold leading-snug text-ink-800">{p.title}</p>
        <p className="text-[11px] font-semibold text-ink-400">{meta.join(" · ")}</p>
        {p.notes && p.kind !== "note" ? <p className="mt-0.5 line-clamp-2 text-xs text-ink-500">{p.notes}</p> : null}
      </div>
      {canEdit ? (
        added ? (
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700">
            <Check className="h-3.5 w-3.5" /> Listo
          </span>
        ) : (
          <button
            onClick={onAdd}
            disabled={busy}
            className="shrink-0 rounded-full bg-ink-900 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-ink-800 disabled:opacity-60"
          >
            {busy ? "…" : p.kind === "place" || p.kind === "activity" ? "Revisar" : "Agregar"}
          </button>
        )
      ) : null}
    </motion.div>
  );
}

export function AssistantView() {
  const { data, me, save, canEdit } = useTrip();
  const toast = useToast();
  const { status, error: statusError } = useAiStatus(data.trip.id);
  const [messages, setMessages] = useState<AiChatMessage[]>(() => loadHistory(data.trip.id));
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const placeEd = useEditor<Place>();
  const actEd = useEditor<Activity>();
  const pendingMark = useRef<{ msg: number; idx: number } | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey(data.trip.id), JSON.stringify(messages.slice(-40)));
    } catch {
      /* sin espacio: no pasa nada */
    }
  }, [messages, data.trip.id]);

  useEffect(() => {
    if (messages.length || loading) endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, loading]);

  const suggestions = useMemo(() => {
    const today = todayISO();
    const phase = tripPhase(data.trip.start_date, data.trip.end_date, today);
    const dest = destinationOn(data, today) ?? data.destinations[0];
    const city = dest ? dest.city || countryName(dest.country_code) : null;
    const hotel = lodgingOn(data, today);
    const list = [
      phase.phase === "upcoming" || phase.phase === "undated" ? "¿Qué me falta organizar del viaje?" : "¿Qué tenemos hoy y qué nos falta?",
      hotel ? `Recomiéndame dónde cenar cerca de ${hotel.name}` : city ? `Recomiéndame dónde comer en ${city}` : "Recomiéndame lugares para comer",
      phase.phase === "ongoing" ? `Arma un plan para mañana (${fmtDate(addDays(today, 1))})` : "Arma un plan para el primer día",
      city ? `Imperdibles en ${city} que aún no tenemos` : "¿Qué lugares imperdibles me faltan?",
      "¿Qué debo empacar según el clima y las actividades?",
      dest ? `Tips de propinas, transporte y dinero en ${countryName(dest.country_code)}` : "Tips para moverse y pagar en el destino",
    ];
    return list;
  }, [data]);

  const send = async (content: string) => {
    const q = content.trim();
    if (!q || loading) return;
    const next: AiChatMessage[] = [...messages.filter((m) => !m.error), { role: "user", content: q }];
    setMessages(next);
    setText("");
    setLoading(true);
    try {
      const r = await aiChat(data.trip.id, next);
      setMessages((m) => [...m, { role: "assistant", content: r.reply, proposals: r.proposals, added: [] }]);
    } catch (e) {
      setMessages((m) => [...m, { role: "assistant", content: (e as Error).message, error: true }]);
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  };

  const mark = (msg: number, idx: number) =>
    setMessages((all) => all.map((m, i) => (i === msg ? { ...m, added: [...(m.added ?? []), idx] } : m)));

  const addProposal = async (msg: number, idx: number, p: AiProposal) => {
    if (p.kind === "place") {
      pendingMark.current = { msg, idx };
      placeEd.openNew({ name: p.title, category: p.category, address: p.address, notes: p.notes, destination_id: p.destination_id });
      return;
    }
    if (p.kind === "activity") {
      pendingMark.current = { msg, idx };
      actEd.openNew({ title: p.title, category: p.category, day: p.day ?? undefined, start_time: p.start_time, address: p.address, notes: p.notes });
      return;
    }
    setAdding(`${msg}-${idx}`);
    try {
      if (p.kind === "checklist") await save("checklist", { list: p.list, text: p.title });
      else await save("notes", { title: p.title, content: p.notes ?? "" });
      mark(msg, idx);
      toast.success(p.kind === "checklist" ? "Pendiente agregado" : "Nota guardada");
    } catch (e) {
      toast.error(e);
    } finally {
      setAdding(null);
    }
  };

  const onFormSaved = async () => {
    if (pendingMark.current) mark(pendingMark.current.msg, pendingMark.current.idx);
    pendingMark.current = null;
  };

  /* ---------------------------- Sin API key ---------------------------- */
  if (status && !status.available) {
    return (
      <div className="mx-auto max-w-xl py-6">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="card overflow-hidden">
          <div className="relative bg-[linear-gradient(135deg,#ff7a55,#c026d3)] p-7 text-white">
            <motion.div className="absolute right-6 top-6" animate={{ rotate: [0, 15, 0], scale: [1, 1.1, 1] }} transition={{ duration: 4, repeat: Infinity }}>
              <Sparkles className="h-12 w-12 text-white/80" />
            </motion.div>
            <p className="text-sm font-semibold text-white/80">Asistente de viaje</p>
            <h1 className="mt-1 max-w-xs text-3xl font-bold leading-tight">Tu viaje, con {AI_MODEL_LABEL}</h1>
          </div>
          <div className="p-6">
            <ul className="flex flex-col gap-3 text-sm text-ink-600">
              {[
                { icon: MessageCircle, color: "#f95d35", text: "Pregúntale lo que sea: conoce tus vuelos, hoteles, itinerario y lugares." },
                { icon: UtensilsCrossed, color: "#f97316", text: "Recomendaciones que guardas con un toque en lugares, itinerario o pendientes." },
                { icon: Ticket, color: "#0d9488", text: "Lee tus boletos y reservaciones (PDF o foto) y crea los vuelos y hoteles." },
                { icon: Search, color: "#2563eb", text: "Horarios, precios y consejos de cada lugar con búsqueda web." },
              ].map((li) => (
                <li key={li.text} className="flex items-center gap-3">
                  <IconTile icon={li.icon} color={li.color} size="sm" />
                  {li.text}
                </li>
              ))}
            </ul>
            <p className="mt-4 rounded-2xl bg-sand-100 p-3 text-xs text-ink-500">
              Usa tu propia API key de Anthropic: se guarda cifrada en tu servidor y los costos se cobran a tu cuenta de Anthropic. Puedes compartirla con tu acompañante.
            </p>
            <Link href="/account/" className={buttonClass("primary", "lg", "mt-5 w-full")}>
              <KeyRound className="h-5 w-5" /> Vincular mi API key
            </Link>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="flex min-h-[calc(100dvh-10rem)] flex-col">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold sm:text-3xl">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-[linear-gradient(135deg,#ff7a55,#c026d3)] text-white shadow-soft">
              <Sparkles className="h-5 w-5" />
            </span>
            Asistente
          </h1>
          <p className="mt-1 text-sm text-ink-400">
            {AI_MODEL_LABEL} conoce todo tu viaje
            {status?.shared_by ? ` · usando la API key de ${firstName(status.shared_by)}` : ""}
          </p>
        </div>
        {messages.length ? (
          <Button variant="ghost" size="sm" onClick={() => setMessages([])}>
            <RotateCcw className="h-4 w-4" /> Nueva conversación
          </Button>
        ) : null}
      </div>

      {statusError ? <p className="mb-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{statusError}</p> : null}

      <div className="flex flex-1 flex-col gap-4 pb-4">
        {!messages.length ? (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-1 flex-col items-center justify-center py-8 text-center">
            <motion.div animate={{ y: [0, -8, 0] }} transition={{ duration: 3, repeat: Infinity }} className="grid h-20 w-20 place-items-center rounded-3xl bg-[linear-gradient(135deg,#ff7a55,#c026d3)] text-white shadow-lift">
              <Compass className="h-10 w-10" strokeWidth={1.8} />
            </motion.div>
            <h2 className="mt-4 text-xl font-bold">¿En qué te ayudo, {firstName(me.name)}?</h2>
            <p className="mt-1 max-w-sm text-sm text-ink-400">Pregunta por restaurantes, planes, qué llevar o cualquier duda del viaje.</p>
            <div className="mt-6 grid w-full max-w-2xl gap-2 sm:grid-cols-2">
              {suggestions.map((s, i) => (
                <motion.button
                  key={s}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.05 * i }}
                  onClick={() => send(s)}
                  disabled={!status}
                  className="rounded-2xl bg-white px-4 py-3 text-left text-sm font-semibold text-ink-700 shadow-soft ring-1 ring-ink-900/5 transition hover:ring-brand-300 disabled:opacity-60"
                >
                  {s}
                </motion.button>
              ))}
            </div>
          </motion.div>
        ) : (
          <AnimatePresence initial={false}>
            {messages.map((m, i) =>
              m.role === "user" ? (
                <motion.div key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex items-end justify-end gap-2">
                  <div className="max-w-[85%] whitespace-pre-line rounded-3xl rounded-br-lg bg-ink-900 px-4 py-3 text-[15px] text-white">{m.content}</div>
                  <Avatar name={me.name} color={me.color} size="xs" />
                </motion.div>
              ) : (
                <motion.div key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex items-start gap-2">
                  <span className="mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[linear-gradient(135deg,#ff7a55,#c026d3)] text-white">
                    <Sparkles className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0 max-w-[92%] flex-1">
                    <div className={cn("rounded-3xl rounded-tl-lg px-4 py-3.5", m.error ? "bg-rose-50 text-rose-700" : "bg-white shadow-soft ring-1 ring-ink-900/5")}>
                      {m.error ? (
                        <div className="flex flex-wrap items-center gap-3 text-sm font-medium">
                          {m.content}
                          {i === messages.length - 1 ? (
                            <button
                              onClick={() => {
                                const lastUser = [...messages].reverse().find((x) => x.role === "user");
                                setMessages((all) => all.slice(0, -2));
                                if (lastUser) send(lastUser.content);
                              }}
                              className="font-bold underline"
                            >
                              Reintentar
                            </button>
                          ) : null}
                        </div>
                      ) : (
                        <Markdown text={m.content} />
                      )}
                    </div>
                    {m.proposals?.length ? (
                      <div className="mt-2 flex flex-col gap-1.5">
                        {canEdit ? <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-ink-300">Guárdalo en tu viaje</p> : null}
                        {m.proposals.map((p, j) => (
                          <Proposal key={j} p={p} added={!!m.added?.includes(j)} busy={adding === `${i}-${j}`} onAdd={() => addProposal(i, j, p)} />
                        ))}
                      </div>
                    ) : null}
                  </div>
                </motion.div>
              )
            )}
            {loading ? (
              <motion.div key="loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-2">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-[linear-gradient(135deg,#ff7a55,#c026d3)] text-white">
                  <Sparkles className="h-3.5 w-3.5" />
                </span>
                <div className="flex items-center gap-1.5 rounded-3xl rounded-tl-lg bg-white px-4 py-3.5 shadow-soft">
                  {[0, 1, 2].map((d) => (
                    <motion.span key={d} className="h-2 w-2 rounded-full bg-brand-400" animate={{ y: [0, -5, 0], opacity: [0.5, 1, 0.5] }} transition={{ duration: 0.9, repeat: Infinity, delay: d * 0.15 }} />
                  ))}
                  <span className="ml-1 text-xs font-medium text-ink-400">Pensando…</span>
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        )}
        <div ref={endRef} className="scroll-mb-44" />
      </div>

      {/* Caja de texto */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
        className="sticky bottom-[4.25rem] z-20 -mx-4 mt-auto bg-gradient-to-t from-sand-100 from-75% to-transparent px-4 pb-3 pt-6 sm:mx-0 sm:px-0 lg:bottom-0 lg:pb-6"
      >
        <div className="flex items-end gap-2 rounded-3xl bg-white p-2 pl-4 shadow-lift ring-1 ring-ink-900/5">
          <textarea
            ref={inputRef}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send(text);
              }
            }}
            rows={1}
            maxLength={6000}
            placeholder="Pregúntale algo sobre tu viaje…"
            className="max-h-40 min-h-[44px] flex-1 resize-none bg-transparent py-2.5 text-[15px] text-ink-900 outline-none placeholder:text-ink-300"
          />
          <Button type="submit" size="icon" className="h-11 w-11 shrink-0 rounded-2xl" disabled={!text.trim() || loading || !status} aria-label="Enviar">
            {loading ? <Spinner className="h-4.5 w-4.5" /> : <ArrowUp className="h-5 w-5" />}
          </Button>
        </div>
        <p className="mt-1.5 hidden text-center text-[11px] text-ink-300 sm:block">Claude puede equivocarse; confirma horarios y precios importantes.</p>
      </form>

      <PlaceForm key={`aip${placeEd.key}`} open={placeEd.open} onClose={placeEd.close} item={placeEd.item} onSaved={onFormSaved} />
      <ActivityForm key={`aia${actEd.key}`} open={actEd.open} onClose={actEd.close} item={actEd.item} onSaved={onFormSaved} />
    </div>
  );
}
