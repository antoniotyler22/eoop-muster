/* Accounted For 4.48: tapping an alert takes you to what it is about.
   - The service worker now tells the open app where to go (a message), so it works even when the address already
     ends in the same word, and "Check-ins", "Company" and "Owner" alerts no longer fall back to the recall screen.
   - The address #checkins / #owner / #invite also work while the app is already open. */
(()=>{
const OK=["recall","live","feed","board","checkins","co","owner","today","me","muster","alerts","send","cal","ask"];
/* 4.160.1: an alert now carries what it is about (tg): the Inbox thread id or the Feed post id. Open that exact thing, not just its tab. */
function pick(sel,tries){let n=0;const t=()=>{const el=document.querySelector(sel);if(el){el.scrollIntoView({block:"center",behavior:"smooth"});el.classList.add("nofl");setTimeout(()=>el.classList.remove("nofl"),3500);return}if(++n<tries)setTimeout(t,500)};setTimeout(t,300)}
{const c=document.createElement("style");c.textContent="@keyframes nofl{0%,60%{box-shadow:0 0 0 3px var(--brass,#c9a227)}100%{box-shadow:0 0 0 0 transparent}}.nofl{animation:nofl 3.5s ease-out;border-radius:12px}";document.head.appendChild(c)}
function openThread(tg){try{const R=(typeof S!=="undefined"&&S.roster)||[];const m=R.find(r=>r.dm&&r.dm.id===tg);if(m&&window.dmRx&&window.dmRx.open){window.dmRx.open(m.id);window.scrollTo(0,0);return true}
  const mine=typeof myDm==="function"?myDm():null;if(mine&&mine.id===tg){view="dm";render();window.scrollTo(0,0);return true}}catch(e){}return false}
function go(o,x,tg){o=String(o||"").toLowerCase();tg=String(tg||"");
  /* 4.77.0: remember this tap so the screen can show what changed (features/change-focus.js) */
  try{if(typeof window.chgReveal==="function")window.chgReveal(o)}catch(e){}
  /* 4.72.2: Inbox, Talk and SOS alerts used to fall back to the recall screen */
  if(o==="dm"||o==="talk"){const b=document.querySelector(`[data-tab="${o==="dm"?"inbox":"talk"}"]`);if(b){b.click();window.scrollTo(0,0)}if(o==="dm"&&tg)setTimeout(()=>openThread(tg),250);return}
  if(o==="sos"){if(x&&typeof window.sosRecv==="function")window.sosRecv(x);if(typeof fdPollAll==="function")fdPollAll(true);setTimeout(()=>{if(typeof window.sosShow==="function")window.sosShow(true)},1800);return}
  if(!OK.includes(o))return;
  if(o==="owner"&&!(typeof ownerOn==="function"&&ownerOn()))o="board";
  armed=null;view=o;render();window.scrollTo(0,0);if(o==="feed"&&typeof fdPollAll==="function")fdPollAll(true);if(o==="feed"&&/^\d+$/.test(tg))pick('[data-pid="'+tg+'"]',8)}
window.openFromAlert=go;
{const raw=(location.hash||"").slice(1),h=raw.toLowerCase(),m=/^(dm|feed):([A-Za-z0-9_.:-]{1,40})$/.exec(raw);if(h==="dm"||h==="talk"||h==="sos"||h.startsWith("sos:"))setTimeout(()=>go(h.startsWith("sos")?"sos":h),1800);else if(m)setTimeout(()=>go(m[1].toLowerCase(),null,m[2]),1800)}
if("serviceWorker" in navigator)navigator.serviceWorker.addEventListener("message",ev=>{const d=ev.data;if(d&&d.type==="open")go(d.open,d.sos,d.tg)});
window.addEventListener("hashchange",()=>{const h=(location.hash||"").slice(1).toLowerCase();if((h==="checkins"||h==="owner")&&h!==view)go(h)});
})();
