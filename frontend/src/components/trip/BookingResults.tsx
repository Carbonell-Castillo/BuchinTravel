"use client";

/**
 * Lo que Claude encontró en boletos y reservaciones (vuelos, trenes, hospedajes, entradas),
 * cada uno con "Revisar y agregar". Si el vuelo o tren ya existe, solo agrega los boletos
 * por persona y vincula los archivos. Se usa en "Leer con Claude" y en el chat del asistente.
 */
import { motion } from "motion/react";
import { BedDouble, Check, type LucideIcon, Plane, TrainFront, Users } from "lucide-react";
import { useRef, useState } from "react";
import { api } from "@/lib/api";
import type { AiExtraction, AiPassenger } from "@/lib/ai";
import { datePart, fmtDate, fmtDateTime, fmtTime } from "@/lib/dates";
import { CATEGORIES } from "@/lib/theme";
import { TRAIN_MODES } from "@/lib/trains";
import type { Activity, EntityType, Flight, Lodging, Member, Train, TripBundle } from "@/lib/types";
import { IconTile } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ActivityForm, FlightForm, LodgingForm, TrainForm } from "./forms";
import { matchMember, usePassengerSaver } from "./Passengers";
import { firstName } from "@/lib/format";
import { useEditor } from "./useEditor";
import { useTrip } from "./TripContext";

export type BookingSet = Partial<Pick<AiExtraction, "flights" | "trains" | "lodgings" | "entries" | "document_ids" | "document_id">>;

type AiFlight = AiExtraction["flights"][number];
type AiTrain = NonNullable<AiExtraction["trains"]>[number];

const compact = (s: string) => s.replace(/\s+/g, "").toUpperCase();

/** ¿Ese vuelo ya está registrado? (mismo número o mismos aeropuertos, el mismo día) */
export function existingFlight(b: TripBundle, f: AiFlight): Flight | undefined {
  const day = datePart(f.depart_at);
  if (!day) return undefined;
  return b.flights.find(
    (x) => datePart(x.depart_at) === day && ((f.flight_number && x.flight_number && compact(x.flight_number) === compact(f.flight_number)) || (x.from_code === f.from_code && x.to_code === f.to_code))
  );
}

/** ¿Ese tren ya está registrado? (mismo número el mismo día, o misma hora de salida) */
export function existingTrain(b: TripBundle, t: AiTrain): Train | undefined {
  const day = datePart(t.depart_at);
  if (!day) return undefined;
  return (b.trains ?? []).find(
    (x) => datePart(x.depart_at) === day && ((t.number && x.number && compact(x.number) === compact(t.number)) || (t.depart_at && x.depart_at.slice(0, 16).replace(" ", "T") === t.depart_at.slice(0, 16)))
  );
}

const TITLES = new Set(["MR", "MRS", "MS", "MISS", "MSTR", "SR", "SRA", "SRTA"]);

/** "Bryan 8A, Sofía 8B": nombre del integrante si coincide; si no, el nombre del boleto sin títulos */
const paxLabel = (members: Member[], list?: AiPassenger[]) =>
  list?.length
    ? list
        .map((p) => {
          const m = matchMember(members, p.name);
          const raw = p.name.includes("/") ? p.name.split("/").reverse().join(" ") : p.name;
          const name = m ? firstName(m.name) : raw.split(/\s+/).filter((w) => w && !TITLES.has(w.replace(/\./g, "").toUpperCase()))[0] ?? raw;
          return [name, p.car && !p.seat.includes(p.car) ? `coche ${p.car}` : "", p.seat].filter(Boolean).join(" ");
        })
        .join(", ")
    : "";

function Row({
  icon,
  color,
  title,
  subtitle,
  done,
  onCreate,
  existing,
  onAttach,
}: {
  icon: LucideIcon;
  color: string;
  title: string;
  subtitle: string;
  done: boolean;
  onCreate: () => void;
  /** Ya existe en el viaje: solo se agregan boletos/archivos */
  existing?: boolean;
  onAttach?: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap items-center gap-3 rounded-2xl bg-sand-50 p-3 ring-1 ring-ink-900/5">
      <IconTile icon={icon} color={color} size="md" tone="white" className="h-11 w-11" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-bold text-ink-800">{title}</p>
        <p className="line-clamp-2 text-xs text-ink-400">{subtitle}</p>
        {existing && !done ? <p className="mt-0.5 text-[11px] font-bold text-sky-700">Ya está en tu viaje</p> : null}
      </div>
      {done ? (
        <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
          <Check className="h-3.5 w-3.5" /> {existing ? "Guardado" : "Agregado"}
        </span>
      ) : existing && onAttach ? (
        <Button
          size="sm"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onAttach();
            } finally {
              setBusy(false);
            }
          }}
        >
          <Users className="h-3.5 w-3.5" /> Guardar boletos
        </Button>
      ) : (
        <Button size="sm" onClick={onCreate}>
          Revisar y agregar
        </Button>
      )}
    </motion.div>
  );
}

