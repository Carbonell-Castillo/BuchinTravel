"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { todayISO } from "./dates";
import type { Category, ExpenseCategory, TrainMode, TravelDocKind } from "./types";
import type { RouteStep } from "./route";

export interface AiStatus {
  model: string;
  own_key: { hint: string; share: boolean; valid: boolean } | null;
  available: boolean;
  shared_by: string | null;
}

export interface AiProposal {
  kind: "place" | "activity" | "checklist" | "note" | "attach" | "expense" | "document" | "update" | "remove";
  title: string;
  category: Category;
  day: string | null;
  start_time: string | null;
  end_time?: string | null;
  address: string | null;
  notes: string | null;
  list: "todo" | "packing";
  destination_id: number | null;
  /** Archivos adjuntos que pertenecen a esta propuesta */
  document_ids?: number[];
  /** "attach": registro existente donde se guardan los archivos */
  target_type?: "activities" | "flights" | "trains" | "lodgings" | "places" | null;
  target_id?: number | null;
  passenger?: string | null;
  seat?: string | null;
  car?: string | null;
  /** Pasos para llegar (actividades) */
  route?: RouteStep[];
  /** Gasto (kind "expense"): total, moneda y categoría */
  amount?: number | null;
  currency?: string | null;
  expense_category?: ExpenseCategory;
  /** Documento importante (kind "document"): tipo y número; titular en passenger, emisor en address, vencimiento en day */
  doc_kind?: TravelDocKind | null;
  doc_number?: string | null;
}

export interface AiChatAttachment {
  id: number;
  name: string;
  mime: string;
}

/** Vuelos, trenes y hospedajes que Claude encontró en los adjuntos del chat */
export type AiBookings = Pick<AiExtraction, "flights" | "trains" | "lodgings" | "document_ids" | "expenses">;

/** Total pagado que Claude leyó en un boleto, reserva o recibo */
export interface AiPrice {
  amount: number;
  currency: string;
  paid_on: string | null;
  concept: string;
  document_id: number | null;
}

export interface AiChatMessage {
  role: "user" | "assistant";
  content: string;
  /** Archivos que el usuario adjuntó a este mensaje */
  attachments?: AiChatAttachment[];
  proposals?: AiProposal[];
  bookings?: AiBookings;
  added?: number[]; // índices de propuestas ya agregadas
  error?: boolean;
}

export interface AiPassenger {
  name: string;
  seat: string;
  car: string;
  seat_class: string;
  ticket_number: string;
  document_id: number | null;
}

export interface AiExtraction {
  summary: string;
  document_id: number;
  /** Todos los archivos leídos (cada elemento trae el suyo en document_id) */
  document_ids?: number[];
  flights: {
    airline: string;
    flight_number: string;
    from_code: string;
    from_city: string;
    to_code: string;
    to_city: string;
    depart_at: string | null;
    arrive_at: string | null;
    terminal: string;
    gate: string;
    seats: string;
    booking_ref: string;
    baggage: string;
    notes: string;
    passengers?: AiPassenger[];
    price?: AiPrice | null;
    document_id?: number | null;
  }[];
  trains?: {
    mode: TrainMode;
    operator: string;
    number: string;
    from_station: string;
    from_city: string;
    to_station: string;
    to_city: string;
    depart_at: string | null;
    arrive_at: string | null;
    platform: string;
    car: string;
    seats: string;
    seat_class: string;
    booking_ref: string;
    notes: string;
    passengers?: AiPassenger[];
    price?: AiPrice | null;
    document_id?: number | null;
  }[];
  lodgings: {
    name: string;
    address: string;
    check_in: string | null;
    check_out: string | null;
    confirmation: string;
    phone: string;
    cost: number | null;
    currency: string;
    notes: string;
    price?: AiPrice | null;
    document_id?: number | null;
  }[];
  entries: { title: string; category: Category; day: string | null; start_time: string | null; address: string; notes: string; price?: AiPrice | null; document_id?: number | null }[];
  /** Recibos o pagos sueltos (restaurante, tienda, taxi…) */
  expenses?: AiPrice[];
}

export interface AiPlaceInfo {
  text: string;
  sources: { url: string; title: string }[];
  web: boolean;
}

export const AI_MODEL_LABEL = "Claude Sonnet";

export function aiChat(tripId: number, messages: AiChatMessage[], documentIds: number[] = [], opts: { focusDay?: string } = {}) {
  return api<{ reply: string; proposals: AiProposal[] } & Partial<AiBookings>>("ai.php?action=chat", {
    method: "POST",
    body: {
      trip_id: tripId,
      today: todayISO(),
      // Los archivos de mensajes anteriores van como texto (solo el último mensaje lleva los archivos)
      messages: messages
        .filter((m) => !m.error)
        .map((m) => ({
          role: m.role,
          content: (m.attachments?.length ? `(Adjunté: ${m.attachments.map((a) => a.name).join(", ")})
` : "") + (m.content || (m.attachments?.length ? "Guarda esto en el viaje." : "")),
        })),
      document_ids: documentIds,
      // Chat del día (desde el itinerario)
      ...(opts.focusDay ? { focus_day: opts.focusDay } : {}),
    },
  });
}

/** Pasos para llegar a una actividad, sugeridos por Claude */
export function aiRoute(tripId: number, activityId: number, from?: string) {
  return api<{ from: string; tip: string; steps: RouteStep[] }>("ai.php?action=route", { method: "POST", body: { trip_id: tripId, activity_id: activityId, from: from ?? "" } });
}

export function aiExtract(tripId: number, documents: number | number[]) {
  const ids = Array.isArray(documents) ? documents : [documents];
  return api<AiExtraction>("ai.php?action=extract", { method: "POST", body: { trip_id: tripId, document_ids: ids } });
}

export function aiPlaceInfo(tripId: number, target: { activity_id?: number; place_id?: number }) {
  return api<AiPlaceInfo>("ai.php?action=place_info", { method: "POST", body: { trip_id: tripId, today: todayISO(), ...target } });
}

/** Estado de la key de Claude (propia o compartida por tu acompañante). */
export function useAiStatus(tripId?: number) {
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setStatus(await api<AiStatus>(`ai.php?action=status${tripId ? `&trip_id=${tripId}` : ""}`));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [tripId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);
  return { status, error, reload: load };
}

export interface AiChecklistResult {
  reason: string;
  items: { list: "departure" | "packing" | "todo"; section: string | null; text: string }[];
}

export function aiChecklist(tripId: number, list: "departure" | "packing" | "todo") {
  return api<AiChecklistResult>("ai.php?action=checklist", { method: "POST", body: { trip_id: tripId, list, today: todayISO() } });
}

/** Documento importante que Claude leyó (pasaporte, visa, seguro…) */
export interface AiTravelDoc {
  kind: TravelDocKind;
  holder: string;
  member_id: number | null;
  title: string;
  number: string;
  issuer: string;
  valid_from: string | null;
  expires_on: string | null;
  phone: string;
  notes: string;
  document_id: number;
}

export function aiDocExtract(tripId: number, documentIds: number[]) {
  return api<{ docs: AiTravelDoc[]; document_ids: number[] }>("ai.php?action=doc_extract", { method: "POST", body: { trip_id: tripId, document_ids: documentIds } });
}
