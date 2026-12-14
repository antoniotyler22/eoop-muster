// Supabase Edge Function "notify": push alerts to the leader's phone.
//  {recall}: after a live recall check-in.  {board}: after a section leader's live update.  {feed, lk, urg}: after a Feed post.
//  {team, k, what, skip}: something on the team changed (roster, statuses, calendar, duty). Every phone on the team's
//    alert list gets "Team update" (at most one every 90 s per team). k is the team Feed's member or leader key.
//  {alert, feed, mk}: a member's request or problem report, to the OIC.  {escalate:1}: missed check-in deadlines (pg_cron, part 22), plus lone-worker timers (part 60).
//  {recall|board, hook:1}: sent by the database itself after a check-in or board update (part 27), so alerts go out
//    even when the sender's phone loses signal right after saving.
//  {drain:1}: pg_cron (part 27) while the "push" queue has work. Handles Feed posts queued by the database
//    ({kind:"feed"}) and retries of alerts that failed ({kind:"retry"}: 30 s, 1, 2, 4, 8 min, then dropped).
//  {whoami:1}: setup part 31 asks both names once; the deployed one writes its name into app_cfg.notify_fn so the
//    database calls only that name from then on. Cron calls (escalate, drain) refresh it too.
//  {team, k, what:["test"]}: the leader's "Test alert to my team" (leader or poster key only): one buzz to every phone on the list.
//  {health:1}: reads one row with the service role; answers "ok" or "db denied" (System check). Database errors now answer 500, never "no sub".
//  {drain:1} also handles {kind:"req"} (part 36): one rolled-up leader alert for every check-in or request since the last alert.
//  {stalled:1} and the minute job: if check-ins sit unalerted for 6 min or the database refuses us, the owner phone gets "Alerts not going out" (once an hour).
//  {dm, k, by, dev}: (4.70.7, setup part 40) an Inbox message was sent. The thread key is checked, then every phone signed up on the other side
//    of that thread ("L" leader / "M" person) gets "New message". No names or text in the alert.
//  {talk, k, ti, tx, dev, chat?}: (4.99.0) chat:true makes it a Team chat alert ("💬 name" + preview, tapping opens Chat).
//  {talk, k, ti, tx, dev}: (4.70.8) a Talk message was sent; only the phones of the people it was sent to (to = their names, matched to the name each phone signed up with) get "📻 name" + preview.
//  4.70.8: Inbox and Talk alerts show the sender's name and a short preview (ti, tx), sent by the sending phone, passed through and never stored.
//  {alert:"sos", feed, mk, ti, tx, sid, kd, la, ln, ac, dev}: (4.72.2) SOS: urgent alert to the OIC and (4.73.1) every phone on the team, with the sender's name, what is wrong and where. The details travel inside the alert and are never stored.
//  {dm, ..., grp:1}: (4.73.1) a group chat message alerts every phone on that thread except the sender's.
//  4.72.1: Quiet hours. A sign-up with qh/tz skips non-urgent alerts (payload.help false) while that phone's local time is inside the window.
//  4.33.0: skips the posting phone by device id ("dev") and keeps one sign-up per phone.
// Payloads carry no names. Turn OFF "Enforce JWT verification" (the function validates input itself).
// Secrets: VAPID_PUBLIC, VAPID_PRIVATE (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are built in).
// iPhone app (optional): APNS_KEY (the .p8 file contents), APNS_KEY_ID, APNS_TEAM_ID, APNS_TOPIC (bundle id; default com.antoniotyler.accountedfor).
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "apikey, content-type, authorization, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
webpush.setVapidDetails("mailto:antoniotyler22@gmail.com", Deno.env.get("VAPID_PUBLIC")!, Deno.env.get("VAPID_PRIVATE")!);
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const VER = "4.74.11";
const tgOf = (v: unknown): string => (typeof v === "string" && /^[A-Za-z0-9_.:-]{1,40}$/.test(v) ? v : "");
const out = (t: string, status = 200) => new Response(t, { status, headers: cors });
// A database error (for example the service role lost its table rights) must never read as "no sub": that hid a
// week of dead alerts. Log it and answer 500 so the failure shows in the logs and the owner's Health tab.
// deno-lint-ignore no-explicit-any
const dbErr = (e: any) => { console.error("notify db error:", e?.code, e?.message); return out("db error: " + String(e?.message ?? e).slice(0, 80), 500); };

