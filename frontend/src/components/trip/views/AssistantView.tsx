"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, ArrowUp, CalendarDays, Check, CheckCheck, ClipboardPaste, Compass, FileText, KeyRound, ListChecks, type LucideIcon, MapPin, MessageCircle, Paperclip, Pencil, Receipt, RotateCcw, Search, Sparkles, StickyNote, Ticket, Trash2, UtensilsCrossed, X, IdCard } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api";
import { AI_MODEL_LABEL, aiChat, useAiStatus, type AiChatMessage, type AiProposal } from "@/lib/ai";
import { serializeRoute, STEP_MODES } from "@/lib/route";
import { geocode, isMapsLink, resolveMapsLink } from "@/lib/maps";
import { takeShared } from "@/lib/share";
import { countryName } from "@/lib/countries";
import { addDays, fmtDate, fmtTime, todayISO, tripPhase } from "@/lib/dates";
import { CATEGORIES, EXPENSE_CATEGORIES } from "@/lib/theme";
import { destinationOn, lodgingOn } from "@/lib/trip";
import { cn, firstName, money, parseCoords } from "@/lib/format";
import { convert, useRates } from "@/lib/rates";
import type { Activity, DocCategory, EntityType, Expense, Place, TravelDoc, TripDocument } from "@/lib/types";
import { DOC_KINDS, docPhones, existingDoc, filledFields, maskNumber } from "@/lib/traveldocs";
import { matchMember } from "../Passengers";
import { TravelDocForm } from "./TravelDocsView";
import { Avatar, IconTile } from "@/components/ui/Bits";
import { Button, buttonClass } from "@/components/ui/Button";
import { Markdown } from "@/components/ui/Markdown";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { ActivityForm, ExpenseForm, PlaceForm } from "../forms";
import { ACCEPT, DocIcon, useUploader } from "../Attachments";
import { AI_READABLE } from "../AiImport";
import { BookingResults, bookingCount } from "../BookingResults";
import { usePassengerSaver } from "../Passengers";
import { useEditor } from "../useEditor";
import { useTrip } from "../TripContext";

const KIND: Record<AiProposal["kind"], { icon: LucideIcon; label: string }> = {
  place: { icon: MapPin, label: "Lugar" },
  activity: { icon: CalendarDays, label: "Al itinerario" },
  checklist: { icon: ListChecks, label: "Pendiente" },
  note: { icon: StickyNote, label: "Nota" },
  attach: { icon: Ticket, label: "Boleto" },
  expense: { icon: Receipt, label: "Gasto" },
  document: { icon: IdCard, label: "Documento" },
  update: { icon: Pencil, label: "Cambio" },
  remove: { icon: Trash2, label: "Quitar" },
};

const MAX_FILES = 8;
const TARGET_LABEL: Record<string, string> = { activities: "actividad", flights: "vuelo", trains: "tren", lodgings: "hospedaje", places: "lugar" };
const DOC_CAT: Record<string, DocCategory> = { activities: "entry", places: "entry", flights: "flight", trains: "transport", passes: "transport", lodgings: "lodging", travel_docs: "id" };

/** Se guarda con un toque (sin abrir formulario) */
const direct = (p: AiProposal) => p.kind === "update" || p.kind === "remove" || p.kind === "checklist" || p.kind === "note" || p.kind === "attach" || p.kind === "expense" || p.kind === "document" || (p.kind === "activity" && !!p.day);

interface Staged {
  id: string;
  file: File;
  preview: string | null;
}

/** "image.png" pegada → "Captura 2026-12-02 18.04.05.png" */
function nameForPasted(file: File, i: number): File {
  if (file.name && !/^image\.(png|jpe?g|gif|webp)$/i.test(file.name)) return file;
  const d = new Date();
  const ext = (file.type.split("/")[1] || "png").replace("jpeg", "jpg");
  const pad = (n: number) => String(n).padStart(2, "0");
  return new File([file], `Captura ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}.${pad(d.getMinutes())}.${pad(d.getSeconds())}${i ? ` (${i + 1})` : ""}.${ext}`, { type: file.type });
}

function storageKey(tripId: number, day?: string) {
  return day ? `bt_ai_chat_${tripId}_${day}` : `bt_ai_chat_${tripId}`;
}

function loadHistory(tripId: number, day?: string): AiChatMessage[] {
  try {
    const raw = window.localStorage.getItem(storageKey(tripId, day));
    return raw ? (JSON.parse(raw) as AiChatMessage[]) : [];
  } catch {
    return [];
  }
}

