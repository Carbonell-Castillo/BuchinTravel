"use client";

import { AnimatePresence, motion } from "motion/react";
import { BedDouble, CalendarDays, IdCard, Download, Earth, ExternalLink, Inbox, type LucideIcon, MapPin, Pencil, Plane, Sparkles, Ticket, Trash2, Unlink, UploadCloud, TrainFront } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, documentUrl } from "@/lib/api";
import { countryName } from "@/lib/countries";
import { fmtDate, parseUTC, relativeTime } from "@/lib/dates";
import { DOC_CATEGORIES } from "@/lib/theme";
import { bytes, cn, firstName } from "@/lib/format";
import type { DocCategory, EntityType, Pass, TripDocument } from "@/lib/types";
import { EmptyState, Segmented, SectionHeader } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { Picker, type PickerOption } from "@/components/ui/Picker";
import { Sheet } from "@/components/ui/Sheet";
import { useConfirm } from "@/components/ui/Confirm";
import { useToast } from "@/components/ui/Toast";
import { ACCEPT, DocIcon, openDocument, Thumb, useUploader } from "../Attachments";
import { shortStation } from "@/lib/trip";
import { trainMode } from "@/lib/trains";
import { useTrip } from "../TripContext";
import { AI_READABLE, useAiImport } from "../AiImport";
import { takeShared } from "@/lib/share";
import { DOC_KINDS, docTitle } from "@/lib/traveldocs";

const CAT_KEYS = Object.keys(DOC_CATEGORIES) as DocCategory[];

/** Opciones de vínculo: "flights:3" etc. */
function useLinkOptions() {
  const { data } = useTrip();
  return [
    { group: "Vuelos", icon: Plane, type: "flights" as EntityType, items: data.flights.map((f) => ({ id: f.id, label: `${f.flight_number ?? ""} ${f.from_code} → ${f.to_code} · ${fmtDate(f.depart_at.slice(0, 10))}`.trim() })) },
    { group: "Trenes y traslados", icon: TrainFront, type: "trains" as EntityType, items: (data.trains ?? []).map((t) => ({ id: t.id, label: `${t.number ?? ""} ${shortStation(t.from_station)} → ${shortStation(t.to_station)} · ${fmtDate(t.depart_at.slice(0, 10))}`.trim() })) },
    {
      group: "Boletos por persona",
      icon: Ticket,
      type: "passes" as EntityType,
      items: (data.passes ?? []).map((p) => ({ id: p.id, label: `${passLabel(data, p)}` })),
    },
    {
      group: "Documentos importantes",
      icon: IdCard,
      type: "travel_docs" as EntityType,
      items: (data.travel_docs ?? []).map((t) => ({ id: t.id, label: `${docTitle(t)} · ${t.member_id ? firstName(data.members.find((m) => m.id === t.member_id)?.name) : "Todos"}` })),
    },
    { group: "Hospedaje", icon: BedDouble, type: "lodgings" as EntityType, items: data.lodgings.map((l) => ({ id: l.id, label: l.name })) },
    { group: "Lugares", icon: MapPin, type: "places" as EntityType, items: data.places.map((p) => ({ id: p.id, label: p.name })) },
    { group: "Actividades", icon: CalendarDays, type: "activities" as EntityType, items: data.activities.map((a) => ({ id: a.id, label: `${a.title} · ${fmtDate(a.day)}` })) },
    { group: "Destinos", icon: Earth, type: "destinations" as EntityType, items: data.destinations.map((d) => ({ id: d.id, label: d.city || countryName(d.country_code) })) },
  ].filter((g) => g.items.length);
}

/** "Ana · NRT → ICN" / "Ana · Tokio → Kioto" */
function passLabel(data: ReturnType<typeof useTrip>["data"], p: Pass): string {
  const who = firstName(p.name || data.members.find((m) => m.id === p.member_id)?.name || "Pasajero");
  const f = p.flight_id ? data.flights.find((x) => x.id === p.flight_id) : undefined;
  const t = p.train_id ? (data.trains ?? []).find((x) => x.id === p.train_id) : undefined;
  const what = f ? `${f.from_code} → ${f.to_code}` : t ? `${shortStation(t.from_station)} → ${shortStation(t.to_station)}` : "";
  return [who, what].filter(Boolean).join(" · ");
}

function DocCatIcon({ c, className = "h-4 w-4" }: { c: DocCategory; className?: string }) {
  const Icon = DOC_CATEGORIES[c].icon;
  return <Icon className={className} />;
}

