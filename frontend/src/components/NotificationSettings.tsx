"use client";

/**
 * Notificaciones de este dispositivo + instalar la app (Android / pantalla de inicio).
 */
import { motion } from "motion/react";
import { Bell, BellOff, BellRing, BedDouble, CalendarClock, Download, Plane, Smartphone, Sun, Users } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { disablePush, enablePush, getPushPrefs, isInstalledApp, pushState, type PushPrefs, type PushState, savePushPrefs, sendTestPush } from "@/lib/push";
import { Button } from "./ui/Button";
import { Switch } from "./ui/Field";
import { Spinner } from "./ui/Spinner";
import { useToast } from "./ui/Toast";

const PREFS: { key: keyof PushPrefs; label: string; text: string; icon: typeof Bell }[] = [
  { key: "transport", label: "Vuelos y trenes", text: "24 h y 3 h antes de volar; 1 h antes del tren con tu coche y asiento", icon: Plane },
  { key: "plans", label: "Planes del día", text: "Cuando toca salir hacia tu actividad (según cómo llegar)", icon: CalendarClock },
  { key: "lodging", label: "Hospedaje", text: "El día del check-in y del check-out", icon: BedDouble },
  { key: "daily", label: "Resumen del día", text: "A las 8:00 lo que tienen hoy y la víspera del viaje", icon: Sun },
  { key: "changes", label: "Cambios de tu acompañante", text: "Cuando agrega o cambia algo del viaje", icon: Users },
];

/** Enlace a la app de Android (APK publicada en el mismo sitio) */
export const ANDROID_APK = "/app/BuchinTravel.apk";

