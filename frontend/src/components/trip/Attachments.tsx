"use client";

import { FileText, ImageIcon, Paperclip, Plus, Wallet } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { documentUrl, uploadFile } from "@/lib/api";
import { DOC_CATEGORIES } from "@/lib/theme";
import { docsFor } from "@/lib/trip";
import { cn } from "@/lib/format";
import type { DocCategory, EntityType, TripDocument } from "@/lib/types";
import { useToast } from "@/components/ui/Toast";
import { useTrip } from "./TripContext";

export const ACCEPT = "application/pdf,image/*,.pkpass,.heic,.heif";

/** Abre un documento en otra pestaña (compatible con Safari iOS). */
export async function openDocument(doc: Pick<TripDocument, "id">, onError?: (e: unknown) => void) {
  const w = window.open("", "_blank");
  try {
    const url = await documentUrl(doc.id);
    if (w) w.location.href = url;
    else window.location.href = url;
  } catch (e) {
    w?.close();
    onError?.(e);
  }
}

export function DocIcon({ mime, className }: { mime: string; className?: string }) {
  if (mime.startsWith("image/")) return <ImageIcon className={className} />;
  if (mime.includes("pkpass")) return <Wallet className={className} />;
  return <FileText className={className} />;
}

export function useUploader() {
  const { data, refresh } = useTrip();
  const toast = useToast();
  const [progress, setProgress] = useState<number | null>(null);

  const upload = async (files: File[], meta: { category: DocCategory; entity_type?: EntityType | null; entity_id?: number | null; label?: string }) => {
    const created: TripDocument[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const form = new FormData();
      form.append("trip_id", String(data.trip.id));
      form.append("file", f);
      form.append("category", meta.category);
      if (meta.label && files.length === 1) form.append("label", meta.label);
      if (meta.entity_type && meta.entity_id) {
        form.append("entity_type", meta.entity_type);
        form.append("entity_id", String(meta.entity_id));
      }
      try {
        created.push(await uploadFile<TripDocument>("files.php", form, (p) => setProgress(Math.round(((i + p / 100) / files.length) * 100))));
      } catch (e) {
        toast.error(`${f.name}: ${(e as Error).message}`);
      }
    }
    setProgress(null);
    if (created.length) {
      toast.success(created.length === 1 ? "Documento guardado" : `${created.length} documentos guardados`);
      await refresh();
    }
    return created;
  };

  return { upload, progress };
}

/** Chips de documentos vinculados a un vuelo/hospedaje/lugar + botón para adjuntar */
export function Attachments({
  entityType,
  entityId,
  category,
  className,
  compact,
  emptyLabel = "Adjuntar boleto",
}: {
  entityType: EntityType;
  entityId: number;
  category: DocCategory;
  className?: string;
  compact?: boolean;
  /** Texto del botón cuando aún no hay archivos */
  emptyLabel?: string;
}) {
  const { data, canEdit } = useTrip();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const { upload, progress } = useUploader();
  const docs = docsFor(data, entityType, entityId);

  if (!docs.length && !canEdit) return null;

  return (
    <div className={cn("flex min-w-0 flex-wrap items-center gap-1.5", className)} onClick={(e) => e.stopPropagation()}>
      {docs.map((d) => (
        <button
          key={d.id}
          type="button"
          onClick={() => openDocument(d, toast.error)}
          className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-700 ring-1 ring-sky-100 transition hover:bg-sky-100"
        >
          <DocIcon mime={d.mime} className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{d.label}</span>
        </button>
      ))}
      {canEdit ? (
        <>
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={progress != null}
            className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-ink-200 px-3 py-1.5 text-xs font-semibold text-ink-500 transition hover:border-brand-300 hover:text-brand-600"
          >
            {progress != null ? (
              <span>Subiendo {progress}%</span>
            ) : (
              <>
                {docs.length ? <Plus className="h-3.5 w-3.5" /> : <Paperclip className="h-3.5 w-3.5" />}
                {compact && docs.length ? "" : docs.length ? "Otro" : emptyLabel}
              </>
            )}
          </button>
          <input
            ref={input}
            type="file"
            accept={ACCEPT}
            multiple
            hidden
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (files.length) upload(files, { category, entity_type: entityType, entity_id: entityId });
            }}
          />
        </>
      ) : null}
    </div>
  );
}

/* Miniaturas: URL firmada en caché por 14 min */
const thumbCache = new Map<number, { url: string; at: number }>();
export function Thumb({ doc }: { doc: TripDocument }) {
  const [url, setUrl] = useState<string | null>(() => {
    const c = thumbCache.get(doc.id);
    return c && Date.now() - c.at < 14 * 60_000 ? c.url : null;
  });
  const isImg = doc.mime.startsWith("image/") && !doc.mime.includes("hei");
  useEffect(() => {
    if (!isImg || url) return;
    let alive = true;
    documentUrl(doc.id)
      .then((u) => {
        thumbCache.set(doc.id, { url: u, at: Date.now() });
        if (alive) setUrl(u);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [doc.id, isImg, url]);
  const cat = DOC_CATEGORIES[doc.category] ?? DOC_CATEGORIES.other;
  return (
    <div className="relative grid aspect-[4/3] place-items-center overflow-hidden bg-[linear-gradient(135deg,#f6f3ee,#ece6dc)]">
      {isImg && url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={doc.label} className="h-full w-full object-cover" loading="lazy" />
      ) : (
        <div className="flex flex-col items-center gap-1 text-ink-300">
          <cat.icon className="h-10 w-10" strokeWidth={1.7} />
          <span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider">
            <DocIcon mime={doc.mime} className="h-3.5 w-3.5" />
            {doc.mime.includes("pdf") ? "PDF" : doc.mime.includes("pkpass") ? "Wallet" : doc.mime.split("/")[1]}
          </span>
        </div>
      )}
    </div>
  );
}
