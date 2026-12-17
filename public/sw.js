// Mi semestre: modo sin conexión.
// - Archivos de la app (/_next/static, iconos): caché primero (llevan hash, nunca cambian).
// - La página principal: red primero; si no hay red se muestra la última copia (con tus datos de la última vez).
// - Todo lo demás (API, guardados, inicio de sesión): siempre a la red, nunca se guarda.
const STATIC = "ms-static-v1"
const PAGES = "ms-pages-v1"
const OCR = "ms-ocr-v1" // el lector de fotos de la oferta (lo guarda lib/ocr.worker.ts)

self.addEventListener("install", () => self.skipWaiting())

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => ![STATIC, PAGES, OCR].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener("fetch", (event) => {
  const req = event.request
  if (req.method !== "GET") return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return

  if (url.pathname.startsWith("/_next/static/") || /^\/(icon|apple-icon|ocr\/ort-)/.test(url.pathname)) {
    event.respondWith(
      caches.open(STATIC).then(async (cache) => {
        const hit = await cache.match(req)
        const res = hit ?? (await fetch(req))
        if (!hit && res.ok) cache.put(req, res.clone())
        // Todos los workers usan el mismo archivo y se distinguen por lo que va tras el «#». Una respuesta guardada trae la
        // dirección del primero que la pidió, y el segundo haría el trabajo del otro: sin dirección propia, vale la pedida.
        return req.destination === "worker" ? new Response(res.body, { status: res.status, headers: res.headers }) : res
      })
    )
    return
  }

  if (req.mode === "navigate" && url.pathname === "/") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          // solo se guarda la página real (no la redirección al inicio de sesión)
          if (res.ok && !res.redirected) { const copy = res.clone(); caches.open(PAGES).then((c) => c.put("/", copy)) }
          return res
        })
        .catch(async () => (await caches.match("/", { cacheName: PAGES })) ?? new Response("Sin conexión", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }))
    )
  }
})

// Avisos con la app cerrada (lib/push-server.ts). Tocar el aviso abre la app donde se responde.
self.addEventListener("push", (event) => {
  let m = {}
  try { m = event.data.json() } catch { /* sin datos: se avisa igual, los navegadores lo exigen */ }
  event.waitUntil(self.registration.showNotification(m.title || "Tienes una novedad en Mi semestre", {
    body: m.body, tag: m.tag, icon: "/icon-192.png", lang: "es", data: { url: m.url || "/?tab=amigos" },
  }))
})

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: "window", includeUncontrolled: true })
    if (open) { try { await open.navigate(url); return await open.focus() } catch { /* no se dejó: se abre otra */ } }
    return self.clients.openWindow(url)
  })())
})
