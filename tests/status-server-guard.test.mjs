// 4.163.0: a status only goes to the server when someone actually updated the person. A status that differs on a phone with no
// update behind it (an old copy, another sync channel, the app's own tidying) is never sent, whatever the status is, and the
// server's status is put back. Writes carry the app version (put_status2, part 64) so the server can refuse copies too old to trust.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { openApp, sleep } from "./harness.mjs";

// minV: what part 64 does. put_status2 below it, or any put_status when blockOld is on, is dropped and counted.
function server({ v2 = true, blockOld = false } = {}) {
  const D = { status: {}, seq: 0, calls: [], blocked: 0 };
  const write = (b) => { for (const x of b.p_items) { const c = D.status[x.p]; if (!c || x.t >= c.t) D.status[x.p] = { pid: x.p, sec: x.s, ct: x.c, t: x.t, seq: ++D.seq }; } return b.p_items.length; };
  const rpc = (fn, b) => {
    switch (fn) {
      case "put_status2": D.calls.push({ fn, v: b.p_v, n: b.p_items.length }); if (!v2) return []; if (!(b.p_v >= 4163000)) { D.blocked++; return 0; } return write(b);
      case "put_status": D.calls.push({ fn, n: b.p_items.length }); if (blockOld) { D.blocked++; return 0; } return write(b);
      case "get_status": return Object.values(D.status).filter((r) => r.seq > (b.p_after || 0)).sort((a, b) => a.seq - b.seq);
      default: return [];
    }
  };
  return { D, rpc };
}
const EK = "A".repeat(43);
const PEOPLE = `[{id:"lee",rank:"SGT",name:"LEE, JAMIE",sec:"UT",status:"On Hand",ckAt:${Date.now() - 3600000}},{id:"greene",rank:"GYSGT",name:"GREENE, CORTEZ",sec:"UT",status:"On Hand",ckAt:${Date.now() - 3600000}}]`;
async function phone(srv) {
  const p = await openApp({ rpc: srv.rpc });
  await p.w.eval(`S.mode="military";S.source="mol";S.welcomed=1;S.onb=true;S.role="oic";S.tl={};S.cks=[];S.exp24=false;S.roster=${PEOPLE};
    S.board={id:"board1234567",rk:"r".repeat(30),wk:"w".repeat(30),ek:"${EK}",sk:{},rsig:{},rat:{},after:0,last:{}};save()`);
  return p;
}
const status = (p, id = "lee") => p.w.eval(`S.roster.find(m=>m.id==="${id}").status`);
const pick = async (p, id, st) => { await p.w.eval(`openSheet("s","${id}")`); await p.w.eval(`document.querySelector('#sheetOpts [data-sopt="${st}"]').click()`); await sleep(100); await p.w.eval("stPush()"); await sleep(300); };
const serverStatus = async (p, srv) => p.w.eval(`(async()=>{const r=${JSON.stringify(Object.values(srv.D.status))};const out={};for(const x of r){const o=await fdDec("${EK}",x.ct);out[x.pid]=o&&o.st}return JSON.stringify(Object.values(out).filter(s=>s!=="On Hand"))})()`);

test("a status that changed on a phone with no update behind it is never sent, whatever the status", async () => {
  const srv = server();
  const a = await phone(srv), b = await phone(srv);
  try {
    await a.w.eval("stPush()"); await sleep(200);
    await pick(a, "lee", "Leave");                                        // a leader sets Lee to Leave
    await b.w.eval("stPull(true)"); await sleep(300);
    assert.equal(await status(b), "Leave", "the other phone has it");
    await b.w.eval("stPush()"); await sleep(200);
    // Another channel or an old copy changes Lee on phone B without anyone updating him (no check-in, no pick, no confirm).
    for (const drift of ["TAD", "On Hand", "Appointment"]) {
      await b.w.eval(`S.roster.find(m=>m.id==="lee").status="${drift}";byQuiet(()=>save())`); await sleep(1000);
      await b.w.eval("stPush()"); await sleep(300);
      assert.equal(await serverStatus(a, srv), '["Leave"]', `server keeps Leave when a phone drifts to ${drift}`);
      await a.w.eval("stPull(true)"); await sleep(200);
      assert.equal(await status(a), "Leave", "the phone that set it still shows Leave");
      await b.w.eval("stPull(true)"); await sleep(300);
      assert.equal(await status(b), "Leave", `the drifted phone is put back to Leave (was ${drift})`);
    }
  } finally { await a.close(); await b.close(); }
});

test("a real change still goes out and wins, and other people are left alone", async () => {
  const srv = server();
  const a = await phone(srv), b = await phone(srv);
  try {
    await a.w.eval("stPush()"); await sleep(200);
    await b.w.eval("stPull(true)"); await sleep(200);
    await pick(a, "greene", "TAD");
    await b.w.eval("stPull(true)"); await sleep(300);
    assert.equal(await status(b, "greene"), "TAD");
    await pick(b, "greene", "On Hand");                                   // someone really sets him back On Hand
    await a.w.eval("stPull(true)"); await sleep(300);
    assert.equal(await status(a, "greene"), "On Hand", "a hand-picked On Hand is a real update and goes through");
    assert.equal(await status(a, "lee"), "On Hand");
  } finally { await a.close(); await b.close(); }
});

test("writes carry the app version; a server without part 64 still gets them the old way", async () => {
  const srv = server();
  const a = await phone(srv);
  try {
    await pick(a, "lee", "Leave");
    const c = srv.D.calls.filter((x) => x.fn === "put_status2");
    assert.ok(c.length >= 1, "put_status2 was used");
    assert.ok(c.every((x) => x.v >= 4163000), "with the app version as a number: " + JSON.stringify(c));
    assert.equal(srv.D.calls.filter((x) => x.fn === "put_status").length, 0, "the old call is not used when the new one works");
  } finally { await a.close(); }
  const old = server({ v2: false });
  const b = await phone(old);
  try {
    await pick(b, "lee", "TAD");
    assert.ok(old.D.calls.some((x) => x.fn === "put_status"), "fell back to put_status");
    assert.equal(await serverStatus(b, old), '["TAD"]', "and the change landed");
  } finally { await b.close(); }
});

test("the roster a phone shares says when each person was really updated, never when this phone first saw them", () => {
  const src = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  const fn = src.slice(src.indexOf("async function rpPublish"), src.indexOf("async function rpPublish") + 1500);
  assert.ok(!/ckTouched\(m\)/.test(fn), "rpPublish no longer shares the history-based time");
  assert.ok(/m\.ckAt/.test(fn) && /m\.ut/.test(fn));
});
