"use client";

/**
 * Archivos compartidos desde otras apps (Galería, Gmail, WhatsApp… → Compartir → BuchinTravel).
 * El service worker recibe el POST de /share-target/, guarda los archivos en la caché
 * "bt-share" y redirige a /trips/?shared=N; aquí se recuperan (y se borran).
 */
export const SHARE_CACHE = "bt-share";

export interface SharedPayload {
  files: File[];
  text: string;
}

export async function takeShared(): Promise<SharedPayload> {
  const out: SharedPayload = { files: [], text: "" };
  if (typeof caches === "undefined") return out;
  try {
    const cache = await caches.open(SHARE_CACHE);
    for (const req of await cache.keys()) {
      const res = await cache.match(req);
      if (!res) continue;
      const path = new URL(req.url).pathname;
      if (path === "/shared/text") out.text = (await res.text()).trim();
      else {
        const blob = await res.blob();
        const name = decodeURIComponent(res.headers.get("x-name") || "archivo");
        out.files.push(new File([blob], name, { type: blob.type || res.headers.get("content-type") || "" }));
      }
    }
    await caches.delete(SHARE_CACHE);
  } catch {
    /* sin caché disponible */
  }
  return out;
}

export async function hasShared(): Promise<boolean> {
  if (typeof caches === "undefined") return false;
  try {
    return (await (await caches.open(SHARE_CACHE)).keys()).length > 0;
  } catch {
    return false;
  }
}
