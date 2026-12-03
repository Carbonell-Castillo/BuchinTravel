"use client";

import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { Camera, Check, Copy, LocateFixed, LogOut, MessageCircle, Pencil, Share2, Trash2, UserPlus, X } from "lucide-react";
import { useState } from "react";
import { api } from "@/lib/api";
import { fmtRange, parseUTC, relativeTime } from "@/lib/dates";
import { photoCreditUrl, useCoverStyle } from "@/lib/covers";
import { GeoSettings } from "../Geo";
import type { Invite, Role } from "@/lib/types";
import { Avatar, Badge, SectionHeader, TripIcon } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/Confirm";
import { useToast } from "@/components/ui/Toast";
import { TripFormSheet } from "@/components/trips/TripForm";
import { useTrip } from "../TripContext";
import { NotificationSettings } from "@/components/NotificationSettings";

const ROLE_LABEL: Record<Role, string> = { owner: "Organizador", editor: "Puede editar", viewer: "Solo ver" };

function inviteUrl(code: string) {
  return `${window.location.origin}/join/?code=${code}`;
}

export function SettingsView() {
  const { data, me, isOwner, canEdit, refresh } = useTrip();
  const cover = useCoverStyle({ ...data.trip, destinations: data.destinations }, "card");
  const toast = useToast();
  const confirm = useConfirm();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [role, setRole] = useState<"editor" | "viewer">("editor");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const invite: Invite | undefined = data.invites[0];
  const full = data.members.length >= data.max_members;

  const createInvite = async () => {
    setBusy(true);
    try {
      await api("members.php?action=invite", { method: "POST", body: { trip_id: data.trip.id, role } });
      await refresh();
      toast.success("Enlace de invitación listo");
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  const copy = async (code: string) => {
    await navigator.clipboard?.writeText(inviteUrl(code));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const share = async (code: string) => {
    const url = inviteUrl(code);
    const when = data.trip.start_date ? ` (${fmtRange(data.trip.start_date, data.trip.end_date)})` : "";
    const text = `¡Únete a nuestro viaje "${data.trip.name}"${when} en BuchinTravel! Ahí tenemos vuelos, boletos, itinerario y gastos. Toca el enlace (si tienes la app, se abre ahí):`;
    if (navigator.share) {
      try {
        await navigator.share({ title: data.trip.name, text, url });
      } catch {
        /* cancelado */
      }
    } else {
      window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, "_blank");
    }
  };

  const revoke = async (id: number) => {
    try {
      await api("members.php?action=revoke", { method: "POST", body: { invite_id: id } });
      await refresh();
    } catch (e) {
      toast.error(e);
    }
  };

  const changeRole = async (userId: number, r: "editor" | "viewer") => {
    try {
      await api("members.php?action=role", { method: "POST", body: { trip_id: data.trip.id, user_id: userId, role: r } });
      await refresh();
      toast.success("Permiso actualizado");
    } catch (e) {
      toast.error(e);
    }
  };

  const removeMember = async (userId: number, name: string) => {
    const self = userId === me.id;
    const ok = await confirm({
      title: self ? "¿Salir de este viaje?" : `¿Quitar a ${name}?`,
      message: self ? "Dejarás de ver el viaje. Te pueden volver a invitar." : `${name} ya no podrá ver el viaje.`,
      confirmText: self ? "Salir" : "Quitar",
      danger: true,
    });
    if (!ok) return;
    try {
      await api("members.php?action=remove", { method: "POST", body: { trip_id: data.trip.id, user_id: userId } });
      if (self) router.replace("/trips/");
      else {
        await refresh();
        toast.success(`${name} ya no está en el viaje`);
      }
    } catch (e) {
      toast.error(e);
    }
  };

  const deleteTrip = async () => {
    const ok = await confirm({
      title: `¿Eliminar «${data.trip.name}»?`,
      message: "Se borrarán para siempre vuelos, itinerario, lugares, notas, gastos y todos los documentos subidos.",
      confirmText: "Eliminar viaje",
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`trips.php?id=${data.trip.id}`, { method: "DELETE" });
      toast.success("Viaje eliminado");
      router.replace("/trips/");
    } catch (e) {
      toast.error(e);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <SectionHeader title="Ajustes y personas" />

      {/* Datos del viaje */}
      <section className="card overflow-hidden">
        <div className="relative h-36 p-5 text-white" style={cover.style}>
          {cover.photo ? (
            <a href={photoCreditUrl(cover.photo)} target="_blank" rel="noreferrer" className="absolute bottom-2 right-3 inline-flex items-center gap-1 rounded-full bg-black/30 px-2 py-0.5 text-[10px] font-semibold text-white/85 backdrop-blur hover:bg-black/50">
              <Camera className="h-3 w-3" /> Wikimedia Commons
            </a>
          ) : (
            <div className="absolute inset-0 opacity-20 [background-image:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:18px_18px]" />
          )}
          <span className="absolute right-4 top-4 grid h-11 w-11 place-items-center rounded-2xl bg-white/20 ring-1 ring-white/30 backdrop-blur-md">
            <TripIcon value={data.trip.emoji} className="h-5.5 w-5.5" />
          </span>
          <p className="absolute bottom-5 left-5 right-40 truncate font-display text-2xl font-bold drop-shadow">{data.trip.name}</p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 p-5">
          <div className="text-sm text-ink-500">
            <p className="font-semibold text-ink-800">{fmtRange(data.trip.start_date, data.trip.end_date)}</p>
            <p>Moneda principal: {data.trip.currency}</p>
            {data.trip.description ? <p className="mt-1 max-w-lg whitespace-pre-line">{data.trip.description}</p> : null}
          </div>
          {canEdit ? (
            <Button variant="secondary" onClick={() => setEditing(true)}>
              <Pencil className="h-4 w-4" /> Editar viaje
            </Button>
          ) : null}
        </div>
      </section>

      {/* Personas */}
      <section className="card p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold">Viajeros</h2>
            <p className="text-sm text-ink-400">
              {data.members.length} de {data.max_members} personas
            </p>
          </div>
        </div>
        <ul className="flex flex-col gap-2">
          {data.members.map((m) => (
            <motion.li layout key={m.id} className="flex items-center gap-3 rounded-2xl bg-sand-50 p-3 ring-1 ring-ink-900/5">
              <Avatar name={m.name} color={m.color} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-ink-800">
                  {m.name} {m.id === me.id ? <span className="font-normal text-ink-400">(tú)</span> : null}
                </p>
                <p className="truncate text-xs text-ink-400">{m.email}</p>
              </div>
              {isOwner && m.role !== "owner" ? (
                <div className="flex shrink-0 rounded-full bg-white p-0.5 ring-1 ring-ink-100">
                  {(["editor", "viewer"] as const).map((r) => (
                    <button
                      key={r}
                      onClick={() => m.role !== r && changeRole(m.id, r)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${m.role === r ? "bg-ink-900 text-white" : "text-ink-400 hover:text-ink-700"}`}
                    >
                      {r === "editor" ? "Edita" : "Solo ve"}
                    </button>
                  ))}
                </div>
              ) : (
                <Badge className={m.role === "owner" ? "bg-brand-50 text-brand-700" : undefined}>{ROLE_LABEL[m.role]}</Badge>
              )}
              {m.role !== "owner" && (isOwner || m.id === me.id) ? (
                <button onClick={() => removeMember(m.id, m.name)} className="grid h-8 w-8 place-items-center rounded-full text-ink-300 hover:bg-rose-50 hover:text-rose-600" aria-label={m.id === me.id ? "Salir del viaje" : "Quitar"}>
                  {m.id === me.id ? <LogOut className="h-4 w-4" /> : <X className="h-4 w-4" />}
                </button>
              ) : null}
            </motion.li>
          ))}
        </ul>

        {/* Invitación */}
        {isOwner && !full ? (
          <div className="mt-5 rounded-3xl bg-[linear-gradient(135deg,#fff3ef,#ffe3d9)] p-5">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-white text-brand-600 shadow-soft">
                <UserPlus className="h-5 w-5" />
              </span>
              <div>
                <p className="font-bold text-ink-900">Invita a tu acompañante</p>
                <p className="text-sm text-ink-500">Comparte el enlace por WhatsApp. Al abrirlo podrá crear su cuenta y entrar al viaje.</p>
              </div>
            </div>
            {invite ? (
              <div className="mt-4 flex flex-col gap-3">
                <div className="flex items-center gap-2 rounded-2xl bg-white p-2 pl-4 shadow-soft">
                  <span className="min-w-0 flex-1 truncate font-mono text-xs text-ink-500">{inviteUrl(invite.code)}</span>
                  <Button size="sm" variant={copied ? "soft" : "dark"} onClick={() => copy(invite.code)}>
                    {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? "Copiado" : "Copiar"}
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" onClick={() => share(invite.code)}>
                    {typeof navigator !== "undefined" && "share" in navigator ? <Share2 className="h-4 w-4" /> : <MessageCircle className="h-4 w-4" />} Compartir
                  </Button>
                  <span className="text-xs text-ink-400">
                    {ROLE_LABEL[invite.role]} · vence {relativeTime(parseUTC(invite.expires_at))}
                  </span>
                  <button onClick={() => revoke(invite.id)} className="ml-auto text-xs font-semibold text-rose-600 hover:underline">
                    Anular enlace
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <div className="flex gap-1 rounded-full bg-white p-1 shadow-soft">
                  {(["editor", "viewer"] as const).map((r) => (
                    <button key={r} onClick={() => setRole(r)} className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${role === r ? "bg-ink-900 text-white" : "text-ink-500"}`}>
                      {ROLE_LABEL[r]}
                    </button>
                  ))}
                </div>
                <Button onClick={createInvite} loading={busy}>
                  Crear enlace
                </Button>
              </div>
            )}
          </div>
        ) : null}
        {isOwner && full ? <p className="mt-4 text-sm text-ink-400">El viaje ya tiene el máximo de {data.max_members} personas.</p> : null}
      </section>

      {/* Ubicación */}
      <section className="card p-5">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <LocateFixed className="h-5 w-5 text-sky-500" /> Estoy aquí
        </h2>
        <p className="mb-4 mt-0.5 text-sm text-ink-400">Ubicación durante el viaje para marcar lugares y ver qué tienes cerca.</p>
        <GeoSettings />
      </section>

      {/* Notificaciones de este dispositivo (activar, elegir avisos, prueba) e instalar la app */}
      <NotificationSettings />

      {/* Zona peligrosa */}
      <section className="card p-5">
        <h2 className="text-lg font-bold">Zona delicada</h2>
        {isOwner ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-400">Eliminar el viaje borra toda su información y archivos.</p>
            <Button variant="secondary" className="text-rose-600" onClick={deleteTrip}>
              <Trash2 className="h-4 w-4" /> Eliminar viaje
            </Button>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-400">Dejarás de ver este viaje.</p>
            <Button variant="secondary" className="text-rose-600" onClick={() => removeMember(me.id, me.name)}>
              <LogOut className="h-4 w-4" /> Salir del viaje
            </Button>
          </div>
        )}
      </section>

      <TripFormSheet
        open={editing}
        onClose={() => setEditing(false)}
        trip={data.trip}
        destinations={data.destinations}
        sights={data.places
          .filter((p) => ["sight", "museum", "nature", "tour"].includes(p.category))
          .sort((a, b) => Number(b.must_go) - Number(a.must_go))
          .map((p) => p.name)}
        onSaved={() => {
          setEditing(false);
          refresh();
        }}
      />
    </div>
  );
}
