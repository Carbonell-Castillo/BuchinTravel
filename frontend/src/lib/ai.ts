"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { todayISO } from "./dates";
import type { Category, TrainMode } from "./types";

export interface AiStatus {
  model: string;
  own_key: { hint: string; share: boolean; valid: boolean } | null;
  available: boolean;
  shared_by: string | null;
}

export interface AiProposal {
  kind: "place" | "activity" | "checklist" | "note";
  title: string;
  category: Category;
  day: string | null;
  start_time: string | null;
  address: string | null;
  notes: string | null;
  list: "todo" | "packing";
  destination_id: number | null;
}

export interface AiChatMessage {
  role: "user" | "assistant";
  content: string;
  proposals?: AiProposal[];
  added?: number[]; // índices de propuestas ya agregadas
  error?: boolean;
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
    document_id?: number;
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
    document_id?: number;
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
    document_id?: number;
  }[];
  entries: { title: string; category: Category; day: string | null; start_time: string | null; address: string; notes: string; document_id?: number }[];
}

export interface AiPlaceInfo {
  text: string;
  sources: { url: string; title: string }[];
  web: boolean;
}

export const AI_MODEL_LABEL = "Claude Sonnet";

export function aiChat(tripId: number, messages: AiChatMessage[]) {
  return api<{ reply: string; proposals: AiProposal[] }>("ai.php?action=chat", {
    method: "POST",
    body: {
      trip_id: tripId,
      today: todayISO(),
      messages: messages.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content })),
    },
  });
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
