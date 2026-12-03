"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { CalendarDays, Camera, Check, Clock, Copy, ExternalLink, Link2, MapPin, Pencil, Sparkles, Star, Ticket, Trash2, UploadCloud, Wallet } from "lucide-react";
import { photoCreditUrl, usePlacePhoto } from "@/lib/covers";
import { useCallback, useRef, useState } from "react";
import { aiPlaceInfo, useAiStatus, type AiPlaceInfo } from "@/lib/ai";
import { countryName } from "@/lib/countries";
import { diffDays, fmtDayLong, fmtTime, todayISO } from "@/lib/dates";
import { CATEGORIES } from "@/lib/theme";
import { activityAddress, activityCoords, activityDocs, destinationOn, lodgingOn, tripDays } from "@/lib/trip";
import { cn, money } from "@/lib/format";
import type { Activity } from "@/lib/types";
import { Flag } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { Markdown } from "@/components/ui/Markdown";
import { Sheet } from "@/components/ui/Sheet";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { TripMap } from "@/components/map";
import { ACCEPT, DocIcon, openDocument, Thumb, useUploader } from "./Attachments";
import { ActivityForm } from "./forms";
import { RouteSection } from "./RouteGuide";
import { useEditor } from "./useEditor";
import { useTrip } from "./TripContext";

function Section({ title, icon, children, action }: { title: string; icon: React.ReactNode; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="mt-6">
      <div className="mb-2.5 flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-ink-400">
          {icon} {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Entries({ activity }: { activity: Activity }) {
  const { data, canEdit } = useTrip();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const { upload, progress } = useUploader();
  const docs = activityDocs(data, activity);

  return (
    <Section
      title="Entradas y boletos"
      icon={<Ticket className="h-4 w-4" />}
      action={
        canEdit && docs.length ? (
          <button onClick={() => input.current?.click()} className="text-xs font-semibold text-brand-600 hover:underline">
            + Agregar
          </button>
        ) : null
      }
    >
      {docs.length ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {docs.map((d) => (
            <motion.button
              key={d.id}
              whileTap={{ scale: 0.97 }}
              onClick={() => openDocument(d, toast.error)}
              className="group flex items-center gap-3 overflow-hidden rounded-2xl bg-[linear-gradient(135deg,#0f172a,#1e293b)] p-2 pr-4 text-left text-white shadow-lift"
            >
              <div className="w-20 shrink-0 overflow-hidden rounded-xl bg-white">
                <Thumb doc={d} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">{d.label}</p>
                <p className="flex items-center gap-1 text-xs text-white/60">
                  <DocIcon mime={d.mime} className="h-3.5 w-3.5" /> {d.entity_type === "places" ? "Del lugar" : "Entrada"}
                </p>
                <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-brand-500 px-2.5 py-1 text-[11px] font-bold">
                  Abrir <ExternalLink className="h-3 w-3" />
                </span>
              </div>
            </motion.button>
          ))}
        </div>
      ) : canEdit ? (
        <button
          onClick={() => input.current?.click()}
          disabled={progress != null}
          className="flex w-full flex-col items-center gap-1.5 rounded-2xl border-2 border-dashed border-ink-200 px-4 py-6 text-center transition hover:border-brand-300 hover:bg-brand-50/40"
        >
          {progress != null ? <Spinner className="h-6 w-6 text-brand-500" /> : <UploadCloud className="h-7 w-7 text-brand-500" />}
          <span className="text-sm font-bold text-ink-700">{progress != null ? `Subiendo ${progress}%` : "Agrega tu entrada"}</span>
          <span className="text-xs text-ink-400">PDF, foto o pase de Wallet. Lo abres con un toque al llegar.</span>
        </button>
      ) : (
        <p className="rounded-2xl bg-sand-100 px-4 py-4 text-sm text-ink-400">Sin entradas registradas.</p>
      )}
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) upload(files, { category: "entry", entity_type: "activities", entity_id: activity.id, label: files.length === 1 ? `Entrada · ${activity.title}` : undefined });
        }}
      />
    </Section>
  );
}

