/**
 * Servicios cerca de un punto con OpenStreetMap (Nominatim y, de respaldo, Overpass; gratis y sin llave):
 * baños públicos y lugares para dejar la maleta (consignas, lockers de estación…).
 * Solo se envían las coordenadas del punto de búsqueda.
 */
import { distanceM, type LatLng } from "./geo";

export type ServiceKind = "restroom" | "luggage";

export interface NearbyService extends LatLng {
  id: string;
  kind: ServiceKind;
  name: string;
  distance: number;
  /** Datos útiles: gratis o de pago, accesible, horario… */
  badges: { text: string; tone: "good" | "warn" | "info" }[];
  hours: string | null;
  address: string | null;
}

const ENDPOINTS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];

function query(kind: ServiceKind, p: LatLng, radius: number): string {
  const at = `(around:${radius},${p.lat.toFixed(6)},${p.lng.toFixed(6)})`;
  const body =
    kind === "restroom"
      ? `nwr["amenity"="toilets"]["access"!~"^(private|no|customers)$"]${at};`
      : // Etiquetas exactas (consultas ligeras para no cargar el servidor público)
        ["luggage_locker", "left_luggage", "luggage_storage"].map((v) => `nwr["amenity"="${v}"]${at};`).join("");
  return `[out:json][timeout:20];(${body});out center tags 40;`;
}

