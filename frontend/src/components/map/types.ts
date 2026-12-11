import type { LucideIcon } from "lucide-react";

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  icon: LucideIcon;
  color: string;
  title: string;
  subtitle?: string;
  kindLabel?: string;
  num?: number;
  /** Líneas extra en la tarjeta del pin (p. ej. asientos de cada persona) */
  details?: string[];
  /** Botones de la tarjeta; si no hay, se muestra "Cómo llegar" */
  links?: { label: string; href: string }[];
}
