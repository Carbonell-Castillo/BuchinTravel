"use client";

import dynamic from "next/dynamic";

/** Leaflet necesita `window`: se carga solo en el navegador. */
const Loading = () => (
  <div className="grid h-full min-h-48 w-full place-items-center rounded-[inherit] bg-[#e8eef0] text-sm font-medium text-ink-400">
    <span className="animate-pulse">Cargando mapa…</span>
  </div>
);

export const TripMap = dynamic(() => import("./LeafletMap").then((m) => m.TripMap), { ssr: false, loading: Loading });
export const PickerMap = dynamic(() => import("./LeafletMap").then((m) => m.PickerMap), { ssr: false, loading: Loading });
export type { MapMarker } from "./types";
