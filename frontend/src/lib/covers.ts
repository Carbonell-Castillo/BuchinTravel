"use client";

/**
 * Fotos de portada de los viajes.
 *
 * Salen de Wikipedia / Wikimedia Commons (licencias libres, sin API key y con CORS),
 * así el sitio sigue siendo 100 % estático. Para cada destino se busca el artículo de la
 * ciudad en Wikipedia en español, se pasa a su artículo en inglés (que suele tener la mejor
 * foto) y se descartan banderas, escudos, mapas y collages. Si solo hay país, se usa
 * "Tourism in <país>". El resultado se guarda en localStorage para no repetir consultas.
 */
import { useEffect, useState } from "react";
import { coverCss } from "./theme";
import { countryName } from "./countries";
import { LANDMARK_CITIES, LANDMARK_COUNTRIES, type Landmark } from "./landmarks";

export interface CoverPlace {
  country_code: string;
  city: string | null;
}

export interface CoverTrip {
  cover: string | null;
  cover_photo?: string | null;
  destinations?: CoverPlace[];
}

export interface CoverPhoto {
  url: string;
  /** Título del artículo de donde salió */
  title: string;
}

const PHOTO_HOST = /^https:\/\/(upload|thumb)\.wikimedia\.org\/[^\s"'<>]+$/;
const BAD_FILE = /flag|bandera|drapeau|coat[ _]of[ _]arms|escudo|blas[oó]n|wappen|emblem|seal|logo|map\b|mapa|_map|locator|location|montage|montaje|collage|diagram|plano|skyline_panorama_night/i;

export const isCoverPhotoUrl = (u: string | null | undefined): u is string => !!u && PHOTO_HOST.test(u);

/* ------------------------------ Wikipedia ------------------------------ */

interface WikiPage {
  title: string;
  index?: number;
  pageimage?: string;
  thumbnail?: { source: string; width: number; height: number };
  original?: { source: string; width: number; height: number };
  langlinks?: { lang: string; title: string }[];
}

interface WikiResponse {
  query?: {
    pages?: WikiPage[];
    normalized?: { from: string; to: string }[];
    redirects?: { from: string; to: string }[];
  };
}

async function wiki(host: string, params: Record<string, string>): Promise<WikiResponse> {
  const qs = new URLSearchParams({ action: "query", format: "json", formatversion: "2", origin: "*", redirects: "1", ...params });
  const r = await fetch(`https://${host}/w/api.php?${qs}`);
  if (!r.ok) throw new Error(`Wikipedia ${r.status}`);
  return r.json();
}

const IMAGE_PARAMS = { prop: "pageimages", piprop: "thumbnail|name|original", pithumbsize: "1600" };

function finalTitle(res: WikiResponse, input: string): string {
  let t = input;
  for (const n of res.query?.normalized ?? []) if (n.from === t) t = n.to;
  for (const r of res.query?.redirects ?? []) if (r.from === t) t = r.to;
  return t;
}

/** Solo fotos horizontales y grandes, sin banderas, mapas ni collages */
function photoOf(p: WikiPage | undefined): CoverPhoto | null {
  if (!p?.thumbnail || !p.pageimage) return null;
  if (!/\.(jpe?g|webp)$/i.test(p.pageimage) || BAD_FILE.test(p.pageimage)) return null;
  const w = p.original?.width ?? p.thumbnail.width;
  const h = p.original?.height ?? p.thumbnail.height;
  if (w < 900 || w / h < 1.15) return null;
  const url = p.thumbnail.source.split("?")[0];
  return isCoverPhotoUrl(url) ? { url, title: p.title } : null;
}

const enCountry = (() => {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" });
  } catch {
    return null;
  }
})();

function pushUnique(out: CoverPhoto[], p: CoverPhoto | null) {
  if (p && !out.some((x) => x.url === p.url)) out.push(p);
}

/* ------------------------ Atracciones curadas ------------------------ */

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();

let cityIndex: Map<string, Landmark[]> | null = null;
function cityLandmarks(city: string | null | undefined): Landmark[] {
  if (!city) return [];
  if (!cityIndex) {
    cityIndex = new Map();
    for (const [keys, list] of Object.entries(LANDMARK_CITIES)) for (const k of keys.split("|")) cityIndex.set(norm(k), list);
  }
  const n = norm(city);
  return cityIndex.get(n) ?? cityIndex.get(n.split(",")[0].trim()) ?? [];
}

