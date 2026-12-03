"use client";

import { motion } from "motion/react";
import { BedDouble, Link2, LocateFixed, Navigation, Phone, Plus, Sparkles } from "lucide-react";
import { nights } from "@/lib/dates";
import { money } from "@/lib/format";
import type { Lodging } from "@/lib/types";
import { EmptyState, Flag, itemVariants, listVariants, SectionHeader } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { LodgingCard, lodgingStatus } from "../cards";
import { useGeo } from "../Geo";
import { datePart, fmtDate, todayISO, tripPhase } from "@/lib/dates";
import { countryName } from "@/lib/countries";
import { distanceM, fmtDistance, fmtWalk } from "@/lib/geo";
import { destinationOn, lodgingOn } from "@/lib/trip";
import { parseBookingLink } from "@/lib/booking";
import { useToast } from "@/components/ui/Toast";
import { directionsUrl } from "@/lib/format";
import { buttonClass } from "@/components/ui/Button";
import { LodgingForm } from "../forms";
import { useEditor } from "../useEditor";
import { useAiImport } from "../AiImport";
import { useTrip } from "../TripContext";

const GROUPS = [
  { key: "now" as const, title: "Ahora" },
  { key: "next" as const, title: "Próximos" },
  { key: "undated" as const, title: "Sin fecha" },
  { key: "past" as const, title: "Pasados" },
];

/** Radio para decidir en qué destino estás según tus lugares y hospedajes guardados */
const NEAR_KM = 60;

/**
 * "¿Dónde duermes?": recomienda el hospedaje según dónde estás (si la ubicación está activa)
 * o según la fecha (esta noche / el próximo).
 */
