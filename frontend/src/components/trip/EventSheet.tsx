"use client";

/**
 * Al tocar un vuelo, una llegada o un check-in en el itinerario se abre su boleto
 * con "cómo llegar": al aeropuerto, del aeropuerto al hotel o al hospedaje.
 */
import { BedDouble, Car, Clock, Footprints, LocateFixed, Navigation, Plane, PlaneLanding, PlaneTakeoff, Plus, Route, TrainFront } from "lucide-react";
import { createElement, useCallback, useState } from "react";
import { distanceM, fmtDistance, fmtWalk } from "@/lib/geo";
import { stationAt, trainMode, transitUrl } from "@/lib/trains";
import { TrainCard } from "./TrainBits";
import { addDays, datePart, fmtTime, parseDateTime } from "@/lib/dates";
import { directionsUrl } from "@/lib/format";
import { lodgingOn, type DayEvent } from "@/lib/trip";
import type { Flight, Lodging, Train } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { FlightCard, LodgingCard } from "./cards";
import { FlightForm, LodgingForm, TrainForm } from "./forms";
import { useEditor } from "./useEditor";
import { useTrip } from "./TripContext";

export type TripEvent = Exclude<DayEvent, { kind: "activity" }> | { kind: "stay"; time: null; lodging: Lodging; day: string };

const airportQuery = (code: string, city?: string | null) => `${code} airport ${city ?? ""}`.trim();
const at = (p: { lat: number | null; lng: number | null; address?: string | null; name?: string }) =>
  p.lat != null && p.lng != null ? `${p.lat},${p.lng}` : (p.address ?? p.name ?? "");

function mapsDir(destination: string, origin?: string | null, mode: "driving" | "transit" | "walking" = "driving") {
  const qs = new URLSearchParams({ api: "1", destination, travelmode: mode });
  if (origin) qs.set("origin", origin);
  return `https://www.google.com/maps/dir/?${qs}`;
}

function uberTo(lat: number | null, lng: number | null, label: string) {
  const qs = new URLSearchParams({ action: "setPickup", pickup: "my_location", "dropoff[nickname]": label });
  if (lat != null && lng != null) {
    qs.set("dropoff[latitude]", String(lat));
    qs.set("dropoff[longitude]", String(lng));
  } else qs.set("dropoff[formatted_address]", label);
  return `https://m.uber.com/ul/?${qs}`;
}

function RouteLink({ href, icon: Icon, label, sub, primary }: { href: string; icon: typeof Plane; label: string; sub?: string; primary?: boolean }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={
        primary
          ? "flex items-center gap-3 rounded-2xl bg-brand-500 px-4 py-3 text-white shadow-soft transition hover:bg-brand-600"
          : "flex items-center gap-3 rounded-2xl bg-white px-4 py-3 text-ink-800 ring-1 ring-ink-900/5 transition hover:bg-sand-50"
      }
    >
      <Icon className="h-5 w-5 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold">{label}</span>
        {sub ? <span className={primary ? "block truncate text-xs text-white/80" : "block truncate text-xs text-ink-400"}>{sub}</span> : null}
      </span>
      <Navigation className="h-4 w-4 shrink-0 opacity-70" />
    </a>
  );
}

/** Hospedaje del que sales para tomar el vuelo: el que hace check-out ese día o donde dormiste la noche anterior */
function lodgingBefore(lodgings: Lodging[], b: Parameters<typeof lodgingOn>[0], day: string): Lodging | undefined {
  return lodgings.find((l) => datePart(l.check_out) === day) ?? lodgingOn(b, addDays(day, -1));
}

