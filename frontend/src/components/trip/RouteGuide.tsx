"use client";

/**
 * "Cómo llegar" de una actividad: flujo de tramos (a pie → metro → tren → …),
 * editor paso a paso y opción de que Claude lo arme desde el hotel de ese día.
 */
import Link from "next/link";
import { AnimatePresence, Reorder } from "motion/react";
import { ArrowDown, ArrowUp, Clock, ExternalLink, Flag as FlagIcon, Lightbulb, MapPin, MapPinCheck, Navigation, Pencil, Plus, Route, Share2, Signpost, Sparkles, Trash2 } from "lucide-react";
import { createElement, useState } from "react";
import { aiRoute, useAiStatus } from "@/lib/ai";
import { cn } from "@/lib/format";
import { emptyStep, fullRouteUrl, minutesLabel, parseRoute, routeMinutes, routePoints, routeShareText, type RouteGuide, type RoutePoint, type RouteStep, serializeRoute, STEP_MODES, type StepMode, stepMapsUrl, stopsRouteUrl } from "@/lib/route";
import { activityCoords, destinationOn, lodgingOn } from "@/lib/trip";
import { TripMap, type MapMarker } from "@/components/map";
import { PlaceInput } from "./PlaceInput";
import type { Activity } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/Field";
import { Sheet } from "@/components/ui/Sheet";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { useTrip } from "./TripContext";

const MODES = Object.keys(STEP_MODES) as StepMode[];

/** Resumen corto: "3 tramos · 35 min" con los íconos de cada modo */
export function RouteBadge({ raw, className }: { raw: string | null | undefined; className?: string }) {
  const g = parseRoute(raw);
  if (!g) return null;
  const mins = routeMinutes(g);
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-700 ring-1 ring-sky-100", className)}>
      <Route className="h-3 w-3" />
      {g.steps.slice(0, 4).map((s, i) => (
        <span key={i} className="inline-flex">
          {createElement(STEP_MODES[s.mode].icon, { className: "h-3 w-3" })}
        </span>
      ))}
      {mins ? <span className="ml-0.5">{minutesLabel(mins)}</span> : null}
    </span>
  );
}