// ---- Apple push (iPhone app). A subscription from the app looks like {apns: "<device token>"}. ----
let apnsJwt = "", apnsAt = 0;
const b64url = (b: ArrayBuffer | Uint8Array | string) => btoa(typeof b === "string" ? b : String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function apnsToken(): Promise<string> {
  if (apnsJwt && Date.now() - apnsAt < 50 * 60000) return apnsJwt;
  const pem = (Deno.env.get("APNS_KEY") ?? "").replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  if (!pem) throw new Error("no apns key");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const head = b64url(JSON.stringify({ alg: "ES256", kid: Deno.env.get("APNS_KEY_ID") ?? "" }));
  const body = b64url(JSON.stringify({ iss: Deno.env.get("APNS_TEAM_ID") ?? "", iat: Math.floor(Date.now() / 1000) }));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(head + "." + body));
  apnsJwt = head + "." + body + "." + b64url(sig); apnsAt = Date.now(); return apnsJwt;
}
// <aps> (4.74.11) The "aps" part of an iPhone alert. Only alerts marked crit (an SOS, or "NEED HELP" in a live check-in) can be
// critical, and only when the APNS_CRITICAL secret is "1": that stays off until Apple approves the Critical Alerts entitlement
// for the app and the app build carries it. Critical alerts sound through the silent switch, Do Not Disturb and Focus.
// Tests load this block on its own (types stripped), so keep it free of other helpers.
function apsFor(p: any, urgent: boolean, criticalOn: boolean): any {
  const aps: any = { alert: { title: p.title, body: p.body }, sound: "default", "interruption-level": urgent ? "time-sensitive" : "active" };
  // 4.126.0 quieter defaults: routine section updates and team changes arrive silently (no sound, no screen wake).
  const routine = !urgent && !p.help && (p.open === "live" || ((p.open === "board" || p.open === "co") && !/Test alert/.test(String(p.title || ""))));
  const tid = ({ feed: "word", recall: "checkins", checkins: "checkins", dm: "messages", talk: "chat", live: "sections", board: "team", co: "team" })[String(p.open || "")]; if (tid) aps["thread-id"] = tid; // 4.161.0: the iPhone stacks alerts of one kind into a single group
  if (routine) { delete aps.sound; aps["interruption-level"] = "passive"; }
  if (criticalOn && p.crit === true) { aps.sound = { critical: 1, name: "default", volume: 1.0 }; aps["interruption-level"] = "critical"; }
  return aps;
}
// </aps>
// Returns "ok", "gone" (token no longer valid: remove it) or "fail".
async function apnsSend(token: string, p: Record<string, unknown>, urgent: boolean): Promise<string> {
  // 4.141.0: a phone's token belongs to either the production or the sandbox APNs (App Store build vs TestFlight/Xcode build).
  // Sending to the wrong one answers 403 BadEnvironmentKeyInToken or 400 BadDeviceToken. Try the configured host first, and on
  // exactly those answers try the other one before giving up, so no phone is dropped or left without alerts for a mismatch.
  const first = Deno.env.get("APNS_SANDBOX") === "1" ? "api.sandbox.push.apple.com" : "api.push.apple.com";
  const second = first === "api.push.apple.com" ? "api.sandbox.push.apple.com" : "api.push.apple.com";
  try {
    const jwt = await apnsToken();
    const body = JSON.stringify({ aps: apsFor(p, urgent, Deno.env.get("APNS_CRITICAL") === "1"), open: p.open, sos: p.sos, tg: p.tg });
    const send = (host: string) => fetch(`https://${host}/3/device/${token}`, {
      method: "POST",
      headers: { authorization: "bearer " + jwt, "apns-topic": Deno.env.get("APNS_TOPIC") || "com.antoniotyler.accountedfor", "apns-push-type": "alert", "apns-priority": urgent ? "10" : "5", "content-type": "application/json" },
      body,
    });
    let r = await send(first);
    let reason = "";
    if (!r.ok) {
      try { reason = String((await r.json())?.reason ?? ""); } catch { /* no body */ }
      if ((r.status === 403 && reason === "BadEnvironmentKeyInToken") || (r.status === 400 && reason === "BadDeviceToken")) {
        r = await send(second);
        reason = "";
        if (!r.ok) { try { reason = String((await r.json())?.reason ?? ""); } catch { /* no body */ } }
      }
    }
    if (r.ok) return "ok";
    // 4.131.0: only an answer that says the token itself is dead removes the phone. A 400 for any other reason (wrong topic,
    // bad header) used to delete every iPhone's sign-up, and the app never signed up again.
    console.error("apns push failed:", r.status, reason);
    // BadDeviceToken only counts as dead after both hosts said so (the retry above ran for it).
    const dead = r.status === 410 || ["BadDeviceToken", "Unregistered", "DeviceTokenNotForTopic"].includes(reason);
    return dead ? "gone" : "fail";
  } catch (e) { console.error("apns push error:", String((e as Error)?.message ?? e).slice(0, 120)); return "fail"; }
}
// Quiet hours: the phone's sign-up carries qh [fromMin, toMin] (local minutes) and tz (minutes east of UTC).
// deno-lint-ignore no-explicit-any
function quietNow(sub: any): boolean {
  const q = sub?.qh;
  if (!Array.isArray(q) || q.length !== 2) return false;
  const a = Number(q[0]), b = Number(q[1]), tz = Number(sub?.tz) || 0;
  if (!(a >= 0 && a < 1440 && b >= 0 && b < 1440) || a === b) return false;
  const m = (((Math.floor(Date.now() / 60000) + tz) % 1440) + 1440) % 1440;
  return a < b ? m >= a && m < b : m >= a || m < b;
}
// 4.126.0: per-type alert choices. A sign-up from app 4.126.0 on carries mute: the kinds that phone switched off
// (word, checkins, messages, chat, sections, team). Urgent alerts (payload.help: SOS, need help, urgent posts, missed
// deadlines, reports, alert failures) always go through. Sign-ups from older apps carry no mute and get everything.
// deno-lint-ignore no-explicit-any
function kindOf(p: any): string {
  const o = String(p?.open || ""), t = String(p?.title || "");
  if (/Test alert/.test(t)) return "";
  if (o === "feed") return t.startsWith("📨") ? "checkins" : "word";
  if (o === "recall" || o === "checkins") return "checkins";
  if (o === "dm") return "messages";
  if (o === "talk") return "chat";
  if (o === "live") return "sections";
  if (o === "board" || o === "co") return "team";
  return "";
}
// deno-lint-ignore no-explicit-any
function mutedFor(sub: any, p: any): boolean {
  if (p?.help) return false;
  const m = sub?.mute;
  if (!Array.isArray(m) || !m.length) return false;
  const k = kindOf(p);
  return !!k && m.includes(k);
}
// deno-lint-ignore no-explicit-any
async function pushAny(sub: any, payload: Record<string, unknown>, urgent: boolean, ttl: number): Promise<string> {
  if (quietNow(sub) && !payload.help) return "ok"; // Quiet hours (4.72.1): held back unless urgent
  if (mutedFor(sub, payload)) return "ok"; // 4.126.0: this phone switched this kind of alert off
  if (sub && typeof sub.apns === "string") return apnsSend(sub.apns, payload, urgent);
  const quiet = !urgent && ["sections", "team"].includes(kindOf(payload));
  try { await webpush.sendNotification(sub, JSON.stringify(payload), { TTL: ttl, urgency: urgent ? "high" : quiet ? "low" : "normal" }); return "ok"; }
  catch (e) { const c = (e as { statusCode?: number }).statusCode; return c === 404 || c === 410 ? "gone" : "fail"; }
}