function FlightRoute({ flight, kind }: { flight: Flight; kind: "flight-dep" | "flight-arr" }) {
  const { data, go } = useTrip();
  if (kind === "flight-dep") {
    const day = datePart(flight.depart_at)!;
    const from = lodgingBefore(data.lodgings, data, day);
    const dep = parseDateTime(flight.depart_at);
    const early = new Date(dep.getTime() - 3 * 3_600_000);
    const late = new Date(dep.getTime() - 2 * 3_600_000);
    const hhmm = (d: Date) => fmtTime(`${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`);
    const airport = airportQuery(flight.from_code, flight.from_city);
    return (
      <section className="flex flex-col gap-2.5">
        <h3 className="flex items-center gap-2 px-1 text-sm font-bold uppercase tracking-wider text-ink-400">
          <PlaneTakeoff className="h-4 w-4" /> Cómo llegar al aeropuerto
        </h3>
        <p className="flex items-start gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <Clock className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Llega a <b>{flight.from_code}</b> entre las <b>{hhmm(early)}</b> y las <b>{hhmm(late)}</b> (2–3 h antes del despegue
            {flight.terminal ? <>, terminal <b>{flight.terminal}</b></> : null}).
          </span>
        </p>
        {from ? <RouteLink primary href={mapsDir(airport, at(from))} icon={Car} label={`Desde ${from.name}`} sub={`Hasta el aeropuerto ${flight.from_code}`} /> : null}
        <RouteLink primary={!from} href={mapsDir(airport)} icon={LocateFixed} label="Desde donde estoy" sub={`Ruta al aeropuerto ${flight.from_code}${flight.from_city ? ` · ${flight.from_city}` : ""}`} />
        <RouteLink href={uberTo(null, null, airport)} icon={Car} label="Pedir Uber" sub="Al aeropuerto" />
      </section>
    );
  }

  const day = datePart(flight.arrive_at) ?? datePart(flight.depart_at)!;
  const to = data.lodgings.find((l) => datePart(l.check_in) === day) ?? lodgingOn(data, day);
  const airport = airportQuery(flight.to_code, flight.to_city);
  return (
    <section className="flex flex-col gap-2.5">
      <h3 className="flex items-center gap-2 px-1 text-sm font-bold uppercase tracking-wider text-ink-400">
        <PlaneLanding className="h-4 w-4" /> Del aeropuerto al hospedaje
      </h3>
      {to ? (
        <>
          <RouteLink primary href={mapsDir(at(to), airport, "transit")} icon={TrainFront} label={`En transporte público a ${to.name}`} sub={`Desde ${flight.to_code}${flight.arrive_at ? ` · llegas ${fmtTime(flight.arrive_at)}` : ""}`} />
          <RouteLink href={mapsDir(at(to), airport)} icon={Car} label="En taxi o auto" sub={to.address ?? to.name} />
          <RouteLink href={uberTo(to.lat, to.lng, to.address ?? to.name)} icon={Car} label="Pedir Uber al hotel" sub={to.name} />
          {to.check_in && to.check_in.length > 10 ? (
            <p className="flex items-center gap-2 px-1 text-xs font-semibold text-ink-500">
              <BedDouble className="h-3.5 w-3.5" /> Check-in desde las {fmtTime(to.check_in)}
            </p>
          ) : null}
        </>
      ) : (
        <div className="flex flex-col items-start gap-3 rounded-2xl bg-sand-100 p-4">
          <p className="text-sm text-ink-600">Aún no hay hospedaje para la noche que llegas a {flight.to_city || flight.to_code}.</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => go("hospedaje")}>
              <Plus className="h-4 w-4" /> Agregar hospedaje
            </Button>
            <a className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-brand-600 hover:bg-brand-50" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`transporte desde ${airport}`)}`} target="_blank" rel="noreferrer">
              <Navigation className="h-4 w-4" /> Cómo moverse desde el aeropuerto
            </a>
          </div>
        </div>
      )}
    </section>
  );
}