/** URL de la miniatura: 1920 px si la original alcanza; si no, el tamaño estándar inmediato inferior */
export function landmarkUrl([, path, width]: Landmark, size = 1920): string {
  const w = Math.min(size, width >= 1920 ? 1920 : width > 1280 ? 1280 : 960);
  const name = path.split("/").pop();
  return `https://upload.wikimedia.org/wikipedia/commons/thumb/${path}/${w}px-${name}`;
}

/**
 * Atracciones turísticas de los destinos, sin consultas externas.
 * Viaje a una sola ciudad: primero las de esa ciudad. Viaje por varias ciudades o países:
 * primero el gran ícono de cada país (Monte Fuji, Coliseo…) y luego las de cada ciudad.
 */
export function landmarkPhotos(places: CoverPlace[]): CoverPhoto[] {
  const out: CoverPhoto[] = [];
  const ps = places.slice(0, 6);
  const add = (l: Landmark) => pushUnique(out, { url: landmarkUrl(l), title: l[0] });
  const countries = Array.from(new Set(ps.map((p) => p.country_code.toUpperCase())));
  const cities = new Set(ps.map((p) => norm(p.city ?? "")).filter(Boolean));
  const single = countries.length === 1 && cities.size <= 1;
  if (!single) countries.forEach((cc) => LANDMARK_COUNTRIES[cc]?.[0] && add(LANDMARK_COUNTRIES[cc][0]));
  for (const p of ps) cityLandmarks(p.city).forEach(add);
  for (const cc of countries) (LANDMARK_COUNTRIES[cc] ?? []).forEach(add);
  return out;
}

/** Busca entre las atracciones curadas ("machu", "fuji", "coliseo"…) */
export function searchLandmarks(q: string): CoverPhoto[] {
  const n = norm(q);
  if (n.length < 2) return [];
  const out: CoverPhoto[] = [];
  for (const list of [...Object.values(LANDMARK_CITIES), ...Object.values(LANDMARK_COUNTRIES)])
    for (const l of list) if (norm(l[0]).includes(n) || norm(l[1]).includes(n.replace(/ /g, "_"))) pushUnique(out, { url: landmarkUrl(l), title: l[0] });
  return out.slice(0, 8);
}

/** Fotos de los lugares turísticos que guardaron en el viaje (atracciones, museos, naturaleza…) */
async function sightPhotos(names: string[]): Promise<CoverPhoto[]> {
  const found = await Promise.all(
    names.slice(0, 6).map(async (name) => {
      for (const host of ["es.wikipedia.org", "en.wikipedia.org"]) {
        try {
          const r = await wiki(host, { ...IMAGE_PARAMS, generator: "search", gsrsearch: name, gsrlimit: "1" });
          const p = photoOf(r.query?.pages?.[0]);
          if (p) return { ...p, title: name };
        } catch {
          /* siguiente fuente */
        }
      }
      return null;
    })
  );
  return found.filter((p): p is CoverPhoto => !!p);
}

/**
 * Fotos para los destinos de un viaje, de la más atractiva a la menos:
 * atracciones curadas → lugares turísticos guardados → foto del artículo de la ciudad → turismo del país.
 */
export async function coverCandidates(places: CoverPlace[], sights: string[] = []): Promise<CoverPhoto[]> {
  const curated = landmarkPhotos(places);
  const saved = sights.length ? await sightPhotos(sights) : [];
  const ps = places.slice(0, 5);
  const cities = Array.from(new Set(ps.map((p) => p.city?.trim()).filter((c): c is string => !!c)));
  const countries = Array.from(new Set(ps.map((p) => p.country_code.toUpperCase())));

  // 1) Ciudades en Wikipedia en español → artículo en inglés
  const esByCity: Record<string, WikiPage | undefined> = {};
  const enByCity: Record<string, string> = {};
  if (cities.length) {
    const es = await wiki("es.wikipedia.org", { ...IMAGE_PARAMS, prop: "pageimages|langlinks", lllang: "en", lllimit: "max", titles: cities.join("|") });
    for (const c of cities) {
      const t = finalTitle(es, c);
      const page = es.query?.pages?.find((p) => p.title === t);
      esByCity[c] = page;
      enByCity[c] = page?.langlinks?.[0]?.title ?? c;
    }
  }

  // 2) Artículos en inglés: ciudades + "Tourism in <país>"
  const tourism = countries.map((cc) => {
    const name = enCountry?.of(cc) ?? cc;
    return /^(United|Netherlands|Philippines|Czech|Dominican|Bahamas|Maldives)/.test(name) ? `Tourism in the ${name}` : `Tourism in ${name}`;
  });
  const enTitles = [...cities.map((c) => enByCity[c]), ...tourism];
  const en = enTitles.length ? await wiki("en.wikipedia.org", { ...IMAGE_PARAMS, titles: Array.from(new Set(enTitles)).join("|") }) : {};
  const enPage = (t: string) => {
    const f = finalTitle(en, t);
    return en.query?.pages?.find((p) => p.title === f);
  };

  const out: CoverPhoto[] = [...curated];
  saved.forEach((p) => pushUnique(out, p));
  // Las etiquetas usan los nombres que escribió el usuario (en español)
  const named = (p: CoverPhoto | null, title: string) => (p ? { ...p, title } : null);
  for (const c of cities) {
    pushUnique(out, named(photoOf(enPage(enByCity[c])), c));
    pushUnique(out, named(photoOf(esByCity[c]), c));
  }
  tourism.forEach((t, i) => pushUnique(out, named(photoOf(enPage(t)), countryName(countries[i]))));
  return out;
}