function linkOptions(links: ReturnType<typeof useLinkOptions>): PickerOption<string>[] {
  return [
    { value: "", label: "Sin vincular", icon: <Unlink className="h-4 w-4 text-ink-300" /> },
    ...links.flatMap((g) => g.items.map((it) => ({ value: `${g.type}:${it.id}`, label: it.label, group: g.group, icon: <g.icon className="h-4 w-4 text-ink-400" /> }))),
  ];
}

function linkLabel(data: ReturnType<typeof useTrip>["data"], d: TripDocument): { icon: LucideIcon; text: string } | null {
  if (!d.entity_type || !d.entity_id) return null;
  switch (d.entity_type) {
    case "flights": {
      const f = data.flights.find((x) => x.id === d.entity_id);
      return f ? { icon: Plane, text: `${f.from_code} → ${f.to_code}` } : null;
    }
    case "trains": {
      const t = (data.trains ?? []).find((x) => x.id === d.entity_id);
      return t ? { icon: trainMode(t).icon, text: `${shortStation(t.from_station)} → ${shortStation(t.to_station)}` } : null;
    }
    case "passes": {
      const p = (data.passes ?? []).find((x) => x.id === d.entity_id);
      return p ? { icon: Ticket, text: passLabel(data, p) } : null;
    }
    case "travel_docs": {
      const t = (data.travel_docs ?? []).find((x) => x.id === d.entity_id);
      const who = t?.member_id ? firstName(data.members.find((m) => m.id === t.member_id)?.name) : "Todos";
      return t ? { icon: DOC_KINDS[t.kind]?.icon ?? IdCard, text: `${docTitle(t)} · ${who}` } : null;
    }
    case "lodgings":
      return { icon: BedDouble, text: data.lodgings.find((x) => x.id === d.entity_id)?.name ?? "" };
    case "places":
      return { icon: MapPin, text: data.places.find((x) => x.id === d.entity_id)?.name ?? "" };
    case "activities":
      return { icon: CalendarDays, text: data.activities.find((x) => x.id === d.entity_id)?.title ?? "" };
    case "destinations": {
      const de = data.destinations.find((x) => x.id === d.entity_id);
      return de ? { icon: Earth, text: de.city || countryName(de.country_code) } : null;
    }
  }
}


function UploadSheet({ files, onClose }: { files: File[]; onClose: () => void }) {
  const { upload, progress } = useUploader();
  const links = useLinkOptions();
  const guess = (): DocCategory => {
    const n = files[0]?.name.toLowerCase() ?? "";
    if (/board|pase|vuelo|flight|eticket|itinerar/.test(n)) return "flight";
    if (/hotel|airbnb|reserva|booking/.test(n)) return "lodging";
    if (/seguro|insur/.test(n)) return "insurance";
    if (/pasaporte|passport|visa|ine/.test(n)) return "id";
    if (/ticket|entrada|boleto/.test(n)) return "entry";
    return "other";
  };
  const [category, setCategory] = useState<DocCategory>(guess);
  const [label, setLabel] = useState(files.length === 1 ? files[0].name.replace(/\.[^.]+$/, "") : "");
  const [link, setLink] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const [t, id] = link ? link.split(":") : [null, null];
    const ok = await upload(files, { category, label, entity_type: t as EntityType | null, entity_id: id ? Number(id) : null });
    if (ok.length) onClose();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <ul className="flex flex-col gap-1.5">
        {files.map((f, i) => (
          <li key={i} className="flex items-center gap-3 rounded-2xl bg-sand-100 px-3 py-2.5 text-sm">
            <DocIcon mime={f.type} className="h-4.5 w-4.5 shrink-0 text-ink-400" />
            <span className="min-w-0 flex-1 truncate font-semibold text-ink-700">{f.name}</span>
            <span className="shrink-0 text-xs text-ink-400">{bytes(f.size)}</span>
          </li>
        ))}
      </ul>
      {files.length === 1 ? <Input label="Nombre" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Ej. Pase de abordar Bryan" /> : null}
      <div>
        <p className="mb-1.5 px-1 text-[13px] font-semibold text-ink-600">Tipo</p>
        <div className="flex flex-wrap gap-2">
          {CAT_KEYS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={cn("inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold transition", category === c ? "bg-ink-900 text-white" : "bg-sand-50 text-ink-600 ring-1 ring-ink-100")}
            >
              <DocCatIcon c={c} /> {DOC_CATEGORIES[c].label}
            </button>
          ))}
        </div>
      </div>
      {links.length ? (
        <Picker label="Vincular a (opcional)" value={link} onChange={(v) => setLink(v ?? "")} options={linkOptions(links)} searchable hint="Aparecerá también en la tarjeta del vuelo, hotel o lugar." />
      ) : null}
      {progress != null ? (
        <div className="h-2 overflow-hidden rounded-full bg-ink-900/5">
          <motion.div className="h-full bg-brand-500" animate={{ width: `${progress}%` }} />
        </div>
      ) : null}
      <Button type="submit" loading={progress != null}>
        <UploadCloud className="h-4.5 w-4.5" /> Subir {files.length > 1 ? `${files.length} archivos` : ""}
      </Button>
    </form>
  );
}

