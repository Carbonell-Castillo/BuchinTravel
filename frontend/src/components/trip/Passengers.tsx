"use client";

/**
 * Boletos por persona en un vuelo o tren: cada viajero con su asiento, coche y su propio
 * boleto/pase (PDF, foto o Wallet). Los integrantes del viaje aparecen siempre; se pueden
 * agregar otros pasajeros (niños, amigos que no usan la app…).
 */
import { Armchair, Check, Paperclip, Plus, SquareStack, Ticket, UserPlus } from "lucide-react";
import { useRef, useState } from "react";
import { api } from "@/lib/api";
import type { AiPassenger } from "@/lib/ai";
import { cn, firstName } from "@/lib/format";
import { docsFor } from "@/lib/trip";
import type { Member, Pass, TripBundle } from "@/lib/types";
import { Avatar } from "@/components/ui/Bits";
import { Input, Textarea } from "@/components/ui/Field";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { ACCEPT, Attachments, DocIcon, openDocument, useUploader } from "./Attachments";
import { FormSheet, fieldErr } from "./FormSheet";
import { useTrip } from "./TripContext";

export type PassKind = "flight" | "train";
const col = (k: PassKind) => (k === "flight" ? "flight_id" : "train_id");

/* ------------------------- Nombres de boleto → integrantes ------------------------- */

const TITLES = new Set(["mr", "mrs", "ms", "miss", "mstr", "sr", "sra", "srta", "dr", "chd", "inf", "adt"]);
const tokens = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((t) => t.length >= 2 && !TITLES.has(t));

/** "CASTILLO/BRYAN MR" → el integrante "Bryan Castillo" (o undefined si no hay uno claro) */
export function matchMember(members: Member[], name: string): Member | undefined {
  const p = new Set(tokens(name));
  if (!p.size) return undefined;
  let best: { m: Member; score: number } | undefined;
  let tie = false;
  for (const m of members) {
    const t = tokens(m.name);
    const score = t.reduce((n, x, i) => n + (p.has(x) ? (i === 0 ? 2 : 1) : 0), 0);
    if (!score) continue;
    if (!best || score > best.score) {
      best = { m, score };
      tie = false;
    } else if (score === best.score) tie = true;
  }
  return best && !tie ? best.m : undefined;
}

export function passesFor(b: TripBundle, kind: PassKind, parentId: number): Pass[] {
  return (b.passes ?? []).filter((p) => p[col(kind)] === parentId);
}

/** El boleto ya guardado de ese pasajero (por integrante o por nombre) */
function findPass(b: TripBundle, existing: Pass[], name: string): Pass | undefined {
  const member = matchMember(b.members, name);
  const norm = tokens(name).sort().join(" ");
  return existing.find((x) => (member && x.member_id === member.id) || (x.name && tokens(x.name).sort().join(" ") === norm));
}

const sameSeat = (a: string | null | undefined, b: string | null | undefined) => (a ?? "").replace(/\s+/g, "").toUpperCase() === (b ?? "").replace(/\s+/g, "").toUpperCase();

/** ¿Ya están guardados todos esos boletos (cada pasajero con su asiento)? Sirve para no ofrecer "Guardar boletos" otra vez */
export function passengersSaved(b: TripBundle, kind: PassKind, parentId: number, list: AiPassenger[] | undefined): boolean {
  if (!list?.length) return false;
  const existing = passesFor(b, kind, parentId);
  return list.every((p) => {
    const prev = findPass(b, existing, p.name);
    return !!prev && (!p.seat || sameSeat(prev.seat, p.seat)) && (kind !== "train" || !p.car || sameSeat(prev.car, p.car));
  });
}

const passName = (b: TripBundle, p: Pass) => p.name || b.members.find((m) => m.id === p.member_id)?.name || "Pasajero";

/**
 * Crea (o completa) los boletos por persona que Claude leyó y vincula a cada uno su archivo.
 * Devuelve los documentos que quedaron vinculados a un pasajero (para no vincularlos al vuelo/tren).
 */
