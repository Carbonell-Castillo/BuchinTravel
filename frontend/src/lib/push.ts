"use client";

/**
 * Notificaciones push de este dispositivo (Web Push). En la app de Android (TWA)
 * llegan como notificaciones normales del sistema, aunque la app esté cerrada.
 */
import { api } from "./api";

export type PushState = "unsupported" | "denied" | "off" | "on";

export interface PushPrefs {
  changes: boolean;
  transport: boolean;
  plans: boolean;
  lodging: boolean;
  daily: boolean;
}

export const pushSupported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && window.isSecureContext;

/** Registra el service worker (carga rápida, uso sin conexión y avisos) */
export function registerServiceWorker() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  if (process.env.NODE_ENV !== "production") return;
  navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
  // Clic en una notificación con la app abierta: navega dentro de la app
  navigator.serviceWorker.addEventListener("message", (e) => {
    if (e.data?.type === "bt:navigate" && typeof e.data.url === "string") window.location.href = e.data.url;
  });
}

const tz = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return "";
  }
};

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function registration() {
  registerServiceWorker();
  return navigator.serviceWorker.ready;
}

export async function pushState(): Promise<PushState> {
  if (!pushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission !== "granted") return "off";
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub ? "on" : "off";
}

/** Pide permiso, suscribe este dispositivo y lo registra en el servidor */
export async function enablePush(): Promise<PushState> {
  if (!pushSupported()) return "unsupported";
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return perm === "denied" ? "denied" : "off";
  const reg = await registration();
  const { publicKey } = await api<{ publicKey: string }>("push.php?action=key");
  let sub = await reg.pushManager.getSubscription();
  // Si la llave del servidor cambió, la suscripción vieja ya no sirve
  if (sub && sub.options.applicationServerKey) {
    const cur = btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    if (cur !== publicKey) {
      await sub.unsubscribe().catch(() => {});
      sub = null;
    }
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) });
  await api("push.php?action=subscribe", { method: "POST", body: { subscription: sub.toJSON(), tz: tz() } });
  return "on";
}

export async function disablePush(): Promise<void> {
  if (!pushSupported()) return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await api("push.php?action=unsubscribe", { method: "POST", body: { endpoint: sub.endpoint } }).catch(() => {});
  await sub.unsubscribe().catch(() => {});
}

/**
 * Al abrir la app: si ya dio permiso, actualiza su suscripción y su zona horaria
 * (los recordatorios usan la hora local de donde está el teléfono).
 */
export async function syncPush(): Promise<void> {
  try {
    if (!pushSupported() || Notification.permission !== "granted") return;
    await enablePush();
  } catch {
    /* sin red: se intenta la próxima vez */
  }
}

/** Al cerrar sesión: este dispositivo deja de recibir avisos y se borran los datos guardados */
export async function forgetDevice(): Promise<void> {
  await disablePush().catch(() => {});
  navigator.serviceWorker?.controller?.postMessage({ type: "bt:logout" });
}

export const getPushPrefs = () => api<{ prefs: PushPrefs; devices: number }>("push.php?action=prefs");
export const savePushPrefs = (p: PushPrefs) => api<{ prefs: PushPrefs }>("push.php?action=prefs", { method: "POST", body: p });
export const sendTestPush = () => api<{ ok: boolean; sent: number }>("push.php?action=test", { method: "POST" });

/** ¿Corre como app instalada (Android TWA / PWA)? */
export const isInstalledApp = () =>
  typeof window !== "undefined" && (window.matchMedia("(display-mode: standalone)").matches || document.referrer.startsWith("android-app://"));