function EditDocSheet({ doc, onClose }: { doc: TripDocument; onClose: () => void }) {
  const { refresh } = useTrip();
  const toast = useToast();
  const links = useLinkOptions();
  const [label, setLabel] = useState(doc.label);
  const [category, setCategory] = useState<DocCategory>(doc.category);
  const [link, setLink] = useState(doc.entity_type && doc.entity_id ? `${doc.entity_type}:${doc.entity_id}` : "");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const [t, id] = link ? link.split(":") : [null, null];
    try {
      await api(`files.php?id=${doc.id}`, { method: "PUT", body: { label, category, entity_type: t, entity_id: id } });
      toast.success("Documento actualizado");
      await refresh();
      onClose();
    } catch (e2) {
      toast.error(e2);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Input label="Nombre" value={label} onChange={(e) => setLabel(e.target.value)} required />
      <Picker
        label="Tipo"
        value={category}
        onChange={(v) => v && setCategory(v)}
        options={CAT_KEYS.map((c) => ({ value: c, label: DOC_CATEGORIES[c].label, icon: <DocCatIcon c={c} /> }))}
      />
      <Picker label="Vinculado a" value={link} onChange={(v) => setLink(v ?? "")} options={linkOptions(links)} searchable />
      <Button type="submit" loading={busy}>
        Guardar
      </Button>
    </form>
  );
}