// ---- Retry queue (part 27). A failed push (phone service down, rate limit, network) is put back on the "push"
// queue with only the row it belongs to and the alert text, never the phone's address: the retry reads the
// current subscription again, so a phone that re-subscribed in the meantime still gets it.
type Target = "recalls" | "boards" | "leader" | "sub";
const MAX_TRIES = 5;
const backoff = (n: number) => Math.min(3600, 30 * 2 ** n);
async function queueRetry(t: Target, id: string | number, p: Record<string, unknown>, u: boolean, ttl: number, n = 0, at = Date.now()) {
  if (n >= MAX_TRIES || Date.now() - at > ttl * 1000) return false;
  const { error } = await db.rpc("push_q_send", { p_msg: { kind: "retry", t, id, p, u, ttl, n, at }, p_delay: backoff(n) });
  return !error;
}

// deno-lint-ignore no-explicit-any
async function send(table: "recalls" | "boards", id: string, sub: any, payload: Record<string, unknown>, urgent: boolean) {
  const r = await pushAny(sub, payload, urgent, 3600);
  if (r === "gone") await db.from(table).update({ push_sub: null }).eq("id", id);
  if (r === "fail" && await queueRetry(table, id, payload, urgent, 3600)) return out("push failed, will retry");
  return out(r === "ok" ? "sent" : "push failed");
}

// Sends one alert to every phone on a team list; failed ones go to the retry queue, dead ones are removed.
// deno-lint-ignore no-explicit-any
async function sendSubs(list: { id: number; sub: any }[], payload: Record<string, unknown>, urgent: boolean, ttl: number) {
  const dead: number[] = [], failed: number[] = [];
  await Promise.allSettled(list.map(async (s) => {
    const r = await pushAny(s.sub, payload, urgent, ttl);
    if (r === "gone") dead.push(s.id); else if (r === "fail") failed.push(s.id);
  }));
  if (dead.length) await db.from("feed_subs").delete().in("id", dead);
  await Promise.allSettled(failed.map((id) => queueRetry("sub", id, payload, urgent, ttl)));
  return list.length - dead.length - failed.length;
}

async function recall(id: string) {
  const { data: r, error: e0 } = await db.from("recalls").select("push_sub,last_push_id,expires_at").eq("id", id).maybeSingle();
  if (e0) return dbErr(e0);
  if (!r || !r.push_sub || new Date(r.expires_at) < new Date()) return out("no sub");
  const { data: rows } = await db.from("checkins").select("id,code").eq("recall_id", id)
    .gt("id", r.last_push_id ?? 0).order("id", { ascending: true }).limit(200);
  if (!rows || !rows.length) return out("nothing new");
  const { data: claimed } = await db.from("recalls").update({ last_push_id: rows[rows.length - 1].id })
    .eq("id", id).eq("last_push_id", r.last_push_id ?? 0).select("id");
  if (!claimed || !claimed.length) return out("already sent");
  const help = rows.filter((x) => x.code === 3).length, n = rows.length;
  const payload = help
    ? { title: "⚠ NEED HELP", body: help === 1 ? "Someone needs help. Open the recall." : help + " people need help. Open the recall.", help: true, crit: true, open: "recall" }
    : { title: n === 1 ? "New check-in" : n + " new check-ins", body: "Open the recall to see who.", help: false, open: "recall" };
  return send("recalls", id, r.push_sub, payload, help > 0);
}

async function board(id: string) {
  const { data: b, error: e0 } = await db.from("boards").select("push_sub,last_push_id,last_push_at").eq("id", id).maybeSingle();
  if (e0) return dbErr(e0);
  if (!b || !b.push_sub) return out("no sub");
  // At most one alert a minute per board; later updates roll into the next alert.
  if (b.last_push_at && Date.now() - new Date(b.last_push_at).getTime() < 60000) return out("throttled");
  const { data: rows } = await db.from("board_updates").select("id,sec").eq("board_id", id)
    .gt("id", b.last_push_id ?? 0).order("id", { ascending: true }).limit(100);
  if (!rows || !rows.length) return out("nothing new");
  const { data: claimed } = await db.from("boards").update({ last_push_id: rows[rows.length - 1].id, last_push_at: new Date().toISOString() })
    .eq("id", id).eq("last_push_id", b.last_push_id ?? 0).select("id");
  if (!claimed || !claimed.length) return out("already sent");
  const secs = [...new Set(rows.map((x) => x.sec))];
  const payload = { title: secs.join(", ") + (secs.length === 1 ? " updated" : " updated"), body: "Open your board to see the numbers.", help: false, open: "live" };
  return send("boards", id, b.push_sub, payload, false);
}

const hexOf = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))).map((b) => b.toString(16).padStart(2, "0")).join("");
// the sender's own phone doesn't need an alert for what it just did
// deno-lint-ignore no-explicit-any
const isSkip = (s: any, skip: string, dev = "") => (!!skip && (s?.endpoint === skip || (typeof s?.apns === "string" && "apns:" + s.apns === skip))) || (!!dev && s?.dev === dev);
// 4.33: each phone tags its alert sign-up with a device id ("dev", kept on that phone only). The poster's phone is skipped
// by that id, so an old sign-up from the same phone (a refreshed browser token, the app reinstalled) can't alert it.
// A phone with several sign-ups on one team gets one alert (the newest), and the older copies are cleaned up.
// deno-lint-ignore no-explicit-any
function pickSubs(subs: { id: number; sub: any }[], skip: string, dev: string, keepAll = false) {
  const newest = new Map<string, number>();
  for (const s of subs) { const d = s.sub?.dev; if (typeof d === "string" && d) newest.set(d, Math.max(newest.get(d) ?? 0, s.id)); }
  const stale: number[] = [];
  const list = subs.filter((s) => {
    const d = s.sub?.dev;
    if (typeof d === "string" && d && newest.get(d) !== s.id) { stale.push(s.id); return false; }
    return keepAll || !isSkip(s.sub, skip, dev);
  });
  return { list, stale };
}

