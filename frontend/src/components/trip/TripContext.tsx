"use client";

import { createContext, useContext } from "react";
import type { ResourceType, TripBundle, User } from "@/lib/types";

export type TabKey =
  | "hoy"
  | "itinerario"
  | "checklist"
  | "ruta"
  | "vuelos"
  | "trenes"
  | "hospedaje"
  | "lugares"
  | "mapa"
  | "asistente"
  | "boletos"
  | "documentos"
  | "notas"
  | "gastos"
  | "actividad"
  | "ajustes";

export interface TripCtx {
  data: TripBundle;
  me: User;
  canEdit: boolean;
  isOwner: boolean;
  refresh: () => Promise<void>;
  /** Crea (sin id) o actualiza (con id) un registro y refresca. */
  save: <T = unknown>(type: ResourceType, values: Record<string, unknown>, id?: number) => Promise<T>;
  /** Pide confirmación, elimina y refresca. Devuelve true si se eliminó. */
  remove: (type: ResourceType, id: number, what: string) => Promise<boolean>;
  /** Cambio instantáneo (optimista) de un campo, p. ej. marcar como hecho. */
  toggle: (type: ResourceType, id: number, field: string, value: boolean) => Promise<void>;
  go: (tab: TabKey, extra?: Record<string, string>) => void;
  param: (key: string) => string | null;
}

export const TripContext = createContext<TripCtx | null>(null);

export function useTrip(): TripCtx {
  const ctx = useContext(TripContext);
  if (!ctx) throw new Error("useTrip fuera de <TripContext>");
  return ctx;
}