/** Búsqueda libre ("Alhambra", "Monte Fuji", "Tulum playa"…) */
export async function searchCoverPhotos(q: string): Promise<CoverPhoto[]> {
  const params = { ...IMAGE_PARAMS, generator: "search", gsrsearch: q, gsrlimit: "12", pilimit: "12" };
  const [es, en] = await Promise.all([wiki("es.wikipedia.org", params).catch(() => ({}) as WikiResponse), wiki("en.wikipedia.org", params).catch(() => ({}) as WikiResponse)]);
  const sorted = (r: WikiResponse) => [...(r.query?.pages ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  const out: CoverPhoto[] = [];
  const a = sorted(es);
  const b = sorted(en);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    pushUnique(out, photoOf(a[i]));
    pushUnique(out, photoOf(b[i]));
  }
  return out;
}

/** Enlace a la página del archivo (autor y licencia) */
export function photoCreditUrl(url: string): string {
  const parts = new URL(url).pathname.split("/").filter(Boolean); // wikipedia, commons, [thumb], a, ab, Nombre.jpg, …
  const project = parts[1] === "commons" ? "commons.wikimedia.org" : `${parts[1]}.wikipedia.org`;
  const name = parts[2] === "thumb" ? parts[5] : parts[4];
  return `https://${project}/wiki/File:${name}`;
}

/* ------------------------------- Caché -------------------------------- */

const CACHE_KEY = "bt_covers_v2";
const DAY = 86_400_000;
type CacheEntry = { u: string | null; t: number };
let mem: Record<string, CacheEntry> | null = null;
const inflight = new Map<string, Promise<void>>();

function cache(): Record<string, CacheEntry> {
  if (mem) return mem;
  try {
    mem = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "{}");
  } catch {
    mem = {};
  }
  return mem!;
}

function cached(key: string): string | null | undefined {
  const e = cache()[key];
  if (!e) return undefined;
  // Las fotos se guardan 60 días; si no hubo foto, se reintenta a los 3
  if (Date.now() - e.t > (e.u ? 60 : 3) * DAY) return undefined;
  return e.u;
}

function store(key: string, u: string | null) {
  const c = cache();
  c[key] = { u, t: Date.now() };
  const keys = Object.keys(c);
  if (keys.length > 120) for (const k of keys.sort((a, b) => c[a].t - c[b].t).slice(0, keys.length - 120)) delete c[k];
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(c));
  } catch {
    /* almacenamiento lleno o bloqueado: se queda en memoria */
  }
}

const placesKey = (places: CoverPlace[]) =>
  places
    .slice(0, 5)
    .map((p) => `${p.country_code.toUpperCase()}:${(p.city ?? "").trim().toLowerCase()}`)
    .join("|");

const keyPlaces = (key: string): CoverPlace[] =>
  key.split("|").map((s) => {
    const [cc, city] = s.split(":");
    return { country_code: cc, city: city || null };
  });

/** Atracción curada para esos destinos (sin red); null si no hay ninguna conocida */
const curatedFor = (key: string): string | null => landmarkPhotos(keyPlaces(key))[0]?.url ?? null;

