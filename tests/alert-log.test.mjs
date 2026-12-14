// 4.161.0: alert history in Settings.
import test from "node:test";
import assert from "node:assert/strict";
import { openApp, waitFor } from "./harness.mjs";
import { readFileSync } from "node:fs";

test("alerts are kept, shown unread, open the exact item on tap, and can be cleared", async () => {
  const a = await openApp({ rpc: () => null });
  try {
    a.w.eval(`S.welcomed=1;S.onb=true;save();window.__opened=null;window.openFromAlert=(o,x,t)=>{window.__opened=[o,t]};
      alertLogAdd({ti:"📍 SGT SMITH checked in",bd:"Now: TAD",o:"checkins"});
      alertLogAdd({ti:"New word from CAPT RIOS",bd:"Open Feed",o:"feed",tg:"42"});
      alertLogAdd({ti:"New word from CAPT RIOS",bd:"Open Feed",o:"feed",tg:"42"});
      view="data";render()`);
    await waitFor(() => a.$("#alogPanel"));
    assert.equal(a.w.eval("S.alog.length"), 2, "a repeat within two minutes is not logged twice");
    assert.match(a.$("#alogPanel").textContent, /2 new/);
    a.w.eval(`document.querySelector('[data-alog="0"]').click()`);
    assert.deepEqual(JSON.parse(a.w.eval("JSON.stringify(window.__opened)")), ["feed", "42"], "newest first, carries the post id");
    assert.match(a.$("#alogPanel").textContent, /1 new/);
    a.w.eval(`document.querySelector("#alogClear").click()`);
    assert.equal(a.w.eval("S.alog.length"), 0);
  } finally { a.close(); }
});
test("history stays on this phone and the server groups alerts by kind", () => {
  const f = readFileSync(new URL("../features/alert-log.js", import.meta.url), "utf8");
  assert.match(f, /SYNC_SKIP\.push\("alog"\)/);
  const srv = readFileSync(new URL("../supabase/functions/notify/index.ts", import.meta.url), "utf8");
  assert.match(srv, /aps\["thread-id"\] = tid/);
});
