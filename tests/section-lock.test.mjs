// 4.162.0: the server keeps each person's section. A drifted phone is put back; only an explicit move changes it.
import test from "node:test";
import assert from "node:assert/strict";
import { openApp, sleep } from "./harness.mjs";

function server() {
  const D = { status: {}, seq: 0 };
  const rpc = (fn, b) => {
    switch (fn) {
      case "put_status":
        for (const x of b.p_items) {
          const c = D.status[x.p]; const mv = x.mv === true; const mt = mv ? +x.mt || x.t : 0;
          if (!c) D.status[x.p] = { pid: x.p, sec: x.s, ct: x.c, t: x.t, sec_t: mt, seq: ++D.seq };
          else { if (x.t >= c.t) { c.ct = x.c; c.t = x.t } if (mv && mt >= c.sec_t) { c.sec = x.s; c.sec_t = mt } c.seq = ++D.seq }
        } return b.p_items.length;
      case "get_status": return Object.values(D.status).filter((r) => r.seq > (b.p_after || 0)).sort((a, b) => a.seq - b.seq);
      case "get_sections": return Object.values(D.status).map((r) => ({ pid: r.pid, sec: r.sec, sec_t: r.sec_t }));
      default: return [];
    }
  };
  return { D, rpc };
}
const PEOPLE = `[{id:"u1",rank:"LCPL",name:"MUNIZ, LUIS",sec:"UT",status:"On Hand"},{id:"h1",rank:"SGT",name:"HALL, TOM",sec:"HE",status:"On Hand"}]`;
async function oic(srv) {
  const a = await openApp({ rpc: srv.rpc });
  await a.w.eval(`(async()=>{window.__ek=b64url(crypto.getRandomValues(new Uint8Array(32)));
    S.mode="military";S.source="mol";S.welcomed=1;S.onb=true;S.role="oic";S.roster=${PEOPLE};S.tl={};S.cks=[];
    S.board={id:"board1234567",rk:"r".repeat(30),wk:"w".repeat(30),ek:window.__ek,sk:{},rsig:{},rat:{},after:0,last:{}};save()})()`);
  await sleep(100); return a;
}
const secs = (a) => a.w.eval(`JSON.stringify(Object.fromEntries(S.roster.map(m=>[m.id,m.sec])))`);

test("a phone that drifted everyone to HQ is put back from the server", async () => {
  const srv = server(); const a = await oic(srv);
  try {
    await a.w.eval("stReset();stTick()"); await sleep(300);
    a.w.eval(`for(const m of S.roster)m.sec="HQ";save()`);
    await a.w.eval("stSecPull(true)"); await sleep(100);
    assert.deepEqual(JSON.parse(await secs(a)), { u1: "UT", h1: "HE" });
  } finally { await a.close(); }
});

test("a status change alone never moves anyone on the server", async () => {
  const srv = server(); const a = await oic(srv);
  try {
    await a.w.eval("stReset();stTick()"); await sleep(300);
    a.w.eval(`S.roster[0].sec="HQ";S.roster[0].status="Leave";S.roster[0].ut=Date.now();save()`);
    await a.w.eval("stPush()"); await sleep(200);
    assert.ok(Object.values(srv.D.status).every((r) => r.sec !== "HQ"), "server still has UT and HE");
    await a.w.eval("stSecPull(true)"); await sleep(100);
    assert.equal(JSON.parse(await secs(a)).u1, "UT");
  } finally { await a.close(); }
});

test("an explicit Move is sent to the server and stays", async () => {
  const srv = server(); const a = await oic(srv);
  try {
    await a.w.eval("stReset();stTick()"); await sleep(300);
    a.w.eval(`doMove("u1","CE")`);
    await a.w.eval("stPush()"); await sleep(200);
    assert.ok(Object.values(srv.D.status).some((r) => r.sec === "CE"));
    await a.w.eval("stSecPull(true)"); await sleep(100);
    assert.equal(JSON.parse(await secs(a)).u1, "CE");
  } finally { await a.close(); }
});

// 4.162.0: a hand-set status stays. A flip back to On Hand that nobody made is undone, and never sent to the server.
function statusServer() {
  const D = { status: {}, seq: 0 };
  const rpc = (fn, b) => {
    if (fn === "put_status") { for (const x of b.p_items) { const c = D.status[x.p]; if (!c || x.t >= c.t) D.status[x.p] = { pid: x.p, sec: x.s, ct: x.c, t: x.t, sec_t: 0, seq: ++D.seq }; } return b.p_items.length; }
    if (fn === "get_status") return Object.values(D.status).filter((r) => r.seq > (b.p_after || 0)).sort((a, b) => a.seq - b.seq);
    if (fn === "get_sections") return Object.values(D.status).map((r) => ({ pid: r.pid, sec: r.sec, sec_t: r.sec_t }));
    return [];
  };
  return { D, rpc };
}
test("TAD set by hand stays TAD when something flips it to On Hand by itself", async () => {
  const srv = statusServer(); const a = await oic(srv);
  try {
    await a.w.eval("stReset();stTick()"); await sleep(300);
    a.w.eval(`const m=S.roster[0];m.status="TAD";m.start="2026-12-14";m.end="2026-12-30";m.ut=Date.now();save()`);
    await a.w.eval("stPush()"); await sleep(250);
    const before = JSON.stringify(Object.values(srv.D.status).map((r) => [r.pid, r.t]));
    a.w.eval(`S.roster[0].status="On Hand";save()`); /* no update stamp: nobody did this */
    await a.w.eval("stPush()"); await sleep(250);
    assert.equal(JSON.stringify(Object.values(srv.D.status).map((r) => [r.pid, r.t])), before, "nothing new was sent");
    await a.w.eval("stPull(true)"); await sleep(250);
    assert.equal(await a.w.eval(`S.roster[0].status`), "TAD");
  } finally { await a.close(); }
});
