// Offline cache. The app opens from the phone instantly; a newer version is fetched in the background.
// Everything the app uses is served from this site: no outside fonts, scripts or trackers.
const CACHE = "accounted-for-v215";
const CORE = ["./app.html", "./app.bundle.js", "./terms.html", "./sms.html", "./app.css", "./native.js", "./ota.js", "./privacy.html", "./support.html", "./help.html", "./manifest.webmanifest",
  "./icon-180.png", "./icon-192.png", "./icon-512.png", "./welcome-peek.png",
  "./fonts/pjs-400.woff2", "./fonts/pjs-500.woff2", "./fonts/pjs-600.woff2", "./fonts/pjs-700.woff2", "./fonts/pjs-800.woff2"];
const LIBS = ["./lib/qrcode.js", "./lib/xlsx.full.min.js", "./lib/pdf.min.js", "./lib/pdf.worker.min.js", "./lib/mammoth.browser.min.js"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE).then(() => c.addAll(LIBS).catch(() => {}))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Opens instantly from the phone; checks for a newer version in the background and tells the app.
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.endsWith("/version.json")) return; // always straight from the network: it's how the app learns a new version is live
  // The site root is the landing page (plain network-first below); the app itself is app.html.
  const isPage = url.pathname.endsWith("/app.html");
  const isStatic = /\/(lib|fonts)\//.test(url.pathname) || /\.(png|woff2)$/.test(url.pathname);
  if (isPage) {
    e.respondWith(caches.open(CACHE).then(async c => {
      const key = "./app.html";
      const cached = await c.match(key);
      let servedCache = false;
      const net = fetch(key, { cache: "no-cache" }).then(async res => {
        if (!res.ok) return res;
        const fresh = res.clone();
        const was = cached ? await cached.clone().text() : "";
        const now = await res.clone().text();
        await c.put(key, fresh);
        if (cached && was !== now && servedCache) {
          const cs = await self.clients.matchAll({ type: "window" });
          cs.forEach(w => w.postMessage({ type: "updated" }));
        }
        return res;
      }).catch(() => null);
      // Open instantly from the phone's copy and refresh it in the background (it used to wait up to 3 s for the network, which made
      // every open feel slow on weak signal). A newer version is picked up by the app's own version check (version.json), right after it opens.
      if (cached) { servedCache = true; e.waitUntil(net); return cached; }
      return (await net) || caches.match(key);
    }));
    return;
  }
  // App code and styles: exact version from cache, else network (and keep a copy), else any cached version.
  if (/\/app\.(js|css)$/.test(url.pathname)) {
    e.respondWith(caches.match(req).then(r => r || fetch(req, { cache: "no-cache" }).then(res => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return res; })
      .catch(() => caches.match(req, { ignoreSearch: true }))));
    return;
  }
  // 4.77.9: the app code is asked for by version (app.bundle.js?v=4.77.x), so a copy on the phone is always the right one: open it from there, no wait
  // on the network. A new release changes the version and the cache name, so it is fetched once and kept.
  if (/\/app\.bundle\.js$/.test(url.pathname)) {
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(res => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return res; })
      .catch(() => caches.match(req, { ignoreSearch: true }))));
    return;
  }
  if (isStatic) {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(r => r || fetch(req).then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); return res; })));
    return;
  }
  e.respondWith(
    fetch(req, { cache: "no-cache" }).then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); return res; })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match("./app.html")))
  );
});

// Push alerts for live recall check-ins. Payload holds no names: a title, a line of text and a help flag.
self.addEventListener("push", e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) {}
  const title = d.title || "New check-in";
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(ws => ws.forEach(w => { try { w.postMessage({ type: "alertlog", ti: title, bd: d.body || "", o: d.open || "", tg: d.tg || "" }); } catch (x) {} })));
  const sos = d.open === "sos" && d.sos && typeof d.sos === "object" ? { id: String(d.sos.id || "").slice(0, 20), w: String(d.sos.w || "").slice(0, 30), k: String(d.sos.k || "").slice(0, 10), la: d.sos.la, ln: d.sos.ln, ac: d.sos.ac, t: Date.now() } : null;
  if (sos) e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(ws => ws.forEach(w => { try { w.postMessage({ type: "sos", sos }); } catch (x) {} })));
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || "Open the recall to see who.", tag: d.open === "sos" ? "sos" : d.open === "dm" ? "dm" : d.open === "talk" ? "talk" : d.open === "feed" ? "feed" : d.open === "board" ? "team" : d.help ? "recall-help" : (d.open === "live" ? "board" : "recall"), renotify: true,
    icon: "./icon-192.png", badge: "./icon-192.png", requireInteraction: !!d.help, data: { open: ["live", "feed", "board", "checkins", "co", "owner", "recall", "dm", "talk", "sos"].includes(d.open) ? d.open : "recall", sos, tg: /^[A-Za-z0-9_.:-]{1,40}$/.test(String(d.tg || "")) ? String(d.tg) : "" }, vibrate: d.help ? [300, 100, 300, 100, 300] : [120]
  }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const open = (e.notification.data && e.notification.data.open) || "recall";
  const sx = e.notification.data && e.notification.data.sos;
  const tg = (e.notification.data && e.notification.data.tg) || "";
  const dest = sx ? "./#sos:" + encodeURIComponent(JSON.stringify(sx)) : "./#" + open + (tg ? ":" + tg : "");
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(ws => {
    for (const w of ws) {
      if (w.url.includes(self.registration.scope)) {
        /* tell the open app where to go (works even when the address already ends in the same #word), then bring it forward */
        try { w.postMessage({ type: "open", open, sos: sx, tg }); } catch (x) {}
        return w.focus();
      }
    }
    return clients.openWindow(dest);
  }));
});
