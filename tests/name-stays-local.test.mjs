// 4.157.2: a person's name ("My name", "Posting as") never travels with the board to another phone, so the
// check-in card and the one-tap "Yes, I'm …" can't pick up someone else's name.
import test from "node:test";
import assert from "node:assert/strict";
import { openApp } from "./harness.mjs";

test("myName and postAs are never synced between linked phones", async () => {
  const a = await openApp();
  try {
    assert.ok(a.w.eval(`SYNC_SKIP.includes("myName")&&SYNC_SKIP.includes("postAs")`));
    a.w.eval(`S.myName="SGT OTHER";S.postAs="SGT OTHER"`);
    const o = a.w.eval(`syncObj()`);
    assert.equal("myName" in o, false);
    assert.equal("postAs" in o, false);
  } finally { a.close && a.close(); }
});