async function feed(id: string, lk: string, urg: boolean, skip = "", dev = "", who = "") {
  const { data: f, error: e0 } = await db.from("feeds").select("*").eq("id", id).maybeSingle();
  if (e0) return dbErr(e0);
  if (!f) return out("no feed");
  const dig = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(lk)));
  const hex = Array.from(dig).map((b) => b.toString(16).padStart(2, "0")).join("");
  if (hex !== f.leader_key_hash && !(f.poster_key_hash && hex === f.poster_key_hash)) return out("not allowed", 403);
  return out(await feedSend(f, urg, skip, dev, who));
}

// Shared by the app's call (above) and the database queue (drain). Whichever comes first claims the newest post;
// the other finds "already sent". The queue waits 20 s, so the app's call (which knows Urgent and skips the
// poster's own phone) normally wins and the queue only fills in when the poster's phone lost signal.
// deno-lint-ignore no-explicit-any
async function feedSend(f: any, urg: boolean, skip: string, dev = "", who = ""): Promise<string> {
  // control posts (pins, poll tallies) start with "c:" and never alert anyone
  const { data: recent } = await db.from("feed_posts").select("id,ct").eq("feed_id", f.id).order("id", { ascending: false }).limit(20);
  const p = (recent ?? []).find((x) => !String(x.ct ?? "").startsWith("c:"));
  if (!p || p.id <= (f.last_push_id ?? 0)) return "nothing new";
  const { data: claimed } = await db.from("feeds").update({ last_push_id: p.id })
    .eq("id", f.id).eq("last_push_id", f.last_push_id ?? 0).select("id");
  if (!claimed || !claimed.length) return "already sent";
  const { data: subs } = await db.from("feed_subs").select("id,sub").eq("feed_id", f.id).limit(500);
  const payload = urg
    ? { title: who ? "⚠ URGENT from " + who : "⚠ URGENT: new word", body: "Open Feed to read it and tap Got it.", help: true, open: "feed", tg: String(p.id) }
    : { title: who ? "New word from " + who : "New word in Feed", body: "Open Feed to read it and tap Got it.", help: false, open: "feed", tg: String(p.id) };
  const { list, stale } = pickSubs(subs ?? [], skip, dev);
  if (stale.length) await db.from("feed_subs").delete().in("id", stale);
  return "sent " + await sendSubs(list, payload, urg, 86400);
}

const WHAT: Record<string, string> = { roster: "People were added or removed", status: "Statuses changed", cal: "The calendar changed", duty: "The duty roster changed", ready: "Due-outs changed", events: "Events changed", sec: "A section sent an update", ask: "The company sent your platoon an ask" };
async function team(id: string, k: string, what: string[], skip: string, dev = "", who = "", act = "") {
  const { data: f, error: e0 } = await db.from("feeds").select("*").eq("id", id).maybeSingle();
  if (e0) return dbErr(e0);
  if (!f) return out("no feed");
  const hex = await hexOf(k);
  const lead = hex === f.leader_key_hash || !!(f.poster_key_hash && hex === f.poster_key_hash);
  if (hex !== f.member_key_hash && !lead) return out("not allowed", 403);
  const isTest = what.includes("test");
  if (isTest && !lead) return out("not allowed", 403);
  // one alert every 90 s per team; works before setup part 24 too (then without the limit). A test waits 30 s.
  if (f.team_push_at && Date.now() - new Date(f.team_push_at).getTime() < (isTest ? 30000 : 90000)) return out("throttled");
  if ("team_push_at" in f) await db.from("feeds").update({ team_push_at: new Date().toISOString() }).eq("id", id);
  const lines = [...new Set(what.map((w) => WHAT[w]).filter(Boolean))].slice(0, 3);
  const payload = isTest
    ? { title: "🔔 Test alert", body: "Your leader is checking alerts. You're set: nothing to do.", help: false, open: "board" }
    : what.includes("ask")
    ? { title: "📋 Company ask", body: "The company sent your platoon an ask. Open Company to answer.", help: false, open: "co" }
    : who && act
    ? { title: "📋 " + who, body: act, help: false, open: "board" }
    : { title: "📋 Team update", body: (lines.length ? lines.join(". ") : "Something changed") + ". Open the app to see.", help: false, open: "board" };
  const { data: subs } = await db.from("feed_subs").select("id,sub").eq("feed_id", id).limit(500);
  const { list, stale } = pickSubs(subs ?? [], skip, dev, isTest);
  if (stale.length) await db.from("feed_subs").delete().in("id", stale);
  return out("sent " + await sendSubs(list, payload, false, isTest ? 600 : 21600) + (isTest ? " of " + list.length : ""));
}

// Newest check-in/request row of a feed, and how many are newer than the last alert (part 36; before it, 0 / 0).
async function reqsSince(f: any): Promise<{ max: number; n: number }> {
  const { data } = await db.from("feed_reqs").select("id").eq("feed_id", f.id).gt("id", f.last_req_push_id ?? 0).order("id", { ascending: false }).limit(200);
  return { max: data?.[0]?.id ?? 0, n: data?.length ?? 0 };
}
// Marks rows up to `max` as alerted. False when another sender claimed them first.
async function claimReqs(f: any, max: number): Promise<boolean> {
  if (!("last_req_push_id" in f) || !max) return true;
  const { data } = await db.from("feeds").update({ last_req_push_id: max, leader_push_at: new Date().toISOString() })
    .eq("id", f.id).eq("last_req_push_id", f.last_req_push_id ?? 0).select("id");
  return !!(data && data.length);
}
// One alert to the OIC's phone and every leader phone on the list.
async function toLeaders(f: any, ls: any[], payload: Record<string, unknown>, urgent: boolean): Promise<number> {
  const leads = (ls ?? []).filter((s: any) => s.sub && (s.sub.lead === 1 || s.sub.lead === "1"));
  const keyOf = (s: any) => s?.apns ? "apns:" + s.apns : s?.endpoint ?? "";
  let r = "none";
  if (f.leader_sub) {
    r = await pushAny(f.leader_sub, payload, urgent, 86400);
    if (r === "gone") await db.from("feeds").update({ leader_sub: null }).eq("id", f.id);
    if (r === "fail") await queueRetry("leader", f.id, payload, urgent, 86400);
  }
  const lk = f.leader_sub ? keyOf(f.leader_sub) : "";
  const more = leads.filter((s: any) => keyOf(s.sub) !== lk);
  return (r === "ok" ? 1 : 0) + (more.length ? await sendSubs(more, payload, urgent, 86400) : 0);
}
// {kind:"req"} from the queue: one rolled-up alert for everything new. Waits (re-queues) if an alert just went out.
async function reqSend(f: any): Promise<string> {
  if (!("last_req_push_id" in f)) return "run setup part 36";
  const { max, n } = await reqsSince(f);
  if (!n) return "nothing new";
  if (f.leader_push_at && Date.now() - new Date(f.leader_push_at).getTime() < 15000) {
    await db.rpc("push_q_send", { p_msg: { kind: "req", feed: f.id }, p_delay: 16 });
    return "waiting";
  }
  if (!await claimReqs(f, max)) return "already sent";
  const { data: ls } = await db.from("feed_subs").select("id,sub").eq("feed_id", f.id).limit(500);
  const payload = { title: n === 1 ? "📍 New check-in" : "📍 " + n + " new check-ins or requests", body: "Open Check-ins to confirm.", help: false, open: "checkins" };
  return "sent " + await toLeaders(f, ls ?? [], payload, false);
}

