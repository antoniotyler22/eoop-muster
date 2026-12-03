// The section "Text update" text must not change between draws when nothing in it changed (else the screen redraws and flickers),
// and must change (new time stamp) as soon as the content does.
import test from "node:test";
import assert from "node:assert/strict";
import { openApp, sleep } from "./harness.mjs";

test("section update text is identical between draws until the section changes", async () => {
  const a = await openApp({ rpc: () => [] });
  try {
    const r = a.w.eval(`(()=>{const sec=S.roster[0].sec;const one=sectionUpdateText(sec);
      return [sec,one]})()`);
    const sec = r[0];
    await sleep(1100);
    const again = a.w.eval(`sectionUpdateText(${JSON.stringify(sec)})`);
    assert.equal(again, r[1], "same content, same text, even a second later");
    await sleep(5);
    const changed = a.w.eval(`(()=>{const m=S.roster.find(x=>x.sec===${JSON.stringify(sec)});m.status=m.status==="Leave"?"On Hand":"Leave";return sectionUpdateText(${JSON.stringify(sec)})})()`);
    assert.notEqual(changed, r[1], "a status change makes a new update");
    const stamp = (t) => t.split("\n").pop().split("|")[3];
    assert.notEqual(stamp(changed), stamp(r[1]), "new content gets a new time stamp");
    await sleep(5);
    // going back to the first content still gets a newer stamp than the one in between (receivers ignore older stamps)
    const back = a.w.eval(`(()=>{const m=S.roster.find(x=>x.sec===${JSON.stringify(sec)});m.status=m.status==="Leave"?"On Hand":"Leave";return sectionUpdateText(${JSON.stringify(sec)})})()`);
    assert.ok(parseInt(stamp(back), 36) >= parseInt(stamp(changed), 36), "stamps never go backwards");
    assert.notEqual(stamp(back), stamp(changed));
  } finally { await a.close(); }
});
