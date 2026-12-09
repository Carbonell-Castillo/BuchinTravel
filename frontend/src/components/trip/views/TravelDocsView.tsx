"use client";

/**
 * Documentos importantes por persona: pasaporte, visa, identificación, seguro de viaje,
 * licencia, vacunas… con número (oculto por defecto), vigencia, teléfono de asistencia y
 * sus archivos. Avisa si algo vence antes o durante el viaje, o si falta.
 */
import { motion } from "motion/react";
import { AlertTriangle, Copy, Eye, EyeOff, Info, Lock, Paperclip, Pencil, Phone, Plus, ShieldCheck, Sparkles, Users } from "lucide-react";
import { createElement, useRef, useState } from "react";
import { fmtDate } from "@/lib/dates";
import { api } from "@/lib/api";
import { aiDocExtract, useAiStatus, type AiTravelDoc } from "@/lib/ai";
import { cn, firstName } from "@/lib/format";
import { DOC_KINDS, docAlerts, docPhones, docStatus, docTitle, existingDoc, filledFields, maskNumber, STATUS_STYLE, telHref } from "@/lib/traveldocs";
import type { TravelDoc, TravelDocKind } from "@/lib/types";
import { Avatar, EmptyState, IconTile, itemVariants, listVariants, SectionHeader } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { DateField } from "@/components/ui/DatePicker";
import { ChipSelect, Field, Input, Textarea } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import { Sheet } from "@/components/ui/Sheet";
import { Spinner } from "@/components/ui/Spinner";
import { AI_READABLE } from "../AiImport";
import { ACCEPT, Attachments, DocIcon, useUploader } from "../Attachments";
import { FormSheet, fieldErr } from "../FormSheet";
import { MemberChips } from "../pickers";
import { useEditor } from "../useEditor";
import { useTrip } from "../TripContext";

const KIND_KEYS = Object.keys(DOC_KINDS) as TravelDocKind[];

/* ------------------------------ Formulario ------------------------------ */

