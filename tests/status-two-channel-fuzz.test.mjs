// Two phones share a board (live status) AND a recovery code (backup sync). People pick statuses by hand on either phone
// and both sync channels run in random order. When everything settles, every person must hold the status picked last.
import test from "node:test";
import assert from "node:assert/strict";
import { openApp, sleep } from "./harness.mjs";

function server() {
  const D = { status: {}, seq: 0, blob: null, ver: 0 };
  const rpc = (fn, b) => {
    switch (fn) {
      case "put_status": for (const x of b.p_items) { const c = D.status[x.p]; if (!c || x.t >= c.t) D.status[x.p] = { pid: x.p, sec: x.s, ct: x.c, t: x.t, seq: ++D.seq }; } return b.p_items.length;
      case "get_status": return Object.values(D.status).filter((r) => r.seq > (b.p_after || 0)).sort((a, b) => a.seq - b.seq);
      case "backup_ver": return D.blob ? D.ver : null;
      case "backup_get": return D.blob ? [{ ct: D.blob, ver: D.ver, updated_at: new Date().toISOString() }] : [];
      case "backup_put": if (D.blob && (b.p_base || 0) !== D.ver) throw new Error("conflict"); D.blob = b.p_ct; return ++D.ver;
      default: return [];
    }
  };
  return { D, rpc };
}
const EK = "A".repeat(43);
const PEOPLE = `[0,1,2,3,4].map(j=>({id:"p"+j,rank:"SGT",name:"PERSON"+j+", ANN",sec:"UT",status:"On Hand"}))`;
const STS = ["Leave", "TAD", "Appointment", "On Hand", "At PT", "Operation"];

async function phone(srv, code) {
  const p = await openApp({ rpc: srv.rpc });
  await p.w.eval(`S.mode="military";S.source="mol";S.welcomed=1;S.onb=true;S.role="oic";S.tl={};S.cks=[];S.exp24=false;S.roster=${PEOPLE};
    S.board={id:"board1234567",rk:"r".repeat(30),wk:"w".repeat(30),ek:"${EK}",sk:{},rsig:{},rat:{},after:0,last:{}};
    S.sync={on:true,code:${JSON.stringify(code)},ver:0,err:"",last:""};save()`);
  return p;
}
const pick = async (p, id, st) => { await p.w.eval(`openSheet("s","${id}")`); await p.w.eval(`document.querySelector('#sheetOpts [data-sopt="${st}"]').click()`); };
const srvRows = async (p, srv) => { const o = []; for (const r of Object.values(srv.D.status)) { const d = await p.w.eval(`fdDec(S.board.ek, ${JSON.stringify(r.ct)}).then(o=>JSON.stringify([o.st,o.u%100000]))`); o.push(r.pid.slice(0, 3) + ":" + d + "@" + (r.t % 100000)); } return o.join(" "); };
const snap = async (p) => JSON.parse(await p.w.eval(`JSON.stringify(Object.fromEntries(S.roster.map(m=>[m.id,m.status+" ut"+(m.ut%100000||0)+" upd"+((m.upd&&m.upd.t%100000)||0)])))`));

function rng(seed) { let s = seed | 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
  test("two channels, random hand picks and syncs: the last pick wins everywhere (seed " + seed + ")", async () => {
    const srv = server(), r = rng(seed);
    const code = await openApp({ rpc: () => [] }).then(async (x) => { const c = await x.w.eval("newCode()"); await x.close(); return c; });
    const P = [await phone(srv, code), await phone(srv, code)];
    const last = {}, log = [];
    try {
      await P[0].w.eval("syncPush(true)"); await sleep(50);
      await P[1].w.eval("syncPull(true)"); await sleep(50);
      for (let k = 0; k < 28; k++) {
        const i = r() < 0.5 ? 0 : 1, op = r();
        let what;
        if (op < 0.35) { const id = "p" + Math.floor(r() * 5), st = STS[Math.floor(r() * STS.length)]; await pick(P[i], id, st); last[id] = st; what = `P${i} PICK ${id}=${st}`; }
        else if (op < 0.6) { await P[i].w.eval("stTick()"); what = `P${i} tick`; }
        else if (op < 0.8) { await P[i].w.eval("syncPush(false)"); what = `P${i} bpush`; }
        else { await P[i].w.eval("syncPull(true)"); what = `P${i} bpull`; }
        await sleep(6);
        log.push({ k, what, s: [await snap(P[0]), await snap(P[1])] });
      }
      const full = async (q) => JSON.parse(await P[q].w.eval(`JSON.stringify(S.roster.map(m=>({id:m.id,st:m.status,ut:m.ut,upd:m.upd,ck:m.ckAt})))+""`));
      const pre = [await full(0), await full(1)], bv = [await P[0].w.eval("S.sync.ver"), await P[1].w.eval("S.sync.ver"), srv.D.ver];
      const blobR = await P[0].w.eval(`syncRestore(S.sync.code).then(x=>JSON.stringify(x.R.roster.map(m=>({id:m.id,st:m.status,ut:m.ut,upd:m.upd}))))`); const bs = await P[0].w.eval(`JSON.stringify([S.sync.baseMem&&S.sync.baseMem.p4, S.sync.ver])`); await P[0].w.eval("syncPull(true)"); const post = await full(0);
      globalThis.__dbg = JSON.stringify({ bv, blobR, bs, post });
      for (let n = 0; n < 3; n++) for (const i of [0, 1]) for (const op of ["syncPull(true)", "stTick()", "syncPush(false)"]) { await P[i].w.eval(op); await sleep(6); log.push({ k: "F" + n, what: `P${i} ${op} SRV ${await srvRows(P[0], srv)}`, s: [await snap(P[0]), await snap(P[1])] }); }
      const s = [await snap(P[0]), await snap(P[1])];
      for (const id of Object.keys(last)) {
        const bad = [0, 1].some((q) => !s[q][id].startsWith(last[id] + " "));
        if (bad) {
          const lines = log.map((l) => `${l.k}: ${l.what}  ||  P0 ${l.s[0][id]}  ||  P1 ${l.s[1][id]}`).join("\n");
          assert.fail(globalThis.__dbg.replace(/\\{\"id\":\"(?!"+id+")[^}]*\\}[^}]*\\}?,?/g,'').slice(0,1500)+`\n${id} should be ${last[id]} but P0=${s[0][id]} P1=${s[1][id]}\n` + lines);
        }
      }
    } finally { await P[0].close(); await P[1].close(); }
  });
}
