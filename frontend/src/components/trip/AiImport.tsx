"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { Camera, ClipboardPaste, Files, Plus, Sparkles, Upload, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { aiExtract, useAiStatus, type AiExtraction } from "@/lib/ai";
import type { DocCategory, TripDocument } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { ACCEPT, DocIcon, useUploader } from "./Attachments";
import { bytes, cn } from "@/lib/format";
import { useToast } from "@/components/ui/Toast";
import { BookingResults, bookingCount } from "./BookingResults";
import { useTrip } from "./TripContext";

/** Formatos que Claude puede leer */
export const AI_READABLE = ["application/pdf", "image/jpeg", "image/png", "image/gif", "image/webp"];

function Thinking({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center gap-4 py-10 text-center">
      <div className="relative h-20 w-20">
        <motion.div className="absolute inset-0 rounded-3xl bg-[linear-gradient(135deg,#ff7a55,#c026d3)]" animate={{ rotate: [0, 90, 180, 270, 360] }} transition={{ duration: 6, repeat: Infinity, ease: "linear" }} />
        <div className="absolute inset-1.5 grid place-items-center rounded-[20px] bg-white">
          <motion.span animate={{ scale: [1, 1.15, 1] }} transition={{ duration: 1.4, repeat: Infinity }}>
            <Sparkles className="h-8 w-8 text-brand-500" />
          </motion.span>
        </div>
      </div>
      <p className="font-bold text-ink-800">{label}</p>
      <p className="max-w-xs text-sm text-ink-400">Esto toma unos segundos. Claude revisa fechas, horarios, códigos y confirmaciones.</p>
    </div>
  );
}

const MAX_FILES = 8;

interface Staged {
  id: string;
  file: File;
  preview: string | null;
}