function resolveAuto(key: string, places: CoverPlace[]): Promise<void> {
  let p = inflight.get(key);
  if (!p) {
    p = coverCandidates(places)
      .then((list) => store(key, list[0]?.url ?? null))
      .catch(() => {
        /* sin red o Wikipedia saturada: se queda el color y se reintenta en la siguiente visita */
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, p);
  }
  return p;
}

/**
 * URL de la foto de portada del viaje, o null para usar solo el color.
 * cover_photo: null → automática según los destinos · "none" → solo color · URL → esa foto.
 */
export function useCoverPhoto(trip: CoverTrip | null | undefined): string | null {
  const explicit = trip?.cover_photo ?? null;
  const places = trip?.destinations ?? [];
  const key = explicit === null && places.length ? placesKey(places) : null;
  const [, rerender] = useState(0);

  useEffect(() => {
    // Con atracción curada no hace falta consultar Wikipedia
    if (!key || curatedFor(key) || cached(key) !== undefined) return;
    let alive = true;
    resolveAuto(key, keyPlaces(key)).then(() => alive && rerender((n) => n + 1));
    return () => {
      alive = false;
    };
  }, [key]);

  if (explicit === "none") return null;
  if (isCoverPhotoUrl(explicit)) return explicit;
  if (!key) return null;
  return curatedFor(key) ?? cached(key) ?? null;
}

/** Fondo CSS: foto con degradado oscuro para que el texto se lea, sobre el color del viaje */
export function coverBackground(cover: string | null | undefined, photo: string | null, shade: "hero" | "card" | "light" = "hero"): React.CSSProperties {
  const base = coverCss(cover);
  if (!photo) return { background: base };
  const overlay =
    shade === "card"
      ? "linear-gradient(to top, rgb(15 23 42 / .72), rgb(15 23 42 / .12) 62%, rgb(15 23 42 / .05))"
      : shade === "light"
        ? "linear-gradient(to top, rgb(15 23 42 / .45), rgb(15 23 42 / .05))"
        : "linear-gradient(to top, rgb(15 23 42 / .82), rgb(15 23 42 / .35) 55%, rgb(15 23 42 / .18))";
  return { background: `${overlay}, url("${photo.replace(/"/g, "%22")}") center / cover no-repeat, ${base}` };
}

/** Atajo: foto + fondo listo para un style={} */
export function useCoverStyle(trip: CoverTrip | null | undefined, shade: "hero" | "card" | "light" = "hero") {
  const photo = useCoverPhoto(trip);
  return { photo, style: coverBackground(trip?.cover, photo, shade) };
}

/* ------------------------- Foto de un lugar ------------------------- */

const STOP = new Set(["del", "de", "la", "las", "los", "el", "the", "of", "and", "en", "y"]);
const tokens = (s: string) =>
  norm(s)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !STOP.has(t));

/** Foto de un lugar concreto ("Museo del Prado"): curada si existe; si no, Wikipedia con verificación de nombre */
async function findPlacePhoto(name: string, city: string | null): Promise<string | null> {
  const want = tokens(name);
  const exact = [...Object.values(LANDMARK_CITIES), ...Object.values(LANDMARK_COUNTRIES)].flat().find((l) => norm(l[0]) === norm(name));
  if (exact) return landmarkUrl(exact);
  for (const host of ["es.wikipedia.org", "en.wikipedia.org"]) {
    const r = await wiki(host, { ...IMAGE_PARAMS, generator: "search", gsrsearch: city ? `${name} ${city}` : name, gsrlimit: "4", pilimit: "4" });
    const pages = [...(r.query?.pages ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    for (const p of pages) {
      // El artículo debe compartir alguna palabra clave con el nombre (evita fotos de otra cosa)
      const have = new Set(tokens(p.title));
      if (!want.some((t) => have.has(t))) continue;
      const photo = photoOf(p);
      if (photo) return photo.url;
    }
  }
  return null;
}

export function usePlacePhoto(name: string | null, city: string | null = null): string | null {
  const key = name ? `place:${norm(name)}|${norm(city ?? "")}` : null;
  const [, rerender] = useState(0);
  useEffect(() => {
    if (!key || !name || cached(key) !== undefined) return;
    let alive = true;
    let p = inflight.get(key);
    if (!p) {
      p = findPlacePhoto(name, city)
        .then((u) => store(key, u))
        .catch(() => undefined)
        .finally(() => inflight.delete(key));
      inflight.set(key, p);
    }
    p.then(() => alive && rerender((n) => n + 1));
    return () => {
      alive = false;
    };
  }, [key, name, city]);
  return key ? (cached(key) ?? null) : null;
}

/** Atracción a partir de un texto libre de ciudad ("Seúl Incheon", "Osaka Kansai", "Ciudad de México") */
export function landmarkForText(text: string | null | undefined): CoverPhoto | null {
  if (!text) return null;
  const words = norm(text).split(" ");
  for (let n = words.length; n >= 1; n--) {
    const l = cityLandmarks(words.slice(0, n).join(" "))[0];
    if (l) return { url: landmarkUrl(l), title: l[0] };
  }
  return null;
}
