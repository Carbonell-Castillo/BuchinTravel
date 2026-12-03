/* BuchinTravel · service worker
 *
 * - Notificaciones push (llegan aunque la app esté cerrada).
 * - Carga rápida: los archivos de la app (/_next/static, íconos) se guardan en el teléfono.
 * - Sin conexión: las páginas y los datos del viaje se sirven desde la última vez que cargaron.
 *   Con conexión siempre se pide la versión nueva (los cambios en la web se ven al instante).
 */
const VERSION = "bt-v3";
const STATIC = `${VERSION}-static`;
const PAGES = `${VERSION}-pages`;
const DATA = `${VERSION}-data`;

// Endpoints de la API que se pueden guardar para usarlos sin conexión (solo GET)
const OFFLINE_API = /\/api\/(trips|auth|resource|checklist|members)\.php/;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(PAGES)
      .then((c) => c.addAll(["/", "/trips/", "/trip/", "/icons/icon-192.png", "/icons/badge-96.png"]).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/** Red primero; si no hay conexión, lo último guardado */
async function networkFirst(request, cacheName, cacheKey) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(request);
    if (res.ok) cache.put(cacheKey ?? request, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(cacheKey ?? request, { ignoreVary: true });
    if (hit) return hit;
    throw err;
  }
}

/** Caché primero (archivos con hash en el nombre: nunca cambian) */
async function cacheFirst(request) {
  const cache = await caches.open(STATIC);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

/** Compartir → BuchinTravel: guarda los archivos y abre la app para elegir el viaje */
async function receiveShare(request) {
  try {
    const form = await request.formData();
    const files = form.getAll("files").filter((f) => f && typeof f === "object" && "size" in f && f.size > 0);
    await caches.delete("bt-share");
    const cache = await caches.open("bt-share");
    await Promise.all(
      files.slice(0, 8).map((f, i) =>
        cache.put(`/shared/${i}`, new Response(f, { headers: { "content-type": f.type || "application/octet-stream", "x-name": encodeURIComponent(f.name || `archivo-${i + 1}`) } }))
      )
    );
    const text = ["title", "text", "url"].map((k) => form.get(k)).filter((v) => typeof v === "string" && v.trim()).join(" ").trim();
    if (text) await cache.put("/shared/text", new Response(text));
    return Response.redirect(`/trips/?shared=${files.length || (text ? "text" : "0")}`, 303);
  } catch {
    return Response.redirect("/trips/", 303);
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method === "POST" && url.origin === self.location.origin && url.pathname === "/share-target/") {
    event.respondWith(receiveShare(req));
    return;
  }
  if (req.method !== "GET") return;
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(cacheFirst(req));
    return;
  }
  if (url.pathname.startsWith("/api/")) {
    if (!OFFLINE_API.test(url.pathname)) return;
    // La respuesta depende de la sesión: la llave incluye una huella del token
    const token = req.headers.get("X-Auth-Token") || "";
    let h = 0;
    for (let i = 0; i < token.length; i++) h = (h * 31 + token.charCodeAt(i)) | 0;
    const key = `${url.pathname}${url.search}#${h}`;
    event.respondWith(networkFirst(req, DATA, key));
    return;
  }
  if (req.mode === "navigate") {
    // /trip/?id=27&tab=hoy → la misma página para cualquier id (la app lee la query)
    event.respondWith(networkFirst(req, PAGES, url.pathname).catch(() => caches.match("/trips/")));
  }
});

/* ---------------------------- Notificaciones ---------------------------- */

self.addEventListener("push", (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {
    d = { body: event.data ? event.data.text() : "" };
  }
  const title = d.title || "BuchinTravel";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: d.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      tag: d.tag || undefined,
      renotify: !!d.tag,
      vibrate: d.important ? [120, 80, 120, 80, 220] : [90, 50, 90],
      // Avisos clave (vuelo en 3 h, tren en 1 h, hora de salir): no se ocultan solos
      requireInteraction: !!d.important,
      timestamp: Date.now(),
      lang: "es",
      data: { url: d.url || "/trips/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/trips/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (list) => {
      const win = list.find((c) => new URL(c.url).origin === self.location.origin);
      if (win) {
        await win.focus();
        if ("navigate" in win) return win.navigate(target).catch(() => win.postMessage({ type: "bt:navigate", url: target }));
        return win.postMessage({ type: "bt:navigate", url: target });
      }
      return self.clients.openWindow(target);
    })
  );
});

self.addEventListener("message", (event) => {
  // Al cerrar sesión: borra los datos guardados para usar sin conexión
  if (event.data?.type === "bt:logout") event.waitUntil(caches.delete(DATA));
});