function AiInfo({ activity }: { activity: Activity }) {
  const { data, canEdit, save } = useTrip();
  const toast = useToast();
  const { status } = useAiStatus(data.trip.id);
  const [info, setInfo] = useState<AiPlaceInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  const ask = async () => {
    setBusy(true);
    try {
      setInfo(await aiPlaceInfo(data.trip.id, { activity_id: activity.id }));
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  const saveToNotes = async () => {
    if (!info) return;
    const notes = [activity.notes, `Info de Claude:\n${info.text}`].filter(Boolean).join("\n\n");
    try {
      await save("activities", { notes }, activity.id);
      setSaved(true);
      toast.success("Guardado en las notas de la actividad");
    } catch (e) {
      toast.error(e);
    }
  };

  return (
    <Section title="Información y consejos" icon={<Sparkles className="h-4 w-4" />}>
      <AnimatePresence mode="wait">
        {info ? (
          <motion.div key="info" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="rounded-3xl bg-[linear-gradient(135deg,#fff7ed,#fdf2f8)] p-5 ring-1 ring-brand-100">
            <Markdown text={info.text} />
            {info.sources.length ? (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {info.sources.map((s) => (
                  <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="max-w-[14rem] truncate rounded-full bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-ink-500 ring-1 ring-ink-900/5 hover:text-ink-900">
                    <Link2 className="mr-1 inline h-3 w-3 align-[-2px]" />
                    {s.title}
                  </a>
                ))}
              </div>
            ) : null}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {canEdit ? (
                <Button size="sm" variant="secondary" onClick={saveToNotes} disabled={saved}>
                  {saved ? "Guardado ✓" : "Guardar en notas"}
                </Button>
              ) : null}
              <Button size="sm" variant="ghost" onClick={ask} loading={busy}>
                Actualizar
              </Button>
              <span className="ml-auto text-[11px] text-ink-400">{info.web ? "Con búsqueda web · " : ""}verifica horarios antes de ir</span>
            </div>
          </motion.div>
        ) : status && !status.available ? (
          <div key="nokey" className="rounded-2xl bg-sand-100 p-4 text-sm text-ink-500">
            Vincula tu API key de Claude en{" "}
            <Link href="/account/" className="font-semibold text-brand-600 hover:underline">
              Mi cuenta
            </Link>{" "}
            para ver horarios, precios, cómo llegar y consejos de este lugar.
          </div>
        ) : (
          <motion.button
            key="ask"
            whileTap={{ scale: 0.98 }}
            onClick={ask}
            disabled={busy || !status}
            className="flex w-full items-center gap-3 rounded-2xl bg-[linear-gradient(135deg,#ff7a55,#c026d3)] p-4 text-left text-white shadow-lift disabled:opacity-80"
          >
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/20">{busy ? <Spinner className="h-5 w-5" /> : <Sparkles className="h-5 w-5" />}</span>
            <span>
              <span className="block font-bold">{busy ? "Claude está investigando…" : "Pregúntale a Claude por este lugar"}</span>
              <span className="block text-xs text-white/80">Horario, precio, si hay que reservar, cómo llegar y consejos</span>
            </span>
          </motion.button>
        )}
      </AnimatePresence>
    </Section>
  );
}

/* ------------------------------ Encabezado ------------------------------ */

const PHOTO_CATEGORIES = new Set(["sight", "museum", "nature", "tour", "shopping"]);

function ActivityHero({ activity: a, placeName, when, dayIndex }: { activity: Activity; placeName: string | null; when: string; dayIndex: number }) {
  const { data } = useTrip();
  const cat = CATEGORIES[a.category] ?? CATEGORIES.other;
  const dest = destinationOn(data, a.day);
  const today = todayISO();
  // Foto real solo cuando hay un lugar concreto (vinculado o de tipo atracción, museo, naturaleza…)
  const query = placeName ?? (PHOTO_CATEGORIES.has(a.category) ? a.title : null);
  const photo = usePlacePhoto(query, dest?.city ?? null);
  const time = a.start_time ? fmtTime(a.start_time) + (a.end_time ? " – " + fmtTime(a.end_time) : "") : null;
  const chip = "inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1.5 ring-1 ring-white/20 backdrop-blur-md";

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="relative mb-3 flex min-h-52 flex-col justify-end overflow-hidden rounded-[28px] p-5 text-white shadow-soft sm:mt-6 sm:min-h-60 sm:p-6"
      style={{
        background: photo
          ? 'linear-gradient(to top, rgb(15 23 42 / .88), rgb(15 23 42 / .35) 55%, rgb(15 23 42 / .08)), url("' + photo.replace(/"/g, "%22") + '") center / cover no-repeat, ' + cat.color
          : "linear-gradient(135deg, " + cat.color + ", color-mix(in srgb, " + cat.color + " 55%, #0f172a))",
      }}
    >
      {photo ? (
        <a
          href={photoCreditUrl(photo)}
          target="_blank"
          rel="noreferrer"
          title="Foto: Wikimedia Commons (autor y licencia)"
          aria-label="Crédito de la foto"
          className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full bg-black/30 text-white/85 backdrop-blur transition hover:bg-black/50 sm:right-16"
        >
          <Camera className="h-4 w-4" />
        </a>
      ) : (
        <>
          <div className="absolute inset-0 opacity-15 [background-image:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:18px_18px]" />
          <cat.icon className="absolute -right-6 -top-6 h-44 w-44 text-white/15" strokeWidth={1.3} />
        </>
      )}

      <div className="relative flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-2.5 py-1 text-xs font-bold ring-1 ring-white/25 backdrop-blur-md">
          <cat.icon className="h-3.5 w-3.5" /> {cat.label}
        </span>
        <span className={cn("rounded-full px-2.5 py-1 text-xs font-bold backdrop-blur-md", a.day === today ? "bg-brand-500" : "bg-white/20 ring-1 ring-white/25")}>{when}</span>
      </div>
      <h2 className={cn("relative mt-2 font-display text-3xl font-bold leading-tight drop-shadow sm:text-4xl", a.done ? "line-through decoration-white/60" : "")}>{a.title}</h2>
      {placeName && placeName !== a.title ? (
        <p className="relative mt-0.5 flex items-center gap-1 text-sm font-semibold text-white/85">
          <MapPin className="h-3.5 w-3.5" /> {placeName}
        </p>
      ) : null}
      <div className="relative mt-3 flex flex-wrap items-center gap-2 text-sm font-semibold">
        <span className={chip}>
          <CalendarDays className="h-4 w-4" />
          {dayIndex >= 0 ? "Día " + (dayIndex + 1) + " · " : ""}
          {fmtDayLong(a.day)}
        </span>
        {time ? (
          <span className={chip}>
            <Clock className="h-4 w-4" /> {time}
          </span>
        ) : null}
        {dest ? (
          <span className={chip}>
            <Flag code={dest.country_code} size={12} /> {dest.city || countryName(dest.country_code)}
          </span>
        ) : null}
      </div>
    </motion.div>
  );
}

function DoneToggle({ done, disabled, onToggle }: { done: boolean; disabled: boolean; onToggle: () => void }) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.98 }}
      disabled={disabled}
      onClick={onToggle}
      className={cn(
        "mb-2 flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left transition disabled:opacity-60",
        done ? "bg-emerald-50 ring-1 ring-emerald-200" : "bg-sand-50 ring-1 ring-ink-100 hover:bg-white hover:ring-emerald-300"
      )}
    >
      <motion.span
        key={String(done)}
        initial={{ scale: 0.6 }}
        animate={{ scale: 1 }}
        className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-full", done ? "bg-emerald-500 text-white" : "border-2 border-ink-200 text-transparent")}
      >
        <Check className="h-5 w-5" strokeWidth={3} />
      </motion.span>
      <span className="min-w-0 flex-1">
        <span className={cn("block font-bold", done ? "text-emerald-800" : "text-ink-800")}>{done ? "¡Hecho!" : "¿Ya lo hicieron?"}</span>
        <span className={cn("block text-xs", done ? "text-emerald-700/80" : "text-ink-400")}>{done ? "Toca para desmarcarlo" : "Márcalo como hecho y avanza el progreso del día"}</span>
      </span>
    </motion.button>
  );
}