function WhereToSleep() {
  const { data } = useTrip();
  const geo = useGeo();
  const today = todayISO();
  const phase = tripPhase(data.trip.start_date, data.trip.end_date);
  const pos = geo.pos;

  // 1) ¿En qué destino estás? El punto guardado más cercano (lugar u hospedaje) dentro de 60 km
  let here: { dest: (typeof data.destinations)[number] | undefined; km: number } | null = null;
  if (pos) {
    const points = [
      ...data.lodgings.filter((l) => l.lat != null && l.lng != null).map((l) => ({ lat: l.lat!, lng: l.lng!, destId: l.destination_id })),
      ...data.places.filter((p) => p.lat != null && p.lng != null).map((p) => ({ lat: p.lat!, lng: p.lng!, destId: p.destination_id })),
    ];
    let best: { km: number; destId: number | null } | null = null;
    for (const p of points) {
      const km = distanceM(pos, p) / 1000;
      if (!best || km < best.km) best = { km, destId: p.destId };
    }
    if (best && best.km <= NEAR_KM) here = { dest: data.destinations.find((d) => d.id === best!.destId), km: best.km };
  }

  // 2) Hospedaje recomendado
  const tonight = lodgingOn(data, today);
  let pick: Lodging | undefined;
  let reason = "";
  if (here?.dest) {
    const inDest = data.lodgings.filter((l) => l.destination_id === here!.dest!.id);
    pick = inDest.find((l) => l.id === tonight?.id) ?? inDest.find((l) => lodgingStatus(l, today).key !== "past") ?? inDest[0];
    if (pick) reason = "Estás en " + (here.dest.city || countryName(here.dest.country_code));
  }
  if (!pick && pos) {
    const withCoords = data.lodgings.filter((l) => l.lat != null && l.lng != null);
    const nearest = withCoords.sort((a, b) => distanceM(pos, { lat: a.lat!, lng: a.lng! }) - distanceM(pos, { lat: b.lat!, lng: b.lng! }))[0];
    if (nearest && distanceM(pos, { lat: nearest.lat!, lng: nearest.lng! }) < NEAR_KM * 1000) {
      pick = nearest;
      reason = "El más cercano a ti";
    }
  }
  if (!pick && tonight) {
    pick = tonight;
    reason = "Esta noche duermes en";
  }
  if (!pick) {
    pick = [...data.lodgings].filter((l) => lodgingStatus(l, today).key === "next").sort((a, b) => (a.check_in ?? "").localeCompare(b.check_in ?? ""))[0];
    if (pick) reason = phase.phase === "upcoming" ? "Tu primer hospedaje" : "Tu próximo hospedaje";
  }
  if (!pick) return null;

  const dest = data.destinations.find((d) => d.id === pick!.destination_id);
  const dist = pos && pick.lat != null && pick.lng != null ? distanceM(pos, { lat: pick.lat, lng: pick.lng }) : null;
  const directions = directionsUrl(pick.lat, pick.lng, pick.address);
  const status = lodgingStatus(pick, today);
  const co = datePart(pick.check_out);

  return (
    <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="overflow-hidden rounded-[28px] bg-ink-900 text-white shadow-lift">
      <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:p-6">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-300">
            {here ? <LocateFixed className="h-4 w-4" /> : <BedDouble className="h-4 w-4" />}
            {reason}
            {here?.dest ? <Flag code={here.dest.country_code} size={12} /> : null}
          </p>
          <h2 className="mt-1.5 font-display text-2xl font-bold leading-tight sm:text-3xl">{pick.name}</h2>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/70">
            {dest ? (
              <span className="inline-flex items-center gap-1.5">
                <Flag code={dest.country_code} size={11} /> {dest.city || countryName(dest.country_code)}
              </span>
            ) : null}
            {dist != null ? (
              <span className="inline-flex items-center gap-1 font-semibold text-sky-300">
                <Navigation className="h-3.5 w-3.5" /> {dist < 60 ? "Estás en el hotel" : fmtDistance(dist)}
                {dist >= 60 && fmtWalk(dist) ? " · " + fmtWalk(dist) : ""}
              </span>
            ) : null}
            {status.key === "now" && co ? <span>Check-out {fmtDate(co, { weekday: "short", day: "numeric", month: "short" })}</span> : null}
            {status.key === "next" ? <span>Check-in {status.label.toLowerCase()}</span> : null}
          </p>
          {pick.address ? <p className="mt-1 line-clamp-1 text-xs text-white/50">{pick.address}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2 sm:flex-col">
          {directions ? (
            <a href={directions} target="_blank" rel="noreferrer" className={buttonClass("primary", "lg", "flex-1 justify-center")}>
              <Navigation className="h-5 w-5" /> Llévame al hotel
            </a>
          ) : null}
          {pick.phone ? (
            <a href={"tel:" + pick.phone.replace(/\s/g, "")} className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-white/10 px-4 py-3 text-sm font-bold hover:bg-white/15">
              <Phone className="h-4 w-4" /> Llamar
            </a>
          ) : null}
        </div>
      </div>
      {geo.status === "off" && phase.phase !== "past" ? (
        <button onClick={() => geo.setEnabled(true)} className="flex w-full items-center gap-2 border-t border-white/10 px-5 py-3 text-left text-xs font-semibold text-white/70 transition hover:bg-white/5 sm:px-6">
          <LocateFixed className="h-4 w-4 text-sky-300" /> Activa tu ubicación para que te recomiende el hospedaje de la ciudad donde estás
        </button>
      ) : geo.status === "on" && !here && pos ? (
        <p className="border-t border-white/10 px-5 py-3 text-xs text-white/50 sm:px-6">No estás cerca de ningún destino del viaje; te mostramos el que te toca por fecha.</p>
      ) : null}
    </motion.section>
  );
}

export function LodgingView() {
  const { data, canEdit } = useTrip();
  const ed = useEditor<Lodging>();
  const ai = useAiImport();
  const toast = useToast();

  /** "Pegar enlace": lee el portapapeles y abre el formulario ya lleno */
  const fromLink = async () => {
    let text = "";
    try {
      text = await navigator.clipboard.readText();
    } catch {
      /* sin permiso: se abre el formulario para pegarlo ahí */
    }
    const b = text ? parseBookingLink(text) : null;
    if (!b) {
      if (text) toast.info("No encontramos un enlace en el portapapeles, pégalo en el formulario");
      ed.openNew();
      return;
    }
    const dest = b.checkIn ? destinationOn(data, b.checkIn) : undefined;
    ed.openNew({
      url: b.url,
      name: b.name ?? "",
      check_in: b.checkIn ? `${b.checkIn} 15:00` : null,
      check_out: b.checkOut ? `${b.checkOut} 11:00` : null,
      destination_id: dest?.id ?? null,
    });
  };
  const totalNights = data.lodgings.reduce((s, l) => s + (nights(l.check_in, l.check_out) ?? 0), 0);
  const totalCost = data.lodgings.reduce((s, l) => s + (l.cost ?? 0), 0);

  return (
    <div>
      <SectionHeader
        title="Hospedaje"
        subtitle={
          data.lodgings.length
            ? `${data.lodgings.length} ${data.lodgings.length === 1 ? "hospedaje" : "hospedajes"} · ${totalNights} ${totalNights === 1 ? "noche" : "noches"}${totalCost ? ` · ${money(totalCost, data.trip.currency)}` : ""}`
            : "Hoteles, Airbnbs y casas donde se quedan"
        }
        action={
          canEdit ? (
            <>
              <Button variant="secondary" onClick={fromLink}>
                <Link2 className="h-4 w-4 text-brand-500" /> Pegar enlace
              </Button>
              <Button variant="secondary" onClick={() => ai.pick("lodging")}>
                <Sparkles className="h-4 w-4 text-brand-500" /> Desde reserva
              </Button>
              <Button onClick={() => ed.openNew()}>
                <Plus className="h-4.5 w-4.5" /> Hospedaje
              </Button>
            </>
          ) : null
        }
      />
      {!data.lodgings.length ? (
        <EmptyState
          icon={BedDouble}
          title="¿Dónde van a dormir?"
          text="Agrega cada hotel o Airbnb con check-in, check-out, dirección y confirmación. Aparecerá en el mapa y en cada día del itinerario."
          action={
            canEdit ? (
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={fromLink}>
                  <Link2 className="h-4.5 w-4.5" /> Pegar enlace de Airbnb o Booking
                </Button>
                <Button variant="secondary" onClick={() => ed.openNew()}>
                  <Plus className="h-4.5 w-4.5" /> A mano
                </Button>
              </div>
            ) : null
          }
        />
      ) : (
        <div className="flex flex-col gap-6">
          <WhereToSleep />
          {GROUPS.map(({ key, title }) => {
            const list = data.lodgings
              .filter((l) => lodgingStatus(l).key === key)
              .sort((a, b) => (key === "past" ? (b.check_in ?? "").localeCompare(a.check_in ?? "") : (a.check_in ?? "").localeCompare(b.check_in ?? "")));
            if (!list.length) return null;
            return (
              <section key={key}>
                <h2 className="mb-3 flex items-center gap-2 px-1 text-sm font-bold uppercase tracking-wider text-ink-400">
                  {title} <span className="rounded-full bg-ink-900/5 px-2 py-0.5 text-[11px]">{list.length}</span>
                </h2>
                <motion.div variants={listVariants} initial="hidden" animate="show" className="grid gap-4 md:grid-cols-2">
                  {list.map((l) => (
                    <motion.div key={l.id} variants={itemVariants}>
                      <LodgingCard lodging={l} onEdit={canEdit ? () => ed.openEdit(l) : undefined} />
                    </motion.div>
                  ))}
                </motion.div>
              </section>
            );
          })}
        </div>
      )}
      <LodgingForm key={ed.key} open={ed.open} onClose={ed.close} item={ed.item} />
      {ai.element}
    </div>
  );
}