/** Flujo de solo lectura */
export function RouteFlow({ guide, dest, title, city }: { guide: RouteGuide; dest: RoutePoint; title: string; city?: string | null }) {
  const toast = useToast();
  const total = routeMinutes(guide);
  const destination = dest.label;
  const pts = routePoints(guide, dest);
  // Inicio de cada tramo: la salida o el final del tramo anterior
  const starts = guide.steps.map((_, i) => pts[i] ?? null);
  const located = pts.filter((p): p is RoutePoint & { lat: number; lng: number } => p.lat != null && p.lng != null);
  const markers: MapMarker[] = [];
  if (guide.from_lat != null && guide.from_lng != null) markers.push({ id: "o", lat: guide.from_lat, lng: guide.from_lng, icon: MapPin, color: "#0f172a", title: guide.from || "Salida", kindLabel: "Salida" });
  guide.steps.forEach((s, i) => {
    if (s.lat != null && s.lng != null) markers.push({ id: `s${i}`, lat: s.lat, lng: s.lng, icon: STEP_MODES[s.mode].icon, color: STEP_MODES[s.mode].color, title: s.to || `Tramo ${i + 1}`, subtitle: [STEP_MODES[s.mode].label, s.line].filter(Boolean).join(" · "), kindLabel: `Tramo ${i + 1}`, num: i + 1 });
  });
  if (dest.lat != null && dest.lng != null && !markers.some((m) => m.lat === dest.lat && m.lng === dest.lng)) markers.push({ id: "d", lat: dest.lat, lng: dest.lng, icon: FlagIcon, color: "#f95d35", title: destination, kindLabel: "Destino" });

  const share = async () => {
    const text = routeShareText(guide, dest, title, city);
    try {
      if (navigator.share) await navigator.share({ title: `Cómo llegar a ${title}`, text });
      else {
        await navigator.clipboard.writeText(text);
        toast.success("Guía copiada: pégala en WhatsApp, notas…");
      }
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") {
        await navigator.clipboard?.writeText(text).catch(() => {});
        toast.success("Guía copiada");
      }
    }
  };

  return (
    <div className="rounded-3xl bg-sand-50 p-4 ring-1 ring-ink-900/5">
      {markers.length >= 2 ? <TripMap markers={markers} route={located.map((p) => [p.lat, p.lng] as [number, number])} className="mb-4 h-48 rounded-2xl ring-1 ring-ink-900/5" /> : null}
      {total ? (
        <p className="mb-3 flex items-center gap-1.5 text-xs font-bold text-ink-500">
          <Clock className="h-3.5 w-3.5" /> Unos {minutesLabel(total)} · {guide.steps.length} {guide.steps.length === 1 ? "tramo" : "tramos"}
        </p>
      ) : null}
      <ol className="relative">
        {/* Salida */}
        <li className="relative flex gap-3 pb-3">
          <span className="relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink-900 text-white">
            <MapPin className="h-4 w-4" />
          </span>
          <span className="absolute left-[15px] top-8 bottom-0 w-0.5 bg-ink-200" />
          <p className="flex min-w-0 items-center gap-1.5 self-center text-sm font-bold text-ink-800">
            {guide.from || guide.steps[0]?.from || "Salida"}
            {guide.from_lat != null ? <MapPinCheck className="h-3.5 w-3.5 shrink-0 text-emerald-500" aria-label="Con ubicación" /> : null}
          </p>
        </li>
        {guide.steps.map((s, i) => {
          const m = STEP_MODES[s.mode];
          return (
            <li key={i} className="relative flex gap-3 pb-3">
              <span className="relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full text-white shadow-soft" style={{ background: m.color }}>
                {createElement(m.icon, { className: "h-4 w-4" })}
              </span>
              <span className="absolute left-[15px] top-8 bottom-0 w-0.5" style={{ background: `color-mix(in srgb, ${m.color} 35%, white)` }} />
              <div className="min-w-0 flex-1 rounded-2xl bg-white px-3.5 py-2.5 ring-1 ring-ink-900/5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: m.color }}>
                      {m.label}
                      {s.minutes ? <span className="ml-1.5 font-semibold normal-case tracking-normal text-ink-400">· {minutesLabel(s.minutes)}</span> : null}
                    </p>
                    {s.line ? <p className="font-bold text-ink-900 [overflow-wrap:anywhere]">{s.line}</p> : null}
                    <p className={cn("text-sm text-ink-600 [overflow-wrap:anywhere]", s.line ? "" : "font-semibold text-ink-800")}>
                      {s.from && s.to ? (
                        <>
                          {s.from} <span className="text-ink-300">→</span> {s.to}
                        </>
                      ) : (
                        s.to || s.from
                      )}
                      {s.lat != null ? <MapPinCheck className="ml-1 inline h-3.5 w-3.5 align-[-2px] text-emerald-500" aria-label="Con ubicación" /> : null}
                    </p>
                  </div>
                  <a
                    href={stepMapsUrl(s, city, starts[i])}
                    target="_blank"
                    rel="noreferrer"
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-300 transition hover:bg-sand-100 hover:text-brand-600"
                    aria-label="Ver este tramo en Google Maps"
                    title="Ver este tramo en Google Maps"
                  >
                    <ExternalLink className="h-4 w-4" />
                  </a>
                </div>
                {s.notes ? <p className="mt-1 whitespace-pre-line text-xs text-ink-500">{s.notes}</p> : null}
              </div>
            </li>
          );
        })}
        {/* Llegada */}
        <li className="relative flex gap-3">
          <span className="relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-500 text-white">
            <FlagIcon className="h-4 w-4" />
          </span>
          <p className="min-w-0 self-center text-sm font-bold text-ink-800">{destination}</p>
        </li>
      </ol>
      {guide.tip ? (
        <p className="mt-3 flex items-start gap-1.5 rounded-2xl bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
          <Lightbulb className="mt-px h-3.5 w-3.5 shrink-0 text-amber-500" /> {guide.tip}
        </p>
      ) : null}
      {/* Llevar todo el flujo a Google Maps */}
      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        <a
          href={fullRouteUrl(guide, dest, city)}
          target="_blank"
          rel="noreferrer"
          className="flex items-center justify-center gap-1.5 rounded-2xl bg-ink-900 px-3 py-3 text-xs font-bold text-white transition hover:bg-ink-800"
          title="De la salida al destino; Google Maps muestra horarios y transbordos en vivo"
        >
          <Navigation className="h-4 w-4" /> Abrir en Google Maps
        </a>
        <a
          href={stopsRouteUrl(guide, dest, city)}
          target="_blank"
          rel="noreferrer"
          className="flex items-center justify-center gap-1.5 rounded-2xl bg-white px-3 py-3 text-xs font-bold text-ink-700 ring-1 ring-ink-900/10 transition hover:bg-sand-100"
          title="Todas las paradas del flujo en un mapa (Google Maps no permite varias paradas en transporte público)"
        >
          <Signpost className="h-4 w-4" /> Con todas las paradas
        </a>
        <button type="button" onClick={share} className="flex items-center justify-center gap-1.5 rounded-2xl bg-white px-3 py-3 text-xs font-bold text-ink-700 ring-1 ring-ink-900/10 transition hover:bg-sand-100">
          <Share2 className="h-4 w-4" /> Compartir guía
        </button>
      </div>
      {guide.steps.length > 1 && guide.steps.some((s) => s.lat == null) ? (
        <p className="mt-2 text-[11px] text-ink-400">Tip: agrega la ubicación de cada estación o parada para que el mapa y las paradas queden exactos.</p>
      ) : null}
    </div>
  );
}

