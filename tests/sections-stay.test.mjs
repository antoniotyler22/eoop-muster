// Nobody is moved to HQ (the first tab) on their own: sync, tab lists and level switches keep people in their section.
import test from "node:test";
import assert from "node:assert/strict";
import { openApp } from "./harness.mjs";

const dist = (a) => a.w.eval(`JSON.stringify(S.roster.reduce((o,m)=>(o[m.sec]=(o[m.sec]||0)+1,o),{}))`);

test("first sync from a board with other tabs keeps everyone in their section", async () => {
  const a = await openApp({ rpc: () => [] });
  try {
    a.w.eval(`S.source="mol";S.mode="military";S.secs=null;S.level="plt";S.sync={on:true,code:"x",ver:0,baseSig:{},baseMem:{}};
      S.roster=[{id:"l1",rank:"SGT",name:"A, A",sec:"HQ",status:"On Hand"}];
      const R={roster:[{id:"r1",rank:"SGT",name:"B, B",sec:"1PLT",status:"On Hand"},{id:"r2",rank:"CPL",name:"C, C",sec:"2PLT",status:"On Hand"},{id:"r3",rank:"CPL",name:"D, D",sec:"3PLT",status:"On Hand"},{id:"r4",rank:"CPL",name:"E, E",sec:"3PLT",status:"On Hand"}],
        secs:[["1PLT","1st"],["2PLT","2nd"],["3PLT","3rd"]],level:"plt"};
      mergeRemote(R);const {secs}=S;SECTIONS.splice(0,SECTIONS.length,...((Array.isArray(secs)&&secs.length)?secs:DEF_SECS).map(x=>x.slice()));secFix();`);
    const d = JSON.parse(await dist(a));
    assert.equal(d["3PLT"], 2); assert.equal(d["1PLT"], 1); assert.equal(d["2PLT"], 1);
    assert.ok(!d.HQ || d.HQ === 1, "only the person who was already in HQ is in HQ");
  } finally { await a.close(); }
});

test("a section code missing from the tab list becomes a tab instead of sending people to HQ", async () => {
  const a = await openApp({ rpc: () => [] });
  try {
    a.w.eval(`S.source="mol";S.secs=null;SECTIONS.splice(0,SECTIONS.length,...DEF_SECS.map(x=>x.slice()));
      S.roster=[{id:"a",rank:"SGT",name:"A, A",sec:"HE",status:"On Hand"},{id:"b",rank:"SGT",name:"B, B",sec:"MAINT",status:"On Hand"},{id:"c",rank:"SGT",name:"C, C",sec:"ATT",status:"On Hand"}];secFix();`);
    assert.deepEqual(JSON.parse(await dist(a)), { HE: 1, MAINT: 1, ATT: 1 });
    assert.ok(a.w.eval(`SECTIONS.some(s=>s[0]==="MAINT")`) && a.w.eval(`S.secs.some(s=>s[0]==="MAINT")`));
  } finally { await a.close(); }
});

test("switching Company to Platoon keeps a person's section when they have no sub", async () => {
  const a = await openApp({ rpc: () => [] });
  try {
    a.w.eval(`S.source="mol";S.level="co";S.secsPlt=DEF_SECS.map(x=>x.slice());S.secsCo=null;SECTIONS.splice(0,SECTIONS.length,...CO_SECS.map(x=>x.slice()));
      S.roster=[{id:"a",rank:"SGT",name:"A, A",sec:"CE",status:"On Hand"},{id:"b",rank:"SGT",name:"B, B",sec:"HQ",sub:"UT",status:"On Hand"}];setLevel("plt");`);
    const m = JSON.parse(a.w.eval(`JSON.stringify(S.roster.map(m=>[m.name,m.sec]))`));
    assert.deepEqual(m, [["A, A", "CE"], ["B, B", "UT"]]);
  } finally { await a.close(); }
});