/** Nombre legible para una captura pegada ("image.png" → "captura 2 dic 18.04.png") */
function nameForPasted(file: File, i: number): File {
  if (file.name && !/^image\.(png|jpe?g|gif|webp)$/i.test(file.name)) return file;
  const d = new Date();
  const ext = (file.type.split("/")[1] || "png").replace("jpeg", "jpg");
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}.${String(d.getMinutes()).padStart(2, "0")}.${String(d.getSeconds()).padStart(2, "0")}`;
  return new File([file], `Captura ${stamp}${i ? ` (${i + 1})` : ""}.${ext}`, { type: file.type });
}

const isReadable = (f: File) => AI_READABLE.includes(f.type);

/**
 * Flujo "leer con IA": eliges, arrastras o pegas uno o varios archivos (capturas, PDF, fotos),
 * Claude extrae vuelos, hospedajes y entradas, y cada uno se agrega con su formulario prellenado.
 * Cada registro queda vinculado al archivo de donde salió.
 */
export function useAiImport() {
  const { data } = useTrip();
  const toast = useToast();
  const { status } = useAiStatus(data.trip.id);
  const { upload, progress } = useUploader();
  const input = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const pendingCategory = useRef<DocCategory>("other");

  const [open, setOpen] = useState(false);
  const [staged, setStaged] = useState<Staged[]>([]);
  const [dragging, setDragging] = useState(false);
  const [result, setResult] = useState<AiExtraction | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const picking = open && !busy && !result && !error;

  const add = useCallback(
    (files: File[]) => {
      if (!files.length) return;
      setStaged((prev) => {
        const room = MAX_FILES - prev.length;
        if (files.length > room) toast.info(`Puedes leer hasta ${MAX_FILES} archivos a la vez`);
        const next = files.slice(0, Math.max(0, room)).map((f, i) => {
          const file = nameForPasted(f, prev.length + i);
          return { id: `${Date.now()}-${prev.length + i}-${file.name}`, file, preview: file.type.startsWith("image/") ? URL.createObjectURL(file) : null };
        });
        return [...prev, ...next];
      });
    },
    [toast]
  );

  const removeStaged = (id: string) =>
    setStaged((prev) => {
      const s = prev.find((x) => x.id === id);
      if (s?.preview) URL.revokeObjectURL(s.preview);
      return prev.filter((x) => x.id !== id);
    });

  const reset = useCallback(() => {
    setStaged((prev) => {
      prev.forEach((x) => x.preview && URL.revokeObjectURL(x.preview));
      return [];
    });
    setResult(null);
    setError(null);
  }, []);

  // Ctrl+V / ⌘V con la hoja abierta: pega capturas o archivos copiados
  useEffect(() => {
    if (!picking) return;
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []);
      if (!files.length) return;
      e.preventDefault();
      add(files);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [picking, add]);

  /** Botón "Pegar": lee imágenes del portapapeles (pide permiso en algunos navegadores) */
  const pasteFromClipboard = async () => {
    try {
      const items = await navigator.clipboard.read();
      const files: File[] = [];
      for (const item of items) {
        const type = item.types.find((t) => t.startsWith("image/") || t === "application/pdf");
        if (type) files.push(new File([await item.getType(type)], "image." + (type.split("/")[1] || "png"), { type }));
      }
      if (files.length) add(files);
      else toast.info("No hay ninguna captura en el portapapeles. Toma una y vuelve a intentar.");
    } catch {
      toast.info("Tu navegador no dejó leer el portapapeles. Usa Ctrl+V (⌘V en Mac) o mantén presionado para pegar.");
    }
  };

  const extract = useCallback(
    async (docIds: number[]) => {
      setResult(null);
      setError(null);
      setBusy(docIds.length > 1 ? `Claude está leyendo tus ${docIds.length} archivos…` : "Claude está leyendo tu documento…");
      try {
        setResult(await aiExtract(data.trip.id, docIds));
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(null);
      }
    },
    [data.trip.id]
  );

  /** Lee un documento que ya está guardado */
  const read = useCallback(
    async (docId: number) => {
      reset();
      setOpen(true);
      await extract([docId]);
    },
    [extract, reset]
  );

  /** Abre la hoja para elegir, arrastrar o pegar archivos */
  const pick = useCallback(
    (category: DocCategory) => {
      pendingCategory.current = category;
      reset();
      setOpen(true);
    },
    [reset]
  );

  const start = async () => {
    const files = staged.map((s) => s.file);
    if (!files.length) return;
    setBusy(files.length > 1 ? `Subiendo ${files.length} archivos…` : "Subiendo tu documento…");
    const docs: TripDocument[] = await upload(files, { category: pendingCategory.current });
    setStaged((prev) => {
      prev.forEach((x) => x.preview && URL.revokeObjectURL(x.preview));
      return [];
    });
    const readable = docs.filter((d) => AI_READABLE.includes(d.mime));
    if (!readable.length) {
      setBusy(null);
      setError(docs.length ? "Se guardaron los archivos, pero Claude solo puede leer PDF y fotos JPG, PNG o WEBP." : "No se pudo subir ningún archivo.");
      return;
    }
    if (readable.length < docs.length) toast.info(`${docs.length - readable.length} archivo(s) se guardaron sin leer (formato no compatible)`);
    await extract(readable.map((d) => d.id));
  };

  const total = bookingCount(result);
  const many = (result?.document_ids?.length ?? 1) > 1;
  const unavailable = status && !status.available;

  const onFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    add(Array.from(e.target.files ?? []));
    e.target.value = "";
  };

  const pickerBody = (
    <div className="flex flex-col gap-4">
      {unavailable ? (
        <div className="rounded-2xl bg-sand-100 p-4 text-sm text-ink-600">
          Para leer boletos con IA vincula tu API key de Claude en{" "}
          <Link href="/account/" className="font-semibold text-brand-600 hover:underline">
            Mi cuenta
          </Link>
          .
        </div>
      ) : null}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          add(Array.from(e.dataTransfer.files));
        }}
        className={cn(
          "flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed px-4 py-6 text-center transition",
          dragging ? "border-brand-400 bg-brand-50" : "border-ink-100 bg-sand-50"
        )}
      >
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-white text-brand-500 shadow-soft">
          <Upload className="h-6 w-6" />
        </span>
        <div>
          <p className="font-bold text-ink-800">Boletos, reservas o capturas</p>
          <p className="mt-0.5 text-sm text-ink-400">Hasta {MAX_FILES} a la vez · PDF, JPG, PNG o WEBP</p>
        </div>
        <div className="grid w-full max-w-sm grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => input.current?.click()}>
            <Files className="h-4.5 w-4.5 shrink-0" /> Elegir
          </Button>
          <Button variant="secondary" onClick={pasteFromClipboard}>
            <ClipboardPaste className="h-4.5 w-4.5 shrink-0" /> Pegar
          </Button>
          <Button variant="secondary" className="col-span-2 sm:hidden" onClick={() => camera.current?.click()}>
            <Camera className="h-4.5 w-4.5" /> Tomar foto
          </Button>
        </div>
        <p className="hidden text-xs text-ink-400 sm:block">
          También puedes arrastrar archivos aquí o pegar con <kbd className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] shadow-soft">Ctrl</kbd>+<kbd className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] shadow-soft">V</kbd>
        </p>
      </div>

      {staged.length ? (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          <AnimatePresence initial={false}>
            {staged.map((s) => (
              <motion.div key={s.id} layout initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} className="group relative aspect-[3/4] overflow-hidden rounded-2xl bg-sand-100 ring-1 ring-ink-900/5">
                {s.preview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.preview} alt={s.file.name} className="h-full w-full object-cover" />
                ) : (
                  <div className="grid h-full w-full place-items-center text-ink-400">
                    <DocIcon mime={s.file.type} className="h-8 w-8" />
                  </div>
                )}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2 pb-1.5 pt-5 text-white">
                  <p className="truncate text-[11px] font-semibold">{s.file.name}</p>
                  <p className="text-[10px] text-white/70">{isReadable(s.file) ? bytes(s.file.size) : "Se guarda sin leer"}</p>
                </div>
                <button onClick={() => removeStaged(s.id)} className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-black/50 text-white backdrop-blur hover:bg-black/70" aria-label={`Quitar ${s.file.name}`}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </motion.div>
            ))}
          </AnimatePresence>
          {staged.length < MAX_FILES ? (
            <button onClick={() => input.current?.click()} className="grid aspect-[3/4] place-items-center rounded-2xl border-2 border-dashed border-ink-100 text-ink-300 transition hover:border-brand-300 hover:text-brand-500" aria-label="Agregar más">
              <Plus className="h-6 w-6" />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );

  const element = (
    <>
      <input ref={input} type="file" accept={ACCEPT} multiple hidden onChange={onFiles} />
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={onFiles} />
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Leer con Claude"
        subtitle={result?.summary || "Convierte tus boletos, reservaciones y capturas en registros del viaje"}
        size="md"
        footer={
          picking ? (
            <Button className="w-full" onClick={start} disabled={!staged.length || !!unavailable}>
              <Sparkles className="h-4.5 w-4.5" /> {staged.length ? `Leer ${staged.length === 1 ? "1 archivo" : `${staged.length} archivos`} con Claude` : "Agrega al menos un archivo"}
            </Button>
          ) : result || error ? (
            <Button variant="secondary" className="w-full" onClick={() => pick(pendingCategory.current)}>
              <Plus className="h-4.5 w-4.5" /> Leer otros archivos
            </Button>
          ) : undefined
        }
      >
        {busy ? (
          <Thinking label={progress != null ? `Subiendo… ${progress}%` : busy} />
        ) : error ? (
          <p className="rounded-2xl bg-rose-50 px-4 py-4 text-sm font-medium text-rose-700">{error}</p>
        ) : result ? (
          total ? (
            <div className="flex flex-col gap-2.5 pb-2">
              <BookingResults key={result.document_ids?.join("-") ?? result.document_id} result={result} showFiles={many} />
              <p className="mt-1 px-1 text-xs text-ink-400">Revisa cada dato antes de guardar. Cada archivo queda vinculado al registro que sale de él.</p>
            </div>
          ) : (
            <p className="rounded-2xl bg-sand-100 px-4 py-5 text-center text-sm text-ink-500">No encontré vuelos, trenes, hospedajes ni entradas en {many ? "estos archivos" : "este documento"}. Quedaron guardados en Boletos.</p>
          )
        ) : (
          pickerBody
        )}
      </Sheet>
    </>
  );

  /** Abre la hoja con archivos ya elegidos (p. ej. compartidos desde otra app) */
  const pickFiles = useCallback(
    (files: File[], category: DocCategory = "other") => {
      pick(category);
      queueMicrotask(() => add(files));
    },
    [pick, add]
  );

  return { pick, pickFiles, read, element, available: status?.available ?? false };
}