// {alert: "req"|"prob"|"rep"|"ck", feed, mk}: a member sent a request, a check-in or reported a problem; buzz the OIC (at most every 15 s).
// Goes to the OIC's phone (leader_sub) and every leader phone on the team list (co-leaders, editors: subs marked lead).
async function alertOic(id: string, mk: string, kind: string, who = "", act = "", tg = "") {
  const { data: f, error: e0 } = await db.from("feeds").select("*").eq("id", id).maybeSingle();
  if (e0) return dbErr(e0);
  if (!f) return out("no feed");
  const { data: ls } = await db.from("feed_subs").select("id,sub").eq("feed_id", id).limit(500);
  // deno-lint-ignore no-explicit-any
  const leads = (ls ?? []).filter((s: any) => s.sub && (s.sub.lead === 1 || s.sub.lead === "1"));
  // deno-lint-ignore no-explicit-any
  const keyOf = (s: any) => s?.apns ? "apns:" + s.apns : s?.endpoint ?? "";
  if (!f.leader_sub && !leads.length) return out("no sub");
  const dig = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(mk)));
  const hex = Array.from(dig).map((b) => b.toString(16).padStart(2, "0")).join("");
  if (hex !== f.member_key_hash) return out("not allowed", 403);
  if (f.leader_push_at && Date.now() - new Date(f.leader_push_at).getTime() < 15000) return out("throttled"); // the queue (part 36) sends these rolled up
  if (kind === "ck" || kind === "req") {
    const { max } = await reqsSince(f);
    if (max && max <= (f.last_req_push_id ?? 0)) return out("already sent");
    if (!await claimReqs(f, max)) return out("already sent");
  } else await db.from("feeds").update({ leader_push_at: new Date().toISOString() }).eq("id", id);
  const payload = kind === "ck"
    ? { title: who ? "📍 " + who + " checked in" : "📍 New check-in", body: act || (who ? "Open Check-ins to confirm." : "Someone checked in from their phone. Open Check-ins to confirm."), help: false, open: "checkins", tg }
    : kind === "rep"
    ? { title: "⚑ Post reported", body: "A member reported a Feed post. Review it within 24 hours: open Feed.", help: true, open: "feed" }
    : kind === "prob"
    ? { title: who ? "⚠ " + who + " flagged a problem" : "⚠ Problem reported", body: act || "Someone flagged a problem with a Feed post. Open Feed to see who.", help: true, open: "feed", tg }
    : { title: who ? "📨 " + who + " sent a request" : "📨 New request", body: act || (who ? "Open Feed to approve." : "Someone sent a leave, liberty or appointment request. Open Feed to approve."), help: false, open: "feed", tg };
  const urgent = kind !== "req" && kind !== "ck";
  let r = "none";
  if (f.leader_sub) {
    r = await pushAny(f.leader_sub, payload, urgent, 86400);
    if (r === "gone") await db.from("feeds").update({ leader_sub: null }).eq("id", id);
    if (r === "fail") await queueRetry("leader", id, payload, urgent, 86400);
  }
  const lk = f.leader_sub ? keyOf(f.leader_sub) : "";
  // deno-lint-ignore no-explicit-any
  const more = leads.filter((s: any) => keyOf(s.sub) !== lk);
  const n = more.length ? await sendSubs(more, payload, urgent, 86400) : 0;
  return out("sent " + ((r === "ok" ? 1 : 0) + n));
}

// {escalate:1}: every minute from pg_cron (setup part 22). Recalls whose deadline just passed with people still
// missing get one alert to the leader's phone. Counts only; the server never has names.
/* Alerts that are not going out: the database refuses us, or check-ins/requests older than 6 minutes that no alert claimed.
   Returns "" when fine. The minute job (escalate) runs this every 5 minutes and buzzes the owner's phone at most once an hour. */
