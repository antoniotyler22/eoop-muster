// 4.159.3: an older check-in never undoes a newer status, the "to confirm" count drops stale ones, and a sync never moves anyone to HQ.
import test from "node:test";
import assert from "node:assert/strict";
import { openApp } from "./harness.mjs";

test("an older check-in can't put a person back On Hand after TAD was set", async () => {
  const a = await openApp({ rpc: () => [] });
  try {
    const r = a.w.eval(`(()=>{S.source="mol";S.role="oic";const m=S.roster.find(x=>x.sec!=="ATT");
      const x={cid:"old1",mid:m.id,who:"X",sec:m.sec,st:"On Hand",t:Date.now()-3600e3,state:"new"};S.cks=[x];
      m.status="TAD";m.ut=Date.now();const ok=ckApply(x,"On Hand","auto");return [ok,m.status,x.state]})()`);
    assert.deepEqual(Array.from(r), [false, "TAD", "no"]);
  } finally { await a.close(); }
});

test("stale and superseded check-ins leave the to-confirm count", async () => {
  const a = await openApp({ rpc: () => [] });
  try {
    const n = a.w.eval(`(()=>{S.source="mol";const [m,m2]=S.roster.filter(x=>x.sec!=="ATT");const t=Date.now();
      delete m.ut;delete m.ckAt;delete m.upd;delete m.by;delete m2.ut;delete m2.ckAt;delete m2.upd;delete m2.by;
      S.cks=[{cid:"a",mid:m.id,t:t-20*36e5,state:"new",st:"On Hand"},{cid:"b",mid:m2.id,t:t-5000,state:"new",st:"On Hand"},{cid:"c",mid:m2.id,t:t,state:"new",st:"Leave"}];
      return ckOpen().length})()`);
    assert.equal(n, 1);
  } finally { await a.close(); }
});

test("a sync from a phone that put everyone on the first tab can't move people", async () => {
  const a = await openApp({ rpc: () => [] });
  try {
    const r = a.w.eval(`(()=>{S.source="mol";const keep=S.roster.find(x=>x.sec==="CE");const id=keep.id;
      S.sync={on:true,code:"X",baseSig:{},baseMem:{}};
      const R=JSON.parse(JSON.stringify(S));R.roster=R.roster.map(m=>Object.assign({},m,{sec:"HQ"}));
      S.sync.baseMem={};mergeRemote(R);return S.roster.find(x=>x.id===id).sec})()`);
    assert.equal(r, "CE");
  } finally { await a.close(); }
});