function TrainRoute({ train, kind }: { train: Train; kind: "train-dep" | "train-arr" }) {
  const { data, go } = useTrip();
  const mode = trainMode(train);
  const fromStation = stationAt(train, "from");
  const toStation = stationAt(train, "to");
  if (kind === "train-dep") {
    const day = datePart(train.depart_at)!;
    const from = lodgingBefore(data.lodgings, data, day) ?? lodgingOn(data, day);
    const dep = parseDateTime(train.depart_at);
    const by = new Date(dep.getTime() - mode.early * 60_000);
    const hhmm = `${String(by.getHours()).padStart(2, "0")}:${String(by.getMinutes()).padStart(2, "0")}`;
    return (
      <section className="flex flex-col gap-2.5">
        <h3 className="flex items-center gap-2 px-1 text-sm font-bold uppercase tracking-wider text-ink-400">
          <Navigation className="h-4 w-4" /> Cómo llegar a la estación
        </h3>
        <p className="flex items-start gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <Clock className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Llega a <b>{train.from_station}</b> a más tardar a las <b>{fmtTime(hhmm)}</b> ({mode.early} min antes)
            {train.platform ? <>, {train.mode === "ferry" ? "muelle" : "andén"} <b>{train.platform}</b></> : null}
            {train.car ? <>, coche <b>{train.car}</b></> : null}.
          </span>
        </p>
        {from ? <RouteLink primary href={mapsDir(fromStation, at(from), "transit")} icon={TrainFront} label={`Desde ${from.name}`} sub={`Hasta ${train.from_station} · transporte público`} /> : null}
        <RouteLink primary={!from} href={mapsDir(fromStation, null, "transit")} icon={LocateFixed} label="Desde donde estoy" sub={`Ruta a ${train.from_station}`} />
        <RouteLink href={uberTo(train.from_lat, train.from_lng, fromStation)} icon={Car} label="Pedir Uber a la estación" sub={train.from_station} />
        <RouteLink href={transitUrl(train)} icon={Route} label={`Ruta del ${mode.label.toLowerCase()} en Maps`} sub={`${train.from_station} → ${train.to_station}`} />
      </section>
    );
  }

  const day = datePart(train.arrive_at) ?? datePart(train.depart_at)!;
  const to = data.lodgings.find((l) => datePart(l.check_in) === day) ?? lodgingOn(data, day);
  const near = to && train.to_lat != null && train.to_lng != null && to.lat != null && to.lng != null ? distanceM({ lat: train.to_lat, lng: train.to_lng }, { lat: to.lat, lng: to.lng }) : null;
  return (
    <section className="flex flex-col gap-2.5">
      <h3 className="flex items-center gap-2 px-1 text-sm font-bold uppercase tracking-wider text-ink-400">
        {createElement(mode.arrive, { className: "h-4 w-4" })} De la estación al hospedaje
      </h3>
      {to ? (
        <>
          {near != null && near < 1800 ? (
            <RouteLink primary href={mapsDir(at(to), toStation, "walking")} icon={Footprints} label={`Caminando a ${to.name}`} sub={`${fmtDistance(near)} · ${fmtWalk(near)}`} />
          ) : null}
          <RouteLink primary={near == null || near >= 1800} href={mapsDir(at(to), toStation, "transit")} icon={TrainFront} label={`En transporte público a ${to.name}`} sub={`Desde ${train.to_station}${train.arrive_at ? ` · llegas ${fmtTime(train.arrive_at)}` : ""}`} />
          <RouteLink href={uberTo(to.lat, to.lng, to.address ?? to.name)} icon={Car} label="Pedir Uber al hotel" sub={to.address ?? to.name} />
        </>
      ) : (
        <div className="flex flex-col items-start gap-3 rounded-2xl bg-sand-100 p-4">
          <p className="text-sm text-ink-600">Aún no hay hospedaje para la noche que llegas a {train.to_city || train.to_station}.</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => go("hospedaje")}>
              <Plus className="h-4 w-4" /> Agregar hospedaje
            </Button>
            <a className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-brand-600 hover:bg-brand-50" href={mapsDir(toStation, null, "transit")} target="_blank" rel="noreferrer">
              <Navigation className="h-4 w-4" /> Ver la estación en Maps
            </a>
          </div>
        </div>
      )}
    </section>
  );
}

