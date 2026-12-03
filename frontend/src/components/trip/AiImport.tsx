"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { BedDouble, Check, type LucideIcon, Plane, Sparkles } from "lucide-react";
import { IconTile } from "@/components/ui/Bits";
import { useCallback, useRef, useState } from "react";
import { api } from "@/lib/api";
import { aiExtract, useAiStatus, type AiExtraction } from "@/lib/ai";
import { fmtDateTime, fmtDate, fmtTime } from "@/lib/dates";
import { CATEGORIES } from "@/lib/theme";
import type { Activity, DocCategory, EntityType, Flight, Lodging, TripDocument } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { ACCEPT, useUploader } from "./Attachments";
import { ActivityForm, FlightForm, LodgingForm } from "./forms";
import { useEditor } from "./useEditor";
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

function Row({ icon, color, title, subtitle, done, onCreate }: { icon: LucideIcon; color: string; title: string; subtitle: string; done: boolean; onCreate: () => void }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-3 rounded-2xl bg-sand-50 p-3 ring-1 ring-ink-900/5">
      <IconTile icon={icon} color={color} size="md" tone="white" className="h-11 w-11" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-bold text-ink-800">{title}</p>
        <p className="truncate text-xs text-ink-400">{subtitle}</p>
      </div>
      {done ? (
        <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
          <Check className="h-3.5 w-3.5" /> Agregado
        </span>
      ) : (
        <Button size="sm" onClick={onCreate}>
          Revisar y agregar
        </Button>
      )}
    </motion.div>
  );
}

/**
 * Flujo "leer con IA": sube (o toma) un documento, Claude extrae vuelos,
 * hospedajes y entradas, y cada uno se agrega con su formulario prellenado.
 * El documento queda vinculado al primer registro creado.
 */
