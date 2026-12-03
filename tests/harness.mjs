// Loads the real app (app.html + every script it pulls in) into a fake browser (jsdom).
// The network is stubbed: Supabase calls get canned answers, so tests run offline and touch nothing live.
import { JSDOM, ResourceLoader, VirtualConsole } from "jsdom";
import fs from "node:fs";
import path from "node:path";
import { webcrypto } from "node:crypto";

// After a test closes its fake window, an app timer or awaited call can still wake up and read document.activeElement
// from the closed window. A real browser always has a document, so this only ever happens in teardown; ignore exactly that.
process.on("unhandledRejection", (e) => {
  if (/Cannot read properties of undefined \(reading 'activeElement'\)/.test(String((e && e.message) || e))) return;
  throw e;
});

export const ROOT = path.resolve(new URL("..", import.meta.url).pathname);
const BASE = "https://antoniotyler22.github.io/eoop-muster/";

class LocalFiles extends ResourceLoader {
  fetch(url, opts) {
    const u = new URL(url);
    if (u.href.startsWith(BASE)) {
      const rel = decodeURIComponent(u.pathname.slice(new URL(BASE).pathname.length)) || "app.html";
      const file = path.join(ROOT, rel);
      if (fs.existsSync(file)) return Promise.resolve(fs.readFileSync(file));
    }
    return Promise.reject(new Error("blocked in tests: " + url));
  }
}

/**
 * Open the app. Options:
 *  hash      URL hash (e.g. "board", "ci=abc&u=1ST")
 *  storage   object of localStorage keys to preload
 *  rpc       (fn, args) => result   canned Supabase RPC answers
 */
export async function openApp(opts = {}) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => errors.push(String(e && (e.stack || e.message || e))));
  vc.on("error", (...a) => errors.push(a.map(String).join(" ")));
  const html = fs.readFileSync(path.join(ROOT, "app.html"), "utf8");
  const calls = [];
  const dom = new JSDOM(html, {
    url: BASE + (opts.hash ? "#" + opts.hash : ""),
    runScripts: "dangerously",
    resources: new LocalFiles(),
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(w) {
      Object.defineProperty(w, "crypto", { value: webcrypto, configurable: true });
      w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder;
      w.scrollTo = () => {}; w.print = () => {};
      w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
      w.HTMLCanvasElement.prototype.getContext = () => null;
      w.navigator.vibrate = () => true;
      if (opts.geo) Object.defineProperty(w.navigator, "geolocation", { value: { getCurrentPosition: (ok) => setTimeout(() => ok({ coords: opts.geo }), 5) }, configurable: true });
      for (const [k, v] of Object.entries(opts.storage || {})) w.localStorage.setItem(k, v);
      // Realtime: a stand-in socket. Tests open it (ws.open()), read what was sent (ws.sent) and push messages (ws.recv(obj)).
      const sockets = [];
      w.__ws = sockets;
      w.WebSocket = class FakeWS {
        constructor(url) { this.url = url; this.readyState = 0; this.sent = []; sockets.push(this); if (opts.wsAutoOpen) setTimeout(() => this.open(), 5); }
        open() { this.readyState = 1; this.onopen && this.onopen(); }
        send(t) { this.sent.push(JSON.parse(t)); }
        recv(o) { this.onmessage && this.onmessage({ data: JSON.stringify(o) }); }
        close() { this.readyState = 3; this.onclose && this.onclose(); }
      };
      w.fetch = async (url, init = {}) => {
        const u = String(url);
        let body = null; try { body = init.body ? JSON.parse(init.body) : null; } catch { body = init.body; }
        calls.push({ url: u, body, headers: init.headers || {} });
        const m = u.match(/\/rest\/v1\/rpc\/([a-z0-9_]+)/i);
        let out = null, status = 200;
        if (m && opts.rpc) { try { out = await opts.rpc(m[1], body); } catch (e) { status = 400; out = { message: String(e.message || e) }; } }
        else if (/\/auth\/v1\//.test(u) && opts.auth) { try { const r = await opts.auth(u.split("/auth/v1/")[1], body, init.headers || {}); out = r && r.body !== undefined ? r.body : r; status = (r && r.status) || 200; } catch (e) { status = 400; out = { msg: String(e.message || e) }; } }
        else if (/\/functions\/v1\//.test(u) && opts.fn) { const r = await opts.fn(u.split("/functions/v1/")[1], body); out = r.body ?? r; status = r.status ?? 200; }
        const text = out == null ? "" : JSON.stringify(out);
        return { ok: status < 400, status, text: async () => text, json: async () => (text ? JSON.parse(text) : null), headers: new Map() };
      };
      w.addEventListener("error", (e) => errors.push(String(e.error && e.error.stack || e.message)));
      w.addEventListener("unhandledrejection", (e) => errors.push("unhandled: " + String(e.reason && (e.reason.stack || e.reason))));
    },
  });
  const w = dom.window;
  await waitFor(() => w.document.readyState === "complete", 10000);
  if (!opts.noWait) await waitFor(() => w.__appReady === true, 15000);
  await sleep(150);
  return { dom, w, doc: w.document, errors, calls, $: (s) => w.document.querySelector(s), $$: (s) => [...w.document.querySelectorAll(s)], close: async () => { await sleep(120); w.close(); } };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function waitFor(fn, ms = 5000) {
  const t0 = Date.now();
  for (;;) {
    let ok = false; try { ok = !!fn(); } catch {}
    if (ok) return true;
    if (Date.now() - t0 > ms) throw new Error("timed out waiting");
    await sleep(25);
  }
}