function LodgingRoute({ lodging, kind }: { lodging: Lodging; kind: "check-in" | "check-out" | "stay" }) {
  const { data } = useTrip();
  const dir = directionsUrl(lodging.lat, lodging.lng, lodging.address);
  const target = at(lodging);
  if (kind === "check-out") {
    // Al salir: lo siguiente suele ser un vuelo o el siguiente hospedaje
    const day = datePart(lodging.check_out);
    const flight = day ? data.flights.find((f) => datePart(f.depart_at) === day) : undefined;
    const train = day ? (data.trains ?? []).find((t) => datePart(t.depart_at) === day) : undefined;
    const next = day ? data.lodgings.find((l) => l.id !== lodging.id && datePart(l.check_in) === day) : undefined;
    if (!flight && !train && !next) return null;
    return (
      <section className="flex flex-col gap-2.5">
        <h3 className="flex items-center gap-2 px-1 text-sm font-bold uppercase tracking-wider text-ink-400">
          <Navigation className="h-4 w-4" /> Después del check-out
        </h3>
        {flight ? <RouteLink primary href={mapsDir(airportQuery(flight.from_code, flight.from_city), target)} icon={PlaneTakeoff} label={`Al aeropuerto ${flight.from_code}`} sub={`Tu vuelo sale a las ${fmtTime(flight.depart_at)}`} /> : null}
        {train ? <RouteLink primary={!flight} href={mapsDir(stationAt(train, "from"), target, "transit")} icon={trainMode(train).icon} label={`A ${train.from_station}`} sub={`Tu ${trainMode(train).label.toLowerCase()} sale a las ${fmtTime(train.depart_at)}`} /> : null}
        {next ? <RouteLink primary={!flight && !train} href={mapsDir(at(next), target, "transit")} icon={BedDouble} label={`A ${next.name}`} sub="Tu siguiente hospedaje" /> : null}
      </section>
    );
  }
  if (!dir) {
    return (
      <p className="rounded-2xl bg-sand-100 px-4 py-3 text-sm text-ink-500">
        Agrega la dirección o pega el enlace de Google Maps del hospedaje para ver cómo llegar.
      </p>
    );
  }
  const day = kind === "check-in" ? datePart(lodging.check_in) : null;
  const arrival = day ? data.flights.find((f) => datePart(f.arrive_at) === day) : undefined;
  const trainIn = day && !arrival ? (data.trains ?? []).find((t) => datePart(t.arrive_at ?? t.depart_at) === day) : undefined;
  return (
    <section className="flex flex-col gap-2.5">
      <h3 className="flex items-center gap-2 px-1 text-sm font-bold uppercase tracking-wider text-ink-400">
        <Navigation className="h-4 w-4" /> Cómo llegar
      </h3>
      {arrival ? (
        <RouteLink primary href={mapsDir(target, airportQuery(arrival.to_code, arrival.to_city), "transit")} icon={TrainFront} label={`Desde el aeropuerto ${arrival.to_code}`} sub={`Llegas a las ${arrival.arrive_at ? fmtTime(arrival.arrive_at) : "—"} · transporte público`} />
      ) : null}
      {trainIn ? (
        <RouteLink primary href={mapsDir(target, stationAt(trainIn, "to"), "transit")} icon={TrainFront} label={`Desde ${trainIn.to_station}`} sub={`Llegas a las ${trainIn.arrive_at ? fmtTime(trainIn.arrive_at) : "—"} · transporte público`} />
      ) : null}
      <RouteLink primary={!arrival && !trainIn} href={dir} icon={LocateFixed} label={kind === "stay" ? "Volver al hospedaje" : `A ${lodging.name}`} sub="Desde donde estoy" />
      <RouteLink href={mapsDir(target, null, "transit")} icon={TrainFront} label="En transporte público" sub="Desde donde estoy" />
      <RouteLink href={uberTo(lodging.lat, lodging.lng, lodging.address ?? lodging.name)} icon={Car} label="Pedir Uber" sub={lodging.address ?? lodging.name} />
      {kind === "check-in" && lodging.check_in && lodging.check_in.length > 10 ? (
        <p className="flex items-center gap-2 px-1 text-xs font-semibold text-ink-500">
          <Clock className="h-3.5 w-3.5" /> Check-in desde las {fmtTime(lodging.check_in)}
        </p>
      ) : null}
    </section>
  );
}