export function NotificationSettings() {
  const toast = useToast();
  const [state, setState] = useState<PushState | null>(null);
  const [prefs, setPrefs] = useState<PushPrefs | null>(null);
  const [busy, setBusy] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [android, setAndroid] = useState(false);
  const [apk, setApk] = useState(false);

  const load = useCallback(async () => {
    setState(await pushState());
    try {
      setPrefs((await getPushPrefs()).prefs);
    } catch {
      /* servidor sin avisos todavía */
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void load();
      setInstalled(isInstalledApp());
      setAndroid(/android/i.test(navigator.userAgent));
    });
    // El botón de la app Android aparece solo cuando el archivo ya está publicado
    fetch(ANDROID_APK, { method: "HEAD" })
      .then((r) => setApk(r.ok && !(r.headers.get("content-type") ?? "").includes("text/html")))
      .catch(() => setApk(false));
  }, [load]);

  const turnOn = async () => {
    setBusy(true);
    try {
      const s = await enablePush();
      setState(s);
      if (s === "on") {
        toast.success("Avisos activados en este dispositivo");
        await sendTestPush().catch(() => {});
      } else if (s === "denied") toast.info("Bloqueaste las notificaciones. Actívalas en los ajustes del navegador o de la app.");
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    setBusy(true);
    await disablePush();
    setState(await pushState());
    setBusy(false);
    toast.success("Este dispositivo ya no recibirá avisos");
  };

  const setPref = async (k: keyof PushPrefs, v: boolean) => {
    if (!prefs) return;
    const next = { ...prefs, [k]: v };
    setPrefs(next);
    try {
      await savePushPrefs(next);
    } catch (e) {
      toast.error(e);
    }
  };

  const test = async () => {
    setBusy(true);
    try {
      await sendTestPush();
      toast.success("Aviso de prueba enviado");
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card flex flex-col gap-5 p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-600">
            {state === "on" ? <BellRing className="h-6 w-6" /> : <Bell className="h-6 w-6" />}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold">Notificaciones</h2>
            <p className="text-sm text-ink-400">Avisos de vuelos, trenes, planes y cambios del viaje, aunque la app esté cerrada.</p>
          </div>
        </div>

        {state === null ? (
          <Spinner className="h-5 w-5 text-ink-300" />
        ) : state === "unsupported" ? (
          <p className="rounded-2xl bg-sand-100 p-4 text-sm text-ink-500">
            Este navegador no admite notificaciones. Instala la app de Android o, en iPhone, agrega BuchinTravel a la pantalla de inicio (Compartir → Agregar a inicio) y ábrela desde ahí.
          </p>
        ) : state === "denied" ? (
          <p className="flex items-start gap-2 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
            <BellOff className="mt-0.5 h-4 w-4 shrink-0" />
            Las notificaciones están bloqueadas. Actívalas en Ajustes → Apps → BuchinTravel → Notificaciones (o en el candado de la barra del navegador) y vuelve aquí.
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {state === "on" ? (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-sm font-bold text-emerald-700">
                  <BellRing className="h-4 w-4" /> Activas en este dispositivo
                </span>
                <Button size="sm" variant="secondary" onClick={test} loading={busy}>
                  Enviar prueba
                </Button>
                <Button size="sm" variant="ghost" onClick={turnOff} disabled={busy}>
                  Desactivar aquí
                </Button>
              </>
            ) : (
              <Button onClick={turnOn} loading={busy}>
                <Bell className="h-4.5 w-4.5" /> Activar notificaciones
              </Button>
            )}
          </div>
        )}

        {prefs && state !== "unsupported" ? (
          <div className="flex flex-col gap-2">
            <p className="px-1 text-xs font-bold uppercase tracking-wider text-ink-400">Qué avisos quieres</p>
            {PREFS.map((p) => (
              <Switch
                key={p.key}
                checked={prefs[p.key]}
                onChange={(v) => setPref(p.key, v)}
                label={
                  <span className="flex items-center gap-2">
                    <p.icon className="h-4 w-4 text-ink-400" /> {p.label}
                  </span>
                }
                description={p.text}
              />
            ))}
            <p className="px-1 text-xs text-ink-400">Aplican a todos tus dispositivos. Las horas usan la zona horaria de donde esté tu teléfono.</p>
            {android ? (
              <p className="rounded-2xl bg-sand-100 px-3 py-2.5 text-xs text-ink-500">
                ¿No aparecen como ventana emergente? En Ajustes del teléfono → Apps → BuchinTravel → Notificaciones → <b>Avisos del viaje</b>, activa “Mostrar como emergente” (en la app de Android 1.0.1 o más reciente ya viene activado).
              </p>
            ) : null}
          </div>
        ) : null}
      </motion.section>

      {!installed ? (
        <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card flex flex-col gap-4 p-6 sm:p-8">
          <div className="flex items-start gap-4">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-ink-900 text-white">
              <Smartphone className="h-6 w-6" />
            </span>
            <div>
              <h2 className="text-lg font-bold">App en tu teléfono</h2>
              <p className="text-sm text-ink-400">La misma BuchinTravel a pantalla completa, con avisos y acceso rápido. Se actualiza sola con cada cambio de la web.</p>
            </div>
          </div>
          <div className={apk ? "flex flex-wrap gap-2" : "hidden"}>
            <a href={ANDROID_APK} download className="inline-flex items-center gap-2 rounded-2xl bg-ink-900 px-4 py-3 text-sm font-bold text-white transition hover:bg-ink-800">
              <Download className="h-4 w-4" /> Descargar app Android
            </a>
          </div>
          <p className="text-xs text-ink-400">
            {android && apk
              ? "Al abrir el archivo, Android puede pedirte permitir instalar apps de esta fuente. Después inicia sesión una vez y activa las notificaciones."
              : android
                ? "En Chrome: menú ⋮ → Instalar app (o Agregar a pantalla principal)."
                : "En iPhone: Safari → Compartir → Agregar a inicio. En la computadora: el ícono de instalar en la barra de direcciones."}
          </p>
        </motion.section>
      ) : null}
    </>
  );
}