export function usePassengerSaver() {
  const { data, refresh } = useTrip();
  return async (kind: PassKind, parentId: number, list: AiPassenger[] | undefined): Promise<number[]> => {
    if (!list?.length) return [];
    const existing = passesFor(data, kind, parentId);
    // Un archivo se vincula a la persona solo si es suyo (no un PDF con todos los pasajeros)
    const uses = new Map<number, number>();
    list.forEach((p) => p.document_id && uses.set(p.document_id, (uses.get(p.document_id) ?? 0) + 1));
    const linked: number[] = [];
    let failed: unknown = null;
    let fails = 0;
    for (const p of list) {
      const member = matchMember(data.members, p.name);
      const prev = findPass(data, existing, p.name);
      const fields = { seat: p.seat || null, car: kind === "train" ? p.car || null : null, seat_class: p.seat_class || null, ticket_number: p.ticket_number || null };
      try {
        let id: number;
        if (prev) {
          const patch = Object.fromEntries(Object.entries(fields).filter(([, v]) => v));
          if (Object.keys(patch).length) await api(`resource.php?type=passes&id=${prev.id}`, { method: "PUT", body: patch });
          id = prev.id;
        } else {
          const row = await api<Pass>("resource.php?type=passes", {
            method: "POST",
            body: { ...fields, trip_id: data.trip.id, [col(kind)]: parentId, member_id: member?.id ?? null, name: member ? member.name : p.name },
          });
          id = row.id;
        }
        if (p.document_id && uses.get(p.document_id) === 1) {
          await api(`files.php?id=${p.document_id}`, { method: "PUT", body: { entity_type: "passes", entity_id: id } });
          linked.push(p.document_id);
        }
      } catch (e) {
        // un pasajero que falla no detiene a los demás
        failed = e;
        fails++;
      }
    }
    await refresh();
    // Si no se pudo guardar ninguno, se avisa (antes fallaba en silencio y parecía que el botón no hacía nada)
    if (fails === list.length) throw failed;
    return linked;
  };
}

/* ------------------------------- Formulario ------------------------------- */