/** Hoja con el boleto o el hospedaje de un evento del día */
export function useEventSheet() {
  const { data, canEdit, go } = useTrip();
  const [ev, setEv] = useState<TripEvent | null>(null);
  const [open, setOpen] = useState(false);
  const flightEd = useEditor<Flight>();
  const lodgingEd = useEditor<Lodging>();
  const trainEd = useEditor<Train>();
  const openEvent = useCallback((e: TripEvent) => {
    setEv(e);
    setOpen(true);
  }, []);

  // Siempre la versión más reciente del registro (por si se editó)
  const flight = ev && "flight" in ev ? data.flights.find((f) => f.id === ev.flight.id) : undefined;
  const lodging = ev && "lodging" in ev ? data.lodgings.find((l) => l.id === ev.lodging.id) : undefined;
  const train = ev && "train" in ev ? (data.trains ?? []).find((t) => t.id === ev.train.id) : undefined;
  const isFlight = ev?.kind === "flight-dep" || ev?.kind === "flight-arr";
  const isTrain = ev?.kind === "train-dep" || ev?.kind === "train-arr";
  const tm = train ? trainMode(train) : null;

  const element = (
    <>
      <Sheet
        open={open && !!(flight || lodging || train)}
        onClose={() => setOpen(false)}
        title={isTrain ? (ev?.kind === "train-dep" ? `Tu ${tm?.label.toLowerCase() ?? "tren"}` : "Tu llegada") : isFlight ? (ev?.kind === "flight-dep" ? "Tu vuelo" : "Tu llegada") : ev?.kind === "check-in" ? "Check-in" : ev?.kind === "stay" ? "Esta noche duermes en" : "Check-out"}
        subtitle={train ? `${train.from_station} → ${train.to_station}${train.number ? ` · ${train.number}` : ""}` : flight ? `${flight.from_code} → ${flight.to_code}${flight.flight_number ? ` · ${flight.flight_number}` : ""}` : lodging?.name}
        footer={
          isTrain ? (
            <Button
              variant="secondary"
              className="w-full"
              onClick={() => {
                setOpen(false);
                go("trenes", { train: String(train!.id) });
              }}
            >
              <TrainFront className="h-4 w-4" /> Ver en Trenes
            </Button>
          ) : isFlight ? (
            <Button
              variant="secondary"
              className="w-full"
              onClick={() => {
                setOpen(false);
                go("vuelos", { flight: String(flight!.id) });
              }}
            >
              <Plane className="h-4 w-4" /> Ver en Vuelos
            </Button>
          ) : (
            <Button
              variant="secondary"
              className="w-full"
              onClick={() => {
                setOpen(false);
                go("hospedaje");
              }}
            >
              <BedDouble className="h-4 w-4" /> Ver en Hospedaje
            </Button>
          )
        }
      >
        <div className="flex flex-col gap-5">
          {flight && ev && (ev.kind === "flight-dep" || ev.kind === "flight-arr") ? (
            <>
              <div className="rounded-[30px] bg-sand-100 p-2">
                <FlightCard flight={flight} onEdit={canEdit ? () => flightEd.openEdit(flight) : undefined} />
              </div>
              <FlightRoute flight={flight} kind={ev.kind} />
            </>
          ) : null}
          {train && ev && (ev.kind === "train-dep" || ev.kind === "train-arr") ? (
            <>
              <div className="rounded-[30px] bg-sand-100 p-2">
                <TrainCard train={train} onEdit={canEdit ? () => trainEd.openEdit(train) : undefined} />
              </div>
              <TrainRoute train={train} kind={ev.kind} />
            </>
          ) : null}
          {lodging && ev && (ev.kind === "check-in" || ev.kind === "check-out" || ev.kind === "stay") ? (
            <>
              <LodgingCard lodging={lodging} onEdit={canEdit ? () => lodgingEd.openEdit(lodging) : undefined} />
              <LodgingRoute lodging={lodging} kind={ev.kind} />
            </>
          ) : null}
        </div>
      </Sheet>
      <FlightForm key={`ef${flightEd.key}`} open={flightEd.open} onClose={flightEd.close} item={flightEd.item} />
      <TrainForm key={`et${trainEd.key}`} open={trainEd.open} onClose={trainEd.close} item={trainEd.item} />
      <LodgingForm key={`el${lodgingEd.key}`} open={lodgingEd.open} onClose={lodgingEd.close} item={lodgingEd.item} />
    </>
  );

  return { openEvent, element };
}
