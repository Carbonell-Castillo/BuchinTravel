import { Bus, MapPinCheck, type LucideIcon, Ship, TrainFront, TrainFrontTunnel } from "lucide-react";
import type { Train, TrainMode } from "./types";

/** Tipos de transporte terrestre/marítimo: etiqueta, ícono y color de la tarjeta */
export const TRAIN_MODES: Record<TrainMode, { label: string; plural: string; icon: LucideIcon; arrive: LucideIcon; color: string; gradient: string; early: number }> = {
  train: { label: "Tren", plural: "trenes", icon: TrainFront, arrive: MapPinCheck, color: "#059669", gradient: "linear-gradient(135deg, #10b981, #065f46)", early: 15 },
  highspeed: { label: "Tren bala", plural: "trenes bala", icon: TrainFrontTunnel, arrive: MapPinCheck, color: "#0d9488", gradient: "linear-gradient(135deg, #14b8a6, #134e4a)", early: 20 },
  bus: { label: "Bus", plural: "buses", icon: Bus, arrive: MapPinCheck, color: "#7c3aed", gradient: "linear-gradient(135deg, #8b5cf6, #4c1d95)", early: 20 },
  ferry: { label: "Ferry", plural: "ferris", icon: Ship, arrive: MapPinCheck, color: "#0284c7", gradient: "linear-gradient(135deg, #0ea5e9, #075985)", early: 40 },
  other: { label: "Traslado", plural: "traslados", icon: TrainFront, arrive: MapPinCheck, color: "#475569", gradient: "linear-gradient(135deg, #64748b, #1e293b)", early: 15 },
};

export const trainMode = (t: Pick<Train, "mode">) => TRAIN_MODES[t.mode] ?? TRAIN_MODES.train;

/** Texto de búsqueda en mapas para una estación */
export const stationQuery = (station: string, city?: string | null) => (city && !station.toLowerCase().includes(city.toLowerCase()) ? `${station}, ${city}` : station);

/** Punto (coords o texto) de la estación de salida / llegada */
export const stationAt = (t: Train, end: "from" | "to") => {
  const lat = end === "from" ? t.from_lat : t.to_lat;
  const lng = end === "from" ? t.from_lng : t.to_lng;
  return lat != null && lng != null ? `${lat},${lng}` : stationQuery(end === "from" ? t.from_station : t.to_station, end === "from" ? t.from_city : t.to_city);
};

/** Ruta en Google Maps entre las dos estaciones en transporte público (muestra horarios y alternativas) */
export function transitUrl(t: Train): string {
  const qs = new URLSearchParams({ api: "1", origin: stationAt(t, "from"), destination: stationAt(t, "to"), travelmode: "transit" });
  return `https://www.google.com/maps/dir/?${qs}`;
}