export function TravelDocForm({
  open,
  onClose,
  item,
  documentIds,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  item: Partial<TravelDoc> | null;
  /** Archivos ya subidos (p. ej. leídos por la IA) que se vinculan al guardar */
  documentIds?: number[];
  onSaved?: (row: unknown) => void;
}) {
  const { data, refresh } = useTrip();
  const [linkIds, setLinkIds] = useState<number[]>(() => (documentIds ?? []).filter((id) => !data.documents.find((d) => d.id === id)?.entity_type));
  const pending = linkIds.map((id) => data.documents.find((d) => d.id === id)).filter((d): d is NonNullable<typeof d> => !!d);
  const { upload } = useUploader();
  const [f, setF] = useState({
    kind: (item?.kind ?? "passport") as TravelDocKind,
    member_id: item?.member_id != null ? String(item.member_id) : item?.id || item?.kind === "insurance" ? "" : String(data.members[0]?.id ?? ""),
    title: item?.title ?? "",
    number: item?.number ?? "",
    issuer: item?.issuer ?? "",
    valid_from: item?.valid_from ?? "",
    expires_on: item?.expires_on ?? "",
    phone: item?.phone ?? "",
    notes: item?.notes ?? "",
  });
  const [files, setFiles] = useState<File[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const k = DOC_KINDS[f.kind];
  const who = f.member_id ? data.members.find((m) => String(m.id) === f.member_id)?.name : null;

  return (
    <FormSheet
      open={open}
      onClose={onClose}
      type="travel_docs"
      id={item?.id}
      title={item?.id ? `Editar ${docTitle({ title: f.title, kind: f.kind }).toLowerCase()}` : "Agregar documento"}
      subtitle="Solo lo ven las personas de este viaje."
      what={`el documento «${docTitle({ title: f.title, kind: f.kind })}»`}
      build={() => ({ ...f, member_id: f.member_id || null })}
      onSaved={async (row) => {
        const saved = row as TravelDoc;
        if (pending.length && saved?.id) {
          for (const d of pending) {
            await api(`files.php?id=${d.id}`, { method: "PUT", body: { entity_type: "travel_docs", entity_id: saved.id, category: k.category } }).catch(() => {});
          }
          await refresh();
        }
        await onSaved?.(row);
        if (files.length && saved?.id) {
          await upload(files, { category: k.category, entity_type: "travel_docs", entity_id: saved.id, label: files.length === 1 ? `${docTitle(saved)}${who ? ` · ${firstName(who)}` : ""}` : undefined });
        }
      }}
    >
      {(err) => (
        <>
          <ChipSelect label="¿Qué documento?" value={f.kind} onChange={(v) => set("kind", v)} options={KIND_KEYS.map((key) => ({ value: key, label: DOC_KINDS[key].label, icon: DOC_KINDS[key].icon }))} />
          <MemberChips label="¿De quién?" value={f.member_id} onChange={(v) => set("member_id", v)} allowNone noneLabel="De todos" />
          {f.kind === "visa" || f.kind === "insurance" || f.kind === "other" ? (
            <Input
              label="Nombre"
              value={f.title}
              onChange={(e) => set("title", e.target.value)}
              placeholder={f.kind === "visa" ? "Visa Schengen, ETA Corea…" : f.kind === "insurance" ? "Seguro de viaje AXA…" : "Carta de invitación, permiso…"}
            />
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label={k.number} value={f.number} onChange={(e) => set("number", e.target.value)} placeholder={f.kind === "passport" ? "G12345678" : ""} autoComplete="off" icon={<Lock className="h-4 w-4" />} />
            <Input label={k.issuer} value={f.issuer} onChange={(e) => set("issuer", e.target.value)} placeholder={f.kind === "insurance" ? "AXA, Assist Card…" : "México"} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <DateField label="Vigente desde" value={f.valid_from || null} onChange={(v) => set("valid_from", v ?? "")} clearable />
            <DateField label="Vence" value={f.expires_on || null} onChange={(v) => set("expires_on", v ?? "")} min={f.valid_from || null} clearable error={fieldErr(err, "expires_on")} />
          </div>
          {f.kind === "insurance" || f.kind === "other" ? (
            <Input label="Teléfono de asistencia / emergencias" type="tel" value={f.phone} onChange={(e) => set("phone", e.target.value)} placeholder="+52 55 1234 5678" icon={<Phone className="h-4 w-4" />} />
          ) : null}
          <Textarea
            label="Notas"
            rows={2}
            value={f.notes}
            onChange={(e) => set("notes", e.target.value)}
            placeholder={f.kind === "insurance" ? "Qué cubre, deducible, cómo hacer un reclamo…" : "Dónde está guardado el original, copias…"}
          />
          <Field label={<span className="inline-flex items-center gap-1.5"><Paperclip className="h-4 w-4 text-ink-400" /> Copia del documento</span>} hint="Foto o PDF. Útil si se pierde el original.">
            {item?.id ? (
              <Attachments entityType="travel_docs" entityId={item.id} category={k.category} emptyLabel="Adjuntar copia" />
            ) : (
              <div className="flex flex-col gap-2">
                {pending.map((d) => (
                  <div key={d.id} className="flex items-center gap-3 rounded-2xl bg-sky-50 px-3 py-2.5 text-sm ring-1 ring-sky-100">
                    <DocIcon mime={d.mime} className="h-4 w-4 shrink-0 text-sky-600" />
                    <span className="min-w-0 flex-1 truncate font-semibold text-sky-800">{d.label}</span>
                    <span className="hidden shrink-0 text-[11px] font-bold text-sky-600 sm:inline">Se adjunta al guardar</span>
                    <button type="button" onClick={() => setLinkIds((p) => p.filter((x) => x !== d.id))} className="text-xs font-semibold text-rose-600">
                      Quitar
                    </button>
                  </div>
                ))}
                {files.map((file, i) => (
                  <div key={i} className="flex items-center gap-3 rounded-2xl bg-sand-100 px-3 py-2.5 text-sm">
                    <DocIcon mime={file.type} className="h-4 w-4 shrink-0 text-ink-400" />
                    <span className="min-w-0 flex-1 truncate font-semibold text-ink-700">{file.name}</span>
                    <button type="button" onClick={() => setFiles((p) => p.filter((_, j) => j !== i))} className="text-xs font-semibold text-rose-600">
                      Quitar
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => input.current?.click()}
                  className="flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-ink-200 px-4 py-3 text-sm font-semibold text-ink-500 transition hover:border-brand-300 hover:text-brand-600"
                >
                  <Paperclip className="h-4 w-4" /> {files.length ? "Agregar otra" : "Adjuntar foto o PDF"}
                </button>
                <input
                  ref={input}
                  type="file"
                  accept={ACCEPT}
                  multiple
                  hidden
                  onChange={(e) => {
                    const list = Array.from(e.target.files ?? []);
                    e.target.value = "";
                    setFiles((p) => [...p, ...list]);
                  }}
                />
              </div>
            )}
          </Field>
        </>
      )}
    </FormSheet>
  );
}

/* -------------------------------- Tarjeta -------------------------------- */

function DocCard({ d, onEdit }: { d: TravelDoc; onEdit?: () => void }) {
  const { data } = useTrip();
  const toast = useToast();
  const [show, setShow] = useState(false);
  const k = DOC_KINDS[d.kind] ?? DOC_KINDS.other;
  const status = docStatus(d, data.trip.end_date ?? data.trip.start_date);
  // El teléfono guardado y los que vengan en las notas (lo que Claude leyó de la póliza)
  const phones = docPhones(d);
  return (
    <motion.div variants={itemVariants} className="card flex flex-col gap-3 p-4">
      <div className="flex items-start gap-3">
        <IconTile icon={k.icon} color={k.color} />
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 font-bold leading-snug text-ink-900" title={docTitle(d)}>{docTitle(d)}</p>
          <p className="truncate text-xs text-ink-400">{[d.issuer, d.kind !== "other" && d.title ? k.label : null].filter(Boolean).join(" · ") || k.label}</p>
        </div>
        {onEdit ? (
          <button onClick={onEdit} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-300 transition hover:bg-sand-100 hover:text-ink-700" aria-label="Editar">
            <Pencil className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {d.number ? (
        <div className="flex items-center gap-2 rounded-2xl bg-sand-100 px-3 py-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-ink-400">{k.number.replace(/^No\. de /, "No. ")}</span>
          <span className="min-w-0 flex-1 truncate text-right font-mono text-sm font-bold tracking-wider text-ink-900">{show ? d.number : maskNumber(d.number)}</span>
          <button onClick={() => setShow((s) => !s)} className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-ink-400 hover:bg-white hover:text-ink-800" aria-label={show ? "Ocultar número" : "Mostrar número"}>
            {show ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          </button>
          <button
            onClick={() => navigator.clipboard?.writeText(d.number!).then(() => toast.success("Número copiado"))}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-ink-400 hover:bg-white hover:text-ink-800"
            aria-label="Copiar número"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-1.5">
        <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ring-1", STATUS_STYLE[status.level])}>
          {status.level === "ok" ? <ShieldCheck className="h-3 w-3" /> : status.level === "none" ? null : <AlertTriangle className="h-3 w-3" />}
          {status.text}
        </span>
        {d.expires_on ? <span className="text-[11px] font-semibold text-ink-400">Vence {fmtDate(d.expires_on, { day: "numeric", month: "short", year: "numeric" })}</span> : null}
      </div>

      {d.notes ? <p className="line-clamp-4 whitespace-pre-line text-xs leading-relaxed text-ink-500">{d.notes}</p> : null}

      {phones.length ? (
        <div className="flex flex-col gap-1.5">
          <a
            href={telHref(phones[0])}
            className="flex items-center gap-3 rounded-2xl bg-emerald-600 px-4 py-3 text-white shadow-soft transition hover:bg-emerald-700 active:scale-[0.99]"
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/20">
              <Phone className="h-4.5 w-4.5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold leading-tight">{d.kind === "insurance" ? "Llamar a asistencia" : "Llamar"}</span>
              <span className="block truncate text-xs font-semibold text-emerald-50/90">{phones[0]}</span>
            </span>
          </a>
          {phones.length > 1 ? (
            <div className="flex flex-wrap gap-1.5">
              {phones.slice(1).map((p) => (
                <a key={p} href={telHref(p)} className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 ring-1 ring-emerald-100 transition hover:bg-emerald-100">
                  <Phone className="h-3.5 w-3.5" /> {p}
                </a>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <Attachments entityType="travel_docs" entityId={d.id} category={k.category} compact className="w-full min-w-0" emptyLabel="Adjuntar copia" />
    </motion.div>
  );
}

/* ------------------------------ Llenar con IA ------------------------------ */

/** Sube fotos o PDFs de pasaportes, visas o pólizas y Claude llena cada documento */
function useAiDocs(onReview: (item: Partial<TravelDoc>, docIds: number[], key: string) => void) {
  const { data } = useTrip();
  const toast = useToast();
  const { status } = useAiStatus(data.trip.id);
  const { upload, progress } = useUploader();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [results, setResults] = useState<AiTravelDoc[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());

  const run = async (files: File[]) => {
    if (!files.length) return;
    setOpen(true);
    setResults(null);
    setError(null);
    setDone(new Set());
    setBusy(files.length > 1 ? `Subiendo ${files.length} archivos…` : "Subiendo tu archivo…");
    try {
      const docs = await upload(files, { category: "id" });
      const readable = docs.filter((d) => AI_READABLE.includes(d.mime));
      if (!readable.length) throw new Error(docs.length ? "Se guardaron, pero Claude solo lee PDF y fotos JPG, PNG o WEBP." : "No se pudo subir ningún archivo.");
      setBusy("Claude está leyendo tus documentos…");
      const r = await aiDocExtract(data.trip.id, readable.map((d) => d.id));
      setResults(r.docs);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const element = (
    <>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          void run(files);
        }}
      />
      <Sheet open={open} onClose={() => setOpen(false)} title="Llenar con IA" subtitle="Claude lee tus pasaportes, visas y pólizas. Revisa cada dato antes de guardar." size="md">
        {busy ? (
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <Spinner className="h-8 w-8 text-brand-500" />
            <p className="font-bold text-ink-800">{progress != null && busy.startsWith("Subiendo") ? `Subiendo… ${progress}%` : busy}</p>
          </div>
        ) : error ? (
          <p className="rounded-2xl bg-rose-50 px-4 py-4 text-sm font-medium text-rose-700">{error}</p>
        ) : results && !results.length ? (
          <p className="rounded-2xl bg-sand-100 px-4 py-5 text-center text-sm text-ink-500">No encontré documentos de viaje en estos archivos. Quedaron guardados en Boletos.</p>
        ) : results ? (
          <div className="flex flex-col gap-2.5 pb-2">
            {results.map((r, i) => {
              const k = DOC_KINDS[r.kind] ?? DOC_KINDS.other;
              const key = `r${i}`;
              const who = r.member_id ? data.members.find((m) => m.id === r.member_id)?.name : null;
              const prev = existingDoc(data.travel_docs ?? [], r.kind, r.member_id, r.number);
              const dup = !!prev && !!prev.number;
              return (
                <div key={key} className="flex flex-wrap items-center gap-3 rounded-2xl bg-sand-50 p-3 ring-1 ring-ink-900/5">
                  <IconTile icon={k.icon} color={k.color} />
                  <div className="min-w-[10rem] flex-1">
                    <p className="font-bold text-ink-800">
                      {r.title || k.label} · {who ? firstName(who) : r.holder ? r.holder : "Todos"}
                    </p>
                    <p className="text-xs text-ink-400">{[r.number ? maskNumber(r.number) : "", r.issuer, r.expires_on ? `vence ${fmtDate(r.expires_on, { day: "numeric", month: "short", year: "numeric" })}` : ""].filter(Boolean).join(" · ")}</p>
                    {prev && !done.has(key) ? <p className="text-[11px] font-bold text-amber-700">{dup ? "Ya está registrado · se actualiza" : "Completa el que ya tienes"}</p> : null}
                  </div>
                  {done.has(key) ? (
                    <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
                      <ShieldCheck className="h-3.5 w-3.5" /> Agregado
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      className="ml-auto"
                      onClick={() =>
                        onReview(
                          { kind: r.kind, member_id: r.member_id, title: r.title || null, number: r.number || null, issuer: r.issuer || null, valid_from: r.valid_from, expires_on: r.expires_on, phone: r.phone || null, notes: r.notes || null },
                          [r.document_id],
                          key
                        )
                      }
                    >
                      Revisar y agregar
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        ) : null}
      </Sheet>
    </>
  );

  return {
    available: status?.available ?? false,
    pick: () => (status && !status.available ? toast.info("Vincula tu API key de Claude en Mi cuenta para leer documentos.") : input.current?.click()),
    markDone: (key: string) => setDone((s) => new Set(s).add(key)),
    element,
  };
}

/* --------------------------------- Vista --------------------------------- */

export function TravelDocsView() {
  const { data, canEdit, me } = useTrip();
  const ed = useEditor<TravelDoc>();
  const [aiDocIds, setAiDocIds] = useState<number[]>([]);
  const aiKey = useRef<string | null>(null);
  const aiDocs = useAiDocs((item, ids, key) => {
    aiKey.current = key;
    setAiDocIds(ids);
    // Si ya hay uno igual (o uno sin número de esa persona), se abre ese ya completado
    const prev = item.kind ? existingDoc(data.travel_docs ?? [], item.kind, item.member_id, item.number) : undefined;
    if (prev) ed.openEdit({ ...prev, ...filledFields(item) });
    else ed.openNew(item);
  });
  const openNew = (item?: Partial<TravelDoc>) => {
    aiKey.current = null;
    setAiDocIds([]);
    ed.openNew(item);
  };
  const docs = data.travel_docs ?? [];
  const alerts = docAlerts(data);
  const groups = [
    ...data.members.map((m) => ({ key: `m${m.id}`, member: m, list: docs.filter((d) => d.member_id === m.id) })),
    { key: "all", member: null, list: docs.filter((d) => d.member_id == null || !data.members.some((m) => m.id === d.member_id)) },
  ];

  return (
    <div>
      <SectionHeader
        title="Documentos importantes"
        subtitle="Pasaportes, visas, seguro de viaje y más, de cada persona"
        action={
          canEdit ? (
            <>
              <Button variant="secondary" onClick={aiDocs.pick}>
                <Sparkles className="h-4 w-4 text-brand-500" /> Llenar con IA
              </Button>
              <Button onClick={() => openNew()}>
                <Plus className="h-4.5 w-4.5" /> Documento
              </Button>
            </>
          ) : null
        }
      />

      {alerts.length ? (
        <section className="card mb-6 flex flex-col gap-1 p-2">
          {alerts.map((a) => (
            <div key={a.key} className={cn("flex items-center gap-3 rounded-2xl px-3 py-2.5", a.level === "danger" ? "bg-rose-50" : a.level === "warn" ? "bg-amber-50" : "")}>
              <span
                className={cn(
                  "grid h-8 w-8 shrink-0 place-items-center rounded-full",
                  a.level === "danger" ? "bg-rose-100 text-rose-600" : a.level === "warn" ? "bg-amber-100 text-amber-700" : "bg-sky-50 text-sky-600"
                )}
              >
                {a.level === "info" ? <Info className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
              </span>
              <p className={cn("min-w-0 flex-1 text-sm font-semibold", a.level === "danger" ? "text-rose-800" : a.level === "warn" ? "text-amber-900" : "text-ink-700")}>{a.text}</p>
              {canEdit && a.add ? (
                <button onClick={() => openNew({ kind: a.add!.kind, member_id: a.add!.member_id })} className="shrink-0 rounded-full bg-ink-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-ink-800">
                  Agregar
                </button>
              ) : canEdit && a.doc ? (
                <button onClick={() => ed.openEdit(a.doc!)} className="shrink-0 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-ink-700 ring-1 ring-ink-900/10 hover:bg-sand-50">
                  Revisar
                </button>
              ) : null}
            </div>
          ))}
        </section>
      ) : null}

      {!docs.length ? (
        <EmptyState
          icon={ShieldCheck}
          title="Tus documentos, a la mano"
          text="Registra pasaportes, visas, seguro de viaje y licencias de cada persona: número, vigencia, teléfono de asistencia y una copia en foto o PDF. Te avisamos si algo vence antes del viaje."
          action={
            canEdit ? (
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={() => openNew({ kind: "passport", member_id: me.id })}>
                  {createElement(DOC_KINDS.passport.icon, { className: "h-4.5 w-4.5" })} Mi pasaporte
                </Button>
                <Button variant="secondary" onClick={() => openNew({ kind: "insurance", member_id: null })}>
                  {createElement(DOC_KINDS.insurance.icon, { className: "h-4.5 w-4.5" })} Seguro de viaje
                </Button>
              </div>
            ) : null
          }
        />
      ) : (
        <div className="flex flex-col gap-8">
          {groups
            .filter((g) => g.list.length || (g.member && canEdit))
            .map((g) => (
              <section key={g.key}>
                <h2 className="mb-3 flex items-center gap-2 px-1 text-sm font-bold uppercase tracking-wider text-ink-400">
                  {g.member ? <Avatar name={g.member.name} color={g.member.color} size="xs" /> : <Users className="h-4 w-4" />}
                  {g.member ? (g.member.id === me.id ? `${firstName(g.member.name)} (yo)` : g.member.name) : "Para todos"}
                  <span className="rounded-full bg-ink-900/5 px-2 py-0.5 text-[11px]">{g.list.length}</span>
                </h2>
                <motion.div variants={listVariants} initial="hidden" animate="show" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {g.list.map((d) => (
                    <DocCard key={d.id} d={d} onEdit={canEdit ? () => ed.openEdit(d) : undefined} />
                  ))}
                  {canEdit && g.member ? (
                    <button
                      onClick={() => openNew({ kind: g.list.some((d) => d.kind === "passport") ? "visa" : "passport", member_id: g.member!.id })}
                      className="flex min-h-24 items-center justify-center gap-1.5 self-start rounded-3xl border-2 border-dashed border-ink-200 text-sm font-bold text-ink-400 transition hover:border-brand-300 hover:text-brand-600"
                    >
                      <Plus className="h-4 w-4" /> Documento de {firstName(g.member.name)}
                    </button>
                  ) : null}
                </motion.div>
              </section>
            ))}
          <p className="flex items-center gap-1.5 px-1 text-xs text-ink-400">
            <Lock className="h-3.5 w-3.5" /> Los números se muestran ocultos; solo los ven las personas de este viaje.
          </p>
        </div>
      )}

      <TravelDocForm
        key={ed.key}
        open={ed.open}
        onClose={ed.close}
        item={ed.item}
        documentIds={aiDocIds}
        onSaved={() => {
          if (aiKey.current) aiDocs.markDone(aiKey.current);
        }}
      />
      {aiDocs.element}
    </div>
  );
}
