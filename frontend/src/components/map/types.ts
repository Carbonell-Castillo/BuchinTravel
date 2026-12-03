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
}
