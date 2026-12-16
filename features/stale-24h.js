/* Accounted For 4.80 (4.137.0: 15 hours): a status that is 15 hours old stops counting, so a leader knows what they see is fresh.
   Everyone's status is only good for 15 hours after their last check-in or update (their own check-in, a leader's
   Confirm, a section leader's live update, or any status change). After that they default to Off Hand: out of the On Hand / present
   numbers and show "Off Hand" on the board, so you can see who hasn't checked in. Their last known status is
   kept (nothing is erased or synced); the next check-in or update starts a fresh 15 hours.
   Not affected: people away with a From and To date covering today (Leave, TAD, Operation, SIQ, Appointment, etc. are not expected to
   check in), Attached people (ATT), sample data, and member phones. Check-ins screen: switch it off or on there. */
(()=>{
const DAY=15*3600000;/* 4.137.0: 15 hours (was 24) */
/* 4.163.0: someone On Hand shows Off Hand after 9 hours with no check-in and nobody setting their status by hand. Every other status keeps 15 hours.
   As before, the status itself is not changed and nothing is synced: they show and count as Off Hand until the next check-in or update. */
const ON=9*3600000;
const limit=m=>m&&m.status==="On Hand"?ON:DAY;const hrs=m=>Math.round(limit(m)/3600000);
const on=()=>S.exp24!==false;
const real=()=>S.source!=="sample"&&Array.isArray(S.roster)&&S.roster.length>0&&!(typeof memberMode==="function"&&memberMode());
function away(m){if(!AWAY.includes(m.status))return false;const s=isoOf(m.start)||"",e=isoOf(m.end)||"",d=dkey();
  /* 4.137.0: only someone with a From and To date (an operation, leave, TAD) skips the 15-hour rule; with no dates they expire like anyone who hasn't updated */
  if(!s||!e)return false;
  return s<=d&&e>=d}
/* 4.144.3: the status history (S.tl) is bookkeeping the app adds by itself, so it can't count as the person updating.
   Before, any new history line (a duty that changed, a row the app re-added) restarted someone's 15 hours, so they never went Off Hand
   and "Set everyone Off Hand" didn't stick. Now only a real update counts: their check-in, a status someone set, a leader's confirm, or an actual
   change of status in the history. The first history line is only the starting point for someone who has never been updated. */
function touched(m){let t=+m.ckAt||0;if(+m.ut>t)t=+m.ut;if(m.upd&&+m.upd.t>t)t=+m.upd.t;const L=((S.tl||{})[m.id]||[]).filter(Boolean);
  if(L.length){let x=+L[0][0]||0;for(let i=L.length-1;i>0;i--){if(L[i][1]!==L[i-1][1]){x=Math.max(x,+L[i][0]||0);break}}if(x>t)t=x}return t}
/* 4.143.0: a leader can set everyone who is On Hand to Off Hand (S.offAt = the moment they did it, synced with the team).
   Anyone On Hand whose last check-in or update is at or before that moment shows Off Hand; their next check-in or update brings them back.
   It is a way to test that everyone is checking in and the check-in button works. Nothing is erased. */
const reset=()=>+S.offAt||0;
function pending(){const p=new Set();const R=reset();for(const x of S.cks||[])if(x&&x.mid&&Date.now()-(+x.t||0)<DAY&&(+x.t||0)>R)p.add(x.mid);return p}
function isStale(m,pend){if(!on()||!real()||!m||m.sec==="ATT"||away(m))return false;const p=pend||pending();if(p.has(m.id)||(m.uid&&p.has(m.uid)))return false;/* 4.157.6: an away status (Leave, TAD, Operation...) whose thru date has passed shows Off Hand right away, red, until someone updates it.
     The status itself is NOT changed (never back to On Hand by itself), so nothing syncs a flip to anyone's phone. */
  if(datesEnded(m))return true;
  const t=touched(m);const R=reset();if(R&&m.status==="On Hand"&&t<=R)return true;return !!t&&Date.now()-t>=limit(m)}
const canReset=()=>real()&&!(typeof role==="function"&&role()==="view");
let offArm=false;
const onHandN=()=>(S.roster||[]).filter(m=>m&&m.status==="On Hand"&&m.sec!=="ATT").length;
function offBtns(){if(!canReset())return "";const R=reset();
  return `<div id="offRow" style="margin:8px 4px 0;display:flex;gap:8px;flex-wrap:wrap;align-items:center"><button class="chip" id="offReset" style="cursor:pointer;min-height:40px">${offArm?"Tap again: set "+onHandN()+" On Hand to Off Hand":"Set everyone Off Hand"}</button>${R?`<button class="chip" id="offUndo" style="cursor:pointer;min-height:40px">Undo reset</button>`:""}</div><div class="note" style="margin:4px 4px 0">${R?"Reset at "+new Date(R).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"})+". Each person goes back to On Hand when they check in.":"Test that everyone is checking in: everyone On Hand shows Off Hand until they check in again."}</div>`}
window.ckStale=m=>isStale(m);
/* 4.157.0: a stale status shows in red with why and since when. Two kinds: Off Hand (no check-in or update in 15 hrs, or the Set everyone Off Hand reset)
   and "Dates ended" (an away status whose thru date passed but wasn't sent back On Hand: an undone auto-return). Both need a new status. */
const hh=t=>{const d=new Date(t);return String(d.getHours()).padStart(2,"0")+String(d.getMinutes()).padStart(2,"0")};
function datesEnded(m){if(!real()||!m||m.sec==="ATT"||!AWAY.includes(m.status))return false;const e=isoOf(m.end)||"";return /^\d{4}-\d{2}-\d{2}$/.test(e)&&e<dkey()}
window.ckStaleInfo=m=>{try{if(isStale(m)&&datesEnded(m)){const d=parseD(m.end);return "Off Hand · "+(SHORT[m.status]||m.status)+" dates ended"+(d?" "+short(d):"")+" · update this status"}
  if(isStale(m)){const t=touched(m),R=reset();
    if(R&&m.status==="On Hand"&&t<=R)return "Off Hand since "+hh(R)+" · set by Set everyone Off Hand · needs a check-in";
    return "Off Hand since "+hh(t+limit(m))+" · no check-in or update in "+hrs(m)+" hrs · update status"}
  if(datesEnded(m)){const d=parseD(m.end);return "Dates ended"+(d?" "+short(d):"")+" · update this status"}}catch(e){}return ""};
/* 4.120.2: the last-update time travels with the roster (ut) so every phone with a link agrees on who is Off Hand */
window.ckTouched=touched;
window.ckStaleList=()=>{if(!on()||!real())return[];const p=pending();return S.roster.filter(m=>isStale(m,p))};
{const _c=counts;counts=function(){const r=_c.apply(this,arguments);
  try{if(!on()||!real())return r;const {c,T}=r;const p=pending();T.stale=0;T["Off Hand"]=0;for(const k of Object.keys(c))if(c[k]){c[k].stale=0;c[k]["Off Hand"]=0}
    for(const m of S.roster){if(!isStale(m,p))continue;const o=c[m.sec];if(!o)continue;
      if(o[m.status]>0)o[m.status]--;if(T[m.status]>0)T[m.status]--;if(typeof apptOff==="function"&&apptOff(m)){if(o.off>0)o.off--;if(T.off>0)T.off--}o.stale++;T.stale++;o["Off Hand"]++;T["Off Hand"]++}}catch(e){}
  return r}}
/* 4.120.1: tapping the status someone already has (On Hand on a person showing Off Hand because 15 hrs passed) counts as an update.
   4.120.2: stamped as an update (m.upd), not a check-in (m.ckAt), so a leader's tap doesn't mark them as checked in. */
window.addEventListener("click",e=>{const so=e.target.closest&&e.target.closest("[data-sopt]");if(!so||!sheetCtx||sheetCtx.kind!=="s"||S.role==="view")return;
  const m=S.roster.find(x=>x.id===sheetCtx.id);if(!m||so.dataset.sopt!==m.status)return;m.upd={t:Date.now(),sec:m.sec};try{save()}catch(x){}},true);
/* a note that names another status ("TAD(30 days)" on someone now Appt) is leftover from before the change: drop it */
function oldNotes(){if(!real()||!Array.isArray(S.roster))return;let n=0;
  for(const m of S.roster){const d=String(m.detail||"").trim();if(!d||m.sec==="ATT")continue;
    const k=/^(tad|fap|leave|siq|field duty)\b/i.exec(d);if(!k)continue;
    const w=/^leave/i.test(d)?"Leave":/^(tad|fap)/i.test(d)?"TAD":/^field/i.test(d)?"Operation":"SIQ";
    if(m.status!==w){delete m.detail;n++}}
  if(n){try{save()}catch(e){}}}
function tagRows(){if(!real())return;const p=pending();
  for(const m of S.roster){if(!isStale(m,p)){if(datesEnded(m)){const w=document.querySelector('.m [data-pcard="'+(window.CSS&&CSS.escape?CSS.escape(m.id):m.id)+'"]'),r=w&&w.closest(".m");if(r)r.classList.add("st24")}continue}if(!on())continue;const who=document.querySelector('.m [data-pcard="'+(window.CSS&&CSS.escape?CSS.escape(m.id):m.id)+'"]');if(!who)continue;
    const row=who.closest(".m");if(row){row.style.setProperty("--sc","var(--warn)");row.classList.add("st24")}
    const pill=row&&row.querySelector('.pill[data-pick="s"]');if(pill){pill.style.setProperty("--pc","var(--warn)");const lb=pill.querySelector("span:last-child");if(lb)lb.textContent="Off Hand"}
    if(!who.querySelector(".st24t"))who.insertAdjacentHTML("beforeend",`<span class="tag st24t" title="Off Hand: no check-in or update in ${hrs(m)} hours. Last: ${esc(SHORT[m.status]||m.status)}">Off Hand</span>`)}}
function note(){if(!real()||(typeof role==="function"&&role()==="view"))return "";const n=window.ckStaleList().length;
  return `<div class="note" id="exp24" style="margin:6px 4px 0">${on()?`On Hand goes to Off Hand after 9 hrs without a check-in or update, every other status after 15 hrs${n?" · <b style=\"color:var(--warn)\">"+n+" Off Hand now</b>":""}. `:"Off Hand expiry is off. "}<button class="chip" id="exp24t" style="cursor:pointer">${on()?"Turn off":"Turn on"}</button></div>`+offBtns()}
{const _r=render;render=function(){try{oldNotes()}catch(e){}const r=_r.apply(this,arguments);try{tagRows();
  /* 4.144.2: the button is on Home too (leaders), so it is easy to find; it works the same as on Check-ins */
  if(view==="board"&&canReset()&&!document.getElementById("offHome")){const m=document.getElementById("main"),em=document.getElementById("v11Em")||(m&&m.querySelector(".qa"));if(em)em.insertAdjacentHTML("afterend",`<div id="offHome" style="margin:2px 0 0">${offBtns()}</div>`)}
  if(view==="checkins"&&!document.getElementById("exp24")){const a=document.getElementById("arCard")||document.getElementById("ckMiss");if(a)a.insertAdjacentHTML("afterend",note())}}catch(e){}return r}}
document.addEventListener("click",e=>{const t=e.target;if(!t.closest||!t.closest("#exp24t"))return;e.stopImmediatePropagation();
  S.exp24=on()?false:true;rawSave();const y=window.scrollY;render();window.scrollTo(0,y);toast(on()?"Off Hand after 9 hrs (On Hand) or 15 hrs":"Off Hand expiry off")},true);
document.addEventListener("click",e=>{const t=e.target;if(!t.closest)return;
  if(t.closest("#offReset")){e.stopImmediatePropagation();if(!canReset())return;
    const txt=()=>{document.querySelectorAll("#offReset").forEach(x=>x.textContent=offArm?"Tap again: set "+onHandN()+" On Hand to Off Hand":"Set everyone Off Hand")};
    if(!offArm){offArm=true;txt();setTimeout(()=>{if(offArm){offArm=false;txt()}},4000);return}
    offArm=false;const n=onHandN();S.offAt=Date.now();S.exp24=true;try{save()}catch(x){}
    try{if(typeof actAdd==="function")actAdd("🔄","Set "+n+" On Hand to Off Hand to test check-ins","checkins")}catch(x){}
    const y=window.scrollY;render();window.scrollTo(0,y);toast(n+" set to Off Hand. They come back when they check in.");return}
  if(t.closest("#offUndo")){e.stopImmediatePropagation();delete S.offAt;try{save()}catch(x){}const y=window.scrollY;render();window.scrollTo(0,y);toast("Reset undone")}},true);
window.ckOffReset=()=>reset();
/* every 10 min: redraw only when someone newly went Off Hand since the last draw, so typing and open forms aren't wiped */
let seen="";const sig=()=>window.ckStaleList().map(m=>m.id).sort().join(",");
{const _r2=render;render=function(){try{seen=sig()}catch(e){}return _r2.apply(this,arguments)}}
if(typeof every==="function")every(600000,()=>{try{if(!on()||!real())return;const n=sig();if(n!==seen&&(view==="board"||view==="people"||view==="checkins")&&!/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement||{}).tagName||"")){const y=window.scrollY;render();window.scrollTo(0,y)}}catch(e){}},"stale-24h");
{const st=document.createElement("style");st.textContent=`:root{--stR:#e5372e}
.tag.st24t{color:var(--stR);font-weight:700}
.m.st24{box-shadow:inset 4px 0 0 var(--stR);border-color:color-mix(in srgb,var(--stR) 55%,var(--line))}
.m.st24 .pick .pill:not(.dp){--pc:var(--stR);background:color-mix(in srgb,var(--stR) 24%,transparent);color:var(--stR);font-weight:800}
.pc5.st24 .nm{color:var(--stR)}`;document.head.appendChild(st)}
})();
