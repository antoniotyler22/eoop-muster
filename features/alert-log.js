/* Accounted For 4.161.0: Alert history. Every alert this phone gets is kept (newest 40) in Settings, so one you swiped away
   or missed is still there. Tap one to open the exact thing. Unread ones show a dot. Stays on this phone only (never synced).
   Sources: an alert that arrives while the app is open (iPhone and web), alerts still sitting in the iPhone's notification list
   when the app opens, and the web service worker's message for each push. */
(()=>{
if(typeof SYNC_SKIP!=="undefined"&&Array.isArray(SYNC_SKIP)&&!SYNC_SKIP.includes("alog"))SYNC_SKIP.push("alog");
const MAX=40,list=()=>Array.isArray(S.alog)?S.alog:(S.alog=[]);
function add(a){try{if(!a||!(a.ti||a.bd))return;const L=list(),ti=String(a.ti||"").slice(0,80),bd=String(a.bd||"").slice(0,140),now=Date.now();
  if(L.some(x=>x.ti===ti&&x.bd===bd&&now-x.t<120000))return;
  L.unshift({t:now,ti,bd,o:String(a.o||"").slice(0,12),tg:/^[A-Za-z0-9_.:-]{1,40}$/.test(String(a.tg||""))?String(a.tg):"",r:0});
  if(L.length>MAX)L.length=MAX;rawSave();paint()}catch(e){}}
window.alertLogAdd=add;
if("serviceWorker" in navigator)navigator.serviceWorker.addEventListener("message",ev=>{const d=ev.data;if(d&&d.type==="alertlog")add(d)});
/* iPhone: alerts delivered while the app was closed */
async function pull(){try{const P=window.NP&&window.NP("PushNotifications");if(!P||!P.getDeliveredNotifications)return;const r=await P.getDeliveredNotifications();
  for(const n of (r&&r.notifications)||[])add({ti:n.title,bd:n.body,o:n.data&&n.data.open,tg:n.data&&n.data.tg})}catch(e){}}
setTimeout(pull,3000);document.addEventListener("visibilitychange",()=>{if(!document.hidden)pull()});
const ago=t=>{const m=Math.round((Date.now()-t)/60000);return m<1?"now":m<60?m+" min ago":m<1440?Math.round(m/60)+" h ago":Math.round(m/1440)+" d ago"};
function panel(){const L=list(),un=L.filter(x=>!x.r).length;
  return `<div class="panel" id="alogPanel"><b>🔔 Alert history${un?` · ${un} new`:""}</b>
    ${L.length?L.slice(0,12).map((x,i)=>`<button type="button" class="lrow" data-alog="${i}" style="all:unset;box-sizing:border-box;display:flex;gap:10px;align-items:center;width:100%;padding:10px 0;border-top:1px solid var(--line);cursor:pointer"><span aria-hidden="true" style="width:9px;height:9px;border-radius:50%;flex:none;background:${x.r?"transparent":"var(--brass)"}"></span><span style="flex:1;min-width:0"><span class="t" style="display:block;font-weight:700">${esc(x.ti)}</span><span class="note" style="display:block;margin:0">${esc(x.bd)} · ${ago(x.t)}</span></span></button>`).join(""):`<p class="note" style="margin:6px 0 0">Alerts you get show up here, so a missed one is still findable.</p>`}
    ${L.length?`<button type="button" class="btn alt" id="alogClear" style="margin-top:8px">Clear history</button>`:""}</div>`}
function paint(){try{if(view!=="data")return;const m=document.querySelector("#main");if(!m)return;const o=m.querySelector("#alogPanel"),h=panel();if(o)o.outerHTML=h;else{m.insertAdjacentHTML("afterbegin",h)}}catch(e){}}
window.alogPanelHtml=panel;
document.addEventListener("click",e=>{const t=e.target.closest&&e.target.closest("[data-alog],#alogClear");if(!t)return;
  if(t.id==="alogClear"){S.alog=[];rawSave();paint();return}
  const x=list()[+t.dataset.alog];if(!x)return;x.r=1;rawSave();paint();
  if(x.o&&typeof window.openFromAlert==="function")window.openFromAlert(x.o,null,x.tg)});
window.alertLogCount=()=>list().filter(x=>!x.r).length;
})();