/* ------------------------------- Editor ------------------------------- */

interface EditStep extends RouteStep {
  key: string;
}
let seq = 0;
const withKey = (s: RouteStep): EditStep => ({ ...s, key: `s${++seq}` });

function StepEditor({
  step,
  index,
  count,
  onChange,
  onMove,
  onRemove,
  countryCodes,
  near,
}: {
  step: EditStep;
  index: number;
  count: number;
  onChange: (s: EditStep) => void;
  onMove: (d: -1 | 1) => void;
  onRemove: () => void;
  countryCodes?: string[];
  near?: { lat: number; lng: number } | null;
}) {
  const m = STEP_MODES[step.mode];
  const set = <K extends keyof RouteStep>(k: K, v: RouteStep[K]) => onChange({ ...step, [k]: v });
  return (
    <Reorder.Item value={step} dragListener={false} className="list-none rounded-3xl bg-white p-3.5 ring-1 ring-ink-900/10">
      <div className="mb-3 flex items-center gap-2">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold text-white" style={{ background: m.color }}>
          {index + 1}
        </span>
        <span className="flex-1 text-sm font-bold text-ink-800">Tramo {index + 1}</span>
        <button type="button" onClick={() => onMove(-1)} disabled={index === 0} className="grid h-8 w-8 place-items-center rounded-full text-ink-400 hover:bg-sand-100 disabled:opacity-30" aria-label="Subir tramo">
          <ArrowUp className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => onMove(1)} disabled={index === count - 1} className="grid h-8 w-8 place-items-center rounded-full text-ink-400 hover:bg-sand-100 disabled:opacity-30" aria-label="Bajar tramo">
          <ArrowDown className="h-4 w-4" />
        </button>
        <button type="button" onClick={onRemove} className="grid h-8 w-8 place-items-center rounded-full text-rose-500 hover:bg-rose-50" aria-label="Quitar tramo">
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
      <div className="-mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1 sm:flex-wrap">
        {MODES.map((k) => {
          const mm = STEP_MODES[k];
          const on = step.mode === k;
          return (
            <button
              key={k}
              type="button"
              onClick={() => set("mode", k)}
              className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition", on ? "text-white shadow-soft" : "bg-sand-50 text-ink-600 ring-1 ring-ink-100 hover:bg-white")}
              style={on ? { background: mm.color } : undefined}
            >
              {createElement(mm.icon, { className: "h-3.5 w-3.5" })} {mm.label}
            </button>
          );
        })}
      </div>
      <div className="grid gap-2.5 sm:grid-cols-2">
        <Input label="Desde" value={step.from} onChange={(e) => set("from", e.target.value)} placeholder={index === 0 ? "Hotel" : "Estación / parada"} />
        <PlaceInput
          label="Hasta (ubicación opcional)"
          value={{ text: step.to, lat: step.lat ?? null, lng: step.lng ?? null }}
          onChange={(v) => onChange({ ...step, to: v.text, lat: v.lat, lng: v.lng })}
          placeholder="Busca la estación, parada o lugar"
          countryCodes={countryCodes}
          near={near}
        />
      </div>
      <div className="mt-2.5 grid grid-cols-[1fr_6.5rem] gap-2.5">
        <Input
          label={step.mode === "walk" ? "Indicaciones" : step.mode === "taxi" || step.mode === "car" ? "Detalle" : "Línea y dirección"}
          value={step.line}
          onChange={(e) => set("line", e.target.value)}
          placeholder={step.mode === "walk" ? "Sal por la salida A2" : step.mode === "metro" ? "Línea Ginza hacia Asakusa" : step.mode === "bus" ? "Bus 100 hacia Gion" : ""}
        />
        <Input label="Minutos" inputMode="numeric" value={step.minutes ?? ""} onChange={(e) => set("minutes", e.target.value.replace(/\D/g, "") ? Math.min(600, Number(e.target.value.replace(/\D/g, ""))) : null)} placeholder="10" />
      </div>
      <Textarea className="mt-2.5" label="Notas" rows={1} value={step.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Andén 3, transbordo, costo, pase que sirve…" />
    </Reorder.Item>
  );
}

