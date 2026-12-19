// 4.164.0: Rally map (counts only) and Invite after 100%.
import test from "node:test";
import assert from "node:assert/strict";
import { openApp } from "./harness.mjs";

test("rally note parser reads AT RP, metres and km, and nothing else", async () => {
  const a = await openApp();
  try {
    const f = a.w.afRallyMetres;
    assert.equal(f("AT RP"), 0);
    assert.equal(f("350 M FROM RP"), 350);
    assert.equal(f("1.2 KM FROM RP"), 1200);
    assert.equal(f("ETA 1400"), null);
    assert.equal(f(""), null);
  } finally { await a.close(); }
});

test("rally map shows counts and bands only, no names", async () => {
  const a = await openApp();
  try {
    a.w.eval(`S.rc.open=true;S.rc.start=Date.now();S.rc.res={};S.rc.ci={};S.rc.rp={lat:21.4389,lon:-157.7464,r:250};
      const p=recallPool();p.forEach(m=>{m.phone=m.phone||"8085550100"});
      if(p[0])S.rc.ci[p[0].id]={c:1,eta:"AT RP",t:Date.now()};
      if(p[1])S.rc.ci[p[1].id]={c:1,eta:"400 M FROM RP",t:Date.now()};
      if(p[2])S.rc.ci[p[2].id]={c:2,eta:"2.0 KM FROM RP",t:Date.now()};
      if(p[3])S.rc.ci[p[3].id]={c:1,eta:"",t:Date.now()};
      save();view="recall";render()`);
    const B = a.w.afRallyBands();
    assert.equal(B.at, 1); assert.equal(B.near, 1); assert.equal(B.far, 1); assert.equal(B.noDist, 1);
    assert.equal(B.at + B.near + B.far + B.noDist + B.unseen, B.total);
    const el = a.$("#afRally");
    assert.ok(el, "rally map card");
    const names = a.w.eval("recallPool().map(m=>m.name)");
    for (const n of names.slice(0, 10)) assert.ok(!el.textContent.includes(n), "no names in the card");
    assert.ok(!/21\.43|157\.74/.test(el.textContent), "no rally coordinates shown in the card");
  } finally { await a.close(); }
});

test("rally map stays away when no rally point is set or the recall is closed", async () => {
  const a = await openApp();
  try {
    a.w.eval(`S.rc.open=true;S.rc.start=Date.now();S.rc.rp=null;save();view="recall";render()`);
    assert.equal(a.$("#afRally"), null);
    a.w.eval(`S.rc.rp={lat:21.4389,lon:-157.7464,r:250};S.rc.open=false;save();render()`);
    assert.equal(a.$("#afRally"), null);
  } finally { await a.close(); }
});

function win(a, extra = "") {
  a.w.eval(`const w=document.createElement("div");w.id="wWin";w.innerHTML='<b>All 5 accounted for</b><div class="row2"><button class="btn" data-wshare="now">Share it</button></div>${extra}';document.body.appendChild(w)`);
}
const tick = () => new Promise((r) => setTimeout(r, 30));

test("invite prompt shows once after a real 100%, then waits 30 days", async () => {
  const a = await openApp();
  try {
    a.w.eval(`S.source="file";S.rc.em=false;S.grow={};save()`);
    win(a); await tick();
    assert.ok(a.$("#afInv"), "invite prompt");
    assert.ok(!/reward|free month|extra month/i.test(a.$("#afInv").textContent), "no reward promised");
    a.w.eval(`document.getElementById("wWin").remove()`);
    win(a); await tick();
    assert.equal(a.$("#afInv"), null, "not again inside 30 days");
    a.w.eval(`document.getElementById("wWin").remove();S.grow.invAt=Date.now()-31*864e5`);
    win(a); await tick();
    assert.ok(a.$("#afInv"), "back after 30 days");
  } finally { await a.close(); }
});

test("invite prompt never shows on an emergency, a demo, or beside the Pro offer", async () => {
  const a = await openApp();
  try {
    a.w.eval(`S.source="file";S.grow={};S.rc.em=true;save()`);
    win(a); await tick();
    assert.equal(a.$("#afInv"), null, "emergency");
    a.w.eval(`document.getElementById("wWin").remove();S.rc.em=false`);
    a.w.eval(`const w=document.createElement("div");w.id="wWin";w.innerHTML='<div class="row2"><button class="btn" data-wshare="demo">Share it</button></div>';document.body.appendChild(w)`);
    await tick();
    assert.equal(a.$("#afInv"), null, "demo drill");
    a.w.eval(`document.getElementById("wWin").remove()`);
    win(a, '<div id="afUp"></div>'); await tick();
    assert.equal(a.$("#afInv"), null, "Pro offer has the moment");
    assert.ok(!a.w.eval("S.grow.invAt"), "waiting does not use up the 30 days");
  } finally { await a.close(); }
});
