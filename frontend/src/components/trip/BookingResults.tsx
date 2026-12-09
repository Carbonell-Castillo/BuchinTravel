"use client";

/**
 * Lo que Claude encontró en boletos y reservaciones (vuelos, trenes, hospedajes, entradas),
 * cada uno con "Revisar y agregar". Si el vuelo o tren ya existe, solo agrega los boletos
 * por persona y vincula los archivos. Se usa en "Leer con Claude" y en el chat del asistente.
 */
import { motion } from "motion/react";
import { BedDouble, Check, type LucideIcon, Plane, Plus, Receipt, TrainFront, Users } from "lucide-react";
import { useRef, useState } from "react";
import { api } from "@/lib/api";
import type { AiExtraction, AiPassenger, AiPrice } from "@/lib/ai";
import { datePart, fmtDate, fmtDateTime, fmtTime, todayISO } from "@/lib/dates";
import { guessExpenseCategory } from "@/lib/guess";
import { CATEGORIES, EXPENSE_CATEGORIES } from "@/lib/theme";
import { TRAIN_MODES } from "@/lib/trains";
import type { Activity, EntityType, Expense, ExpenseCategory, Flight, Lodging, Member, Train, TripBundle } from "@/lib/types";
import { IconTile } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ActivityForm, ExpenseForm, FlightForm, LodgingForm, TrainForm } from "./forms";
import { matchMember, passengersSaved, usePassengerSaver } from "./Passengers";
import { firstName, money } from "@/lib/format";
import { useEditor } from "./useEditor";
import { useTrip } from "./TripContext";

export type BookingSet = Partial<Pick<AiExtraction, "flights" | "trains" | "lodgings" | "entries" | "expenses" | "document_ids" | "document_id">>;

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
  price,
  expenseState,
  onExpense,
  createLabel,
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
  /** Total pagado que aparece en el boleto/reserva: se puede registrar como gasto */
  price?: AiPrice | null;
  expenseState?: "new" | "done" | "exists";
  onExpense?: () => void;
  createLabel?: string;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap items-center gap-3 rounded-2xl bg-sand-50 p-3 ring-1 ring-ink-900/5">
      <IconTile icon={icon} color={color} size="md" tone="white" className="h-11 w-11" />
      {/* En pantallas angostas el botón baja a su propia línea en vez de cortar el título */}
      <div className="min-w-[10rem] flex-1">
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
          {createLabel ?? "Revisar y agregar"}
        </Button>
      )}
      {price && onExpense ? (
        <div className="flex basis-full flex-wrap items-center gap-2 rounded-xl bg-white px-3 py-2 text-xs ring-1 ring-ink-900/5">
          <Receipt className="h-4 w-4 shrink-0 text-ink-300" />
          <span className="min-w-[7rem] flex-1 font-semibold text-ink-600">
            Pagado <b className="text-ink-900">{money(price.amount, price.currency)}</b>
            {price.paid_on ? <span className="text-ink-400"> · {fmtDate(price.paid_on, { day: "numeric", month: "short" })}</span> : null}
          </span>
          {expenseState === "done" ? (
            <span className="inline-flex shrink-0 items-center gap-1 font-bold text-emerald-700">
              <Check className="h-3.5 w-3.5" /> En gastos
            </span>
          ) : (
            <button onClick={onExpense} className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-full bg-ink-900 px-3 py-1.5 font-bold text-white transition hover:bg-ink-800">
              <Plus className="h-3.5 w-3.5" /> {expenseState === "exists" ? "Agregar de todos modos" : "Agregar a gastos"}
            </button>
          )}
        </div>
      ) : null}
      {price && onExpense && expenseState === "exists" ? <p className="-mt-1 basis-full px-1 text-[11px] text-amber-700">Ya tienes un gasto con ese mismo monto; revisa que no se duplique.</p> : null}
    </motion.div>
  );
}