function PassForm({ kind, parentId, pass, member, open, onClose }: { kind: PassKind; parentId: number; pass?: Pass; member?: Member; open: boolean; onClose: () => void }) {
  const { data } = useTrip();
  const who = member ?? data.members.find((m) => m.id === pass?.member_id);
  const [f, setF] = useState({
    name: pass?.name ?? who?.name ?? "",
    seat: pass?.seat ?? "",
    car: pass?.car ?? "",
    seat_class: pass?.seat_class ?? "",
    ticket_number: pass?.ticket_number ?? "",
    booking_ref: pass?.booking_ref ?? "",
    notes: pass?.notes ?? "",
  });
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));
  const label = who ? firstName(who.name) : f.name || "pasajero";
  return (
    <FormSheet
      open={open}
      onClose={onClose}
      type="passes"
      id={pass?.id}
      size="sm"
      title={pass ? `Boleto de ${label}` : who ? `Boleto de ${label}` : "Otro pasajero"}
      subtitle={kind === "flight" ? "Asiento y pase de abordar de esta persona" : "Coche, asiento y boleto de esta persona"}
      what={`el boleto de ${label}`}
      submitLabel={pass ? "Guardar" : "Agregar boleto"}
      build={() => ({ ...f, car: kind === "train" ? f.car : "", [col(kind)]: parentId, member_id: who?.id ?? null, name: who ? who.name : f.name })}
    >
      {(err) => (
        <>
          {who ? (
            <div className="flex items-center gap-3 rounded-2xl bg-sand-50 p-3 ring-1 ring-ink-900/5">
              <Avatar name={who.name} color={who.color} size="md" />
              <p className="font-bold text-ink-800">{who.name}</p>
            </div>
          ) : (
            <Input label="Nombre (como en el boleto)" value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Ana López" required autoFocus error={fieldErr(err, "name")} />
          )}
          <div className={cn("grid gap-3", kind === "train" ? "grid-cols-3" : "grid-cols-2")}>
            {kind === "train" ? <Input label="Coche" value={f.car} onChange={(e) => set("car", e.target.value)} placeholder="7" /> : null}
            <Input label="Asiento" value={f.seat} onChange={(e) => set("seat", e.target.value.toUpperCase())} placeholder={kind === "train" ? "12A" : "23A"} />
            <Input label="Clase" value={f.seat_class} onChange={(e) => set("seat_class", e.target.value)} placeholder={kind === "train" ? "Turista" : "Económica"} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label={kind === "flight" ? "No. de boleto" : "No. de boleto"} value={f.ticket_number} onChange={(e) => set("ticket_number", e.target.value)} placeholder="139 2400…" />
            <Input label="Reservación" value={f.booking_ref} onChange={(e) => set("booking_ref", e.target.value.toUpperCase())} placeholder="ABC123" />
          </div>
          <Textarea label="Notas" rows={2} value={f.notes} onChange={(e) => set("notes", e.target.value)} placeholder={kind === "flight" ? "Grupo de abordaje, equipaje, comida especial…" : "Vagón con reserva, salida del andén…"} />
          {pass ? (
            <div className="flex flex-col gap-1.5">
              <span className="px-1 text-sm font-semibold text-ink-700">{kind === "flight" ? "Pase de abordar" : "Boleto"}</span>
              <Attachments entityType="passes" entityId={pass.id} category={kind === "flight" ? "flight" : "transport"} />
            </div>
          ) : (
            <p className="px-1 text-xs text-ink-400">Después de agregarlo podrás subir su boleto, o usa el botón de subir en la lista.</p>
          )}
        </>
      )}
    </FormSheet>
  );
}

/* --------------------------------- Lista --------------------------------- */

interface PassRow {
  key: string;
  member?: Member;
  pass?: Pass;
}

