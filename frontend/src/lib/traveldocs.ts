/** Documentos importantes: tipos, vigencia y avisos (pasaporte por vencer, falta el seguro…) */
import { BadgeCheck, Car, IdCard, type LucideIcon, NotebookTabs, ShieldPlus, Stamp, Syringe } from "lucide-react";
import { diffDays, todayISO } from "./dates";
import type { DocCategory, TravelDoc, TravelDocKind, TripBundle } from "./types";

export const DOC_KINDS: Record<TravelDocKind, { label: string; icon: LucideIcon; color: string; number: string; issuer: string; category: DocCategory; perPerson: boolean }> = {
  passport: { label: "Pasaporte", icon: NotebookTabs, color: "#1d4ed8", number: "No. de pasaporte", issuer: "País que lo emite", category: "id", perPerson: true },
  visa: { label: "Visa / permiso", icon: Stamp, color: "#7c3aed", number: "No. de visa o ETA", issuer: "País de la visa", category: "id", perPerson: true },
  insurance: { label: "Seguro de viaje", icon: ShieldPlus, color: "#059669", number: "No. de póliza", issuer: "Aseguradora", category: "insurance", perPerson: false },
  id_card: { label: "Identificación", icon: IdCard, color: "#0284c7", number: "No. de identificación", issuer: "Emitida por", category: "id", perPerson: true },
  license: { label: "Licencia de conducir", icon: Car, color: "#d97706", number: "No. de licencia", issuer: "País / estado", category: "id", perPerson: true },
  vaccine: { label: "Vacunas / salud", icon: Syringe, color: "#db2777", number: "Folio o certificado", issuer: "Institución", category: "other", perPerson: true },
  other: { label: "Otro documento", icon: BadgeCheck, color: "#64748b", number: "Número", issuer: "Emitido por", category: "other", perPerson: false },
};

export const docTitle = (d: Pick<TravelDoc, "title" | "kind">) => d.title?.trim() || DOC_KINDS[d.kind]?.label || "Documento";

/** "G12345678" → "•••• 5678" */
export const maskNumber = (n: string) => (n.length <= 4 ? n : `•••• ${n.slice(-4)}`);

export type DocStatus =
  | { level: "expired"; text: string }
  | { level: "trip"; text: string } // vence antes de que termine el viaje
  | { level: "passport6"; text: string } // pasaporte con menos de 6 meses de vigencia al regresar
  | { level: "soon"; text: string } // vence en menos de 90 días
  | { level: "ok"; text: string }
  | { level: "none"; text: string };

/** Estado de vigencia de un documento respecto a hoy y a las fechas del viaje */
export function docStatus(d: TravelDoc, tripEnd: string | null, today = todayISO()): DocStatus {
  if (!d.expires_on) return { level: "none", text: "Sin fecha de vencimiento" };
  const left = diffDays(today, d.expires_on);
  if (left < 0) return { level: "expired", text: "Vencido" };
  if (tripEnd && d.expires_on < tripEnd) return { level: "trip", text: "Vence antes de terminar el viaje" };
  // Muchos países piden que el pasaporte tenga 6 meses de vigencia al entrar
  if (d.kind === "passport" && tripEnd && diffDays(tripEnd, d.expires_on) < 183) return { level: "passport6", text: "Menos de 6 meses de vigencia al viajar" };
  if (left < 90) return { level: "soon", text: `Vence en ${left} ${left === 1 ? "día" : "días"}` };
  return { level: "ok", text: "Vigente" };
}

export const STATUS_STYLE: Record<DocStatus["level"], string> = {
  expired: "bg-rose-50 text-rose-700 ring-rose-200",
  trip: "bg-rose-50 text-rose-700 ring-rose-200",
  passport6: "bg-amber-50 text-amber-800 ring-amber-200",
  soon: "bg-amber-50 text-amber-800 ring-amber-200",
  ok: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  none: "bg-sand-100 text-ink-500 ring-ink-100",
};

export interface DocAlert {
  key: string;
  level: "danger" | "warn" | "info";
  text: string;
  /** Sugerencia para agregar: tipo y persona */
  add?: { kind: TravelDocKind; member_id: number | null };
  doc?: TravelDoc;
}