export function useAiImport() {
  const { data, refresh } = useTrip();
  const { status } = useAiStatus(data.trip.id);
  const { upload, progress } = useUploader();
  const input = useRef<HTMLInputElement>(null);
  const pendingCategory = useRef<DocCategory>("other");

  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<AiExtraction | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());
  const linked = useRef(false);

  const flightEd = useEditor<Flight>();
  const lodgingEd = useEditor<Lodging>();
  const actEd = useEditor<Activity>();
  const current = useRef<string | null>(null);

  const read = useCallback(
    async (docId: number) => {
      setOpen(true);
      setResult(null);
      setError(null);
      setDone(new Set());
      linked.current = false;
      setBusy("Claude está leyendo tu documento…");
      try {
        const r = await aiExtract(data.trip.id, docId);
        setResult(r);
        const doc = data.documents.find((d) => d.id === docId);
        if (doc?.entity_type) linked.current = true;
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(null);
      }
    },
    [data.trip.id, data.documents]
  );

  /** Elige un archivo, lo sube y lo lee con Claude */
  const pick = useCallback((category: DocCategory) => {
    pendingCategory.current = category;
    input.current?.click();
  }, []);

  const onSaved = (type: EntityType) => async (row: unknown) => {
    const key = current.current;
    if (key) setDone((s) => new Set(s).add(key));
    const id = (row as { id?: number })?.id;
    if (!linked.current && result && id) {
      linked.current = true;
      try {
        await api(`files.php?id=${result.document_id}`, { method: "PUT", body: { entity_type: type, entity_id: id } });
        await refresh();
      } catch {
        /* el registro ya se creó; el vínculo es opcional */
      }
    }
  };

  const total = result ? result.flights.length + result.lodgings.length + result.entries.length : 0;

  const element = (
    <>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          setOpen(true);
          setResult(null);
          setError(null);
          setBusy("Subiendo tu documento…");
          const docs: TripDocument[] = await upload([file], { category: pendingCategory.current });
          if (!docs.length) {
            setBusy(null);
            setOpen(false);
            return;
          }
          if (!AI_READABLE.includes(docs[0].mime)) {
            setBusy(null);
            setError("Se guardó el documento, pero Claude solo puede leer PDF y fotos JPG, PNG o WEBP.");
            return;
          }
          await read(docs[0].id);
        }}
      />
      <Sheet open={open} onClose={() => setOpen(false)} title="Leer con Claude" subtitle={result?.summary || "Convierte tus boletos y reservaciones en registros del viaje"} size="md">
        {status && !status.available ? (
          <div className="rounded-2xl bg-sand-100 p-5 text-sm text-ink-600">
            Para leer boletos con IA vincula tu API key de Claude en{" "}
            <Link href="/account/" className="font-semibold text-brand-600 hover:underline">
              Mi cuenta
            </Link>
            .
          </div>
        ) : busy ? (
          <Thinking label={progress != null ? `Subiendo… ${progress}%` : busy} />
        ) : error ? (
          <p className="rounded-2xl bg-rose-50 px-4 py-4 text-sm font-medium text-rose-700">{error}</p>
        ) : result ? (
          total ? (
            <div className="flex flex-col gap-2.5 pb-2">
              {result.flights.map((f, i) => (
                <Row
                  key={`f${i}`}
                  icon={Plane}
                  color="#0ea5e9"
                  title={`${f.from_code || "?"} → ${f.to_code || "?"} ${f.flight_number ? `· ${f.flight_number}` : ""}`}
                  subtitle={[f.airline, f.depart_at ? fmtDateTime(f.depart_at.replace("T", " ")) : "", f.seats ? `Asientos ${f.seats}` : ""].filter(Boolean).join(" · ")}
                  done={done.has(`f${i}`)}
                  onCreate={() => {
                    current.current = `f${i}`;
                    flightEd.openNew({ ...f, notes: f.notes || null, depart_at: f.depart_at ?? undefined, arrive_at: f.arrive_at });
                  }}
                />
              ))}
              {result.lodgings.map((l, i) => (
                <Row
                  key={`l${i}`}
                  icon={BedDouble}
                  color="#2563eb"
                  title={l.name}
                  subtitle={[l.check_in ? `Entrada ${fmtDate(l.check_in.slice(0, 10))}` : "", l.check_out ? `Salida ${fmtDate(l.check_out.slice(0, 10))}` : "", l.confirmation].filter(Boolean).join(" · ")}
                  done={done.has(`l${i}`)}
                  onCreate={() => {
                    current.current = `l${i}`;
                    lodgingEd.openNew({
                      name: l.name,
                      address: l.address || null,
                      check_in: l.check_in,
                      check_out: l.check_out,
                      confirmation: l.confirmation || null,
                      phone: l.phone || null,
                      cost: l.cost != null && (!l.currency || l.currency === data.trip.currency) ? l.cost : null,
                      notes: [l.notes, l.cost != null && l.currency && l.currency !== data.trip.currency ? `Costo: ${l.cost} ${l.currency}` : ""].filter(Boolean).join("\n") || null,
                    });
                  }}
                />
              ))}
              {result.entries.map((en, i) => (
                <Row
                  key={`e${i}`}
                  icon={(CATEGORIES[en.category] ?? CATEGORIES.tour).icon}
                  color={(CATEGORIES[en.category] ?? CATEGORIES.tour).color}
                  title={en.title}
                  subtitle={[en.day ? fmtDate(en.day, { weekday: "short", day: "numeric", month: "short" }) : "Sin fecha", en.start_time ? fmtTime(en.start_time) : "", en.notes].filter(Boolean).join(" · ")}
                  done={done.has(`e${i}`)}
                  onCreate={() => {
                    current.current = `e${i}`;
                    actEd.openNew({ title: en.title, category: en.category, day: en.day ?? undefined, start_time: en.start_time, address: en.address || null, notes: en.notes || null });
                  }}
                />
              ))}
              <p className="mt-1 px-1 text-xs text-ink-400">Revisa cada dato antes de guardar. El documento quedará vinculado al primer registro que agregues.</p>
            </div>
          ) : (
            <p className="rounded-2xl bg-sand-100 px-4 py-5 text-center text-sm text-ink-500">No encontré vuelos, hospedajes ni entradas en este documento.</p>
          )
        ) : null}
      </Sheet>
      <FlightForm key={`aif${flightEd.key}`} open={flightEd.open} onClose={flightEd.close} item={flightEd.item} onSaved={onSaved("flights")} />
      <LodgingForm key={`ail${lodgingEd.key}`} open={lodgingEd.open} onClose={lodgingEd.close} item={lodgingEd.item} onSaved={onSaved("lodgings")} />
      <ActivityForm key={`aia${actEd.key}`} open={actEd.open} onClose={actEd.close} item={actEd.item} onSaved={onSaved("activities")} />
    </>
  );

  return { pick, read, element, available: status?.available ?? false };
}
