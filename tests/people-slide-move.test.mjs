// 4.160.0: People screen: select people, pick a section on the dock, slide to move. Nothing moves until the slide ends; Undo puts them back.
import test from "node:test";
import assert from "node:assert/strict";
import { openApp, sleep } from "./harness.mjs";
const J = (a, js) => JSON.parse(JSON.stringify(a.w.eval(js)));

test("slide to move: locked until a section is picked, moves on slide, Undo restores, already-there people are skipped", async () => {
  const a = await openApp({ rpc: () => [] });
  try {
    a.w.eval(`S.leaderMode=true;S.source="file";S.mode="military";S.onb=true;S.welcomed=1;save();view="people";render();`); await sleep(40);
    a.$("#pplSel").click(); await sleep(20);
    const cks = a.$$("[data-psel]").slice(0, 3);
    for (const c of cks) { c.checked = true; c.dispatchEvent(new a.w.Event("change", { bubbles: true })); }
    const ids = cks.map((c) => c.dataset.psel);
    const before = J(a, `${JSON.stringify(ids)}.map(id=>S.roster.find(m=>m.id===id).sec)`);
    assert.match(a.$("#pmBar").textContent, /3 selected/);
    assert.ok(a.$("#pmBar .slck.off"), "locked with no section");
    const knob = () => a.$("#pmBar .slck-knob");
    knob().dispatchEvent(new a.w.KeyboardEvent("keydown", { key: "Enter", bubbles: true })); await sleep(400);
    assert.deepEqual(J(a, `${JSON.stringify(ids)}.map(id=>S.roster.find(m=>m.id===id).sec)`), before, "locked slider moves nothing");
    // pick a section other than the first person's
    const to = a.w.eval(`[...document.querySelectorAll("[data-pmdest]")].map(b=>b.dataset.pmdest).find(k=>k!==${JSON.stringify(before[0])}&&k!=="ATT")`);
    a.$(`[data-pmdest="${to}"]`).click(); await sleep(20);
    assert.ok(!a.$("#pmBar .slck.off"), "unlocked with a section");
    assert.match(a.$("#pmBar .pm-prev").textContent, new RegExp(to + ": \\d+ → \\d+"));
    assert.deepEqual(J(a, `${JSON.stringify(ids)}.map(id=>S.roster.find(m=>m.id===id).sec)`), before, "picking a section moves nothing");
    knob().dispatchEvent(new a.w.KeyboardEvent("keydown", { key: "Enter", bubbles: true })); await sleep(500);
    const n = before.filter((k) => k !== to).length;
    assert.deepEqual(J(a, `${JSON.stringify(ids)}.map(id=>S.roster.find(m=>m.id===id).sec)`), [to, to, to], "slide moved all three");
    assert.match(a.$("#pmBar").textContent, new RegExp("Moved " + n + " to"), "only people not already there are counted");
    a.$("#pmUndo").click(); await sleep(50);
    assert.deepEqual(J(a, `${JSON.stringify(ids)}.map(id=>S.roster.find(m=>m.id===id).sec)`), before, "Undo put them back");
    assert.equal(a.$("#pmUndo"), null, "undo bar gone");
    // someone already in the section is skipped
    a.$("#pplSel").click(); await sleep(20);
    const c0 = a.$$("[data-psel]")[0]; c0.checked = true; c0.dispatchEvent(new a.w.Event("change", { bubbles: true }));
    a.$(`[data-pmdest="${before[0]}"]`).click(); await sleep(20);
    assert.match(a.$("#pmBar .pm-prev").textContent, /Already in/);
    assert.ok(a.$("#pmBar .slck.off"), "nothing to move: locked");
    assert.deepEqual(a.errors, []);
  } finally { await a.close(); }
});