/** Categoría de gasto que corresponde a cada tipo de reserva */
const EXPENSE_OF = { flights: "flights", trains: "transport", lodgings: "lodging", entries: "activities" } as const;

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
  // Gastos: el total pagado de cada boleto/reserva/recibo
  const expEd = useEditor<Expense>();
  const expKey = useRef<string | null>(null);
  const expenseState = (key: string, p?: AiPrice | null): "new" | "done" | "exists" =>
    !p ? "new" : done.has("x:" + key) ? "done" : data.expenses.some((e) => e.currency === p.currency && Math.abs(e.amount - p.amount) < 0.01) ? "exists" : "new";
  const openExpense = (key: string, p: AiPrice, title: string, category: ExpenseCategory) => {
    expKey.current = key;
    expEd.openNew({ title: (p.concept || title).slice(0, 160), amount: p.amount, currency: p.currency, category, spent_on: p.paid_on ?? todayISO(), notes: "Leído del boleto con Claude" });
  };
  const looseExpenses = result.expenses ?? [];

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

  /**
   * ¿Lo de este archivo ya está guardado en ese vuelo/tren? Se calcula con los datos del viaje (no solo con
   * lo que se tocó en esta pantalla), así al volver al chat o recargar no reaparece "Guardar boletos".
   */
  const alreadySaved = (kind: "flight" | "train", type: EntityType, id: number, doc: number | null | undefined, passengers?: AiPassenger[]) => {
    if (passengers?.length) return passengersSaved(data, kind, id, passengers);
    const d = doc ? data.documents.find((x) => x.id === doc) : undefined;
    return !!d && d.entity_type === type && d.entity_id === id;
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
              done={done.has(key) || (!!ex && alreadySaved("flight", "flights", ex.id, f.document_id, f.passengers))}
              existing={!!ex}
              onAttach={ex ? () => attachTo(key, "flight", ex.id, f.document_id, f.passengers) : undefined}
              price={f.price}
              expenseState={expenseState(key, f.price)}
              onExpense={f.price ? () => openExpense(key, f.price!, `Vuelo ${f.from_code} → ${f.to_code}`, EXPENSE_OF.flights) : undefined}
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
              done={done.has(key) || (!!ex && alreadySaved("train", "trains", ex.id, t.document_id, t.passengers))}
              existing={!!ex}
              onAttach={ex ? () => attachTo(key, "train", ex.id, t.document_id, t.passengers) : undefined}
              price={t.price}
              expenseState={expenseState(key, t.price)}
              onExpense={t.price ? () => openExpense(key, t.price!, `${t.number || "Tren"} ${t.from_station} → ${t.to_station}`, EXPENSE_OF.trains) : undefined}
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
            price={l.price ?? (l.cost != null && l.currency ? { amount: l.cost, currency: l.currency, paid_on: null, concept: `Hospedaje ${l.name}`, document_id: l.document_id ?? null } : null)}
            expenseState={expenseState(`l${i}`, l.price ?? (l.cost != null && l.currency ? { amount: l.cost, currency: l.currency, paid_on: null, concept: "", document_id: null } : null))}
            onExpense={
              l.price || (l.cost != null && l.currency)
                ? () => openExpense(`l${i}`, l.price ?? { amount: l.cost!, currency: l.currency, paid_on: null, concept: `Hospedaje ${l.name}`, document_id: null }, `Hospedaje ${l.name}`, EXPENSE_OF.lodgings)
                : undefined
            }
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
            price={en.price}
            expenseState={expenseState(`e${i}`, en.price)}
            onExpense={en.price ? () => openExpense(`e${i}`, en.price!, `Entradas ${en.title}`, EXPENSE_OF.entries) : undefined}
            onCreate={() => {
              current.current = { key: `e${i}`, doc: en.document_id };
              setEntryDocs(en.document_id ? [en.document_id] : []);
              actEd.openNew({ title: en.title, category: en.category, day: en.day ?? undefined, start_time: en.start_time, address: en.address || null, notes: en.notes || null });
            }}
          />
        ))}
        {looseExpenses.map((p, i) => {
          const key = `o${i}`;
          const cat = guessExpenseCategory(p.concept) ?? "other";
          return (
            <Row
              key={key}
              icon={EXPENSE_CATEGORIES[cat].icon}
              color={EXPENSE_CATEGORIES[cat].color}
              title={p.concept || "Gasto"}
              subtitle={[money(p.amount, p.currency), p.paid_on ? fmtDate(p.paid_on, { day: "numeric", month: "short" }) : "", EXPENSE_CATEGORIES[cat].label, docName(p.document_id)].filter(Boolean).join(" · ")}
              done={done.has("x:" + key)}
              createLabel={expenseState(key, p) === "exists" ? "Agregar de todos modos" : "Agregar a gastos"}
              onCreate={() => openExpense(key, p, p.concept || "Gasto", cat)}
            />
          );
        })}
      </div>
      <ExpenseForm
        key={`bre${expEd.key}`}
        open={expEd.open}
        onClose={expEd.close}
        item={expEd.item}
        onSaved={() => {
          const k = expKey.current;
          if (k) setDone((s) => new Set(s).add("x:" + k));
        }}
      />
      <FlightForm key={`brf${flightEd.key}`} open={flightEd.open} onClose={flightEd.close} item={flightEd.item} onSaved={(row) => savedAs("flights", row)} />
      <TrainForm key={`brt${trainEd.key}`} open={trainEd.open} onClose={trainEd.close} item={trainEd.item} onSaved={(row) => savedAs("trains", row)} />
      <LodgingForm key={`brl${lodgingEd.key}`} open={lodgingEd.open} onClose={lodgingEd.close} item={lodgingEd.item} onSaved={(row) => savedAs("lodgings", row)} />
      <ActivityForm key={`bra${actEd.key}`} open={actEd.open} onClose={actEd.close} item={actEd.item} onSaved={(row) => savedAs("activities", row)} documentIds={entryDocs} />
    </>
  );
}

export const bookingCount = (r: BookingSet | null | undefined) => (r ? (r.flights?.length ?? 0) + (r.trains?.length ?? 0) + (r.lodgings?.length ?? 0) + (r.entries?.length ?? 0) + (r.expenses?.length ?? 0) : 0);
