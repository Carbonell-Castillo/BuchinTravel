"use client";

import { AnimatePresence, motion } from "motion/react";
import { Check, ImageOff, Search, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { COVERS } from "@/lib/theme";
import { TRIP_ICON_KEYS, TRIP_ICONS, tripIconKey } from "@/lib/icons";
import { coverBackground, coverCandidates, landmarkPhotos, searchCoverPhotos, searchLandmarks, useCoverPhoto, type CoverPhoto, type CoverPlace } from "@/lib/covers";
import type { Trip } from "@/lib/types";
import { cn } from "@/lib/format";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { DateRangeField } from "@/components/ui/DatePicker";
import { CurrencyPicker } from "@/components/trip/pickers";
import { Sheet } from "@/components/ui/Sheet";
import { Spinner } from "@/components/ui/Spinner";
import { TripIcon } from "@/components/ui/Bits";
import { useToast } from "@/components/ui/Toast";

interface Props {
  open: boolean;
  onClose: () => void;
  trip?: Trip | null;
  /** Destinos del viaje: de ahí salen las fotos sugeridas */
  destinations?: CoverPlace[];
  /** Nombres de lugares turísticos guardados: también se ofrecen como portada */
  sights?: string[];
  onSaved: (t: Trip) => void;
}

export function TripFormSheet({ open, onClose, trip, destinations, sights, onSaved }: Props) {
  return (
    <Sheet open={open} onClose={onClose} title={trip ? "Editar viaje" : "Nuevo viaje"} subtitle={trip ? undefined : "Luego podrás agregar países, vuelos y todo lo demás."}>
      {/* key: reinicia el formulario cada vez que se abre */}
      {open ? <TripForm key={trip?.id ?? "new"} trip={trip} destinations={destinations ?? []} sights={sights ?? []} onSaved={onSaved} onCancel={onClose} /> : null}
    </Sheet>
  );
}

/* ------------------------------ Portada ------------------------------ */

function PhotoTile({ url, selected, onClick, label }: { url: string; selected: boolean; onClick: () => void; label?: string }) {
  return (
    <motion.button
      type="button"
      layout
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      whileTap={{ scale: 0.96 }}
      onClick={onClick}
      title={label}
      className={cn("relative aspect-[16/10] overflow-hidden rounded-2xl bg-sand-200 transition", selected ? "ring-[3px] ring-brand-500 ring-offset-2" : "hover:opacity-90")}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url.replace(/\/\d+px-/, "/500px-")} alt={label ?? ""} loading="lazy" className="h-full w-full object-cover" />
      {label ? <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/70 to-transparent px-2 pb-1.5 pt-4 text-left text-[11px] font-semibold text-white">{label}</span> : null}
      {selected ? (
        <span className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-brand-500 text-white shadow-soft">
          <Check className="h-3.5 w-3.5" strokeWidth={3} />
        </span>
      ) : null}
    </motion.button>
  );
}

function CoverPicker({
  cover,
  photo,
  destinations,
  sights,
  onChange,
}: {
  cover: string;
  photo: string | null;
  destinations: CoverPlace[];
  sights: string[];
  onChange: (v: { cover?: string; cover_photo: string | null }) => void;
}) {
  const auto = useCoverPhoto({ cover, cover_photo: null, destinations });
  // Atracciones curadas: al instante, sin red
  const curated = landmarkPhotos(destinations);
  const [suggested, setSuggested] = useState<CoverPhoto[] | null>(destinations.length ? null : []);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<CoverPhoto[] | null>(null);
  const [searching, setSearching] = useState(false);

  const destKey = destinations.map((d) => `${d.country_code}:${d.city ?? ""}`).join("|");
  const sightsKey = JSON.stringify(sights);
  useEffect(() => {
    if (!destKey) return;
    let alive = true;
    const places = destKey.split("|").map((s) => {
      const [country_code, city] = s.split(":");
      return { country_code, city: city || null };
    });
    coverCandidates(places, JSON.parse(sightsKey) as string[])
      .then((list) => alive && setSuggested(list))
      .catch(() => alive && setSuggested([]));
    return () => {
      alive = false;
    };
  }, [destKey, sightsKey]);

  const search = async () => {
    const term = q.trim();
    if (term.length < 2) return;
    setSearching(true);
    try {
      const remote = await searchCoverPhotos(term).catch(() => []);
      setResults([...searchLandmarks(term), ...remote]);
    } catch {
      setResults([]);
    } finally {
      setSearching(false);
    }
  };

  const photos = [...(results ?? []), ...curated, ...(suggested ?? [])].filter((p, i, a) => a.findIndex((x) => x.url === p.url) === i && p.url !== auto);

  return (
    <Field label="Portada" hint="Atracciones de tus destinos y de tus lugares guardados. Fotos de Wikimedia Commons, con licencia libre.">
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {/* Automática */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => onChange({ cover_photo: null })}
            className={cn(
              "relative flex aspect-[16/10] flex-col items-center justify-center gap-1 overflow-hidden rounded-2xl p-2 text-center text-white transition",
              photo === null ? "ring-[3px] ring-brand-500 ring-offset-2" : "hover:opacity-90"
            )}
            style={coverBackground(cover, auto, "light")}
          >
            <Sparkles className="h-4 w-4 drop-shadow" />
            <span className="text-[11px] font-bold leading-tight drop-shadow">Automática</span>
            {!destinations.length ? <span className="text-[10px] leading-tight text-white/85 drop-shadow">según tus destinos</span> : null}
            {photo === null ? (
              <span className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-brand-500 shadow-soft">
                <Check className="h-3.5 w-3.5" strokeWidth={3} />
              </span>
            ) : null}
          </motion.button>

          {photo && photo !== "none" && !photos.some((p) => p.url === photo) ? <PhotoTile url={photo} selected onClick={() => undefined} label="Foto actual" /> : null}
          {photos.map((p) => (
            <PhotoTile key={p.url} url={p.url} label={p.title} selected={photo === p.url} onClick={() => onChange({ cover_photo: p.url })} />
          ))}
          {suggested === null ? (
            <div className="grid aspect-[16/10] place-items-center rounded-2xl bg-sand-100">
              <Spinner className="h-4 w-4" />
            </div>
          ) : null}
        </div>

        {/* Búsqueda */}
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-300" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  search();
                }
              }}
              placeholder="Busca otra foto: Alhambra, Monte Fuji, Tulum…"
              className="h-11 w-full rounded-2xl bg-sand-50 pl-10 pr-3 text-[15px] ring-1 ring-ink-100 outline-none placeholder:text-ink-300 focus:bg-white focus:ring-2 focus:ring-brand-300"
            />
          </div>
          <Button variant="secondary" onClick={search} loading={searching} disabled={q.trim().length < 2}>
            Buscar
          </Button>
        </div>
        <AnimatePresence>
          {results && !results.length && !searching ? (
            <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-1.5 text-xs text-ink-400">
              <ImageOff className="h-3.5 w-3.5" /> No encontramos fotos horizontales para «{q}». Prueba con el nombre de un lugar famoso.
            </motion.p>
          ) : null}
        </AnimatePresence>

        {/* Solo color */}
        <div>
          <p className="mb-1.5 text-xs font-semibold text-ink-400">{photo === "none" ? "Color de la portada" : "O sin foto, solo color"}</p>
          <div className="grid grid-cols-8 gap-1.5">
            {Object.entries(COVERS).map(([key, c]) => {
              const on = photo === "none" && cover === key;
              return (
                <button
                  key={key}
                  type="button"
                  title={c.label}
                  onClick={() => onChange({ cover: key, cover_photo: "none" })}
                  className={cn("grid h-9 place-items-center rounded-xl transition", on ? "ring-2 ring-ink-900 ring-offset-2" : "hover:scale-105")}
                  style={{ background: c.css }}
                >
                  {on ? <Check className="h-4 w-4 text-white drop-shadow" /> : null}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </Field>
  );
}

/* ------------------------------ Formulario ------------------------------ */

function TripForm({ trip, destinations, sights, onSaved, onCancel }: { trip?: Trip | null; destinations: CoverPlace[]; sights: string[]; onSaved: (t: Trip) => void; onCancel: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({
    name: trip?.name ?? "",
    emoji: tripIconKey(trip?.emoji),
    cover: trip?.cover && COVERS[trip.cover] ? trip.cover : "sunset",
    cover_photo: trip?.cover_photo ?? null,
    start_date: trip?.start_date ?? "",
    end_date: trip?.end_date ?? "",
    currency: trip?.currency ?? "MXN",
    description: trip?.description ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiError | null>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const photo = useCoverPhoto({ cover: f.cover, cover_photo: f.cover_photo, destinations });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const saved = trip
        ? await api<Trip>(`trips.php?id=${trip.id}`, { method: "PUT", body: f })
        : await api<Trip>("trips.php", { method: "POST", body: f });
      toast.success(trip ? "Viaje actualizado" : "¡Viaje creado!");
      onSaved(saved);
    } catch (e2) {
      setErr(e2 as ApiError);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-5 pt-1">
      {/* Vista previa */}
      <motion.div layout className="relative h-32 overflow-hidden rounded-3xl p-4 text-white shadow-soft" style={coverBackground(f.cover, photo, "card")}>
        {!photo ? <div className="absolute inset-0 opacity-20 [background-image:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:18px_18px]" /> : null}
        <div className="relative flex h-full items-end gap-3">
          <motion.span key={f.emoji} initial={{ scale: 0.5, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/20 ring-1 ring-white/30 backdrop-blur-md">
            <TripIcon value={f.emoji} className="h-6 w-6" />
          </motion.span>
          <span className="truncate font-display text-2xl font-bold drop-shadow">{f.name || "Mi gran viaje"}</span>
        </div>
      </motion.div>

      <Input
        label="Nombre del viaje"
        value={f.name}
        onChange={(e) => set("name", e.target.value)}
        placeholder="Ej. Europa 2026, Luna de miel en Japón…"
        required
        maxLength={120}
        error={err?.field === "name" ? err.message : null}
      />

      <Field label="Ícono">
        <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 py-1">
          {TRIP_ICON_KEYS.map((key) => {
            const { icon: Icon, label } = TRIP_ICONS[key];
            const on = f.emoji === key;
            return (
              <button
                key={key}
                type="button"
                title={label}
                aria-label={label}
                onClick={() => set("emoji", key)}
                className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-2xl transition", on ? "bg-brand-500 text-white shadow-soft" : "bg-sand-50 text-ink-500 hover:bg-sand-200 hover:text-ink-800")}
              >
                <Icon className="h-5 w-5" />
              </button>
            );
          })}
        </div>
      </Field>

      <CoverPicker cover={f.cover} photo={f.cover_photo} destinations={destinations} sights={sights} onChange={(v) => setF((p) => ({ ...p, ...v }))} />

      <DateRangeField
        label="¿Cuándo es el viaje?"
        placeholder="Salida → regreso"
        start={f.start_date || null}
        end={f.end_date || null}
        onChange={(s, e) => setF((p) => ({ ...p, start_date: s ?? "", end_date: e ?? "" }))}
        error={err?.field === "end_date" ? err.message : null}
      />

      <CurrencyPicker label="Moneda principal" value={f.currency} onChange={(v) => set("currency", v)} suggested={["MXN", "USD", "EUR"]} hint="Para sumar tus gastos. Puedes registrar gastos en cualquier moneda." />

      <Textarea label="Descripción (opcional)" value={f.description} onChange={(e) => set("description", e.target.value)} placeholder="¿De qué se trata este viaje?" rows={2} />

      {err && !["name", "end_date"].includes(err.field ?? "") ? <p className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{err.message}</p> : null}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" loading={busy}>
          {trip ? "Guardar cambios" : "Crear viaje"}
        </Button>
      </div>
    </form>
  );
}