export function DocumentsView() {
  const { data, canEdit, refresh, me, param } = useTrip();
  const toast = useToast();
  const confirm = useConfirm();
  const input = useRef<HTMLInputElement>(null);
  const [cat, setCat] = useState<"all" | DocCategory>("all");
  const [pending, setPending] = useState<File[] | null>(null);
  const [editing, setEditing] = useState<TripDocument | null>(null);
  const [drag, setDrag] = useState(false);
  const ai = useAiImport();
  // Llegó desde Compartir → BuchinTravel: abre "Leer con Claude" con esos archivos
  const sharedParam = param("shared");
  const pickFiles = ai.pickFiles;
  useEffect(() => {
    if (!sharedParam) return;
    let alive = true;
    takeShared().then(({ files }) => {
      if (alive && files.length) pickFiles(files);
    });
    return () => {
      alive = false;
    };
  }, [sharedParam, pickFiles]);

  const docs = data.documents.filter((d) => cat === "all" || d.category === cat);
  const used = CAT_KEYS.filter((c) => data.documents.some((d) => d.category === c));
  const totalSize = data.documents.reduce((s, d) => s + d.size_bytes, 0);

  const del = async (d: TripDocument) => {
    if (!(await confirm({ title: `¿Eliminar «${d.label}»?`, message: "El archivo se borrará del servidor.", confirmText: "Eliminar", danger: true }))) return;
    try {
      await api(`files.php?id=${d.id}`, { method: "DELETE" });
      toast.success("Documento eliminado");
      refresh();
    } catch (e) {
      toast.error(e);
    }
  };

  const download = async (d: TripDocument) => {
    try {
      window.location.href = await documentUrl(d.id, true);
    } catch (e) {
      toast.error(e);
    }
  };

  return (
    <div
      onDragOver={(e) => {
        if (!canEdit) return;
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDrag(false);
      }}
      onDrop={(e) => {
        if (!canEdit) return;
        e.preventDefault();
        setDrag(false);
        const files = Array.from(e.dataTransfer.files);
        if (files.length) setPending(files);
      }}
      className="relative"
    >
      <SectionHeader
        title="Boletos y documentos"
        subtitle={data.documents.length ? `${data.documents.length} archivos · ${bytes(totalSize)}` : "Pases de abordar, reservas, entradas, seguro, pasaportes…"}
        action={
          canEdit ? (
            <>
              <Button variant="secondary" onClick={() => ai.pick("other")} title="Sube un boleto o reserva y Claude crea el vuelo, hotel o entrada">
                <Sparkles className="h-4 w-4 text-brand-500" /> Leer con IA
              </Button>
              <Button onClick={() => input.current?.click()}>
                <UploadCloud className="h-4.5 w-4.5" /> Subir
              </Button>
            </>
          ) : null
        }
      />
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) setPending(files);
        }}
      />

      <AnimatePresence>
        {drag ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none absolute inset-0 z-20 grid place-items-center rounded-3xl border-4 border-dashed border-brand-300 bg-brand-50/90 text-lg font-bold text-brand-700"
          >
            <span className="flex flex-col items-center gap-2"><Inbox className="h-10 w-10" /> Suelta aquí tus archivos</span>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {!data.documents.length ? (
        <EmptyState
          icon={Ticket}
          title="Todo tu papeleo, a la mano"
          text="Sube boletos de avión, reservaciones de hotel, entradas a museos, seguro de viaje o fotos del pasaporte. PDF, fotos o pases de Wallet. Funciona sin buscar en el correo."
          action={
            canEdit ? (
              <Button onClick={() => input.current?.click()}>
                <UploadCloud className="h-4.5 w-4.5" /> Subir documentos
              </Button>
            ) : null
          }
        />
      ) : (
        <>
          {used.length > 1 ? (
            <Segmented
              className="mb-5"
              layoutId="doc-cat"
              value={cat}
              onChange={setCat}
              options={[
                { value: "all" as const, label: "Todos", count: data.documents.length },
                ...used.map((c) => ({ value: c, label: (
                    <span className="inline-flex items-center gap-1.5">
                      <DocCatIcon c={c} className="h-3.5 w-3.5" /> {DOC_CATEGORIES[c].label}
                    </span>
                  ), count: data.documents.filter((d) => d.category === c).length })),
              ]}
            />
          ) : null}
          <motion.div layout className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
            <AnimatePresence initial={false}>
              {docs.map((d) => {
                const link = linkLabel(data, d);
                const uploader = data.members.find((m) => m.id === d.uploaded_by);
                return (
                  <motion.div key={d.id} layout initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="card group overflow-hidden">
                    <button onClick={() => openDocument(d, toast.error)} className="block w-full text-left">
                      <Thumb doc={d} />
                    </button>
                    <div className="p-3">
                      <p className="truncate text-sm font-bold text-ink-800" title={d.label}>
                        {d.label}
                      </p>
                      {link ? (
                        <p className="flex items-center gap-1 text-xs font-semibold text-sky-700">
                          <link.icon className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{link.text}</span>
                        </p>
                      ) : null}
                      <p className="truncate text-[11px] text-ink-300">
                        {bytes(d.size_bytes)} · {uploader ? (uploader.id === me.id ? "tú" : uploader.name.split(" ")[0]) : ""} · {relativeTime(parseUTC(d.created_at))}
                      </p>
                      <div className="mt-2 flex items-center gap-1">
                        <button onClick={() => openDocument(d, toast.error)} className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 hover:bg-ink-900/5 hover:text-ink-800" aria-label="Abrir">
                          <ExternalLink className="h-4 w-4" />
                        </button>
                        <button onClick={() => download(d)} className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 hover:bg-ink-900/5 hover:text-ink-800" aria-label="Descargar">
                          <Download className="h-4 w-4" />
                        </button>
                        {canEdit ? (
                          <>
                            {AI_READABLE.includes(d.mime) ? (
                              <button onClick={() => ai.read(d.id)} title="Leer con Claude" className="grid h-8 w-8 place-items-center rounded-lg text-brand-500 hover:bg-brand-50" aria-label="Leer con Claude">
                                <Sparkles className="h-4 w-4" />
                              </button>
                            ) : null}
                            <button onClick={() => setEditing(d)} className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 hover:bg-ink-900/5 hover:text-ink-800" aria-label="Editar">
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button onClick={() => del(d)} className="ml-auto grid h-8 w-8 place-items-center rounded-lg text-ink-300 hover:bg-rose-50 hover:text-rose-600" aria-label="Eliminar">
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </>
                        ) : null}
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </motion.div>
          {canEdit ? <p className="mt-4 text-center text-xs text-ink-300">También puedes arrastrar archivos a esta pantalla.</p> : null}
        </>
      )}

      {ai.element}
      <Sheet open={!!pending} onClose={() => setPending(null)} title="Subir documentos" size="sm">
        {pending ? <UploadSheet files={pending} onClose={() => setPending(null)} /> : null}
      </Sheet>
      <Sheet open={!!editing} onClose={() => setEditing(null)} title="Editar documento" size="sm">
        {editing ? <EditDocSheet key={editing.id} doc={editing} onClose={() => setEditing(null)} /> : null}
      </Sheet>
    </div>
  );
}