export function ActivityDetail({ activityId, open, onClose, onEdit }: { activityId: number | null; open: boolean; onClose: () => void; onEdit: (a: Activity) => void }) {
  const { data, canEdit, toggle, remove, go } = useTrip();
  const toast = useToast();
  const a = data.activities.find((x) => x.id === activityId);
  const days = tripDays(data);

  if (!a) return <Sheet open={false} onClose={onClose}>{null}</Sheet>;

  const cat = CATEGORIES[a.category] ?? CATEGORIES.other;
  const place = a.place_id ? data.places.find((p) => p.id === a.place_id) : undefined;
  const coords = activityCoords(data, a);
  const address = activityAddress(data, a);
  const hotel = lodgingOn(data, a.day);
  const dayIndex = days.indexOf(a.day);
  const today = todayISO();
  const when = a.day === today ? "Hoy" : a.day < today ? "Ya pasó" : diffDays(today, a.day) === 1 ? "Mañana" : `En ${diffDays(today, a.day)} días`;
  const target = coords ? `${coords.lat},${coords.lng}` : address ? encodeURIComponent(address) : null;

  return (
    <Sheet open={open} onClose={onClose} size="lg">
      {/* Encabezado */}
      <ActivityHero activity={a} placeName={place?.name ?? null} when={when} dayIndex={dayIndex} />
      <DoneToggle done={a.done} disabled={!canEdit} onToggle={() => toggle("activities", a.id, "done", !a.done)} />

      <Entries activity={a} />

      {/* Ubicación */}
      {coords || address ? (
        <Section title="Ubicación" icon={<MapPin className="h-4 w-4" />}>
          {coords ? (
            <TripMap
              markers={[{ id: "a", lat: coords.lat, lng: coords.lng, icon: cat.icon, color: cat.color, title: place?.name ?? a.title, subtitle: address ?? undefined, kindLabel: cat.label }]}
              className="h-44 rounded-2xl ring-1 ring-ink-900/5"
            />
          ) : null}
          {address ? (
            <div className="mt-2.5 flex items-start justify-between gap-2 text-sm text-ink-600">
              <p className="flex items-start gap-1.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-ink-300" /> {address}
              </p>
              <button
                onClick={() => navigator.clipboard?.writeText(address).then(() => toast.success("Dirección copiada"))}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-300 hover:bg-ink-900/5 hover:text-ink-700"
                aria-label="Copiar dirección"
              >
                <Copy className="h-4 w-4" />
              </button>
            </div>
          ) : null}
          {target ? (
            <div className="mt-3 grid grid-cols-3 gap-2">
              {[
                { label: "Google Maps", href: `https://www.google.com/maps/dir/?api=1&destination=${target}` },
                { label: "Apple Maps", href: `https://maps.apple.com/?daddr=${target}` },
                { label: "Waze", href: coords ? `https://waze.com/ul?ll=${coords.lat},${coords.lng}&navigate=yes` : `https://waze.com/ul?q=${target}&navigate=yes` },
              ].map((l) => (
                <a key={l.label} href={l.href} target="_blank" rel="noreferrer" className="rounded-2xl bg-ink-900 px-2 py-3 text-center text-xs font-bold text-white transition hover:bg-ink-800">
                  {l.label}
                </a>
              ))}
            </div>
          ) : null}
          {hotel ? <p className="mt-2 text-xs text-ink-400">Esa noche duermen en {hotel.name}.</p> : null}
        </Section>
      ) : null}

      {/* Cómo llegar: flujo de traslados */}
      <RouteSection activity={a} Section={Section} />

      {/* Lugar vinculado */}
      {place ? (
        <Section title="El lugar" icon={<Star className="h-4 w-4" />}>
          <div className="rounded-2xl bg-sand-100 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 font-bold text-ink-900">
                  {place.must_go ? <Star className="h-4 w-4 shrink-0 fill-amber-400 text-amber-400" /> : null}
                  {place.name}
                </p>
                <p className="text-xs font-medium text-ink-400">
                  {CATEGORIES[place.category]?.label}
                  {place.price_level ? ` · ${"$".repeat(place.price_level)}` : ""}
                  {place.visited ? " · visitado" : ""}
                  {place.rating ? ` · ${"★".repeat(place.rating)}` : ""}
                </p>
              </div>
              <button onClick={() => go("lugares")} className="shrink-0 text-xs font-semibold text-brand-600 hover:underline">
                Ver lugares
              </button>
            </div>
            {place.notes ? <p className="mt-2 whitespace-pre-line text-sm text-ink-600">{place.notes}</p> : null}
            {place.url ? (
              <a href={place.url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:underline">
                <ExternalLink className="h-3.5 w-3.5" /> Sitio / reseñas
              </a>
            ) : null}
          </div>
        </Section>
      ) : null}

      {a.notes || a.cost != null ? (
        <Section title="Notas" icon={<Wallet className="h-4 w-4" />}>
          {a.cost != null ? <p className="mb-2 text-sm font-semibold text-ink-700">Costo aprox.: {money(a.cost, data.trip.currency)}</p> : null}
          {a.notes ? <Markdown text={a.notes} className="text-sm" /> : null}
        </Section>
      ) : null}

      <AiInfo activity={a} />

      {canEdit ? (
        <div className="mt-7 flex gap-2 border-t border-ink-900/5 pt-4">
          <Button
            variant="ghost"
            size="icon"
            className="text-rose-600 hover:bg-rose-50"
            onClick={async () => {
              if (await remove("activities", a.id, `la actividad «${a.title}»`)) onClose();
            }}
            aria-label="Eliminar"
          >
            <Trash2 className="h-5 w-5" />
          </Button>
          <Button variant="secondary" className="flex-1" onClick={() => onEdit(a)}>
            <Pencil className="h-4 w-4" /> Editar actividad
          </Button>
        </div>
      ) : null}
    </Sheet>
  );
}

/** Detalle + edición de actividades, listo para usarse en cualquier vista. */
export function useActivityDetail() {
  const [state, setState] = useState<{ id: number | null; open: boolean }>({ id: null, open: false });
  const ed = useEditor<Activity>();
  const openDetail = useCallback((a: Activity | number) => setState({ id: typeof a === "number" ? a : a.id, open: true }), []);
  const close = useCallback(() => setState((s) => ({ ...s, open: false })), []);
  const element = (
    <>
      <ActivityDetail
        activityId={state.id}
        open={state.open}
        onClose={close}
        onEdit={(a) => {
          close();
          ed.openEdit(a);
        }}
      />
      <ActivityForm key={`detail-${ed.key}`} open={ed.open} onClose={ed.close} item={ed.item} />
    </>
  );
  return { openDetail, element };
}