async function stalledNow(): Promise<string> {
  const { error } = await db.from("feeds").select("id").limit(1);
  if (error) return "database denied";
  const old = new Date(Date.now() - 6 * 60000).toISOString();
  const { data: rq, error: e1 } = await db.from("feed_reqs").select("id,feed_id").lt("created_at", old).gt("created_at", new Date(Date.now() - 6 * 3600000).toISOString()).order("id", { ascending: false }).limit(200);
  if (e1) return "database denied";
  // deno-lint-ignore no-explicit-any
  const ids = [...new Set((rq ?? []).map((r: any) => r.feed_id))].slice(0, 50); let n = 0;
  if (ids.length) { const { data: fs } = await db.from("feeds").select("id,last_req_push_id").in("id", ids); for (const f of fs ?? []) if ((rq ?? []).some((r: any) => r.feed_id === f.id && r.id > (f.last_req_push_id ?? 0))) n++; }
  return n ? "check-ins waiting in " + n + " team" + (n > 1 ? "s" : "") + " with no alert sent" : "";
}
async function watchOwner() {
  if (new Date().getUTCMinutes() % 5 !== 0) return;
  try {
    const w = await stalledNow(); if (!w) return;
    const { data } = await db.from("app_cfg").select("owner_sub,alert_at").eq("id", 1).maybeSingle();
    if (!data?.owner_sub || (data.alert_at && Date.now() - Date.parse(data.alert_at) < 3600000)) return;
    await db.from("app_cfg").update({ alert_at: new Date().toISOString() }).eq("id", 1);
    await pushAny(data.owner_sub, { title: "⚠ Alerts not going out", body: "Accounted For: " + w + ". Open the Owner console → System check.", help: true, open: "owner" }, true, 3600);
  } catch (e) { console.error("watchOwner", e); }
}
// Pro Safety lone-worker timers (setup part 60): ones 5 min past due push "missed check-in" to the team. Each fires once.
async function loneSweep(): Promise<number> {
  const { data, error } = await db.rpc("lone_due");
  if (error) return 0;
  let sent = 0;
  // deno-lint-ignore no-explicit-any
  for (const r of (data ?? []) as any[]) {
    const { data: f } = await db.from("feeds").select("id,leader_sub").eq("id", r.feed_id).maybeSingle();
    if (!f) continue;
    const who = cut(r.who, 30) || "Someone";
    const mins = Math.max(5, Math.round((Date.now() - new Date(r.due_at).getTime()) / 60000));
    const payload = { title: "\u{1F6A8} Missed check-in: " + who, body: who + " has not checked in for " + mins + " min. Open now.", help: true, crit: true, open: "feed" };
    const keyOf = (x: any) => x?.apns ? "apns:" + x.apns : x?.endpoint ?? "";
    if (f.leader_sub) {
      const res = await pushAny(f.leader_sub, payload, true, 86400);
      if (res === "gone") await db.from("feeds").update({ leader_sub: null }).eq("id", f.id);
      if (res === "fail") await queueRetry("leader", f.id, payload, true, 86400);
      if (res === "ok") sent++;
    }
    const lk = f.leader_sub ? keyOf(f.leader_sub) : "";
    const { data: ls } = await db.from("feed_subs").select("id,sub").eq("feed_id", f.id).limit(500);
    const { list, stale } = pickSubs((ls ?? []).filter((x: any) => x.sub && keyOf(x.sub) !== lk), "", "");
    if (stale.length) await db.from("feed_subs").delete().in("id", stale);
    sent += await sendSubs(list, payload, true, 86400);
  }
  return sent;
}

async function escalate() {
  await watchOwner();
  const { data, error } = await db.rpc("esc_due");
  if (error) return out("no escalations table");
  let sent = 0;
  // deno-lint-ignore no-explicit-any
  for (const r of (data ?? []) as any[]) {
    if (!r.push_sub) continue;
    const answered = (r.good ?? 0) + (r.delayed ?? 0) + (r.help ?? 0);
    const missing = Math.max(0, (r.expected ?? 0) - answered);
    if (!missing && !r.help) continue;
    const payload = {
      title: missing ? `⏰ ${missing} not checked in` : "⚠ Deadline passed: someone needs help",
      body: `${answered} of ${r.expected} answered by the deadline` + (r.help ? ` · ${r.help} need help` : "") + (r.delayed ? ` · ${r.delayed} delayed` : "") + ". Open the recall.",
      help: true, open: "recall",
    };
    const res = await pushAny(r.push_sub, payload, true, 3600);
    if (res === "gone") await db.from("recalls").update({ push_sub: null }).eq("id", r.recall_id);
    if (res === "fail") await queueRetry("recalls", r.recall_id, payload, true, 3600);
    if (res === "ok") sent++;
  }
  const lone = await loneSweep();
  return out("escalated " + sent + (lone ? " lone " + lone : ""));
}

// One queued retry. Reads the phone's current subscription; "ok" and "gone" are finished, "fail" goes back
// on the queue with a longer wait until MAX_TRIES or the alert's time-to-live runs out.
// deno-lint-ignore no-explicit-any
async function retryOne(m: any): Promise<string> {
  const t = m.t as Target, p = m.p, u = m.u === true, ttl = Number(m.ttl) || 3600, n = (Number(m.n) || 0) + 1, at = Number(m.at) || Date.now();
  if (!p || typeof p !== "object" || Date.now() - at > ttl * 1000) return "expired";
  // deno-lint-ignore no-explicit-any
  let sub: any = null;
  if (t === "recalls" || t === "boards") {
    const { data } = await db.from(t).select("push_sub").eq("id", m.id).maybeSingle(); sub = data?.push_sub;
  } else if (t === "leader") {
    const { data } = await db.from("feeds").select("leader_sub").eq("id", m.id).maybeSingle(); sub = data?.leader_sub;
  } else if (t === "sub") {
    const { data } = await db.from("feed_subs").select("sub").eq("id", m.id).maybeSingle(); sub = data?.sub;
  } else return "bad";
  if (!sub) return "no sub";
  const r = await pushAny(sub, p, u, Math.max(60, Math.round(ttl - (Date.now() - at) / 1000)));
  if (r === "gone") {
    if (t === "recalls" || t === "boards") await db.from(t).update({ push_sub: null }).eq("id", m.id);
    else if (t === "leader") await db.from("feeds").update({ leader_sub: null }).eq("id", m.id);
    else await db.from("feed_subs").delete().eq("id", m.id);
  }
  if (r === "fail") return await queueRetry(t, m.id, p, u, ttl, n, at) ? "requeued" : "gave up";
  return r;
}

