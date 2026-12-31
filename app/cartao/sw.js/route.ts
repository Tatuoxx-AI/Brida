/** Service worker do cartão: só trata os avisos. Não guarda páginas, para os carimbos serem sempre os do momento. */
const JS = `
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (_) {}
  event.waitUntil(self.registration.showNotification(data.title || "Brida Coiffeur", {
    body: data.body || "",
    tag: data.tag || undefined,
    renotify: !!data.tag,
    icon: "/icone-app/192",
    badge: "/icone-app/192",
    data: { url: data.url || "/cartao" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/cartao", self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window" });
    for (const c of all) {
      try { await c.focus(); await c.navigate(url.href); return; } catch (_) {}
    }
    await self.clients.openWindow(url.href);
  })());
});
`;

export function GET() {
  return new Response(JS, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-cache, no-store, must-revalidate",
      "X-Robots-Tag": "noindex",
    },
  });
}