/** Problemas y faltantes: vencidos, por vencer, pasaporte sin 6 meses, sin pasaporte, sin seguro */
export function docAlerts(b: TripBundle): DocAlert[] {
  const docs = b.travel_docs ?? [];
  const end = b.trip.end_date ?? b.trip.start_date;
  const out: DocAlert[] = [];
  const name = (id: number | null) => (id ? (b.members.find((m) => m.id === id)?.name.split(" ")[0] ?? "Alguien") : "todos");
  for (const d of docs) {
    const s = docStatus(d, end);
    if (s.level === "expired" || s.level === "trip") out.push({ key: `d${d.id}`, level: "danger", text: `${docTitle(d)} de ${name(d.member_id)}: ${s.text.toLowerCase()}`, doc: d });
    else if (s.level === "passport6" || s.level === "soon") out.push({ key: `d${d.id}`, level: "warn", text: `${docTitle(d)} de ${name(d.member_id)}: ${s.text.toLowerCase()}`, doc: d });
  }
  // ¿Viaje internacional? Si hay más de un país o algún destino, se sugiere pasaporte y seguro
  if (b.destinations.length) {
    for (const m of b.members) {
      if (!docs.some((d) => d.kind === "passport" && d.member_id === m.id)) out.push({ key: `p${m.id}`, level: "info", text: `Falta el pasaporte de ${m.name.split(" ")[0]}`, add: { kind: "passport", member_id: m.id } });
    }
    if (!docs.some((d) => d.kind === "insurance")) out.push({ key: "ins", level: "info", text: "Sin seguro de viaje registrado", add: { kind: "insurance", member_id: null } });
  }
  return out;
}

/** Días hasta que vence (para ordenar) */
export const daysLeft = (d: TravelDoc) => (d.expires_on ? diffDays(todayISO(), d.expires_on) : Infinity);

const normNum = (s: string | null | undefined) => (s ?? "").replace(/[\s-]/g, "").toUpperCase();

/**
 * Registro que conviene completar en lugar de duplicar: mismo tipo y misma persona, y
 * con el mismo número, o (en documentos personales) uno que aún no tiene número.
 */
export function existingDoc(docs: TravelDoc[], kind: TravelDocKind, memberId: number | null | undefined, number: string | null | undefined): TravelDoc | undefined {
  const n = normNum(number);
  return docs.find(
    (d) => d.kind === kind && (d.member_id ?? null) === (memberId ?? null) && ((n !== "" && normNum(d.number) === n) || (DOC_KINDS[kind]?.perPerson && normNum(d.number) === ""))
  );
}

/** Solo los campos con valor: para completar un registro sin borrar lo que ya tenía */
export function filledFields<T extends Record<string, unknown>>(v: T): Partial<T> {
  return Object.fromEntries(Object.entries(v).filter(([, x]) => x != null && x !== "")) as Partial<T>;
}

/**
 * Teléfonos para llamar: el del documento y los que vengan escritos en las notas
 * ("Asistencia: (+1) 2018016266, (+34) 910602847"). Ignora fechas, montos y folios (menos de 9 dígitos).
 */
export function docPhones(d: Pick<TravelDoc, "phone" | "notes">): string[] {
  const out: string[] = [];
  const add = (raw: string) => {
    const s = raw.trim().replace(/[.,;]+$/, "");
    const digits = s.replace(/\D/g, "");
    if (digits.length < 9 || digits.length > 15) return;
    if (/^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}/.test(s)) return; // fecha
    if (!out.some((x) => x.replace(/\D/g, "").endsWith(digits.slice(-9)))) out.push(s);
  };
  if (d.phone) add(d.phone);
  for (const m of (d.notes ?? "").matchAll(/(?:\(\s*\+?\d{1,4}\s*\)|\+\d{1,4})?[\s.-]*\d[\d\s.-]{7,}\d/g)) add(m[0]);
  return out;
}

/** Para el enlace tel: "(+34) 910 602 847" → "+34910602847" */
export const telHref = (phone: string) => {
  const plus = /^\s*\(?\s*\+/.test(phone);
  return `tel:${plus ? "+" : ""}${phone.replace(/\D/g, "")}`;
};