// {drain:1}: pg_cron every 20 s while the "push" queue has messages ready (part 27). Each message read is hidden
// for 60 s; it's deleted once handled. A message that keeps crashing is dropped after 5 reads.
async function drain() {
  const { data, error } = await db.rpc("push_q_read", { p_n: 50 });
  if (error) return out("no queue (run setup part 27)");
  // deno-lint-ignore no-explicit-any
  const msgs = (data ?? []) as { msg_id: number; read_ct: number; message: any }[];
  const done: number[] = [];
  const tally: Record<string, number> = {};
  await Promise.allSettled(msgs.map(async (q) => {
    const m = q.message ?? {};
    let r = "bad";
    if (q.read_ct > 5) r = "dropped";
    else if (m.kind === "feed" && typeof m.feed === "string") {
      const { data: f } = await db.from("feeds").select("*").eq("id", m.feed).maybeSingle();
      r = f ? (await feedSend(f, false, "")).replace(/ \d+$/, "") : "no feed";
    } else if (m.kind === "req" && typeof m.feed === "string") {
      const { data: f } = await db.from("feeds").select("*").eq("id", m.feed).maybeSingle();
      r = f ? (await reqSend(f)).replace(/ \d+$/, "") : "no feed";
    } else if (m.kind === "retry") r = await retryOne(m);
    done.push(q.msg_id);
    tally[r] = (tally[r] ?? 0) + 1;
  }));
  if (done.length) await db.rpc("push_q_del", { p_ids: done });
  return out(JSON.stringify({ read: msgs.length, done: done.length, ...tally }));
}

// Tell the database the name this function is deployed under (part 31), so it calls only that name. At most once
// every 10 min per instance; failures (part 31 not run yet) are ignored.
let namedAt = 0;
async function remember(req: Request) {
  if (Date.now() - namedAt < 10 * 60000) return;
  namedAt = Date.now();
  const name = new URL(req.url).pathname.split("/").filter(Boolean).pop() || "";
  if (name !== "notify" && name !== "Notify") return;
  try { await db.rpc("notify_fn_set", { p_name: name }); } catch { /* part 31 not run yet */ }
}


// Inbox message: buzz the phones on the other side of the thread. Checks the thread key first.
async function dmAlert(id: string, key: string, by: string, dev: string, ti = "", tx = "", grp = false) {
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)))).map((x) => x.toString(16).padStart(2, "0")).join("");
  const { data: th, error: te } = await db.from("dm_threads").select("id").eq("id", id).eq("key_hash", hash).maybeSingle();
  if (te) return dbErr(te);
  if (!th) return out("not allowed", 403);
  const want = by === "L" ? "M" : "L";
  let q = db.from("dm_subs").select("id,sub").eq("thread_id", id); if (!grp) q = q.eq("role", want); // a group chat (4.73.1) alerts every phone on the thread except the sender's
  const { data: subs, error } = await q.limit(grp ? 200 : 20);
  if (error) return dbErr(error);
  // deno-lint-ignore no-explicit-any
  const list = (subs ?? []).filter((s: any) => !(dev && s.sub?.dev === dev));
  const payload = { title: ti ? "💬 " + ti : "💬 New message", body: tx || "Open Accounted For to read it.", help: false, open: "dm", tg: id };
  const dead: number[] = [];
  // deno-lint-ignore no-explicit-any
  await Promise.allSettled(list.map(async (s: any) => { if ((await pushAny(s.sub, payload, true, 3600)) === "gone") dead.push(s.id); }));
  if (dead.length) await db.from("dm_subs").delete().in("id", dead);
  return out("sent " + (list.length - dead.length));
}


// Talk (push to talk) message: buzz every phone on the team's alert list except the sender's. Checks the member key.
const talkAt = new Map<string, number>();
async function talkAlert(id: string, key: string, dev: string, ti: string, tx: string, to: string[] | null, chat = false) {
  const { data: f, error: e1 } = await db.from("feeds").select("id,member_key_hash").eq("id", id).maybeSingle();
  if (e1) return dbErr(e1);
  if (!f) return out("no feed");
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)))).map((x) => x.toString(16).padStart(2, "0")).join("");
  if (hash !== f.member_key_hash) return out("not allowed", 403);
  const k = (chat ? "c:" : "") + id + ":" + (dev || ti);
  if (Date.now() - (talkAt.get(k) ?? 0) < (chat ? 3000 : 8000)) return out("throttled");
  talkAt.set(k, Date.now());
  const { data: subs, error } = await db.from("feed_subs").select("id,sub").eq("feed_id", id).limit(500);
  if (error) return dbErr(error);
  // deno-lint-ignore no-explicit-any
  const want = to ? new Set(to) : null;
  const list = (subs ?? []).filter((s: any) => !(dev && s.sub?.dev === dev) && (!want || want.has(String(s.sub?.nm ?? ""))));
  const n = await sendSubs(list, { title: chat ? (ti ? "💬 " + ti : "💬 Team chat") : (ti ? "📻 " + ti : "📻 Talk"), body: tx || (chat ? "New chat message." : "New Talk message."), help: false, open: "talk" }, true, 600);
  return out("sent " + n);
}

// SOS (4.72.2, everyone from 4.73.1): a team member held the SOS button. Checks the member key, then buzzes the OIC, every leader phone
// and every other phone on the team's alert list, urgent, through Quiet hours. The alert carries the details (name, what, where) so it opens on member phones too.
const sosAt = new Map<string, number>();
async function sosAlert(id: string, mk: string, ti: string, tx: string, sos: Record<string, unknown>, dev: string) {
  const { data: f, error: e0 } = await db.from("feeds").select("*").eq("id", id).maybeSingle();
  if (e0) return dbErr(e0);
  if (!f) return out("no feed");
  if ((await hexOf(mk)) !== f.member_key_hash) return out("not allowed", 403);
  const k = id + ":" + ti;
  if (Date.now() - (sosAt.get(k) ?? 0) < 5000) return out("throttled");
  sosAt.set(k, Date.now());
  const { data: ls, error } = await db.from("feed_subs").select("id,sub").eq("feed_id", id).limit(500);
  if (error) return dbErr(error);
  const payload = { title: "\u{1F198} SOS: " + (ti || "Someone"), body: (tx || "Needs help") + ". Open now.", help: true, crit: true, open: "sos", sos };
  const keyOf = (s: any) => s?.apns ? "apns:" + s.apns : s?.endpoint ?? "";
  let n = 0;
  if (f.leader_sub) {
    const r = await pushAny(f.leader_sub, payload, true, 86400);
    if (r === "gone") await db.from("feeds").update({ leader_sub: null }).eq("id", id);
    if (r === "fail") await queueRetry("leader", id, payload, true, 86400);
    if (r === "ok") n++;
  }
  const lk = f.leader_sub ? keyOf(f.leader_sub) : "";
  const { list, stale } = pickSubs((ls ?? []).filter((s: any) => s.sub && keyOf(s.sub) !== lk), "", dev);
  if (stale.length) await db.from("feed_subs").delete().in("id", stale);
  return out("sent " + (n + await sendSubs(list, payload, true, 86400)));
}

