"use client";

/**
 * Avisos de la app en cualquier pantalla:
 *  - En el navegador de Android: "Abrir en la app" si ya está instalada (p. ej. al tocar el
 *    enlace de invitación dentro de WhatsApp) o "Instala la app" si no.
 *  - Dentro de la app: "Hay una nueva versión" cuando se publica un APK más reciente.
 *  - Sin conexión: indicador de que se ve lo último guardado.
 */
import { AnimatePresence, motion } from "motion/react";
import { Download, ExternalLink, RefreshCw, Smartphone, WifiOff, X } from "lucide-react";
import { useEffect, useState } from "react";
import { isInstalledApp } from "@/lib/push";

export const ANDROID_PACKAGE = "com.brucecastillo.buchintravel";
const APK = "/app/BuchinTravel.apk";
const DISMISS_KEY = "bt_app_banner_closed";
const VERSION_KEY = "bt_app_version";

type Mode = { kind: "open" } | { kind: "install" } | { kind: "update"; version: string } | null;

interface RelatedApp {
  platform: string;
  id?: string;
}

/** Abre esta misma pantalla en la app (si no está instalada, Android se queda en el navegador) */
export function openInAppUrl(): string {
  const { host, pathname, search } = window.location;
  const back = encodeURIComponent(window.location.href);
  return `intent://${host}${pathname}${search}#Intent;scheme=https;package=${ANDROID_PACKAGE};S.browser_fallback_url=${back};end`;
}

export function AppBanner() {
  const [mode, setMode] = useState<Mode>(null);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    // La app abre /trips/?source=android&app=<versionCode>: se recuerda qué versión tiene instalada
    const q = new URLSearchParams(window.location.search);
    if (q.get("app")) localStorage.setItem(VERSION_KEY, q.get("app")!);
    // ¿Corre dentro de la app de Android? (el referrer solo llega en la primera carga)
    if (q.get("source") === "android" || document.referrer.startsWith("android-app://")) sessionStorage.setItem("bt_twa", "1");
    const inTwa = sessionStorage.getItem("bt_twa") === "1";

    const android = /android/i.test(navigator.userAgent);
    const installed = isInstalledApp();
    const closed = Number(localStorage.getItem(DISMISS_KEY) ?? 0);
    const recentlyClosed = Date.now() - closed < 7 * 24 * 3600_000;
    let alive = true;

    if (installed) {
      // ¿Hay un APK más nuevo? (version.json lo escribe npm run build:android)
      fetch("/app/version.json", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((v: { versionCode: number; versionName: string } | null) => {
          if (!alive || !v) return;
          const mine = Number(localStorage.getItem(VERSION_KEY) ?? 0);
          const seen = Number(localStorage.getItem(`${DISMISS_KEY}_v${v.versionCode}`) ?? 0);
          if (v.versionCode > mine && !seen && inTwa) setMode({ kind: "update", version: v.versionName });
        })
        .catch(() => {});
    } else if (android && !recentlyClosed) {
      const nav = navigator as Navigator & { getInstalledRelatedApps?: () => Promise<RelatedApp[]> };
      (nav.getInstalledRelatedApps ? nav.getInstalledRelatedApps() : Promise.resolve([] as RelatedApp[]))
        .then((apps) => {
          if (!alive) return;
          const has = apps.some((a) => a.id === ANDROID_PACKAGE || a.platform === "play" || a.platform === "webapp");
          setMode(has ? { kind: "open" } : { kind: "install" });
        })
        .catch(() => alive && setMode({ kind: "install" }));
    }

    const on = () => setOffline(false);
    const off = () => setOffline(true);
    queueMicrotask(() => setOffline(!navigator.onLine));
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      alive = false;
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  const close = () => {
    if (mode?.kind === "update") localStorage.setItem(`${DISMISS_KEY}_v${mode.version}`, String(Date.now()));
    else localStorage.setItem(DISMISS_KEY, String(Date.now()));
    setMode(null);
  };

  return (
    <>
      <AnimatePresence>
        {mode ? (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="relative z-50 overflow-hidden bg-ink-900 text-white"
          >
            <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5 pr-11" style={{ paddingTop: "max(0.625rem, env(safe-area-inset-top))" }}>
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[linear-gradient(135deg,#ff7a55,#e3441c)]">
                <Smartphone className="h-4.5 w-4.5" />
              </span>
              <p className="min-w-0 flex-1 text-xs leading-snug">
                <b className="block text-sm">{mode.kind === "open" ? "Tienes la app de BuchinTravel" : mode.kind === "install" ? "BuchinTravel en tu teléfono" : `Nueva versión de la app (${mode.version})`}</b>
                <span className="text-white/70">{mode.kind === "open" ? "Ábrelo ahí, con tus avisos y ubicación." : mode.kind === "install" ? "Pantalla completa, avisos de vuelos y planes." : "Instálala encima de la actual; no pierdes nada."}</span>
              </p>
              {mode.kind === "open" ? (
                <a href={openInAppUrl()} className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-brand-500 px-3.5 py-2 text-xs font-bold">
                  <ExternalLink className="h-3.5 w-3.5" /> Abrir
                </a>
              ) : (
                <a href={APK} download className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-brand-500 px-3.5 py-2 text-xs font-bold">
                  {mode.kind === "update" ? <RefreshCw className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />} {mode.kind === "update" ? "Actualizar" : "Instalar"}
                </a>
              )}
              <button onClick={close} className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-white/60 hover:bg-white/10" aria-label="Cerrar">
                <X className="h-4 w-4" />
              </button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
      <AnimatePresence>
        {offline ? (
          <motion.div
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 flex justify-center lg:bottom-6"
          >
            <span className="inline-flex items-center gap-2 rounded-full bg-ink-900/90 px-4 py-2 text-xs font-bold text-white shadow-lift backdrop-blur">
              <WifiOff className="h-3.5 w-3.5 text-amber-300" /> Sin conexión · viendo lo último guardado
            </span>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
