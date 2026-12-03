"use client";

import { motion } from "motion/react";
import { CheckCircle2, ExternalLink, KeyRound, ShieldCheck, Sparkles } from "lucide-react";
import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { AI_MODEL_LABEL, useAiStatus } from "@/lib/ai";
import { Button } from "./ui/Button";
import { Input, Switch } from "./ui/Field";
import { Spinner } from "./ui/Spinner";
import { useConfirm } from "./ui/Confirm";
import { useToast } from "./ui/Toast";

export function AiKeySettings() {
  const { status, reload } = useAiStatus();
  const toast = useToast();
  const confirm = useConfirm();
  const [key, setKey] = useState("");
  const [share, setShare] = useState(true);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api("ai.php?action=save_key", { method: "POST", body: { api_key: key.trim(), share } });
      setKey("");
      setEditing(false);
      await reload();
      toast.success("¡Claude conectado!");
    } catch (e2) {
      setErr((e2 as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  const toggleShare = async (v: boolean) => {
    try {
      await api("ai.php?action=share", { method: "POST", body: { share: v } });
      await reload();
    } catch (e) {
      toast.error(e);
    }
  };

  const disconnect = async () => {
    if (!(await confirm({ title: "¿Desconectar Claude?", message: "Se borrará tu API key de este servidor. El asistente dejará de funcionar en tus viajes (salvo que tu acompañante comparta la suya).", confirmText: "Desconectar", danger: true }))) return;
    try {
      await api("ai.php?action=delete_key", { method: "POST" });
      await reload();
      toast.success("API key eliminada");
    } catch (e) {
      toast.error(e);
    }
  };

  const own = status?.own_key;

  return (
    <section className="card overflow-hidden">
      <div className="flex items-center gap-3 bg-[linear-gradient(135deg,#fff3ef,#fae8ff)] p-6">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[linear-gradient(135deg,#ff7a55,#c026d3)] text-white shadow-soft">
          <Sparkles className="h-6 w-6" />
        </span>
        <div>
          <h2 className="text-xl font-bold">Asistente con Claude</h2>
          <p className="text-sm text-ink-500">
            Conecta tu API key de Anthropic para usar {AI_MODEL_LABEL} en tus viajes.
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-4 p-6 sm:p-8">
        {!status ? (
          <div className="flex justify-center py-4 text-ink-300">
            <Spinner />
          </div>
        ) : own && !editing ? (
          <>
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap items-center gap-3 rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-100">
              <CheckCircle2 className="h-6 w-6 text-emerald-600" />
              <div className="min-w-0 flex-1">
                <p className="font-bold text-emerald-800">{own.valid ? "Claude conectado" : "Hay que volver a vincular la key"}</p>
                <p className="font-mono text-xs text-emerald-700">
                  {own.hint} · {status.model}
                </p>
                {!own.valid ? <p className="mt-1 text-xs text-rose-600">El servidor ya no puede leer la key guardada (cambió su clave secreta). Pégala de nuevo.</p> : null}
              </div>
              <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
                Cambiar
              </Button>
            </motion.div>
            <Switch
              checked={own.share}
              onChange={toggleShare}
              label="Compartir con mis viajes"
              description="Tu acompañante podrá usar el asistente en los viajes que comparten, con tu key."
            />
            <button onClick={disconnect} className="self-start text-sm font-semibold text-rose-600 hover:underline">
              Desconectar y borrar la key
            </button>
          </>
        ) : (
          <form onSubmit={save} className="flex flex-col gap-4">
            {status.shared_by ? (
              <p className="rounded-2xl bg-sky-50 px-4 py-3 text-sm text-sky-800">
                Ahora usas la key que compartió {status.shared_by}. Puedes agregar la tuya si prefieres.
              </p>
            ) : null}
            <Input
              label="API key de Anthropic"
              type="password"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="sk-ant-api03-…"
              autoComplete="off"
              spellCheck={false}
              icon={<KeyRound className="h-4.5 w-4.5" />}
              error={err}
              hint={
                <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-600 hover:underline">
                  Crea una en console.anthropic.com <ExternalLink className="h-3 w-3" />
                </a>
              }
            />
            <Switch checked={share} onChange={setShare} label="Compartir con mis viajes" description="Tu acompañante podrá usar el asistente con tu key." />
            <div className="flex gap-2">
              {own ? (
                <Button variant="secondary" onClick={() => setEditing(false)}>
                  Cancelar
                </Button>
              ) : null}
              <Button type="submit" loading={busy} disabled={!key.trim()} className="flex-1">
                Probar y guardar
              </Button>
            </div>
          </form>
        )}

        <div className="flex gap-2.5 rounded-2xl bg-sand-100 p-4 text-xs leading-relaxed text-ink-500">
          <ShieldCheck className="h-4.5 w-4.5 shrink-0 text-ink-400" />
          <p>
            La key se guarda <b>cifrada</b> en tu servidor y nunca se envía al navegador. Cada consulta se cobra en tu cuenta de Anthropic según su uso.
            Claude recibe los datos del viaje (vuelos, hoteles, itinerario, lugares, notas) solo cuando usas el asistente.
          </p>
        </div>
      </div>
    </section>
  );
}
