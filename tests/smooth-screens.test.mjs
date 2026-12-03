// 4.157.3: the app stops flickering on background refreshes and stops jumping back to Home when a new version arrives.
import test from "node:test";
import assert from "node:assert/strict";
import { openApp, sleep } from "./harness.mjs";

const LEAD = `S.source="mol";S.leaderMode=true;S.welcomed=1;S.onb=true;S.role="oic";S.board={id:"b1",rk:"r",wk:"w",ek:"e",after:0,last:{},sk:{}};S.sync=null;save();`;

test("a redraw that makes the same screen keeps the original nodes (no flicker)", async () => {
  const a = await openApp({ rpc: () => [] });
  try {
    a.w.eval(LEAD + `view="board";render();`); await sleep(200);
    // let one-off loads and first-draw defaults settle (the saved-state signature stops changing) so only the redraw is being tested
    for (let i = 0, last = ""; i < 40; i++) { a.w.eval(`render()`); await sleep(120); const g = a.w.eval(`$("#main")._afg||""`); if (g && g === last) break; last = g; }
    for (let i = 0; i < 2; i++) { a.w.eval(`render()`); await sleep(60); }
    // a slow machine can have a late one-off write land between draws; once the state is quiet the redraw is skipped, so allow a few tries
    let kept = false;
    for (let i = 0; i < 12 && !kept; i++) { kept = a.w.eval(`(()=>{const f=$("#main").firstElementChild;render();return $("#main").firstElementChild===f})()`); if (!kept) await sleep(250); }
    assert.equal(kept, true, "unchanged redraw must put the same nodes back");
    let tab = false;
    for (let i = 0; i < 12 && !tab; i++) { tab = a.w.eval(`(()=>{const b=$("#tabbar .in").firstElementChild;const t=$("#tabs").firstElementChild;render();return $("#tabbar .in").firstElementChild===b&&$("#tabs").firstElementChild===t})()`); if (!tab) await sleep(250); }
    assert.equal(tab, true, "tab bar and section tabs are not rebuilt when nothing changed");
    assert.deepEqual(a.errors.filter((e) => !/scrollTo/.test(e)), []);
  } finally { await a.close(); }
});

test("a redraw with a real change still updates the screen", async () => {
  const a = await openApp({ rpc: () => [] });
  try {
    a.w.eval(LEAD + `view="board";render();`); await sleep(40);
    const before = a.w.eval(`$("#main").innerHTML`);
    a.w.eval(`S.roster[0].status=S.roster[0].status==="On Hand"?"Leave":"On Hand";render()`);
    assert.notEqual(a.w.eval(`$("#main").innerHTML`), before, "changed data must repaint");
    a.w.eval(`view="pt";render()`);
    assert.notEqual(a.w.eval(`$("#main").innerHTML`), before, "a different screen must repaint");
  } finally { await a.close(); }
});

test("a reload the app starts comes back on the same screen, not Home", async () => {
  const a = await openApp({ rpc: () => [] });
  try {
    a.w.eval(LEAD + `view="cal";render();afKeepView()`); await sleep(20);
    assert.equal(a.w.location.hash, "#cal");
    a.w.eval(`history.replaceState(null,"",location.pathname+"#join=abc");view="cal";afKeepView()`);
    assert.equal(a.w.location.hash, "#join=abc", "a pending join link is left alone");
    a.w.eval(`history.replaceState(null,"",location.pathname);view="p";afKeepView()`);
    assert.equal(a.w.location.hash, "", "a screen that can't be reopened by hash leaves the hash empty");
  } finally { await a.close(); }
});

test("a redraw the person just caused (a tap) still resets the screen", async () => {
  const a = await openApp({ rpc: () => [] });
  try {
    a.w.eval(LEAD + `view="board";render();`); await sleep(200);
    a.w.eval(`document.dispatchEvent(new Event("pointerdown",{bubbles:true}))`);
    const replaced = a.w.eval(`(()=>{const f=$("#main").firstElementChild;render();return $("#main").firstElementChild!==f})()`);
    assert.equal(replaced, true, "right after a tap the screen is rebuilt as before");
  } finally { await a.close(); }
});

test("the New version prompt asks instead of reloading, and Reload keeps the screen", async () => {
  const a = await openApp({ rpc: () => [] });
  try {
    a.w.eval(LEAD + `view="cal";render();`); await sleep(40);
    a.w.eval(`updPrompt()`);
    assert.ok(a.$("#toast #updNow"), "the Reload button shows");
    assert.match(a.$("#toast").textContent, /New version ready/);
    a.$("#updNow").click();
    assert.equal(a.w.location.hash, "#cal", "Reload comes back on the same screen");
  } finally { await a.close(); }
});

test("online dots are in the same frame as the redraw", async () => {
  const a = await openApp({ rpc: () => [] });
  try {
    a.w.eval(LEAD + `view="board";render();`); await sleep(40);
    const sec = a.w.eval(`SECTIONS[0][0].toLowerCase()`);
    const id = a.w.eval(`(S.roster.find(m=>m.sec===SECTIONS[0][0])||{}).id`);
    a.w.eval(`view=${JSON.stringify(sec)};render();`); await sleep(200);
    a.w.eval(`ONLINE.set([${JSON.stringify(id)}])`); await sleep(200);
    assert.ok(a.$(".ol-dot"), "dot shows once someone is online");
    a.w.eval(`render()`);
    assert.ok(a.$(".ol-dot"), "dot is there immediately after a redraw, no frame without it");
    assert.equal(a.$$(".ol-dot").length, 1, "and not doubled");
    assert.deepEqual(a.errors.filter((e) => !/scrollTo/.test(e)), []);
  } finally { await a.close(); }
});