function Proposal({ p, added, busy, onAdd, onReview }: { p: AiProposal; added: boolean; busy: boolean; onAdd: () => void; onReview?: () => void }) {
  const { data, canEdit } = useTrip();
  const cat = CATEGORIES[p.category] ?? CATEGORIES.other;
  const k = KIND[p.kind];
  const target =
    p.kind === "attach" && p.target_type
      ? p.target_type === "activities"
        ? data.activities.find((a) => a.id === p.target_id)?.title
        : p.target_type === "lodgings"
          ? data.lodgings.find((l) => l.id === p.target_id)?.name
          : p.target_type === "places"
            ? data.places.find((x) => x.id === p.target_id)?.name
            : p.target_type === "flights"
              ? (() => {
                  const f = data.flights.find((x) => x.id === p.target_id);
                  return f ? `${f.from_code} → ${f.to_code}` : undefined;
                })()
              : (() => {
                  const t = (data.trains ?? []).find((x) => x.id === p.target_id);
                  return t ? `${t.from_station} → ${t.to_station}` : undefined;
                })()
      : undefined;
  // Gasto: monto y su equivalente en la moneda del viaje
  const base = data.trip.currency;
  const isExpense = p.kind === "expense" && p.amount != null && !!p.currency;
  const rates = useRates(base, isExpense && p.currency !== base);
  const inBase = isExpense && p.currency !== base ? convert(p.amount!, p.currency!, base, rates) : null;
  const ecat = EXPENSE_CATEGORIES[p.expense_category ?? "other"] ?? EXPENSE_CATEGORIES.other;
  const dupExpense = isExpense && data.expenses.some((e) => e.currency === p.currency && Math.abs(e.amount - p.amount!) < 0.01);
  // Documento: tipo, titular, número oculto y vencimiento
  const dk = p.kind === "document" ? (DOC_KINDS[p.doc_kind ?? "other"] ?? DOC_KINDS.other) : null;
  const holder = p.kind === "document" && p.passenger ? matchMember(data.members, p.passenger) : undefined;
  if (p.kind === "update" || p.kind === "remove") return <ChangeCard p={p} added={added} busy={busy} onAdd={onAdd} onReview={onReview} canEdit={canEdit} />;
  if (dk) {
    return (
      <ProposalShell p={p} added={added} busy={busy} onAdd={onAdd} onReview={onReview} canEdit={canEdit} icon={<IconTile icon={dk.icon} color={dk.color} />}>
        <p className="text-[11px] font-semibold text-ink-400">
          {[dk.label, holder ? firstName(holder.name) : p.passenger || "Todos", p.doc_number ? maskNumber(p.doc_number) : "", p.address, docPhones({ phone: null, notes: p.notes })[0] ? `☎ ${docPhones({ phone: null, notes: p.notes })[0]}` : "", p.day ? `vence ${fmtDate(p.day, { day: "numeric", month: "short", year: "numeric" })}` : ""].filter(Boolean).join(" · ")}
        </p>
      </ProposalShell>
    );
  }
  const meta = [
    p.kind === "expense" ? ecat.label : p.kind === "checklist" ? (p.list === "packing" ? "Equipaje" : "Pendiente") : p.kind === "note" ? "Nota" : p.kind === "attach" ? `A ${TARGET_LABEL[p.target_type ?? ""] ?? "registro"}${target ? `: ${target}` : ""}` : cat.label,
    p.day ? fmtDate(p.day, { weekday: "short", day: "numeric", month: "short" }) : p.kind === "activity" ? "Sin día" : "",
    p.start_time ? fmtTime(p.start_time) + (p.end_time ? `–${fmtTime(p.end_time)}` : "") : "",
    p.passenger ? [p.passenger, p.car ? `coche ${p.car}` : "", p.seat ? `asiento ${p.seat}` : ""].filter(Boolean).join(" · ") : "",
  ].filter(Boolean);
  const files = p.document_ids?.length ?? 0;
  const steps = p.route ?? [];
  const existingAct = p.kind === "attach" && p.target_type === "activities" ? data.activities.find((a) => a.id === p.target_id) : undefined;
  const newTime = existingAct && p.start_time && p.start_time !== existingAct.start_time?.slice(0, 5) ? p.start_time : null;
  return (
    <motion.div layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex items-start gap-3 rounded-2xl bg-white p-3 ring-1 ring-ink-900/5">
      {p.kind === "place" || p.kind === "activity" ? (
        <IconTile icon={cat.icon} color={cat.color} />
      ) : p.kind === "expense" ? (
        <IconTile icon={ecat.icon} color={ecat.color} />
      ) : (
        <IconTile icon={k.icon} color={p.kind === "attach" ? "#0ea5e9" : "#64748b"} />
      )}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold leading-snug text-ink-800">{p.title}</p>
        {isExpense ? (
          <p className="font-display text-lg font-bold leading-tight text-ink-900">
            {money(p.amount!, p.currency!)}
            {inBase != null ? <span className="ml-1.5 text-xs font-semibold text-ink-400">≈ {money(inBase, base)} {base}</span> : null}
          </p>
        ) : null}
        {dupExpense && !added ? <p className="text-[11px] font-bold text-amber-700">Ya tienes un gasto con ese monto: revisa que no se duplique.</p> : null}
        <p className="text-[11px] font-semibold text-ink-400">{meta.join(" · ")}</p>
        {p.notes && p.kind !== "note" ? <p className="mt-0.5 line-clamp-2 text-xs text-ink-500">{p.notes}</p> : null}
        {newTime ? (
          <p className="mt-1 text-[11px] font-bold text-amber-700">
            Cambia la hora: {existingAct?.start_time ? fmtTime(existingAct.start_time) : "sin hora"} → {fmtTime(newTime)}
          </p>
        ) : null}
        {files || steps.length ? (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {files ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-700">
                <Paperclip className="h-3 w-3" /> {files === 1 ? "1 archivo" : `${files} archivos`}
              </span>
            ) : null}
            {steps.length ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-700" title={steps.map((s) => STEP_MODES[s.mode].label).join(" → ")}>
                Cómo llegar:
                {steps.slice(0, 5).map((s, n) => {
                  const Icon = STEP_MODES[s.mode].icon;
                  return <Icon key={n} className="h-3 w-3" />;
                })}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
      {canEdit ? (
        added ? (
          <span className="ml-auto flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700">
            <Check className="h-3.5 w-3.5" /> Listo
          </span>
        ) : (
          <span className="ml-auto flex shrink-0 items-center gap-1">
            {onReview && direct(p) ? (
              <button onClick={onReview} disabled={busy} className="grid h-8 w-8 place-items-center rounded-full text-ink-400 transition hover:bg-sand-100 hover:text-ink-800" aria-label="Revisar antes de guardar" title="Revisar antes de guardar">
                <Pencil className="h-3.5 w-3.5" />
              </button>
            ) : null}
            <button
              onClick={onAdd}
              disabled={busy}
              className="rounded-full bg-ink-900 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-ink-800 disabled:opacity-60"
            >
              {busy ? "…" : direct(p) ? "Guardar" : "Revisar"}
            </button>
          </span>
        )
      ) : null}
    </motion.div>
  );
}

/** Lo que cambiaría en una actividad que ya existe */
export function activityPatch(act: Activity, p: AiProposal): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  if (p.title && p.title.trim() !== act.title) patch.title = p.title.trim();
  if (p.day && p.day !== act.day) patch.day = p.day;
  if (p.start_time && p.start_time !== act.start_time?.slice(0, 5)) patch.start_time = p.start_time;
  if (p.end_time && p.end_time !== act.end_time?.slice(0, 5)) patch.end_time = p.end_time;
  if (p.notes && p.notes !== act.notes) patch.notes = p.notes;
  if (p.route?.length) patch.route = serializeRoute({ from: "", steps: p.route });
  return patch;
}

/** Propuesta de Claude para cambiar o quitar una actividad del itinerario */
function ChangeCard({ p, added, busy, onAdd, onReview, canEdit }: { p: AiProposal; added: boolean; busy: boolean; onAdd: () => void; onReview?: () => void; canEdit: boolean }) {
  const { data } = useTrip();
  const act = data.activities.find((a) => a.id === p.target_id);
  const removing = p.kind === "remove";
  const shortDay = (d: string) => fmtDate(d, { weekday: "short", day: "numeric", month: "short" });
  const time = (s?: string | null, e?: string | null) => (s ? fmtTime(s) + (e ? `–${fmtTime(e)}` : "") : "sin hora");
  const changes: { label: string; from: string; to: string }[] = [];
  if (act && !removing) {
    if (p.title && p.title.trim() !== act.title) changes.push({ label: "Nombre", from: act.title, to: p.title });
    if (p.day && p.day !== act.day) changes.push({ label: "Día", from: act.day ? shortDay(act.day) : "sin día", to: shortDay(p.day) });
    const newStart = p.start_time && p.start_time !== act.start_time?.slice(0, 5);
    const newEnd = p.end_time && p.end_time !== act.end_time?.slice(0, 5);
    if (newStart || newEnd) changes.push({ label: "Hora", from: time(act.start_time, act.end_time), to: time(p.start_time ?? act.start_time, p.end_time ?? act.end_time) });
  }
  const steps = !removing ? (p.route ?? []) : [];
  const nothing = !removing && act && !changes.length && !steps.length && !(p.notes && p.notes !== act.notes);
  return (
    <motion.div layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={cn("flex flex-wrap items-start gap-3 rounded-2xl p-3 ring-1", removing ? "bg-rose-50/60 ring-rose-100" : "bg-white ring-ink-900/5")}>
      <IconTile icon={removing ? Trash2 : Pencil} color={removing ? "#e11d48" : "#7c3aed"} />
      <div className="min-w-[10.5rem] flex-1">
        <p className="text-[11px] font-bold uppercase tracking-wider text-ink-400">{removing ? "Quitar del itinerario" : "Cambiar actividad"}</p>
        <p className={cn("text-sm font-bold leading-snug", removing ? "text-rose-800" : "text-ink-800")}>{act?.title ?? p.title}</p>
        {act && !removing && act.day ? <p className="text-[11px] font-semibold text-ink-400">{[shortDay(act.day), time(act.start_time, act.end_time)].join(" · ")}</p> : null}
        {changes.length ? (
          <ul className="mt-1.5 flex flex-col gap-1">
            {changes.map((c) => (
              <li key={c.label} className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="w-12 shrink-0 font-bold text-ink-400">{c.label}</span>
                <span className="text-ink-400 line-through decoration-ink-300">{c.from}</span>
                <ArrowRight className="h-3 w-3 text-violet-500" />
                <span className="font-bold text-violet-700">{c.to}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {steps.length ? (
          <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-700">
            Cómo llegar:
            {steps.slice(0, 5).map((s, n) => {
              const Icon = STEP_MODES[s.mode].icon;
              return <Icon key={n} className="h-3 w-3" />;
            })}
          </span>
        ) : null}
        {p.notes ? <p className="mt-1 line-clamp-2 text-xs text-ink-500">{p.notes}</p> : null}
        {!act ? <p className="mt-1 text-[11px] font-bold text-ink-400">Esa actividad ya no está en el itinerario.</p> : nothing ? <p className="mt-1 text-[11px] font-bold text-ink-400">Ya está así.</p> : null}
      </div>
      {canEdit && act ? (
        added ? (
          <span className="ml-auto flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700">
            <Check className="h-3.5 w-3.5" /> {removing ? "Quitada" : "Aplicado"}
          </span>
        ) : (
          <span className="ml-auto flex shrink-0 items-center gap-1">
            {onReview && !removing ? (
              <button onClick={onReview} disabled={busy} className="grid h-8 w-8 place-items-center rounded-full text-ink-400 transition hover:bg-sand-100 hover:text-ink-800" aria-label="Revisar antes de aplicar" title="Revisar antes de aplicar">
                <Pencil className="h-3.5 w-3.5" />
              </button>
            ) : null}
            <button
              onClick={onAdd}
              disabled={busy}
              className={cn("rounded-full px-3 py-1.5 text-[11px] font-bold text-white transition disabled:opacity-60", removing ? "bg-rose-600 hover:bg-rose-700" : "bg-violet-600 hover:bg-violet-700")}
            >
              {busy ? "…" : removing ? "Quitar" : "Aplicar"}
            </button>
          </span>
        )
      ) : null}
    </motion.div>
  );
}

/** Marco de una propuesta (ícono, título, contenido y botones Guardar / Revisar) */
function ProposalShell({
  p,
  added,
  busy,
  onAdd,
  onReview,
  canEdit,
  icon,
  children,
}: {
  p: AiProposal;
  added: boolean;
  busy: boolean;
  onAdd: () => void;
  onReview?: () => void;
  canEdit: boolean;
  icon: React.ReactNode;
  children?: React.ReactNode;
}) {
  const files = p.document_ids?.length ?? 0;
  return (
    <motion.div layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap items-start gap-3 rounded-2xl bg-white p-3 ring-1 ring-ink-900/5">
      {icon}
      {/* En pantallas angostas (portada del Fold) los botones bajan para no apretar el título */}
      <div className="min-w-[10.5rem] flex-1">
        <p className="text-sm font-bold leading-snug text-ink-800">{p.title}</p>
        {children}
        {p.notes ? <p className="mt-0.5 line-clamp-2 text-xs text-ink-500">{p.notes}</p> : null}
        {files ? (
          <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-700">
            <Paperclip className="h-3 w-3" /> {files === 1 ? "1 archivo" : `${files} archivos`}
          </span>
        ) : null}
      </div>
      {canEdit ? (
        added ? (
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700">
            <Check className="h-3.5 w-3.5" /> Listo
          </span>
        ) : (
          <span className="flex shrink-0 items-center gap-1">
            {onReview ? (
              <button onClick={onReview} disabled={busy} className="grid h-8 w-8 place-items-center rounded-full text-ink-400 transition hover:bg-sand-100 hover:text-ink-800" aria-label="Revisar antes de guardar" title="Revisar antes de guardar">
                <Pencil className="h-3.5 w-3.5" />
              </button>
            ) : null}
            <button onClick={onAdd} disabled={busy} className="rounded-full bg-ink-900 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-ink-800 disabled:opacity-60">
              {busy ? "…" : "Guardar"}
            </button>
          </span>
        )
      ) : null}
    </motion.div>
  );
}

/**
 * Asistente con Claude. Con `day` es el chat del día (se abre flotando desde el itinerario):
 * su propia conversación, sugerencias de ese día y Claude puede cambiar o quitar sus actividades.
 */
export function AssistantView({ day, embedded, onClose }: { day?: string; embedded?: boolean; onClose?: () => void } = {}) {
  const { data, me, save, canEdit, refresh, param } = useTrip();
  const toast = useToast();
  const { status, error: statusError } = useAiStatus(data.trip.id);
  const [messages, setMessages] = useState<AiChatMessage[]>(() => loadHistory(data.trip.id, day));
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const placeEd = useEditor<Place>();
  const actEd = useEditor<Activity>();
  const expEd = useEditor<Expense>();
  const docEd = useEditor<TravelDoc>();
  const pendingMark = useRef<{ msg: number; idx: number; p: AiProposal } | null>(null);
  const [reviewDocs, setReviewDocs] = useState<number[]>([]);
  const { upload, progress } = useUploader();
  const savePassengers = usePassengerSaver();
  const fileInput = useRef<HTMLInputElement>(null);
  const [staged, setStaged] = useState<Staged[]>([]);
  const [dragging, setDragging] = useState(false);
  const [phase, setPhase] = useState<string | null>(null);

  const addFiles = useCallback(
    (files: File[]) => {
      if (!files.length) return;
      setStaged((prev) => {
        const room = MAX_FILES - prev.length;
        if (files.length > room) toast.info(`Puedes adjuntar hasta ${MAX_FILES} archivos por mensaje`);
        return [
          ...prev,
          ...files.slice(0, Math.max(0, room)).map((f, i) => {
            const file = nameForPasted(f, prev.length + i);
            return { id: `${Date.now()}-${prev.length + i}-${file.name}`, file, preview: file.type.startsWith("image/") ? URL.createObjectURL(file) : null };
          }),
        ];
      });
      inputRef.current?.focus();
    },
    [toast]
  );
  const unstage = (id: string) =>
    setStaged((prev) => {
      const x = prev.find((s) => s.id === id);
      if (x?.preview) URL.revokeObjectURL(x.preview);
      return prev.filter((s) => s.id !== id);
    });

  // Llegó desde Compartir → BuchinTravel: deja listos los archivos y el texto
  const sharedParam = embedded ? null : param("shared");
  useEffect(() => {
    if (!sharedParam || !canEdit) return;
    let alive = true;
    takeShared().then(({ files, text: t }) => {
      if (!alive) return;
      if (files.length) addFiles(files);
      if (t) setText((prev) => prev || t);
      if (files.length || t) toast.info("Listo: dime qué hago con lo que compartiste");
    });
    return () => {
      alive = false;
    };
  }, [sharedParam, canEdit, addFiles, toast]);

  /** Botón "Pegar": capturas del portapapeles */
  const pasteFromClipboard = async () => {
    try {
      const items = await navigator.clipboard.read();
      const files: File[] = [];
      for (const item of items) {
        const type = item.types.find((t) => t.startsWith("image/") || t === "application/pdf");
        if (type) files.push(new File([await item.getType(type)], "image." + (type.split("/")[1] || "png"), { type }));
      }
      if (files.length) addFiles(files);
      else toast.info("No hay ninguna captura en el portapapeles.");
    } catch {
      toast.info("Tu navegador no dejó leer el portapapeles. Usa Ctrl+V (⌘V en Mac) en la caja de texto.");
    }
  };

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey(data.trip.id, day), JSON.stringify(messages.slice(-40)));
    } catch {
      /* sin espacio: no pasa nada */
    }
  }, [messages, data.trip.id, day]);

  useEffect(() => {
    if (messages.length || loading) endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, loading]);

  const suggestions = useMemo(() => {
    if (day) {
      // Chat del día: lo más útil para ese día concreto
      const hotel = lodgingOn(data, day);
      const acts = data.activities.filter((a) => a.day === day);
      const list = [
        acts.length > 1 ? "Reorganiza mi día para movernos menos" : "Arma un plan para este día",
        acts.length ? "¿Cómo llego a cada actividad?" : hotel ? `¿Qué hay cerca de ${hotel.name}?` : "¿Qué puedo hacer este día?",
        "¿Dónde dejo la maleta este día?",
        "Baños públicos cerca de mis actividades",
        acts.length ? "Recórrelo todo una hora más tarde" : "Recomiéndame dónde comer",
        "¿Dónde comemos cerca?",
      ];
      return canEdit ? list : list.filter((s) => !s.startsWith("Reorganiza") && !s.startsWith("Recórrelo"));
    }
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
    // Número par para que la cuadrícula quede pareja
    if (canEdit) list.splice(4, 1, "¿Cómo llego a mis actividades de mañana desde el hotel?");
    return list;
  }, [data, canEdit, day]);

  const send = async (content: string, files: File[] = []) => {
    const q = content.trim();
    if ((!q && !files.length) || loading) return;
    setText("");
    setLoading(true);
    // 1) Sube los adjuntos (quedan en Boletos aunque Claude no los use)
    let docs: TripDocument[] = [];
    if (files.length) {
      setPhase(files.length > 1 ? `Subiendo ${files.length} archivos…` : "Subiendo tu archivo…");
      setStaged((prev) => {
        prev.forEach((x) => x.preview && URL.revokeObjectURL(x.preview));
        return [];
      });
      docs = await upload(files, { category: "other" });
      if (!docs.length) {
        setLoading(false);
        setPhase(null);
        return;
      }
    }
    const readable = docs.filter((d) => AI_READABLE.includes(d.mime));
    if (readable.length < docs.length) toast.info(`${docs.length - readable.length} archivo(s) se guardaron en Boletos sin leer (Claude lee PDF, JPG, PNG o WEBP)`);
    const msg: AiChatMessage = { role: "user", content: q, attachments: docs.map((d) => ({ id: d.id, name: d.label, mime: d.mime })) };
    if (!msg.attachments?.length) delete msg.attachments;
    const next: AiChatMessage[] = [...messages.filter((m) => !m.error), msg];
    setMessages(next);
    setPhase(readable.length ? (readable.length > 1 ? `Claude está leyendo tus ${readable.length} archivos…` : "Claude está leyendo tu archivo…") : null);
    try {
      const r = await aiChat(data.trip.id, next, readable.map((d) => d.id), { focusDay: day });
      const bookings = r.flights?.length || r.trains?.length || r.lodgings?.length || r.expenses?.length ? { flights: r.flights ?? [], trains: r.trains ?? [], lodgings: r.lodgings ?? [], expenses: r.expenses ?? [], document_ids: r.document_ids } : undefined;
      setMessages((m) => [...m, { role: "assistant", content: r.reply, proposals: r.proposals, bookings, added: [] }]);
    } catch (e) {
      setMessages((m) => [...m, { role: "assistant", content: (e as Error).message, error: true }]);
    } finally {
      setLoading(false);
      setPhase(null);
      inputRef.current?.focus();
    }
  };

  /** Reintenta el último mensaje (con los mismos archivos ya subidos) */
  const retry = async (last: AiChatMessage) => {
    const base = messages.filter((m) => !m.error);
    const next = base[base.length - 1] === last ? base : [...base, last];
    setMessages(next);
    setLoading(true);
    try {
      const ids = (last.attachments ?? []).filter((a) => AI_READABLE.includes(a.mime)).map((a) => a.id);
      const r = await aiChat(data.trip.id, next, ids, { focusDay: day });
      const bookings = r.flights?.length || r.trains?.length || r.lodgings?.length || r.expenses?.length ? { flights: r.flights ?? [], trains: r.trains ?? [], lodgings: r.lodgings ?? [], expenses: r.expenses ?? [], document_ids: r.document_ids } : undefined;
      setMessages((m) => [...m, { role: "assistant", content: r.reply, proposals: r.proposals, bookings, added: [] }]);
    } catch (e) {
      setMessages((m) => [...m, { role: "assistant", content: (e as Error).message, error: true }]);
    } finally {
      setLoading(false);
    }
  };

  const mark = (msg: number, idx: number) =>
    setMessages((all) => all.map((m, i) => (i === msg ? { ...m, added: [...new Set([...(m.added ?? []), idx])] } : m)));

  /** Vincula los archivos de la propuesta al registro (y ajusta su categoría) */
  const linkDocs = async (ids: number[] | undefined, type: EntityType, id: number, rawLabel?: string) => {
    // "Entrada · Entrada teamLab…" → "Entrada teamLab…"
    const label = (rawLabel && /^Entrada · (entrada|boleto|ticket|e-ticket)/i.test(rawLabel) ? rawLabel.slice("Entrada · ".length) : rawLabel)?.slice(0, 150);
    for (const [n, docId] of (ids ?? []).entries()) {
      const doc = data.documents.find((d) => d.id === docId);
      if (doc?.entity_type) continue; // ya estaba vinculado a otra cosa
      try {
        await api(`files.php?id=${docId}`, {
          method: "PUT",
          body: { entity_type: type, entity_id: id, category: DOC_CAT[type] ?? "other", ...(label ? { label: (ids?.length ?? 0) > 1 ? `${label} (${n + 1})` : label } : {}) },
        });
      } catch {
        /* el registro ya existe; el vínculo es opcional */
      }
    }
  };

  /** Guarda una propuesta sin formulario. Devuelve true si se guardó. */
  const saveDirect = async (p: AiProposal): Promise<boolean> => {
    if (p.kind === "checklist") await save("checklist", { list: p.list, text: p.title, day: p.list === "todo" ? p.day : null });
    else if (p.kind === "document") {
      const who = p.passenger ? matchMember(data.members, p.passenger) : undefined;
      const k = p.doc_kind ?? "other";
      const values = {
        kind: k,
        member_id: who?.id ?? null,
        title: k === "passport" || k === "id_card" || k === "license" ? null : p.title,
        number: p.doc_number,
        issuer: p.address,
        expires_on: p.day,
        phone: docPhones({ phone: null, notes: p.notes })[0] ?? null,
        notes: p.notes,
      };
      // Si ya existe (p. ej. el pasaporte de Sofía sin número), se completa en lugar de duplicarlo
      const prev = existingDoc(data.travel_docs ?? [], k, who?.id ?? null, p.doc_number);
      const row = prev ? await save<TravelDoc>("travel_docs", filledFields(values), prev.id) : await save<TravelDoc>("travel_docs", values);
      await linkDocs(p.document_ids, "travel_docs", row.id, `${p.title}${who ? ` · ${firstName(who.name)}` : ""}`);
    } else if (p.kind === "expense") {
      await save("expenses", {
        title: p.title,
        amount: p.amount,
        currency: p.currency,
        category: p.expense_category ?? "other",
        spent_on: p.day ?? todayISO(),
        paid_by: me.id,
        shared: data.members.length > 1,
        // Entre quienes están hoy en el viaje (si alguien se une después, no le toca este gasto)
        split: data.members.length > 1 ? JSON.stringify({ mode: "equal", members: data.members.map((m) => m.id) }) : null,
        notes: p.notes,
      });
    }
    else if (p.kind === "update" || p.kind === "remove") {
      const act = data.activities.find((a) => a.id === p.target_id);
      if (!act) return false;
      if (p.kind === "remove") await api(`resource.php?type=activities&id=${act.id}`, { method: "DELETE" });
      else {
        const patch = activityPatch(act, p);
        if (Object.keys(patch).length) await api(`resource.php?type=activities&id=${act.id}`, { method: "PUT", body: patch });
      }
    } else if (p.kind === "note") await save("notes", { title: p.title, content: p.notes ?? "" });
    else if (p.kind === "activity") {
      // Ubica la dirección para que la actividad aparezca en el mapa
      const d = p.day ? destinationOn(data, p.day) : undefined;
      const city = d?.city ?? data.destinations.find((x) => x.id === p.destination_id)?.city ?? "";
      const at = p.address || city ? await geocode([p.address, city ? `${p.title}, ${city}` : null, p.address && city ? `${p.address}, ${city}` : null], d?.country_code) : null;
      const row = await save<Activity>("activities", {
        ...(at ?? {}),
        title: p.title,
        category: p.category,
        day: p.day,
        start_time: p.start_time,
        end_time: p.end_time ?? null,
        address: p.address,
        notes: p.notes,
        route: p.route?.length ? serializeRoute({ from: "", steps: p.route }) : null,
      });
      await linkDocs(p.document_ids, "activities", row.id, `Entrada · ${p.title}`);
    } else if (p.kind === "attach" && p.target_type && p.target_id) {
      const docs = p.document_ids ?? [];
      if ((p.target_type === "flights" || p.target_type === "trains") && p.passenger) {
        // El primer archivo es el boleto de esa persona; el resto va al vuelo/tren
        const own = await savePassengers(p.target_type === "flights" ? "flight" : "train", p.target_id, [
          { name: p.passenger, seat: p.seat ?? "", car: p.car ?? "", seat_class: "", ticket_number: "", document_id: docs[0] ?? null },
        ]);
        await linkDocs(docs.filter((d) => !own.includes(d)), p.target_type, p.target_id);
      } else {
        await linkDocs(docs, p.target_type, p.target_id, p.target_type === "activities" ? `Entrada · ${p.title}` : undefined);
        // Actividad que ya existe: corrige la hora con la del boleto y guarda cómo llegar
        const act = p.target_type === "activities" ? data.activities.find((a) => a.id === p.target_id) : undefined;
        if (act) {
          const patch: Record<string, unknown> = {};
          if (p.start_time && p.start_time !== act.start_time?.slice(0, 5)) patch.start_time = p.start_time;
          if (p.end_time && p.end_time !== act.end_time?.slice(0, 5)) patch.end_time = p.end_time;
          if (p.route?.length) patch.route = serializeRoute({ from: "", steps: p.route });
          if (Object.keys(patch).length) await api(`resource.php?type=activities&id=${act.id}`, { method: "PUT", body: patch });
        }
      }
    } else return false;
    return true;
  };

  const addProposal = async (msg: number, idx: number, p: AiProposal, review = false) => {
    if (p.kind === "place") {
      pendingMark.current = { msg, idx, p };
      // Si el usuario mandó la ubicación (enlace de Google Maps o coordenadas), el lugar queda ubicado en el mapa
      const asked = messages[msg - 1]?.role === "user" ? messages[msg - 1].content : "";
      const link = [p.address, p.notes, asked].map((t) => t?.match(/https?:\/\/\S+/)?.[0]).find((u) => u && isMapsLink(u));
      const coords = !link ? parseCoords(asked) : null;
      let at: { lat?: number; lng?: number; address?: string | null; url?: string } = {};
      if (link) {
        setAdding(`${msg}-${idx}`);
        const r = await resolveMapsLink(link).catch(() => null);
        setAdding(null);
        if (r?.lat != null && r.lng != null) at = { lat: r.lat, lng: r.lng, address: r.address ?? p.address, url: link };
      } else if (coords) at = { lat: coords.lat, lng: coords.lng };
      placeEd.openNew({ name: p.title, category: p.category, address: p.address, notes: p.notes, destination_id: p.destination_id, ...at });
      return;
    }
    if (p.kind === "document" && review) {
      pendingMark.current = { msg, idx, p };
      const who = p.passenger ? matchMember(data.members, p.passenger) : undefined;
      setReviewDocs(p.document_ids ?? []);
      docEd.openNew({ kind: p.doc_kind ?? "other", member_id: who?.id ?? null, title: p.title, number: p.doc_number ?? null, issuer: p.address, expires_on: p.day, phone: docPhones({ phone: null, notes: p.notes })[0] ?? null, notes: p.notes });
      return;
    }
    if (p.kind === "update" && review) {
      const act = data.activities.find((a) => a.id === p.target_id);
      if (act) {
        pendingMark.current = { msg, idx, p };
        setReviewDocs([]);
        actEd.openEdit({ ...act, ...(activityPatch(act, p) as Partial<Activity>), route: act.route });
        return;
      }
    }
    if (p.kind === "expense" && review) {
      pendingMark.current = { msg, idx, p };
      expEd.openNew({ title: p.title, amount: p.amount ?? undefined, currency: p.currency ?? undefined, category: p.expense_category ?? "other", spent_on: p.day ?? todayISO(), notes: p.notes });
      return;
    }
    if (p.kind === "activity" && (review || !p.day)) {
      pendingMark.current = { msg, idx, p };
      setReviewDocs(p.document_ids ?? []);
      actEd.openNew({ title: p.title, category: p.category, day: p.day ?? undefined, start_time: p.start_time, end_time: p.end_time ?? null, address: p.address, notes: p.notes });
      return;
    }
    setAdding(`${msg}-${idx}`);
    try {
      if (await saveDirect(p)) {
        mark(msg, idx);
        await refresh();
        toast.success(
          p.kind === "update" ? "Cambio aplicado" : p.kind === "remove" ? "Quitada del itinerario" : p.kind === "checklist" ? "Pendiente agregado" : p.kind === "note" ? "Nota guardada" : p.kind === "activity" ? `Agregado al itinerario · ${fmtDate(p.day!, { weekday: "short", day: "numeric", month: "short" })}` : "Archivo guardado"
        );
      }
    } catch (e) {
      toast.error(e);
    } finally {
      setAdding(null);
    }
  };

  /** "Guardar todo": las propuestas que no necesitan formulario */
  const saveAll = async (msg: number) => {
    const m = messages[msg];
    const todo = (m.proposals ?? []).map((p, j) => [p, j] as const).filter(([p, j]) => direct(p) && !m.added?.includes(j));
    setAdding(`${msg}-all`);
    let ok = 0;
    for (const [p, j] of todo) {
      try {
        if (await saveDirect(p)) {
          mark(msg, j);
          ok++;
        }
      } catch (e) {
        toast.error(e);
      }
    }
    await refresh();
    setAdding(null);
    if (ok) toast.success(ok === 1 ? "1 cosa guardada en tu viaje" : `${ok} cosas guardadas en tu viaje`);
  };

  const onFormSaved = async (row: unknown) => {
    const pm = pendingMark.current;
    pendingMark.current = null;
    if (!pm) return;
    mark(pm.msg, pm.idx);
    if (pm.p.kind === "expense" || pm.p.kind === "document") return; // gastos: sin archivos; documentos: el formulario vincula los suyos
    const id = (row as { id?: number })?.id;
    if (!id) return;
    const type: EntityType = pm.p.kind === "place" ? "places" : "activities";
    // En actividades el formulario ya vinculó las entradas (y el usuario pudo quitar alguna)
    if (type === "places") await linkDocs(pm.p.document_ids, type, id, `Entrada · ${pm.p.title}`);
    if (type === "activities" && pm.p.route?.length) {
      try {
        await api(`resource.php?type=activities&id=${id}`, { method: "PUT", body: { route: serializeRoute({ from: "", steps: pm.p.route }) } });
      } catch {
        /* la ruta es opcional */
      }
    }
    await refresh();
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
    <div className={embedded ? "flex h-full min-h-0 flex-col" : "flex min-h-[calc(100dvh-10rem)] flex-col"}>
      {embedded ? (
        <div className="flex shrink-0 items-center gap-3 border-b border-ink-900/5 px-4 pb-3 pt-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[linear-gradient(135deg,#ff7a55,#c026d3)] text-white shadow-soft">
            <Sparkles className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-lg font-bold leading-tight text-ink-900">{day ? `Tu ${fmtDate(day, { weekday: "long", day: "numeric", month: "short" })}` : "Asistente"}</p>
            <p className="truncate text-xs text-ink-400">{canEdit ? "Pregunta o pide cambios: Claude ajusta tu día" : "Pregunta lo que quieras de este día"}</p>
          </div>
          {messages.length ? (
            <button onClick={() => setMessages([])} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-ink-400 transition hover:bg-sand-100 hover:text-ink-800" aria-label="Nueva conversación" title="Nueva conversación">
              <RotateCcw className="h-4 w-4" />
            </button>
          ) : null}
          {onClose ? (
            <button onClick={onClose} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-sand-100 text-ink-500 transition hover:bg-sand-200 hover:text-ink-900" aria-label="Cerrar">
              <X className="h-4.5 w-4.5" />
            </button>
          ) : null}
        </div>
      ) : (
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
      )}

      {statusError ? <p className="mb-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{statusError}</p> : null}

      <div className={embedded ? "flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-3 pb-4 pt-4" : "flex flex-1 flex-col gap-4 pb-4"}>
        {!messages.length ? (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className={cn("flex flex-1 flex-col items-center justify-center text-center", embedded ? "py-2" : "py-8")}>
            <motion.div animate={{ y: [0, -8, 0] }} transition={{ duration: 3, repeat: Infinity }} className={cn("grid place-items-center rounded-3xl bg-[linear-gradient(135deg,#ff7a55,#c026d3)] text-white shadow-lift", embedded ? "h-14 w-14" : "h-20 w-20")}>
              <Compass className={embedded ? "h-7 w-7" : "h-10 w-10"} strokeWidth={1.8} />
            </motion.div>
            <h2 className={cn("font-bold", embedded ? "mt-3 text-lg" : "mt-4 text-xl")}>{day ? `¿Cómo te ayudo con este día, ${firstName(me.name)}?` : `¿En qué te ayudo, ${firstName(me.name)}?`}</h2>
            <p className="mt-1 max-w-sm text-sm text-ink-400">
              {day
                ? "Pídele que mueva horarios, reorganice el día, te diga cómo llegar o dónde dejar la maleta. Tú apruebas cada cambio."
                : "Pregunta por restaurantes, planes o cómo llegar. También puedes adjuntar tus entradas y boletos y decirle en qué día van."}
            </p>
            <div className={cn("grid w-full max-w-2xl gap-2", embedded ? "mt-4" : "mt-6 sm:grid-cols-2")}>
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
                  <div className="flex max-w-[85%] flex-col items-end gap-1.5">
                    {m.attachments?.length ? (
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {m.attachments.map((a) => (
                          <span key={a.id} className="inline-flex max-w-[14rem] items-center gap-1.5 rounded-2xl bg-white px-3 py-2 text-xs font-semibold text-ink-700 shadow-soft ring-1 ring-ink-900/5">
                            <DocIcon mime={a.mime} className="h-4 w-4 shrink-0 text-sky-600" />
                            <span className="truncate">{a.name}</span>
                          </span>
                        ))}
                      </div>
                    ) : null}
                    {m.content ? <div className="whitespace-pre-line rounded-3xl rounded-br-lg bg-ink-900 px-4 py-3 text-[15px] text-white">{m.content}</div> : null}
                  </div>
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
                                if (lastUser) void retry(lastUser);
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
                        {canEdit ? (
                          <div className="flex items-center justify-between gap-2 px-1">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-ink-300">Guárdalo en tu viaje</p>
                            {m.proposals.filter((p, j) => direct(p) && !m.added?.includes(j)).length >= 2 ? (
                              <button onClick={() => saveAll(i)} disabled={adding != null} className="inline-flex items-center gap-1 rounded-full bg-brand-500 px-3 py-1 text-[11px] font-bold text-white shadow-soft transition hover:bg-brand-600 disabled:opacity-60">
                                {adding === `${i}-all` ? <Spinner className="h-3 w-3" /> : <CheckCheck className="h-3.5 w-3.5" />} Guardar todo
                              </button>
                            ) : null}
                          </div>
                        ) : null}
                        {m.proposals.map((p, j) => (
                          <Proposal
                            key={j}
                            p={p}
                            added={!!m.added?.includes(j)}
                            busy={adding === `${i}-${j}` || adding === `${i}-all`}
                            onAdd={() => addProposal(i, j, p)}
                            onReview={p.kind === "activity" || p.kind === "update" || p.kind === "expense" || p.kind === "document" ? () => addProposal(i, j, p, true) : undefined}
                          />
                        ))}
                      </div>
                    ) : null}
                    {canEdit && bookingCount(m.bookings) ? (
                      <div className="mt-2 flex flex-col gap-1.5">
                        <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-ink-300">Reservas en tus archivos</p>
                        <BookingResults result={m.bookings!} showFiles={(m.bookings?.document_ids?.length ?? 0) > 1} />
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
                  <span className="ml-1 text-xs font-medium text-ink-400">{phase ? (progress != null && phase.startsWith("Subiendo") ? `Subiendo… ${progress}%` : phase) : "Pensando…"}</span>
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        )}
        <div ref={endRef} className={embedded ? "" : "scroll-mb-44"} />
      </div>

      {/* Caja de texto */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(text, staged.map((x) => x.file));
        }}
        onDragOver={(e) => {
          if (!canEdit || !e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          if (!canEdit) return;
          e.preventDefault();
          setDragging(false);
          addFiles(Array.from(e.dataTransfer.files));
        }}
        className={
          embedded
            ? "z-20 shrink-0 border-t border-ink-900/5 bg-sand-50 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2"
            : "sticky bottom-[4.25rem] z-20 -mx-4 mt-auto bg-gradient-to-t from-sand-100 from-75% to-transparent px-4 pb-3 pt-6 sm:mx-0 sm:px-0 lg:bottom-0 lg:pb-6"
        }
      >
        <AnimatePresence>
          {staged.length ? (
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} className="mb-2 flex gap-2 overflow-x-auto px-1 pb-1">
              {staged.map((x) => (
                <div key={x.id} className="relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-white shadow-soft ring-1 ring-ink-900/10" title={x.file.name}>
                  {x.preview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={x.preview} alt={x.file.name} className="h-full w-full object-cover" />
                  ) : (
                    <span className="flex h-full w-full flex-col items-center justify-center gap-0.5 px-1 text-ink-400">
                      <FileText className="h-6 w-6" />
                      <span className="w-full truncate text-center text-[9px] font-bold uppercase">{x.file.name.split(".").pop()}</span>
                    </span>
                  )}
                  <button type="button" onClick={() => unstage(x.id)} className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-ink-900/70 text-white" aria-label={`Quitar ${x.file.name}`}>
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </motion.div>
          ) : null}
        </AnimatePresence>
        <div className={cn("flex items-end gap-1.5 rounded-3xl bg-white p-2 shadow-lift ring-1 transition", dragging ? "ring-2 ring-brand-400" : "ring-ink-900/5", canEdit ? "pl-2" : "pl-4")}>
          {canEdit ? (
            <>
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                disabled={loading}
                className="grid h-11 w-10 shrink-0 place-items-center rounded-2xl text-ink-400 transition hover:bg-sand-100 hover:text-brand-600 disabled:opacity-50"
                aria-label="Adjuntar entradas, boletos o capturas"
                title="Adjuntar entradas, boletos o capturas"
              >
                <Paperclip className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={pasteFromClipboard}
                disabled={loading}
                className="hidden h-11 w-10 shrink-0 place-items-center rounded-2xl text-ink-400 transition hover:bg-sand-100 hover:text-brand-600 disabled:opacity-50 sm:grid"
                aria-label="Pegar captura"
                title="Pegar captura del portapapeles"
              >
                <ClipboardPaste className="h-5 w-5" />
              </button>
              <input
                ref={fileInput}
                type="file"
                accept={ACCEPT}
                multiple
                hidden
                onChange={(e) => {
                  addFiles(Array.from(e.target.files ?? []));
                  e.target.value = "";
                }}
              />
            </>
          ) : null}
          <textarea
            onPaste={(e) => {
              const files = Array.from(e.clipboardData?.files ?? []);
              if (!files.length || !canEdit) return;
              e.preventDefault();
              addFiles(files);
            }}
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
                send(text, staged.map((x) => x.file));
              }
            }}
            rows={1}
            maxLength={6000}
            placeholder={staged.length ? "¿Qué hago con esto?" : day ? (canEdit ? "Ej. mueve el museo a las 4" : "Pregunta sobre este día…") : canEdit ? "Escribe o adjunta…" : "Pregunta sobre tu viaje…"}
            className="max-h-40 min-h-[44px] min-w-0 flex-1 resize-none bg-transparent py-2.5 text-[15px] text-ink-900 outline-none placeholder:truncate placeholder:text-ink-300"
          />
          <Button type="submit" size="icon" className="h-11 w-11 shrink-0 rounded-2xl" disabled={(!text.trim() && !staged.length) || loading || !status} aria-label="Enviar">
            {loading ? <Spinner className="h-4.5 w-4.5" /> : <ArrowUp className="h-5 w-5" />}
          </Button>
        </div>
        <p className={cn("mt-1.5 hidden text-center text-[11px] text-ink-300", !embedded && "sm:block")}>
          {canEdit ? "Adjunta, arrastra o pega (Ctrl+V) entradas y boletos · " : ""}Claude puede equivocarse; confirma horarios y precios importantes.
        </p>
      </form>

      <PlaceForm key={`aip${placeEd.key}`} open={placeEd.open} onClose={placeEd.close} item={placeEd.item} onSaved={onFormSaved} />
      <ActivityForm key={`aia${actEd.key}`} open={actEd.open} onClose={actEd.close} item={actEd.item} onSaved={onFormSaved} documentIds={reviewDocs} />
      <ExpenseForm key={`aie${expEd.key}`} open={expEd.open} onClose={expEd.close} item={expEd.item} onSaved={onFormSaved} />
      <TravelDocForm key={`aid${docEd.key}`} open={docEd.open} onClose={docEd.close} item={docEd.item} documentIds={reviewDocs} onSaved={onFormSaved} />
    </div>
  );
}