export function Passengers({ kind, parentId }: { kind: PassKind; parentId: number }) {
  const { data, me, canEdit } = useTrip();
  const toast = useToast();
  const { upload, progress } = useUploader();
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<PassRow | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [form, setForm] = useState<{ n: number; row: PassRow | null } | null>(null);

  const passes = passesFor(data, kind, parentId);
  const rows: PassRow[] = [
    ...data.members.map((m) => ({ key: `m${m.id}`, member: m, pass: passes.find((p) => p.member_id === m.id) })),
    ...passes.filter((p) => !p.member_id || !data.members.some((m) => m.id === p.member_id)).map((p) => ({ key: `p${p.id}`, pass: p })),
  ];
  const withTicket = rows.filter((r) => r.pass && docsFor(data, "passes", r.pass.id).length).length;

  if (!passes.length && !canEdit) return null;

  const pickFor = (row: PassRow) => {
    target.current = row;
    input.current?.click();
  };

  const onFiles = async (files: File[]) => {
    const row = target.current;
    if (!row || !files.length) return;
    setBusyKey(row.key);
    try {
      let id = row.pass?.id;
      if (!id) {
        const created = await api<Pass>("resource.php?type=passes", {
          method: "POST",
          body: { trip_id: data.trip.id, [col(kind)]: parentId, member_id: row.member?.id ?? null, name: row.member?.name ?? "" },
        });
        id = created.id;
      }
      const who = row.member?.name ?? row.pass?.name ?? "pasajero";
      await upload(files, { category: kind === "flight" ? "flight" : "transport", entity_type: "passes", entity_id: id, label: `${kind === "flight" ? "Pase" : "Boleto"} · ${firstName(who)}` });
    } catch (e) {
      toast.error(e);
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="rounded-2xl bg-sand-50 p-2 ring-1 ring-ink-900/5">
      <div className="flex items-center justify-between px-2 pb-1.5 pt-1">
        <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-ink-400">
          <Ticket className="h-3.5 w-3.5" /> Boletos por persona
        </p>
        <span className={cn("text-[11px] font-bold", withTicket === rows.length && rows.length ? "text-emerald-600" : "text-ink-400")}>
          {withTicket}/{rows.length} con boleto
        </span>
      </div>
      <ul className="flex flex-col gap-1">
        {rows.map((r) => {
          const name = r.member ? (r.member.id === me.id ? `${firstName(r.member.name)} (yo)` : r.member.name) : r.pass ? passName(data, r.pass) : "";
          const docs = r.pass ? docsFor(data, "passes", r.pass.id) : [];
          const bits = r.pass
            ? [
                r.pass.car ? { icon: SquareStack, text: `Coche ${r.pass.car}` } : null,
                r.pass.seat ? { icon: Armchair, text: `Asiento ${r.pass.seat}` } : null,
                r.pass.seat_class ? { icon: null, text: r.pass.seat_class } : null,
              ].filter((x): x is { icon: typeof Armchair | null; text: string } => !!x)
            : [];
          const busy = busyKey === r.key;
          return (
            <li key={r.key} className="flex items-center gap-2.5 rounded-xl bg-white px-2.5 py-2 ring-1 ring-ink-900/5">
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => setForm({ n: Date.now(), row: r })}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left disabled:cursor-default"
                aria-label={canEdit ? `Editar boleto de ${name}` : undefined}
              >
                <Avatar name={r.member?.name ?? name} color={r.member?.color ?? null} size="sm" className={r.member ? "" : "!bg-ink-400"} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold text-ink-800">{name}</span>
                  <span className="flex flex-wrap items-center gap-x-2 text-xs text-ink-500">
                    {bits.length ? (
                      bits.map((b) => (
                        <span key={b.text} className="inline-flex items-center gap-1 font-semibold">
                          {b.icon ? <b.icon className="h-3 w-3 text-ink-300" /> : null}
                          {b.text}
                        </span>
                      ))
                    ) : (
                      <span className="text-ink-400">{canEdit ? "Toca para poner asiento" : "Sin asiento"}</span>
                    )}
                  </span>
                </span>
              </button>
              <span className="flex shrink-0 items-center gap-1">
                {docs.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => openDocument(d, toast.error)}
                    title={d.label}
                    className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-1.5 text-xs font-bold text-sky-700 ring-1 ring-sky-100 transition hover:bg-sky-100"
                  >
                    <DocIcon mime={d.mime} className="h-3.5 w-3.5" />
                    {docs.length === 1 ? "Boleto" : null}
                  </button>
                ))}
                {canEdit && !docs.length ? (
                  <button
                    type="button"
                    onClick={() => pickFor(r)}
                    disabled={busy || progress != null}
                    className="inline-flex items-center gap-1 rounded-full border border-dashed border-ink-200 px-2.5 py-1.5 text-xs font-semibold text-ink-500 transition hover:border-brand-300 hover:text-brand-600 disabled:opacity-60"
                  >
                    {busy ? <Spinner className="h-3.5 w-3.5" /> : <Paperclip className="h-3.5 w-3.5" />}
                    {busy && progress != null ? `${progress}%` : "Subir"}
                  </button>
                ) : docs.length ? (
                  <Check className="h-4 w-4 text-emerald-500" aria-label="Con boleto" />
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
      {canEdit ? (
        <button type="button" onClick={() => setForm({ n: Date.now(), row: null })} className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold text-ink-500 transition hover:bg-white hover:text-brand-600">
          {rows.length ? <UserPlus className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />} Otro pasajero
        </button>
      ) : null}
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          void onFiles(files);
        }}
      />
      {form ? <PassForm key={form.n} kind={kind} parentId={parentId} pass={form.row?.pass} member={form.row?.member} open onClose={() => setForm(null)} /> : null}
    </div>
  );
}
