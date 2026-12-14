// 4.160.1: alerts name who did the action and carry what they are about (tg), so a tap opens the exact item.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const r = p => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");
const srv = r("supabase/functions/notify/index.ts"), sw = r("sw.js"), app = r("app.html"), no = r("features/notif-open.js");

test("server names the actor in check-in, request, problem, Feed and team alerts", () => {
  assert.match(srv, /who \? "📍 " \+ who \+ " checked in"/);
  assert.match(srv, /who \? "📨 " \+ who \+ " sent a request"/);
  assert.match(srv, /who \? "⚠ " \+ who \+ " flagged a problem"/);
  assert.match(srv, /who \? "New word from " \+ who/);
  assert.match(srv, /who && act\s*\n\s*\? \{ title: "📋 " \+ who, body: act/);
  assert.match(srv, /alertOic\(body\.feed, body\.mk, body\.alert, cut\(body\.who, 40\), cut\(body\.act, 90\), tgOf\(body\.tg\)\)/);
});
test("the target reaches the phone on iPhone and web", () => {
  assert.match(srv, /open: p\.open, sos: p\.sos, tg: p\.tg/);
  assert.match(srv, /open: "dm", tg: id/);
  assert.match(srv, /tg: String\(p\.id\)/);
  assert.match(sw, /tg: \/\^\[A-Za-z0-9_\.:-\]\{1,40\}\$\/\.test/);
  assert.match(app, /window\.openFromAlert\(o,a\.notification\.data\.sos,a\.notification\.data\.tg\)/);
});
test("a tap opens the exact thread or post", () => {
  assert.match(no, /function openThread\(tg\)/);
  assert.match(no, /pick\('\[data-pid="'\+tg\+'"\]'/);
  assert.match(no, /go\(d\.open,d\.sos,d\.tg\)/);
});
test("tg only allows safe characters", () => {
  const f = srv.match(/const tgOf = [^\n]+/)[0];
  assert.match(f, /\[A-Za-z0-9_\.:-\]\{1,40\}/);
});