interface OsmEl {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

async function overpass(q: string): Promise<OsmEl[]> {
  let last: unknown = null;
  for (const url of ENDPOINTS) {
    try {
      const r = await fetch(url, { method: "POST", body: new URLSearchParams({ data: q }) });
      if (!r.ok) throw new Error(`Overpass ${r.status}`);
      const j = (await r.json()) as { elements?: OsmEl[] };
      if (!Array.isArray(j.elements)) throw new Error("Respuesta inválida del mapa");
      return j.elements;
    } catch (e) {
      last = e;
    }
  }
  throw last instanceof Error ? last : new Error("No se pudo buscar en el mapa");
}

function describe(kind: ServiceKind, t: Record<string, string>): Pick<NearbyService, "name" | "badges" | "hours" | "address"> {
  const badges: NearbyService["badges"] = [];
  if (t.fee === "no") badges.push({ text: "Gratis", tone: "good" });
  else if (t.fee === "yes" || t.charge) badges.push({ text: t.charge ? `De pago · ${t.charge}` : "De pago", tone: "warn" });
  if (t.wheelchair === "yes") badges.push({ text: "Accesible", tone: "info" });
  if (kind === "restroom") {
    if (t.changing_table === "yes" || t.diaper === "yes") badges.push({ text: "Cambiador", tone: "info" });
    if (t.unisex === "yes") badges.push({ text: "Unisex", tone: "info" });
    if (t["toilets:disposal"] === "flush" && t["toilets:position"] === "seated") badges.push({ text: "Sanitario", tone: "info" });
  } else {
    if (t.amenity === "luggage_locker") badges.push({ text: "Lockers", tone: "info" });
    if (t.amenity === "left_luggage" || t.amenity === "luggage_storage") badges.push({ text: "Consigna", tone: "info" });
    if (t.payment && /card|visa|mastercard|ic|suica/i.test(t.payment)) badges.push({ text: "Acepta tarjeta", tone: "info" });
  }
  const fallback = kind === "restroom" ? "Baño público" : t.amenity === "luggage_locker" ? "Lockers para maletas" : "Guardado de maletas";
  const name = t["name:es"] || t.name || t["name:en"] || (t.operator ? `${fallback} · ${t.operator}` : fallback);
  const street = [t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(" ");
  const address = [street, t.level ? `nivel ${t.level}` : "", t.description ?? ""].filter(Boolean).join(" · ") || null;
  return { name, badges, hours: t.opening_hours === "24/7" ? "Abierto 24 h" : t.opening_hours || null, address };
}

/* ----------------------- Nominatim (fuente principal) ----------------------- */

interface NominatimHit {
  osm_type: string;
  osm_id: number;
  lat: string;
  lon: string;
  name?: string;
  type?: string;
  extratags?: Record<string, string> | null;
}

const NOMINATIM_TAGS: Record<ServiceKind, string[]> = { restroom: ["toilets"], luggage: ["luggage_locker", "left_luggage"] };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Busca por etiqueta exacta ("[amenity=toilets]") dentro de un cuadro alrededor del punto */
async function nominatimNearby(kind: ServiceKind, at: LatLng, radius: number): Promise<{ id: string; lat: number; lng: number; tags: Record<string, string> }[]> {
  const dLat = radius / 111_000;
  const dLng = dLat / Math.max(0.2, Math.cos((at.lat * Math.PI) / 180));
  const viewbox = [at.lng - dLng, at.lat + dLat, at.lng + dLng, at.lat - dLat].map((n) => n.toFixed(5)).join(",");
  const out: { id: string; lat: number; lng: number; tags: Record<string, string> }[] = [];
  for (const [i, tag] of NOMINATIM_TAGS[kind].entries()) {
    if (i) await wait(1100); // Nominatim: máximo 1 petición por segundo
    const qs = new URLSearchParams({ format: "jsonv2", q: `[amenity=${tag}]`, viewbox, bounded: "1", limit: "40", extratags: "1", "accept-language": "es,en" });
    const r = await fetch(`https://nominatim.openstreetmap.org/search?${qs}`);
    if (!r.ok) throw new Error(`Nominatim ${r.status}`);
    const hits = (await r.json()) as NominatimHit[];
    if (!Array.isArray(hits)) throw new Error("Respuesta inválida del mapa");
    for (const h of hits) out.push({ id: `${h.osm_type}/${h.osm_id}`, lat: Number(h.lat), lng: Number(h.lon), tags: { ...(h.extratags ?? {}), amenity: tag, ...(h.name ? { name: h.name } : {}) } });
  }
  return out;
}

function rank(kind: ServiceKind, at: LatLng, els: { id: string; lat: number; lng: number; tags: Record<string, string> }[]): NearbyService[] {
  const seen = new Set<string>();
  return els
    .filter((e) => Number.isFinite(e.lat) && Number.isFinite(e.lng) && !seen.has(e.id) && seen.add(e.id))
    .filter((e) => !/^(private|no|customers)$/.test(e.tags.access ?? ""))
    .map((e) => ({ id: e.id, kind, lat: e.lat, lng: e.lng, distance: distanceM(at, e), ...describe(kind, e.tags) }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 15);
}

/** Lo más cercano primero; si hay pocos resultados, amplía el radio. Nominatim primero y Overpass de respaldo. */
export async function findNearby(kind: ServiceKind, at: LatLng): Promise<NearbyService[]> {
  const radii = kind === "restroom" ? [900, 2000] : [1500, 4000];
  try {
    let found: NearbyService[] = [];
    for (const [i, r] of radii.entries()) {
      if (i) await wait(1100);
      found = rank(kind, at, await nominatimNearby(kind, at, r));
      if (found.length >= 3) break;
    }
    return found;
  } catch {
    return findNearbyOverpass(kind, at);
  }
}

async function findNearbyOverpass(kind: ServiceKind, at: LatLng): Promise<NearbyService[]> {
  const radii = kind === "restroom" ? [700, 1800] : [1500, 4000];
  let found: NearbyService[] = [];
  for (const r of radii) {
    const els = await overpass(query(kind, at, r));
    const seen = new Set<string>();
    found = els
      .map((e) => {
        const lat = e.lat ?? e.center?.lat;
        const lng = e.lon ?? e.center?.lon;
        if (lat == null || lng == null) return null;
        const id = `${e.type}/${e.id}`;
        if (seen.has(id)) return null;
        seen.add(id);
        return { id, kind, lat, lng, distance: distanceM(at, { lat, lng }), ...describe(kind, e.tags ?? {}) } satisfies NearbyService;
      })
      .filter((x): x is NearbyService => !!x)
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 15);
    if (found.length >= 3) break;
  }
  return found;
}

/** Google Maps a pie hasta el punto */
export const walkTo = (p: LatLng) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=walking`;

/** Búsqueda en Google Maps alrededor del punto (para servicios que no están en OpenStreetMap, como Bounce o Radical Storage) */
export const mapsSearchNear = (kind: ServiceKind, p: LatLng) =>
  `https://www.google.com/maps/search/${encodeURIComponent(kind === "restroom" ? "public restroom" : "luggage storage")}/@${p.lat},${p.lng},16z`;