export function BookingResults({ result, showFiles }: { result: BookingSet; showFiles?: boolean }) {
  const { data, refresh } = useTrip();
  const toast = useToast();
  const savePassengers = usePassengerSaver();
  const [done, setDone] = useState<Set<string>>(new Set());
  const linked = useRef<Set<number>>(new Set());
  const current = useRef<{ key: string; doc: number | null | undefined; passengers?: AiPassenger[] } | null>(null);
  const flightEd = useEditor<Flight>();
  const lodgingEd = useEditor<Lodging>();
  const trainEd = useEditor<Train>();
  const actEd = useEditor<Activity>();
  const [entryDocs, setEntryDocs] = useState<number[]>([]);

  const flights = result.flights ?? [];
  const trains = result.trains ?? [];
  const lodgings = result.lodgings ?? [];
  const entries = result.entries ?? [];
  const docName = (id?: number | null) => (showFiles && id ? data.documents.find((d) => d.id === id)?.label : "");

  const link = async (docId: number | null | undefined, type: EntityType, id: number) => {
    if (!docId || linked.current.has(docId)) return;
    // Un archivo que ya estaba vinculado a otra cosa no se mueve
    if (data.documents.find((d) => d.id === docId)?.entity_type) return;
    linked.current.add(docId);
    try {
      const category = type === "flights" ? "flight" : type === "lodgings" ? "lodging" : type === "activities" ? "entry" : "transport";
      await api(`files.php?id=${docId}`, { method: "PUT", body: { entity_type: type, entity_id: id, category } });
    } catch {
      /* el registro ya existe; el vínculo es opcional */
    }
  };

  /** Después de guardar desde el formulario: boletos por persona + archivo al registro */
  const savedAs = async (type: EntityType, row: unknown) => {
    const cur = current.current;
    if (cur) setDone((s) => new Set(s).add(cur.key));
    const id = (row as { id?: number })?.id;
    if (!id) return;
    if ((type === "flights" || type === "trains") && cur?.passengers?.length) {
      const own = await savePassengers(type === "flights" ? "flight" : "train", id, cur.passengers);
      own.forEach((d) => linked.current.add(d));
    }
    // Las actividades vinculan sus entradas en el propio formulario (respetando si el usuario quitó alguna)
    if (type !== "activities") await link(cur?.doc ?? result.document_id, type, id);
    await refresh();
  };

  /** Vuelo/tren que ya existe: guarda los boletos por persona y vincula el archivo */
  const attachTo = async (key: string, kind: "flight" | "train", id: number, doc: number | null | undefined, passengers?: AiPassenger[]) => {
    try {
      const own = await savePassengers(kind, id, passengers);
      own.forEach((d) => linked.current.add(d));
      await link(doc, kind === "flight" ? "flights" : "trains", id);
      await refresh();
      setDone((s) => new Set(s).add(key));
      toast.success(passengers?.length ? `Boletos guardados (${passengers.length})` : "Archivo guardado en el registro");
    } catch (e) {
      toast.error(e);
    }
  };

  return (
    <>
      <div className="flex flex-col gap-2.5">
        {flights.map((f, i) => {
          const ex = existingFlight(data, f);
          const key = `f${i}`;
          return (
            <Row
              key={key}
              icon={Plane}
              color="#0ea5e9"
              title={`${f.from_code || "?"} → ${f.to_code || "?"} ${f.flight_number ? `· ${f.flight_number}` : ""}`}
              subtitle={[f.airline, f.depart_at ? fmtDateTime(f.depart_at.replace("T", " ")) : "", paxLabel(data.members, f.passengers) || (f.seats ? `Asientos ${f.seats}` : ""), docName(f.document_id)].filter(Boolean).join(" · ")}
              done={done.has(key)}
              existing={!!ex}
              onAttach={ex ? () => attachTo(key, "flight", ex.id, f.document_id, f.passengers) : undefined}
              onCreate={() => {
                current.current = { key, doc: f.document_id, passengers: f.passengers };
                const { document_id: _d, passengers: _p, ...rest } = f;
                void _d;
                void _p;
                flightEd.openNew({ ...rest, notes: f.notes || null, depart_at: f.depart_at ?? undefined, arrive_at: f.arrive_at });
              }}
            />
          );
        })}
        {trains.map((t, i) => {
          const ex = existingTrain(data, t);
          const key = `t${i}`;
          return (
            <Row
              key={key}
              icon={TRAIN_MODES[t.mode]?.icon ?? TrainFront}
              color={TRAIN_MODES[t.mode]?.color ?? "#059669"}
              title={`${t.from_station || "?"} → ${t.to_station || "?"}${t.number ? ` · ${t.number}` : ""}`}
              subtitle={[t.operator, t.depart_at ? fmtDateTime(t.depart_at.replace("T", " ")) : "", paxLabel(data.members, t.passengers) || (t.seats ? `Asientos ${t.seats}` : ""), docName(t.document_id)].filter(Boolean).join(" · ")}
              done={done.has(key)}
              existing={!!ex}
              onAttach={ex ? () => attachTo(key, "train", ex.id, t.document_id, t.passengers) : undefined}
              onCreate={() => {
                current.current = { key, doc: t.document_id, passengers: t.passengers };
                const { document_id: _d, passengers: _p, ...rest } = t;
                void _d;
                void _p;
                trainEd.openNew({ ...rest, notes: t.notes || null, depart_at: t.depart_at ?? undefined, arrive_at: t.arrive_at });
              }}
            />
          );
        })}
        {lodgings.map((l, i) => (
          <Row
            key={`l${i}`}
            icon={BedDouble}
            color="#2563eb"
            title={l.name}
            subtitle={[l.check_in ? `Entrada ${fmtDate(l.check_in.slice(0, 10))}` : "", l.check_out ? `Salida ${fmtDate(l.check_out.slice(0, 10))}` : "", l.confirmation, docName(l.document_id)].filter(Boolean).join(" · ")}
            done={done.has(`l${i}`)}
            onCreate={() => {
              current.current = { key: `l${i}`, doc: l.document_id };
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
        {entries.map((en, i) => (
          <Row
            key={`e${i}`}
            icon={(CATEGORIES[en.category] ?? CATEGORIES.tour).icon}
            color={(CATEGORIES[en.category] ?? CATEGORIES.tour).color}
            title={en.title}
            subtitle={[en.day ? fmtDate(en.day, { weekday: "short", day: "numeric", month: "short" }) : "Sin fecha", en.start_time ? fmtTime(en.start_time) : "", en.notes, docName(en.document_id)].filter(Boolean).join(" · ")}
            done={done.has(`e${i}`)}
            onCreate={() => {
              current.current = { key: `e${i}`, doc: en.document_id };
              setEntryDocs(en.document_id ? [en.document_id] : []);
              actEd.openNew({ title: en.title, category: en.category, day: en.day ?? undefined, start_time: en.start_time, address: en.address || null, notes: en.notes || null });
            }}
          />
        ))}
      </div>
      <FlightForm key={`brf${flightEd.key}`} open={flightEd.open} onClose={flightEd.close} item={flightEd.item} onSaved={(row) => savedAs("flights", row)} />
      <TrainForm key={`brt${trainEd.key}`} open={trainEd.open} onClose={trainEd.close} item={trainEd.item} onSaved={(row) => savedAs("trains", row)} />
      <LodgingForm key={`brl${lodgingEd.key}`} open={lodgingEd.open} onClose={lodgingEd.close} item={lodgingEd.item} onSaved={(row) => savedAs("lodgings", row)} />
      <ActivityForm key={`bra${actEd.key}`} open={actEd.open} onClose={actEd.close} item={actEd.item} onSaved={(row) => savedAs("activities", row)} documentIds={entryDocs} />
    </>
  );
}

export const bookingCount = (r: BookingSet | null | undefined) => (r ? (r.flights?.length ?? 0) + (r.trains?.length ?? 0) + (r.lodgings?.length ?? 0) + (r.entries?.length ?? 0) : 0);