function RouteEditorSheet({ activity, initial, open, onClose }: { activity: Activity; initial: RouteGuide | null; open: boolean; onClose: () => void }) {
  const { data, save } = useTrip();
  const toast = useToast();
  const hotel = lodgingOn(data, activity.day);
  const dest = destinationOn(data, activity.day);
  const near = activityCoords(data, activity) ?? (hotel?.lat != null && hotel?.lng != null ? { lat: hotel.lat, lng: hotel.lng } : null);
  const cc = dest?.country_code ? [dest.country_code] : undefined;
  const [from, setFrom] = useState(initial?.from ?? hotel?.name ?? "");
  const [fromAt, setFromAt] = useState<{ lat: number | null; lng: number | null }>(() =>
    initial ? { lat: initial.from_lat ?? null, lng: initial.from_lng ?? null } : { lat: hotel?.lat ?? null, lng: hotel?.lng ?? null }
  );
  const [tip, setTip] = useState(initial?.tip ?? "");
  const [steps, setSteps] = useState<EditStep[]>(() => (initial?.steps.length ? initial.steps : [emptyStep("walk", hotel?.name ?? "")]).map(withKey));
  const [busy, setBusy] = useState(false);

  const update = (i: number, s: EditStep) =>
    setSteps((prev) => {
      const next = [...prev];
      // Si cambia el "hasta" y el siguiente tramo empezaba ahí, lo mueve también
      if (next[i + 1] && (!next[i + 1].from || next[i + 1].from === prev[i].to)) next[i + 1] = { ...next[i + 1], from: s.to };
      next[i] = s;
      return next;
    });
  const move = (i: number, d: -1 | 1) =>
    setSteps((prev) => {
      const next = [...prev];
      const j = i + d;
      if (j < 0 || j >= next.length) return prev;
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const addStep = () => setSteps((prev) => [...prev, withKey(emptyStep(prev.length ? "metro" : "walk", prev[prev.length - 1]?.to ?? from))]);

  const remove = async () => {
    setBusy(true);
    try {
      await save("activities", { route: "" }, activity.id);
      toast.success("Ruta eliminada");
      onClose();
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    const raw = serializeRoute({ from, from_lat: fromAt.lat, from_lng: fromAt.lng, tip, steps: steps.map(({ key: _k, ...s }) => (void _k, s)) });
    setBusy(true);
    try {
      await save("activities", { route: raw ?? "" }, activity.id);
      toast.success(raw ? "Ruta guardada" : "Ruta eliminada");
      onClose();
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Cómo llegar"
      subtitle={`A ${activity.title}: un tramo por cada traslado (caminar, metro, tren, bus…)`}
      size="md"
      footer={
        <div className="flex items-center gap-2">
          {initial ? (
            <Button variant="ghost" size="icon" className="text-rose-600 hover:bg-rose-50 hover:text-rose-700" onClick={remove} disabled={busy} aria-label="Borrar ruta" title="Borrar ruta">
              <Trash2 className="h-5 w-5" />
            </Button>
          ) : null}
          <div className="flex-1" />
          <Button variant="secondary" onClick={onClose} className="hidden sm:inline-flex">
            Cancelar
          </Button>
          <Button onClick={submit} loading={busy} className="flex-1 sm:flex-none">
            Guardar ruta
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3 pb-2 pt-1">
        <PlaceInput
          label="Salgo desde"
          value={{ text: from, lat: fromAt.lat, lng: fromAt.lng }}
          onChange={(v) => {
            setFrom(v.text);
            setFromAt({ lat: v.lat, lng: v.lng });
          }}
          placeholder="Hotel, estación, otro lugar…"
          countryCodes={cc}
          near={near}
        />
        <Reorder.Group axis="y" values={steps} onReorder={setSteps} className="flex flex-col gap-3">
          <AnimatePresence initial={false}>
            {steps.map((s, i) => (
              <StepEditor key={s.key} step={s} index={i} count={steps.length} onChange={(x) => update(i, x)} countryCodes={cc} near={near} onMove={(d) => move(i, d)} onRemove={() => setSteps((prev) => prev.filter((x) => x.key !== s.key))} />
            ))}
          </AnimatePresence>
        </Reorder.Group>
        <button type="button" onClick={addStep} className="flex items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-ink-200 py-3 text-sm font-bold text-ink-500 transition hover:border-brand-300 hover:text-brand-600">
          <Plus className="h-4 w-4" /> Agregar tramo
        </button>
        <Textarea label="Consejo general (opcional)" rows={2} value={tip} onChange={(e) => setTip(e.target.value)} placeholder="Usa la Suica, sal 40 min antes, el último tren es a las 23:30…" />
      </div>
    </Sheet>
  );
}

/** Sección "Cómo llegar" del detalle de una actividad */
export function RouteSection({ activity, Section }: { activity: Activity; Section: (p: { title: string; icon: React.ReactNode; children: React.ReactNode; action?: React.ReactNode }) => React.ReactNode }) {
  const { data, canEdit } = useTrip();
  const toast = useToast();
  const { status } = useAiStatus(data.trip.id);
  const guide = parseRoute(activity.route);
  const [edit, setEdit] = useState<{ n: number; initial: RouteGuide | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const dest = destinationOn(data, activity.day);
  const place = activity.place_id ? data.places.find((p) => p.id === activity.place_id) : undefined;
  const at = activityCoords(data, activity);
  const destPoint: RoutePoint = { label: place?.name ?? activity.title, lat: at?.lat ?? null, lng: at?.lng ?? null };

  if (!guide && !canEdit) return null;

  const askClaude = async () => {
    setBusy(true);
    try {
      const r = await aiRoute(data.trip.id, activity.id, guide?.from);
      if (!r.steps.length) {
        toast.info("Claude no pudo armar la ruta. Agrega la dirección de la actividad e intenta de nuevo.");
        return;
      }
      // Si sale del hotel de ese día, toma su ubicación
      const hotel = lodgingOn(data, activity.day);
      const fromHotel = !!hotel && hotel.lat != null && (!r.from || r.from.toLowerCase().includes(hotel.name.toLowerCase().slice(0, 12)));
      setEdit({ n: Date.now(), initial: { from: r.from || hotel?.name || "", from_lat: fromHotel ? hotel!.lat : null, from_lng: fromHotel ? hotel!.lng : null, tip: r.tip, steps: r.steps } });
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section
      title="Cómo llegar"
      icon={<Route className="h-4 w-4" />}
      action={
        canEdit && guide ? (
          <button onClick={() => setEdit({ n: Date.now(), initial: guide })} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline">
            <Pencil className="h-3 w-3" /> Editar
          </button>
        ) : null
      }
    >
      {guide ? (
        <RouteFlow guide={guide} dest={destPoint} title={activity.title} city={dest?.city} />
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          <button
            onClick={() => setEdit({ n: Date.now(), initial: null })}
            className="flex items-center gap-3 rounded-2xl bg-sand-50 p-3.5 text-left ring-1 ring-ink-100 transition hover:bg-white hover:ring-sky-300"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-700">
              <Route className="h-5 w-5" />
            </span>
            <span>
              <span className="block text-sm font-bold text-ink-800">Armar la ruta</span>
              <span className="block text-xs text-ink-400">Tramo por tramo: caminar, metro, tren…</span>
            </span>
          </button>
          {status && !status.available ? (
            <p className="rounded-2xl bg-sand-100 p-3.5 text-xs text-ink-500">
              Con tu API key de Claude en{" "}
              <Link href="/account/" className="font-semibold text-brand-600 hover:underline">
                Mi cuenta
              </Link>{" "}
              te la arma desde tu hotel.
            </p>
          ) : (
            <button
              onClick={askClaude}
              disabled={busy || !status}
              className="flex items-center gap-3 rounded-2xl bg-[linear-gradient(135deg,#ff7a55,#c026d3)] p-3.5 text-left text-white shadow-soft disabled:opacity-80"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/20">{busy ? <Spinner className="h-5 w-5" /> : <Sparkles className="h-5 w-5" />}</span>
              <span>
                <span className="block text-sm font-bold">{busy ? "Claude arma la ruta…" : "Que Claude la arme"}</span>
                <span className="block text-xs text-white/80">Desde {lodgingOn(data, activity.day)?.name ?? "tu hotel"}; la revisas antes de guardar</span>
              </span>
            </button>
          )}
        </div>
      )}
      {canEdit && guide && status?.available ? (
        <button onClick={askClaude} disabled={busy} className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-ink-400 hover:text-brand-600">
          {busy ? <Spinner className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />} {busy ? "Claude arma otra ruta…" : "Pedir otra ruta a Claude"}
        </button>
      ) : null}
      {edit ? <RouteEditorSheet key={edit.n} activity={activity} initial={edit.initial} open onClose={() => setEdit(null)} /> : null}
    </Section>
  );
}
