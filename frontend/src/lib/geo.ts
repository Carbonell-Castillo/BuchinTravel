/** Utilidades de ubicación: distancias y formato. Nada de esto sale del navegador. */

export interface LatLng {
  lat: number;
  lng: number;
}

/** Distancia en metros (fórmula de haversine) */
export function distanceM(a: LatLng, b: LatLng): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function fmtDistance(m: number): string {
  if (m < 50) return "aquí";
  if (m < 1000) return `a ${Math.round(m / 10) * 10} m`;
  if (m < 10_000) return `a ${(m / 1000).toFixed(1).replace(".0", "")} km`;
  return `a ${Math.round(m / 1000)} km`;
}

/** Minutos caminando (~4.8 km/h, con un 25 % extra porque las calles no van en línea recta) */
export function walkMinutes(m: number): number {
  return Math.max(1, Math.round((m * 1.25) / 80));
}

export function fmtWalk(m: number): string {
  if (m > 4000) return "";
  const min = walkMinutes(m);
  if (min < 60) return `${min} min caminando`;
  return min % 60 ? `${Math.floor(min / 60)} h ${min % 60} min caminando` : `${min / 60} h caminando`;
}
