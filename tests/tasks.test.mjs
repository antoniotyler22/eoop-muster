// 4.158.0: Tasks and assignments. Assign one person or a whole section, tick done, LATE after due, Pro wall on Free, My page card.
import test from "node:test";
import assert from "node:assert/strict";
import { openApp, sleep } from "./harness.mjs";

const setup = `S.source="mol";S.welcomed=1;S.onb=true;S.role="oic";S.mode="military";S.exp24=false;S.tl={};S.cks=[];S.tk=[];
  S.roster=[{id:"lee",rank:"SGT",name:"LEE, JAMIE",sec:"UT",status:"On Hand"},{id:"r1",rank:"CPL",name:"RIVERA, ANA",sec:"UT",status:"On Hand"},{id:"h1",rank:"PVT",name:"HALL, BO",sec:"UT",status:"On Hand"}];S.who={id:"r1",n:"CPL Rivera",t:1};save()`;
const set = (a, id, v) => a.w.eval(`{const e=document.getElementById(${JSON.stringify(id)});e.value=${JSON.stringify(v)};e.dispatchEvent(new Event("change",{bubbles:true}))}`);

test("assign one person, tick done, progress moves, delete needs a second tap", async () => {
  const a = await openApp({ rpc: () => [] });
  try {
    a.w.eval(`${setup};view="tk";render()`); await sleep(60);
    assert.ok(a.$("#tkRing"), "progress card shows");
    a.w.eval(`document.querySelector("#tkAdd").click()`); await sleep(30);
    set(a, "tkT", "Count radios"); set(a, "tkW", "lee");
    a.w.eval(`document.querySelector("#tkGo").click()`); await sleep(60);
    let tk = JSON.parse(a.w.eval(`JSON.stringify(S.tk)`));
    assert.equal(tk.length, 1); assert.equal(tk[0].mid, "lee"); assert.equal(tk[0].t, "Count radios"); assert.equal(tk[0].dn, 0);
    assert.match(a.$("#main").textContent, /Count radios/);
    assert.match(a.$("#tkRing").textContent, /0 of 1/);
    a.w.eval(`document.querySelector("[data-tktick]").click()`); await sleep(40);
    assert.ok(a.w.eval(`S.tk[0].dn`) > 0, "marked done");
    assert.equal(a.w.eval(`S.tk[0].db`), "CPL RIVERA");
    assert.match(a.$("#tkRing").textContent, /1 of 1/);
    a.w.eval(`document.querySelector('[data-tkflt="done"]').click()`); await sleep(30);
    assert.match(a.$("#tkList").textContent, /Count radios/);
    a.w.eval(`document.querySelector("[data-tkdel]").click()`); await sleep(30);
    assert.equal(a.w.eval(`S.tk.length`), 1, "first tap only arms the delete");
    a.w.eval(`document.querySelector("[data-tkdel]").click()`); await sleep(30);
    assert.equal(a.w.eval(`S.tk.length`), 0, "second tap deletes");
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});

test("a whole section gets one task each; a past due date is rejected; an overdue time shows LATE", async () => {
  const a = await openApp({ rpc: () => [] });
  try {
    a.w.eval(`${setup};view="tk";render()`); await sleep(60);
    a.w.eval(`document.querySelector("#tkAdd").click()`); await sleep(30);
    set(a, "tkT", "Sign fire drill sheet"); set(a, "tkW", "sec:UT");
    a.w.eval(`document.querySelector("#tkGo").click()`); await sleep(60);
    assert.equal(a.w.eval(`S.tk.length`), 3, "one per person in the section");
    a.w.eval(`S.tk[0].due=dkey();S.tk[0].tm="0000";render()`); await sleep(30);
    assert.equal(a.w.eval(`tkLate().length`), 1, "late once the time has passed");
    assert.match(a.$("#main").textContent, /1 late/);
    a.w.eval(`document.querySelector("#tkAdd").click()`); await sleep(30);
    set(a, "tkT", "Old"); set(a, "tkD", "2020-01-01");
    a.w.eval(`document.querySelector("#tkGo").click()`); await sleep(40);
    assert.equal(a.w.eval(`S.tk.length`), 3, "past due date not accepted");
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});

test("Free teams see the Pro wall, not the form; Home has a Tasks card; each person's open tasks go to their My page", async () => {
  const a = await openApp({ rpc: () => [] });
  try {
    a.w.eval(`${setup};window.MBN={on:true,platform:"ios",pro:{active:false}};view="tk";render()`); await sleep(60);
    assert.ok(a.$(".pro-wall"), "Pro wall");
    assert.ok(!a.$("#tkAdd"), "no assign button on Free");
    a.w.eval(`window.MBN=undefined;S.tk=[{id:"k1",t:"Return van keys",mid:"lee",n:"SGT LEE",sec:"UT",due:dkey(),tm:"",note:"",by:"x",ct:1,dn:0},{id:"k2",t:"Other person",mid:"h1",n:"PVT HALL",sec:"UT",due:"",tm:"",note:"",by:"x",ct:1,dn:0}];view="board";render()`); await sleep(120);
    assert.ok(a.$("#tkCard"), "Home card");
    const pack = JSON.parse(a.w.eval(`JSON.stringify(tkPack(S.roster.find(m=>m.id==="lee")))`));
    assert.deepEqual(pack.map(x => x.t), ["Return van keys"], "only their own task");
    const html = a.w.eval(`tkMeHTML({tk:${JSON.stringify(pack)}})`);
    assert.match(html, /My tasks/); assert.match(html, /Return van keys/);
    assert.equal(a.w.eval(`tkMeHTML({tk:[]})`), "");
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});
