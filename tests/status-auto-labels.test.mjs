// 4.157.0: automatic status changes say they are automatic (not a person), a leader's update names its sender,
// and a stale status shows in red with when and why.
import test from "node:test";
import assert from "node:assert/strict";
import { openApp, sleep } from "./harness.mjs";

function server() {
  const D = { status: {}, seq: 0, updates: [], uid: 0 };
  const rpc = (fn, b) => {
    switch (fn) {
      case "put_status": for (const x of b.p_items) { const c = D.status[x.p]; if (!c || x.t >= c.t) D.status[x.p] = { pid: x.p, sec: x.s, ct: x.c, t: x.t, seq: ++D.seq }; } return b.p_items.length;
      case "get_status": return Object.values(D.status).filter((r) => r.seq > (b.p_after || 0)).sort((a, b) => a.seq - b.seq);
      case "get_board_updates": return D.updates.filter((u) => u.id > (b.p_after || 0));
      default: return [];
    }
  };
  return { D, rpc };
}
const EK = "A".repeat(43);
const ROSTER = `[{id:"ldr",rank:"SSGT",name:"SMITH, PAT",sec:"UT",status:"On Hand",ckAt:Date.now()},
  {id:"lee",rank:"SGT",name:"LEE, JAMIE",sec:"UT",status:"Leave",start:dkey(new Date(Date.now()-5*864e5)),end:dkey(new Date(Date.now()-2*864e5)),by:{w:"other",n:"GySgt Jones",t:Date.now()-5*864e5}},
  {id:"old",rank:"CPL",name:"OLD, ANA",sec:"UT",status:"On Hand",ckAt:Date.now()-20*36e5,by:{w:"self",n:"CPL Old",t:Date.now()-20*36e5}}]`;
async function phone(srv, who) {
  const p = await openApp({ rpc: srv.rpc });
  await p.w.eval(`S.mode="military";S.source="mol";S.welcomed=1;S.onb=true;S.role="oic";S.tl={};S.cks=[];S.exp24=true;S.who=${JSON.stringify(who)};S.roster=${ROSTER};
    S.board={id:"board1234567",rk:"r".repeat(30),wk:"w".repeat(30),ek:"${EK}",sk:{},rsig:{},rat:{},after:0,last:{}};save()`);
  return p;
}

test("dates ending sends someone back On Hand as an automatic change, not as the phone owner's", async () => {
  const srv = server(), a = await phone(srv, { id: "ldr", n: "SSgt Smith" });
  try {
    const o = JSON.parse(await a.w.eval(`(()=>{const n=statusExpire();const m=S.roster.find(x=>x.id==="lee");return JSON.stringify({n,st:m.status,by:m.by,label:byLabel(m)})})()`));
    assert.equal(o.n, 1); assert.equal(o.st, "On Hand");
    assert.equal(o.by.w, "auto");
    assert.match(o.label, /^Auto: dates ended · \d{4}$/);
    assert.doesNotMatch(o.label, /Smith/);
  } finally { await a.close(); }
});

test("the automatic label rides to the other phones", async () => {
  const srv = server(), a = await phone(srv, { id: "ldr", n: "SSgt Smith" }), b = await phone(srv, { id: "x", n: "Col Jones" });
  try {
    await b.w.eval(`S.roster.find(x=>x.id==="lee").ut=0;save()`);
    await a.w.eval(`statusExpire()`); await a.w.eval("stPush()"); await sleep(300);
    await b.w.eval("stPull()"); await sleep(300);
    const l = await b.w.eval(`byLabel(S.roster.find(x=>x.id==="lee"))`);
    assert.match(l, /^Auto: dates ended/, "phone B shows the automatic label");
  } finally { await a.close(); await b.close(); }
});

test("a stale status shows red with since-when, why, and who set the last one", async () => {
  const srv = server(), a = await phone(srv, { id: "ldr", n: "SSgt Smith" });
  try {
    await a.w.eval(`S.roster.find(x=>x.id==="lee").status="On Hand";delete S.roster.find(x=>x.id==="lee").start;delete S.roster.find(x=>x.id==="lee").end;view="UT";render()`);
    await sleep(60);
    const info = await a.w.eval(`ckStaleInfo(S.roster.find(x=>x.id==="old"))`);
    assert.match(info, /^Off Hand since \d{4} · no check-in or update in 15 hrs/);
    const t = a.$(".by-red"); assert.ok(t, "red line is on the row");
    assert.match(t.textContent, /Off Hand since/); assert.match(t.textContent, /last: ✓ Self check-in/);
    assert.ok(a.$(".m.st24"), "row is marked red");
  } finally { await a.close(); }
});

test("an away status whose dates ended and was not sent back shows red 'Dates ended'", async () => {
  const srv = server(), a = await phone(srv, { id: "ldr", n: "SSgt Smith" });
  try {
    await a.w.eval(`const m=S.roster.find(x=>x.id==="lee");m.noAuto=m.end;view="UT";render()`); await sleep(60);
    assert.match(await a.w.eval(`ckStaleInfo(S.roster.find(x=>x.id==="lee"))`), /^Dates ended .* · update this status/);
    assert.ok(a.$(".m.st24 .by-red"));
  } finally { await a.close(); }
});

test("a leader's update names the leader and the time it was sent, not the phone that received it", async () => {
  const srv = server(), a = await phone(srv, { id: "x", n: "Col Jones" });
  try {
    await a.w.eval(`const m=S.roster.find(x=>x.id==="lee");m.status="On Hand";delete m.start;delete m.end;delete m.by;m.ut=0;m.ckAt=0;save()`);
    const code = await a.w.eval(`Object.keys(SDEC).find(k=>SDEC[k]==="TAD")`);
    const id = await a.w.eval(`SB.h(S.board.id,"I:lee")`);
    const sender = JSON.parse(await a.w.eval(`(async()=>JSON.stringify([...(await Promise.all(SB.words("Smith").map(w=>SB.h(S.board.id,w)))),await SB.h(S.board.id,"SSGT")]))()`));
    const sent = Date.now() - 60000;
    srv.D.updates.push({ id: 1, sec: "UT", sender, strength: 2, items: [id + ":x:" + code], created_at: new Date(sent).toISOString() });
    await a.w.eval("livePollBoard()"); await sleep(400);
    const o = JSON.parse(await a.w.eval(`JSON.stringify(S.roster.find(x=>x.id==="lee"))`));
    assert.equal(o.status, "TAD");
    assert.equal(o.by.w, "other"); assert.match(o.by.n, /Smith/i); assert.doesNotMatch(o.by.n, /Jones/);
    assert.ok(Math.abs(o.by.t - sent) < 2000, "stamped with when the leader sent it");
  } finally { await a.close(); }
});
