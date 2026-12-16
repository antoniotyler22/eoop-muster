/* Accounted For 4.124: live status through the server.
   Every phone on a board sends its status changes straight to the server (part 51) and every other phone picks them up,
   so a change reaches the OIC, section leaders and access-link phones without the OIC's phone being open.
   One sealed row per person; the server sees a hashed person id and a section code, never a name or a status.
   Phones are told the moment something changes (Realtime ping), and also check every 10 seconds.
   Until part 51 is run on the server this stays quiet and the older relay (leader -> OIC -> everyone) keeps working. */
(()=>{
/* what goes to the server (u = when they were last updated) and what counts as a change: the status, duty, dates, place, note, or a refresh tap */
/* "refreshed" is the time of a real update: a check-in, a hand-picked status (ut) or an update received from the server.
   The history log is left out on purpose: it also stamps "first seen on this phone", and a phone that just opened with an old copy
   of the roster would then look like it had just changed everyone and put them back On Hand. */
const refreshed=m=>Math.max(+m.ckAt||0,(m.upd&&+m.upd.t)||0,+m.ut||0);
/* b = who set it (self or a leader's name and when), sealed inside the record so the server never sees it */
const byOut=m=>{const b=m.by;return b&&b.t?{w:b.w==="self"?"self":b.w==="auto"?"auto":"other",n:String(b.n||"").slice(0,30),t:+b.t||0,c:b.c?String(b.c).slice(0,30):undefined}:undefined};
const byIn=b=>b&&typeof b==="object"&&+b.t>0?{w:b.w==="self"?"self":b.w==="auto"?"auto":"other",n:String(b.n||"").slice(0,30),t:Math.min(+b.t,Date.now()+60000),...(b.c?{c:String(b.c).slice(0,30)}:{})}:null;
const FIELDS=m=>({st:m.status,du:dutyOf(m),s:m.start||"",e:m.end||"",l:m.loc||"",x:m.detail||"",u:refreshed(m)||0,b:byOut(m)});
const sigOf=m=>sigF([m.status,dutyOf(m),m.start||"",m.end||"",m.loc||"",m.detail||"",refreshed(m)]);
/* 4.163.0: the status by itself (ss). A status only goes to the server when someone actually updated the person (refreshed() moved).
   A status that is different on this phone with no update behind it (an old copy, a sync from another channel, the app's own tidying)
   is never sent, whatever the status is, and the server's status is put back. 4.162.0 did this only for flips back to On Hand. */
const ssOf=m=>sigF([m.status]);
/* has the status drifted on this phone with no update behind it? (older saved entries have no ss: they keep the On Hand rule) */
const drifted=(m,last)=>!!(last&&refreshed(m)<=(+last.t||0)&&(last.ss?ssOf(m)!==last.ss:(sigOf(m)!==last.sg&&m.status==="On Hand")));
/* 4.163.0: writes say which app version sent them (put_status2, server part 64), so the server can refuse app copies that are too old to trust.
   Until part 64 is on the server this falls back to the older call. */
const AVN=()=>{const p=String(window.AV||"").split(".").map(n=>+n||0);return (p[0]||0)*1e6+(p[1]||0)*1e3+(p[2]||0)};
let v2=true;
async function put(w,sec,items){
  if(v2){try{const r=await SB.rpc("put_status2",{p_board:w.id,p_key:w.key,p_sec:sec,p_items:items,p_v:AVN()});if(typeof r==="number")return r;v2=false} /* the server answers with a count; anything else is a server without part 64 */
    catch(e){if(!/put_status2|could not find|schema cache|404|PGRST202/i.test(String(e.message||e)))throw e;v2=false}}
  return SB.rpc("put_status",{p_board:w.id,p_key:w.key,p_sec:sec,p_items:items})}
let busy=false,pushT=null,pidCache={},off=false;
function wire(){if(S.source==="sample"||!Array.isArray(S.roster))return null;
  try{if(typeof memberMode==="function"&&memberMode())return null}catch(e){}
  const B=S.board;if(B&&B.id&&B.rk&&B.ek)return {id:B.id,key:B.rk,ek:B.ek,sec:"",write:S.role!=="view",mine:()=>true,uid:m=>m.id};
  const L=S.link;if(L&&L.board&&L.wk&&L.ek&&L.rk2&&L.pulled)return {id:L.board,key:L.wk,ek:L.ek,sec:L.sec,write:true,mine:m=>L.whole||m.sec===L.mysec,uid:m=>m.uid||(L.own?m.id:"")};
  return null}
async function pidOf(w,m){const u=w.uid(m);if(!u)return "";const k=w.id+"|"+u;if(!pidCache[k])pidCache[k]=await SB.h(w.id,"I:"+u);return pidCache[k]}
const known=()=>{S.stLast=S.stLast||{};return S.stLast};
async function pull(full){const w=wire();if(!w||off)return 0;let n=0;
  try{const rows=await SB.rpc("get_status",{p_board:w.id,p_key:w.key,p_after:full?0:(+S.stAfter||0)});if(!Array.isArray(rows))return 0;
    if(!rows.length)return 0;const byPid={};for(const m of S.roster){const p=await pidOf(w,m);if(p)byPid[p]=m}
    const K=known(),who=[],secs=new Set();let after=+S.stAfter||0;
    for(const r of rows){after=Math.max(after,+r.seq||0);const m=byPid[r.pid];if(!m)continue;
      const last=K[r.pid];
      /* 4.162.0: a difference on this phone only counts as a real change if someone updated the person (a check-in, a hand-picked status, a leader's confirm: refreshed() moved).
         A flip back to On Hand with no update behind it (every real way to set On Hand stamps one) is the app's own tidying or a stale copy coming in: the server's status is put back instead of that change winning. */
      const drift=drifted(m,last);
      if(last&&sigOf(m)!==last.sg&&!drift)continue; /* this phone has a real change not sent yet: it wins */
      if(drift){if((+r.t||0)<(+last.t||0))continue}else{const localT=Math.max(+(last&&last.t)||0,refreshed(m));if((+r.t||0)<=localT)continue}
      const o=await fdDec(w.ek,r.ct);if(!o||typeof o!=="object")continue;
      const st=okSt?okSt(o.st):o.st;if(!STATUSES.includes(st))continue;
      const before=m.status;const d=String(o.du||"Full Duty");
      m.status=st;m.duty=d;for(const [k,v] of [["start",o.s],["end",o.e],["loc",o.l],["detail",o.x]]){const nv=String(v||"").slice(0,120);if(nv)m[k]=nv;else delete m[k]}
      const ut=Math.min(Math.max(+o.u||0,+r.t||0),Date.now()+60000);m.upd={t:ut,sec:m.sec};
      const nb=byIn(o.b);if(nb)m.by=nb;else delete m.by; /* an older phone sent no name: show nothing rather than guess */
      K[r.pid]=Object.assign({},K[r.pid]||{},{sg:sigOf(m),ss:ssOf(m),t:+r.t||0});n++;secs.add(m.sec);
      if(before!==st&&!drift)who.push({id:m.id,txt:(m.rank?m.rank+" ":"")+lastOf(m)+": "+(SHORT[st]||st)+(m.by&&m.by.t?(m.by.w==="self"?" · self check-in":m.by.w==="auto"?" · auto: "+(m.by.n||"automatic change"):" · set by "+(m.by.n||"a leader")):"")})}
    S.stAfter=Math.max(+S.stAfter||0,after);
    /* one notification per person: it says who made the change, and tapping it opens that person's card */
    if(n){for(const x of who.slice(0,6).reverse())try{actAdd("📋",x.txt,"board");const a=(S.act||[]).find(z=>z.txt===x.txt&&!z.mid);if(a)a.mid=x.id}catch(e){}
      if(who.length>6)try{actAdd("📋","+"+(who.length-6)+" more status changes","board")}catch(e){}
      /* a change that came from the server keeps the stamp the other phone made; this phone must not restamp it as its own */
      if(window.byQuiet)window.byQuiet(()=>save());else save();
      try{renderTabs()}catch(e){}
      const a=document.activeElement&&document.activeElement.tagName;if(a!=="INPUT"&&a!=="TEXTAREA"&&a!=="SELECT"){const y=window.scrollY;render();window.scrollTo(0,y)}}
    else rawSave()}
  catch(e){const t=String(e.message||e);if(/could not find|schema cache|404|PGRST202/i.test(t))off=true}
  return n}
async function push(){const w=wire();if(!w||!w.write||off||busy)return;busy=true;
  try{const K=known(),items=[];
    for(const m of S.roster){if(m.sec==="ATT"&&!w.mine(m))continue;if(!w.mine(m))continue;const p=await pidOf(w,m);if(!p)continue;
      const f=FIELDS(m),sg=sigOf(m),last=K[p];
      /* 4.162.0: the server keeps each person's section. Only an explicit move (Move, or editing the person's section: they stamp secAt) is sent as a move;
         every other write leaves the section exactly where the server has it. A section leader's link never moves anyone out of its own section. */
      const mvT=!w.sec&&(+m.secAt||0)>((last&&+last.mt)||0)?+m.secAt:0;
      if(last&&last.sg===sg&&!last.ss)last.ss=ssOf(m); /* this phone agrees with the server: note the status it agreed on */
      if(last&&last.sg===sg&&!mvT)continue;
      /* 4.162.0: a status that went back to On Hand on this phone with no update behind it is not pushed, so it can't overwrite the server.
         4.163.0: the same for any status. Only a real update sends a status. */
      if(!mvT&&drifted(m,last))continue;
      /* 4.148.0: only a real update (a check-in, a hand-picked status, a leader's confirm: anything that stamps refreshed()) goes out stamped "now".
         Any other change on this phone (the app tidying a note, clearing a finished status on an old copy) rides one tick after the time this phone last
         agreed with the server, so it lands only if nobody has changed that person since and can never cover a newer status from another phone. */
      /* 4.156.1: a real update goes out stamped with WHEN IT WAS MADE (refreshed), never with the time this push happens to run.
         Before, a pick that was sent late (phone asleep, offline, push busy) was stamped "now" at send time, so it beat a newer
         status another phone had set in between and put the person back to the old status. */
      const rf=refreshed(m);
      const t=last?(rf>(+last.t||0)?Math.min(rf,Date.now()+60000):(+last.t||0)+1):Math.max(1,rf)||1;
      /* a move that has to go out while the status here has drifted carries the section only: its old time can't replace the server's status */
      const dr=mvT&&drifted(m,last);
      items.push({p,s:w.sec||m.sec,c:await fdEnc(w.ek,f),t:dr?Math.max(1,(+last.t||1)-1):t,_sg:dr?last.sg:sg,_ss:dr?last.ss:ssOf(m),_t:dr?(+last.t||0):t,_mt:mvT,...(mvT?{mv:true,mt:mvT}:{})})}
    if(!items.length)return;
    for(let i=0;i<items.length;i+=100){const part=items.slice(i,i+100);
      await put(w,w.sec||part[0].s,part.map(x=>({p:x.p,s:x.s,c:x.c,t:x.t,...(x.mv?{mv:true,mt:x.mt}:{})})));
      for(const x of part)K[x.p]={sg:x._sg,ss:x._ss,t:x._t,mt:x._mt||((K[x.p]&&K[x.p].mt)||0)}}
    rawSave()}
  catch(e){const t=String(e.message||e);if(/could not find|schema cache|404|PGRST202/i.test(t))off=true}
  finally{busy=false}}
/* 4.162.0: sections come from the server. Anyone whose section here differs from the server's goes back where the server has them,
   unless this phone has a newer explicit move that has not been sent yet. Runs on every tick, so a drift is undone within seconds. */
let secBusy=false,secPulledAt=0,secOff=false;
async function secPull(force){const w=wire();if(!w||secOff||secBusy)return 0;if(!force&&Date.now()-secPulledAt<25000)return 0;secBusy=true;let n=0;
  try{const rows=await SB.rpc("get_sections",{p_board:w.id,p_key:w.key});secPulledAt=Date.now();if(!Array.isArray(rows)||!rows.length)return 0;
    const byPid={};for(const m of S.roster){const p=await pidOf(w,m);if(p)byPid[p]=m}const K=known();
    for(const r of rows){const m=byPid[r.pid];if(!m||m.sec===r.sec)continue;
      const st=+r.sec_t||0;if((+m.secAt||0)>st)continue; /* a newer move made on this phone: it goes out on the next push */
      if(!/^[A-Z0-9]{1,6}$/.test(String(r.sec||"")))continue;
      m.sec=r.sec;if(r.sec!=="ATT"&&m.parent)delete m.parent;if(st)m.secAt=st;else delete m.secAt;
      K[r.pid]=Object.assign({},K[r.pid]||{},{mt:Math.max(st,(K[r.pid]&&+K[r.pid].mt)||0)});n++}
    if(n){try{secFix()}catch(e){}try{S.secAt=S.secAt||{};for(const m of S.roster)S.secAt[m.sec]=Math.max(+S.secAt[m.sec]||0,+m.secAt||0)}catch(e){}
      try{renderTabs()}catch(e){}if(window.byQuiet)window.byQuiet(()=>save());else save();
      const a=document.activeElement&&document.activeElement.tagName;if(a!=="INPUT"&&a!=="TEXTAREA"&&a!=="SELECT"){const y=window.scrollY;render();window.scrollTo(0,y)}}}
  catch(e){const t=String(e.message||e);if(/could not find|schema cache|404|PGRST202/i.test(t))secOff=true}
  finally{secBusy=false}return n}
window.stSecPull=secPull;
let fullAt=0;
async function tick(){if(off)return;const full=Date.now()-fullAt>30000;if(full)fullAt=Date.now();await pull(full);await secPull();await push()}
window.stPull=pull;window.stPush=push;window.stTick=tick;
window.stReset=()=>{off=false;secOff=false;v2=true;pidCache={}};
/* a sync from another phone or a leader's roster can't move anyone: check against the server right after it */
try{if(typeof mergeRemote==="function"){const _mr=mergeRemote;mergeRemote=function(){const r=_mr.apply(this,arguments);setTimeout(()=>secPull(true),50);return r}}}catch(e){}
/* a change on this phone goes out right away; a new section leader's link starts reading as soon as the roster has loaded */
{const _s=save;save=function(){const r=_s.apply(this,arguments);try{if(!off&&wire()){clearTimeout(pushT);pushT=setTimeout(push,700)}}catch(e){}return r}}
if(typeof every==="function")every(10000,()=>{tick()},"live-status");
document.addEventListener("visibilitychange",()=>{if(!document.hidden)tick()});
window.addEventListener("online",()=>{off=false;tick()});
/* these phones keep their own place in the server's list */
try{SYNC_SKIP.push("stAfter","stLast")}catch(e){}
})();
