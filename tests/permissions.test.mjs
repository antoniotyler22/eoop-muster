// 4.156.0: "Who can do what" screen. Read-only; shows every access level and marks this phone's.
import test from "node:test";
import assert from "node:assert/strict";
import { openApp } from "./harness.mjs";

const leader = `S.onb=true;S.welcomed=1;S.leaderMode=true;S.source="real";`;

test("Who can do what shows every level and marks this phone's", async () => {
  const a = await openApp({ rpc: () => [] });
  try {
    a.w.eval(leader + `view="perms";render()`);
    assert.equal(a.w.eval(`tabOf("perms")`), "tools");
    assert.match(a.w.eval(`document.querySelector("#pmYou").textContent`), /OIC \(owner\)/);
    assert.equal(a.w.eval(`document.querySelectorAll("#pmMat .pmr").length`), 1 + a.w.eval(`permsMatrix().rows.length`));
    assert.equal(a.w.eval(`document.querySelectorAll("#pmMat .pmh .pmc").length`), 4);
    assert.equal(a.w.eval(`document.querySelectorAll("#pmMat .pmh .pmc.h").length`), 1);
    for (const [role, extra, re] of [["sncoic", "", /Editor/], ["view", "", /View only/], ["co", "", /Same rights as the OIC/]]) {
      a.w.eval(`delete S.lite;S.role="${role}";view="perms";render()`);
      assert.match(a.w.eval(`document.querySelector("#pmYou").textContent`), re);
    }
    a.w.eval(`S.role="oic";S.lite=1;view="perms";render()`);
    assert.match(a.w.eval(`document.querySelector("#pmYou").textContent`), /Co-leader view/);
  } finally { await a.close(); }
});

test("the matrix agrees with the app's real rules", async () => {
  const a = await openApp({ rpc: () => [] });
  try {
    a.w.eval(leader);
    const m = JSON.parse(a.w.eval(`JSON.stringify(permsMatrix())`));
    const col = (name) => { const i = m.cols.indexOf(name); return Object.fromEntries(m.rows.map(r => [r[0], r[1][i]])); };
    const edit = (r) => a.w.eval(`S.role="${r}";canEdit()`) ? 1 : 0;
    const own = (r) => a.w.eval(`delete S.lite;S.role="${r}";isOwner()`) ? 1 : 0;
    assert.equal(col("view")["Change statuses, duty and due-outs"], edit("view"));
    assert.equal(col("editor")["Change statuses, duty and due-outs"], edit("sncoic"));
    assert.equal(col("view")["Invite people and give logins"], own("view"));
    assert.equal(col("editor")["Invite people and give logins"], own("sncoic"));
    assert.equal(col("co")["Invite people and give logins"], own("co"));
    assert.equal(col("oic")["Invite people and give logins"], own("oic"));
  } finally { await a.close(); }
});

test("leaders get the tile under People & access", async () => {
  const a = await openApp({ rpc: () => [] });
  try {
    a.w.eval(leader + `view="tools";render();openToolGroup("people")`);
    assert.ok(a.w.eval(`!!document.querySelector('#sheetOpts [data-go="perms"]')`), "leader sees the tile under People & access");
  } finally { await a.close(); }
});
