/* Accounted For 4.157.0: a status whose "thru" date has passed is NOT sent back to On Hand by the app.
   Before, Leave/TAD/etc. went back to On Hand by itself the day after the end date, on whichever phone opened first, and that
   looked like someone had changed the status. Now nothing changes a status on its own except the 15-hour Off Hand rule
   (features/stale-24h.js): after the dates end, the status stays until someone updates it, shows red "Dates ended · update this
   status", and goes Off Hand if nobody touches it for 15 hours. A leader can still send someone back from Alerts (Back on deck, with Undo).
   window.statusExpire is kept (it returns 0) so older callers keep working. */
(()=>{
window.statusExpire=()=>0;
})();