const cut = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n) : "");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return out("ok");
  if (req.method !== "POST") return out("method", 405);
  let body: { to?: unknown; talk?: unknown; ti?: unknown; tx?: unknown; dm?: unknown; by?: unknown; ver?: unknown; test?: unknown; sub?: unknown; recall?: unknown; board?: unknown; feed?: unknown; lk?: unknown; urg?: unknown; alert?: unknown; mk?: unknown; escalate?: unknown; drain?: unknown; team?: unknown; k?: unknown; what?: unknown; skip?: unknown; dev?: unknown; whoami?: unknown; health?: unknown; stalled?: unknown; grp?: unknown; sid?: unknown; kd?: unknown; la?: unknown; ln?: unknown; ac?: unknown } = {};
  try { body = await req.json(); } catch { return out("bad", 400); }
  if (body.whoami === 1) { namedAt = 0; await remember(req); return out("ok"); }
  // {ver:1}: which version is deployed (System check).  {test:1, sub}: one "Test alert" to the asking phone only.
  if (body.ver === 1) return out(VER);
  if (body.test === 1) {
    // deno-lint-ignore no-explicit-any
    const sub = body.sub as any;
    const ok = sub && typeof sub === "object" && ((typeof sub.apns === "string" && /^[0-9a-fA-F]{32,200}$/.test(sub.apns)) || (typeof sub.endpoint === "string" && /^https:\/\//.test(sub.endpoint) && sub.keys && typeof sub.keys.p256dh === "string" && typeof sub.keys.auth === "string"));
    if (!ok) return out("bad sub", 400);
    const r = await pushAny(sub, { title: "🔔 Test alert", body: "Alerts work on this phone.", help: true, open: "board" }, true, 300);
    return out(r === "ok" ? "sent" : r === "gone" ? "phone token expired" : "push failed");
  }
  if (body.health === 1) {
    const { error } = await db.from("feeds").select("id").limit(1);
    return out(error ? "db denied" : "ok", error ? 500 : 200);
  }
  if (body.stalled === 1) { const w = await stalledNow(); return out(w || "ok", w ? 503 : 200); }
  if (body.escalate === 1) { remember(req); return escalate(); }
  if (body.drain === 1) { remember(req); return drain(); }
  if (typeof body.dm === "string" && /^[a-zA-Z0-9]{10,40}$/.test(body.dm) && typeof body.k === "string" && /^[a-zA-Z0-9]{20,64}$/.test(body.k) && (body.by === "L" || body.by === "M"))
    return dmAlert(body.dm, body.k, body.by, typeof body.dev === "string" && /^[a-z0-9]{8,40}$/.test(body.dev) ? body.dev : "", cut(body.ti, 40), cut(body.tx, 100), body.grp === 1);
  if (body.alert === "sos" && typeof body.feed === "string" && /^[a-z0-9]{10,20}$/.test(body.feed) && typeof body.mk === "string" && /^[a-z0-9]{24,40}$/.test(body.mk))
    {
    const num = (v: unknown, lim: number) => (typeof v === "number" && isFinite(v) && Math.abs(v) <= lim ? v : undefined);
    const sos = { id: cut(body.sid, 20), w: cut(body.ti, 30), k: cut(body.kd, 10), la: num(body.la, 90), ln: num(body.ln, 180), ac: num(body.ac, 99999) };
    return sosAlert(body.feed, body.mk, cut(body.ti, 40), cut(body.tx, 60), sos, typeof body.dev === "string" && /^[a-z0-9]{8,40}$/.test(body.dev) ? body.dev : "");
  }
  if (typeof body.talk === "string" && /^[a-z0-9]{10,20}$/.test(body.talk) && typeof body.k === "string" && /^[a-z0-9]{24,40}$/.test(body.k))
    return talkAlert(body.talk, body.k, typeof body.dev === "string" && /^[a-z0-9]{8,40}$/.test(body.dev) ? body.dev : "", cut(body.ti, 40), cut(body.tx, 100),
      Array.isArray(body.to) ? body.to.filter((x): x is string => typeof x === "string").slice(0, 100).map((x) => x.slice(0, 30)) : null, body.chat === true);
  const skip = typeof body.skip === "string" ? body.skip.slice(0, 600) : "";
  const dev = typeof body.dev === "string" && /^[a-z0-9]{8,40}$/.test(body.dev) ? body.dev : "";
  if (typeof body.team === "string" && /^[a-z0-9]{10,20}$/.test(body.team) && typeof body.k === "string" && /^[a-z0-9]{24,40}$/.test(body.k))
    return team(body.team, body.k, Array.isArray(body.what) ? body.what.filter((w): w is string => typeof w === "string").slice(0, 8) : [], skip, dev, cut(body.who, 40), cut(body.act, 90));
  if ((body.alert === "req" || body.alert === "prob" || body.alert === "rep" || body.alert === "ck") && typeof body.feed === "string" && /^[a-z0-9]{10,20}$/.test(body.feed) && typeof body.mk === "string" && /^[a-z0-9]{24,40}$/.test(body.mk))
    return alertOic(body.feed, body.mk, body.alert, cut(body.who, 40), cut(body.act, 90), tgOf(body.tg));
  if (typeof body.recall === "string" && /^[a-z0-9]{8,16}$/.test(body.recall)) return recall(body.recall);
  if (typeof body.board === "string" && /^[a-z0-9]{10,20}$/.test(body.board)) return board(body.board);
  if (typeof body.feed === "string" && /^[a-z0-9]{10,20}$/.test(body.feed) && typeof body.lk === "string" && /^[a-z0-9]{24,40}$/.test(body.lk))
    return feed(body.feed, body.lk, body.urg === true, skip, dev, cut(body.who, 40));
  return out("bad", 400);
});
