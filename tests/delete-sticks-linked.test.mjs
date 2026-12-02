// A section leader deletes someone from a roster that comes from the OIC's board: the next pull must not bring them back.
import test from "node:test";
import assert from "node:assert/strict";
import { openApp, sleep } from "./harness.mjs";

async function setup(payloadRef) {
  const a = await openApp({ rpc: (fn) => fn === "get_roster" ? (payloadRef.p ? [payloadRef.p] : []) : [] });
  await a.w.eval(`(async()=>{const ek=b64url(crypto.getRandomValues(new Uint8Array(32)));window.__ek=ek;S.leaderMode=true;S.mode="military";S.source="link";S.onb=true;S.welcomed=1;
    S.link={board:"b1",wk:"w".repeat(30),sec:"UT",mysec:"UT",unit:"1ST PLT",rk2:ek,pulled:true,pt:1};
    S.roster=[{id:"l1",uid:"o1",rank:"GYSGT",name:"MEREP, CHRISTOPHER",sec:"UT",status:"Off Hand"},{id:"l2",uid:"o2",rank:"LCPL",name:"MUNIZ, LUIS",sec:"UT",status:"On Hand"}];save()})()`);
  return a;
}
const ms = `[{id:"o1",rank:"GYSGT",name:"MEREP, CHRISTOPHER",sec:"UT",status:"Off Hand"},{id:"o2",rank:"LCPL",name:"MUNIZ, LUIS",sec:"UT",status:"On Hand"}]`;

test("section leader: a deleted person stays deleted after the next roster pull", async () => {
  const ref = { p: null };
  const a = await setup(ref);
  try {
    a.w.eval(`view="${"ut"}";render()`);
    const id = "l1";
    const btn = () => a.$(`#main .kdDel[data-pddel="${id}"]`);
    assert.ok(btn(), "Delete button present");
    btn().click(); await sleep(5); btn().click(); await sleep(5);
    assert.equal(a.w.eval(`S.roster.some(m=>m.id==="l1")`), false, "gone right after delete");
    const ct = await a.w.eval(`fdEnc(window.__ek,{ms:${ms},unit:"1ST PLT"})`);
    ref.p = { ct, updated_at: new Date(Date.now() + 60000).toISOString() };
    await a.w.eval("rosterPull(true)"); await sleep(80);
    assert.equal(a.w.eval(`S.roster.some(m=>m.name==="MEREP, CHRISTOPHER")`), false, "still gone after the pull");
    assert.equal(a.w.eval(`S.roster.some(m=>m.name==="MUNIZ, LUIS")`), true, "others untouched");
  } finally { await a.close(); }
});

test("section leader: a person they added themselves and then deleted is not re-added from the pending list", async () => {
  const ref = { p: null };
  const a = await setup(ref);
  try {
    await a.w.eval(`S.roster.push({id:"s1",rank:"CPL",name:"SELF, ADDED",sec:"UT",status:"On Hand",self:1});S.link.adds=[{rank:"CPL",name:"SELF, ADDED",sec:"UT"}];save();view="ut";render()`);
    const btn = () => a.$(`#main .kdDel[data-pddel="s1"]`);
    btn().click(); await sleep(5); btn().click(); await sleep(5);
    const ct = await a.w.eval(`fdEnc(window.__ek,{ms:${ms},unit:"1ST PLT"})`);
    ref.p = { ct, updated_at: new Date(Date.now() + 60000).toISOString() };
    await a.w.eval("rosterPull(true)"); await sleep(80);
    assert.equal(a.w.eval(`S.roster.some(m=>m.name==="SELF, ADDED")`), false);
  } finally { await a.close(); }
});
