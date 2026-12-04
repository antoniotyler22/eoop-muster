/* Accounted For 4.158.0: Tasks and assignments (Pro). 4.159.0: members tick their own tasks from My page, assignees get an Inbox alert, and the leader gets an Everyone view.
   A leader hands out a job to one person, or to a whole section, with a due date and optional time. Anyone with edit rights ticks it done
   and the progress bar moves. Past the due time with no tick, it shows LATE. Tasks live in S.tk, so they sync to the leader's other
   phones with the rest of the board, and each person's open tasks go out to their own My page (read-only there).
   Open it from Home (Tasks card), People → Tasks, or My page. Free teams see the Pro wall. */
(()=>{
const FILTERS=[["open","Open"],["people","Everyone"],["late","Late"],["done","Done"],["mine","Mine"]];
let flt="open",adding=false,armed="",f={t:"",who:"",due:"",tm:"",note:""};
const real=()=>S.source!=="sample"&&Array.isArray(S.roster)&&S.roster.length>0;
const mem=()=>typeof memberMode==="function"&&memberMode();
const TK=()=>{if(!Array.isArray(S.tk))S.tk=[];return S.tk};
const day0=()=>{const d=new Date();d.setHours(0,0,0,0);return d.getTime()};
const hhmm=()=>{const d=new Date();return String(d.getHours()).padStart(2,"0")+String(d.getMinutes()).padStart(2,"0")};
const pool=()=>{const l=S.link;let r=S.roster.filter(m=>m.sec!=="ATT");if(l&&l.mysec&&!l.whole)r=r.filter(m=>m.sec===l.mysec);return sorted(r)};
const me=()=>{const w=S.who&&S.who.id;return w?S.roster.find(m=>m.id===w||m.uid===w)||null:null};
const nm=m=>m.rank+" "+lastOf(m);
const lbl=s=>{const x=SECTIONS.find(y=>y[0]===s);return x?x[1]||x[0]:s};
const ini=n=>String(n||"?").replace(/^[A-Z0-9]+\s+/,"").trim().slice(0,2).toUpperCase()||"?";
const DOWN=k=>{try{return new Date(k+"T12:00:00").toLocaleDateString([],{weekday:"short",month:"short",day:"numeric"})}catch(e){return k}};
const pro=()=>typeof proOK!=="function"||proOK();
const isLate=t=>!t.dn&&!!t.due&&(t.due<dkey()||(t.due===dkey()&&/^\d{4}$/.test(t.tm||"")&&hhmm()>t.tm));
const dueTxt=t=>{if(!t.due)return "No due date";const k=dkey();const d=t.due===k?"Today":t.due===dkey(new Date(Date.now()+864e5))?"Tomorrow":DOWN(t.due);return d+(t.tm?" "+t.tm:"")};
const canEdit=()=>!(typeof role==="function"&&role()==="view");
const canTick=t=>{if(canEdit())return true;const m=me();return !!m&&t.mid===m.id};
/* progress = everything due today or earlier that is still open, plus whatever was finished today */
function scope(){const k=dkey(),t0=day0();return TK().filter(t=>t.dn?t.dn>=t0:(!t.due||t.due<=k))}
function ring(n,t){const w=t?Math.round(n/t*100):0;return `<div class="note" style="display:flex;justify-content:space-between;margin:0"><span><b style="font-size:17px">${n} of ${t}</b> done today</span><b>${w}%</b></div><div style="height:8px;border-radius:6px;background:var(--line,rgba(128,128,128,.25));margin-top:6px"><div style="height:100%;width:${w}%;border-radius:6px;background:var(--s-onhand)"></div></div>`}
function visible(){const m=me();let L=TK().slice();
  if(flt==="open")L=L.filter(t=>!t.dn);else if(flt==="done")L=L.filter(t=>t.dn);else if(flt==="late")L=L.filter(isLate);else if(flt==="mine")L=L.filter(t=>m&&t.mid===m.id&&!t.dn);
  const key=t=>t.dn?-t.dn:(t.due||"9999")+(t.tm||"9999");
  return L.sort((a,b)=>flt==="done"?(b.dn-a.dn):key(a).localeCompare(key(b))).slice(0,80)}
function row(t){const late=isLate(t),can=canTick(t);
  return `<div class="card" data-tkrow="${esc(t.id)}" style="display:flex;flex-direction:row;gap:10px;align-items:center;margin:0 0 8px;padding:10px 12px">
    <button type="button" data-tktick="${esc(t.id)}" aria-pressed="${!!t.dn}" aria-label="${t.dn?"Mark not done":"Mark done"}: ${esc(t.t)}" style="width:44px;height:44px;flex:none;border-radius:50%;border:2px solid ${t.dn?"var(--s-onhand)":"var(--line,rgba(128,128,128,.5))"};background:${t.dn?"var(--s-onhand)":"transparent"};color:#fff;font-size:20px;cursor:pointer;opacity:${can?1:.5}">${t.dn?"✓":""}</button>
    <div style="flex:1;min-width:0"><div style="font-weight:700;${t.dn?"text-decoration:line-through;opacity:.6":""}">${esc(t.t)}</div><div class="note" style="margin:2px 0 0">${esc(t.n||"Unassigned")}${t.dn?" · done "+esc(new Date(t.dn).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}))+(t.db?" by "+esc(t.db)+(t.via==="self"?" (from their phone)":""):""):""}${t.note?" · "+esc(t.note):""}</div></div>
    ${t.dn?"":`<span class="chip" style="${late?"background:var(--warn);color:#fff;border:0":""}">${late?"LATE · ":""}${esc(dueTxt(t))}</span>`}
    ${canEdit()?`<button type="button" class="chip" data-tkdel="${esc(t.id)}" aria-label="Delete task ${esc(t.t)}" style="cursor:pointer;min-height:44px">${armed===t.id?"Tap again":"✕"}</button>`:""}</div>`}
function people(){const by=new Map();for(const t of TK()){const k=t.mid||t.n;if(!by.has(k))by.set(k,{n:t.n||"Unassigned",sec:t.sec,L:[]});by.get(k).L.push(t)}
  const A=[...by.values()].sort((a,b)=>b.L.filter(isLate).length-a.L.filter(isLate).length||b.L.filter(t=>!t.dn).length-a.L.filter(t=>!t.dn).length||a.n.localeCompare(b.n)).slice(0,80);
  if(!A.length)return `<div class="card"><p class="note" style="margin:0">No tasks yet. Assign one to get started.</p></div>`;
  return A.map(p=>{const dn=p.L.filter(t=>t.dn).length,lt=p.L.filter(isLate).length,w=Math.round(dn/p.L.length*100);
    const L=p.L.slice().sort((a,b)=>(a.dn?1:0)-(b.dn?1:0)||(a.due||"9999").localeCompare(b.due||"9999")).slice(0,6);
    return `<div class="card" style="margin:0 0 8px;padding:10px 12px"><div style="display:flex;justify-content:space-between;align-items:baseline"><b>${esc(p.n)}</b><span class="note" style="margin:0">${dn} of ${p.L.length} done${lt?` · <b style="color:var(--warn)">${lt} late</b>`:""}</span></div><div style="height:6px;border-radius:4px;background:var(--line,rgba(128,128,128,.25));margin:6px 0"><div style="height:100%;width:${w}%;border-radius:4px;background:var(--s-onhand)"></div></div>
    ${L.map(t=>`<div class="note" style="margin:2px 0;display:flex;gap:6px"><span>${t.dn?"✓":isLate(t)?"⚠":"•"}</span><span style="flex:1;min-width:0;${t.dn?"text-decoration:line-through;opacity:.6":""}">${esc(t.t)}</span><span>${t.dn?(t.via==="self"?"their phone":"leader"):esc(dueTxt(t))}</span></div>`).join("")}${p.L.length>6?`<div class="note" style="margin:2px 0">+${p.L.length-6} more</div>`:""}</div>`}).join("")}
function whoOptions(){const ps=pool(),secs=[...new Set(ps.map(m=>m.sec))];
  if(!f.who){const m=me();f.who=m&&ps.some(x=>x.id===m.id)?m.id:(ps[0]||{}).id||""}
  return `<optgroup label="One person">${ps.map(m=>`<option value="${esc(m.id)}"${m.id===f.who?" selected":""}>${esc(m.rank+" "+m.name)}</option>`).join("")}</optgroup>`+(secs.length?`<optgroup label="Everyone in a section">${secs.map(s=>`<option value="sec:${esc(s)}"${f.who==="sec:"+s?" selected":""}>All of ${esc(lbl(s))}</option>`).join("")}</optgroup>`:"")}
function form(){return `<div class="card" id="tkForm" style="gap:8px;margin-top:10px"><span class="lbl">ASSIGN A TASK</span>
  <label for="tkT">What needs doing</label><input type="text" id="tkT" maxlength="80" value="${esc(f.t)}" placeholder="Count radios">
  <label for="tkW">Who</label><select id="tkW" class="wsel">${whoOptions()}</select>
  <div class="row2"><div><label for="tkD">Due</label><input type="date" id="tkD" value="${esc(f.due)}" min="${esc(dkey())}"></div><div><label for="tkM">Time (optional)</label><input type="time" id="tkM" value="${esc(f.tm)}"></div></div>
  <label for="tkN">Note (optional)</label><input type="text" id="tkN" maxlength="60" value="${esc(f.note)}" placeholder="Bring the count sheet">
  <div style="display:flex;gap:8px"><button class="btn" id="tkGo" style="min-height:52px;flex:1">Assign</button><button class="chip" id="tkCancel" style="cursor:pointer;min-height:52px">Cancel</button></div></div>`}
function html(){
  const back=mem()?"today":"board";
  let h=`<div class="sech"><h2 style="display:flex;align-items:center;gap:8px"><span class="pro-badge">PRO</span> Tasks</h2><button class="chip" data-go="${back}" style="cursor:pointer">◂ Back</button></div>`;
  if(!pro()){S.tkPeek=1;return h+(typeof proWallHTML==="function"?proWallHTML("tasks"):`<div class="panel pro-wall"><span class="pro-badge">PRO</span><h2 style="margin:0">Tasks and assignments</h2><p class="note">Part of Accounted For Pro.</p><button class="btn" data-pro-open="tasks">See Pro</button></div>`)}
  if(!real())return h+`<div class="card"><p class="note">Add your people first, then hand out tasks here.</p></div>`;
  const sc=scope(),dn=sc.filter(t=>t.dn).length,late=TK().filter(isLate);
  h+=`<div class="card" id="tkRing">${ring(dn,sc.length)}</div>`;
  if(late.length)h+=`<div class="banner" style="border-color:var(--warn);margin-top:8px"><span><b style="color:var(--warn)">${late.length} late</b> · ${late.slice(0,3).map(t=>esc(t.t)+" ("+esc((t.n||"").split(" ").slice(0,2).join(" "))+")").join(", ")}${late.length>3?" +"+(late.length-3):""}</span></div>`;
  h+=`<div class="evts" role="tablist" aria-label="Task filters" style="flex-wrap:wrap;margin-top:8px">${FILTERS.map(([k,l])=>`<button data-tkflt="${k}" aria-pressed="${flt===k}" style="min-height:44px">${l}</button>`).join("")}</div>`;
  if(canEdit()){h+=adding?form():`<button class="btn" id="tkAdd" style="min-height:52px;margin:10px 0">Assign task</button>`}
  const L=flt==="people"?[]:visible();
  if(flt==="people")return h+`<div id="tkList" style="margin-top:10px">${people()}</div>`;
  h+=`<div id="tkList" style="margin-top:10px">${L.length?L.map(row).join(""):`<div class="card"><p class="note" style="margin:0">${flt==="done"?"Nothing finished yet.":flt==="late"?"Nothing late. Nice.":flt==="mine"?"No open tasks for you.":"No open tasks. Assign one to get started."}</p></div>`}</div>`;
  return h}
function grab(){for(const [k,id] of [["t","tkT"],["who","tkW"],["due","tkD"],["tm","tkM"],["note","tkN"]]){const el=document.getElementById(id);if(el)f[k]=el.value}}
const again=()=>{const y=window.scrollY;render();window.scrollTo(0,y)};
const push=()=>{save();try{if(typeof mpSchedule==="function")mpSchedule()}catch(e){}};
function assign(){grab();const title=String(f.t||"").trim().slice(0,80);
  if(!title){toast("Write what needs doing.");return}
  if(f.due&&f.due<dkey()){toast("Due can't be before today.");return}
  const ps=pool();let who=[];
  if(String(f.who).startsWith("sec:")){who=ps.filter(m=>m.sec===f.who.slice(4)).slice(0,60)}else{const m=ps.find(x=>x.id===f.who);if(m)who=[m]}
  if(!who.length){toast("Pick who it's for.");return}
  const by=(me()&&nm(me()))||(S.who&&S.who.n)||"Leader",now=Date.now(),tm=/^\d{2}:\d{2}$/.test(f.tm||"")?f.tm.replace(":",""):"";
  for(const m of who)TK().unshift({id:"k"+now.toString(36)+rndId(3),t:title,mid:m.id,n:nm(m),sec:m.sec,due:f.due||"",tm,note:String(f.note||"").trim().slice(0,60),by,ct:now,dn:0});
  if(S.tk.length>1500)S.tk.length=1500;
  try{actAdd("✅","Task: "+title+" → "+(who.length===1?nm(who[0]):who.length+" people"),"tk")}catch(e){}
  const nt=title+(f.due?" · due "+dueTxt({due:f.due,tm}):"");f={t:"",who:"",due:"",tm:"",note:""};adding=false;push();again();try{buzz()}catch(e){}toast(who.length===1?"Assigned to "+nm(who[0]):"Assigned to "+who.length+" people");alertThem(who,nt)}
/* phone alert: a message in each person's Inbox thread, which the existing Inbox push turns into a banner (needs their My page) */
async function alertThem(who,txt){if(!window.dmApi)return;const from=String(S.postAs||S.myName||unitName()).slice(0,30);let n=0;
  for(const m of who.filter(x=>x.pk).slice(0,25)){try{const d=await dmApi.open(m);if(!d)continue;const msg=await dmApi.send(d,"New task: "+txt,null,"L",from,null,0,"New task");dmApi.push(d.id,{id:msg.id,t:Date.now(),txt:"New task: "+txt,by:"L",n:"",img:null,aud:null,d:0});n++}catch(e){}}
  if(n){try{save()}catch(e){}toast("Alert sent to "+n+(n===1?" person":" people"))}}
window.tkAlert=alertThem;
function tick(id){const t=TK().find(x=>x.id===id);if(!t)return;if(!canTick(t))return denyMsg();
  if(t.dn){t.dn=0;delete t.db}else{t.dn=Date.now();const w=me();t.db=w?nm(w):(S.who&&S.who.n)||"";try{actAdd("✔️","Done: "+t.t+" · "+t.n,"tk")}catch(e){}}
  push();again();try{buzz()}catch(e){}}
function del(id){if(armed!==id){armed=id;again();setTimeout(()=>{if(armed===id){armed="";if(view==="tk")again()}},3000);return}
  armed="";S.tk=TK().filter(t=>t.id!==id);push();again();toast("Task deleted")}
{const _r=render;render=function(){if(view==="tk"){renderTabs();$("#main").innerHTML=html();if(typeof animateView==="function")animateView();return}return _r.apply(this,arguments)}}
{const _t=tabOf;tabOf=function(x){return x==="tk"?(mem()?"today":"people"):_t.apply(this,arguments)}}
{const _rs=renderShell;renderShell=function(){const r=_rs.apply(this,arguments);try{if(mem())return r;const sn=document.getElementById("subnav");if(!sn||tabOf(view)!=="people"||sn.querySelector('[data-go="tk"]'))return r;
  const b=document.createElement("button");b.setAttribute("data-go","tk");b.textContent="Tasks";if(view==="tk")b.setAttribute("aria-current","page");sn.appendChild(b)}catch(e){}return r}}
try{STAY_VIEWS.push("tk")}catch(e){}
document.addEventListener("click",e=>{const t=e.target;if(!t||!t.closest||view!=="tk")return;let b;
  if(b=t.closest("[data-tkflt]")){flt=b.dataset.tkflt;again();return}
  if(t.closest("#tkAdd")){adding=true;again();return}
  if(t.closest("#tkCancel")){grab();adding=false;again();return}
  if(t.closest("#tkGo")){assign();return}
  if(b=t.closest("[data-tktick]")){tick(b.dataset.tktick);return}
  if(b=t.closest("[data-tkdel]")){del(b.dataset.tkdel);return}},true);
document.addEventListener("change",e=>{if(view!=="tk")return;if(e.target.id==="tkW"){grab()}});
/* Home: a Tasks card under the Logbook card */
function card(){const O=TK().filter(t=>!t.dn),l=O.filter(isLate).length;
  return `<div class="card" id="tkCard" style="margin-top:10px;display:flex;flex-direction:row;gap:10px;align-items:center"><div style="flex:1;min-width:0"><span class="lbl">TASKS <span class="pro-badge">PRO</span></span><div class="note" style="margin:2px 0 0">${O.length} open${l?` · <b style="color:var(--warn)">${l} late</b>`:""} · hand out jobs and track them</div></div><button class="btn" data-go="tk" style="width:auto;flex:none;min-height:44px;padding:0 16px">Open</button></div>`}
function lift(){try{const main=$("#main"),c=$("#tkCard");if(!main||!c||c.parentElement!==main)return;const lb=$("#lbCard");if(lb&&lb.parentElement===main&&lb.nextElementSibling!==c)main.insertBefore(c,lb.nextElementSibling)}catch(e){}}
{const _rb=renderBoard;renderBoard=function(){const r=_rb.apply(this,arguments);try{if(!real()||mem()||$("#tkCard"))return r;const main=$("#main");if(!main)return r;
  const lb=$("#lbCard");if(lb&&lb.parentElement===main)lb.insertAdjacentHTML("afterend",card());else{const h=main.querySelector(".greet,.hero");if(h&&h.parentElement===main)h.insertAdjacentHTML("afterend",card());else main.insertAdjacentHTML("afterbegin",card())}
  setTimeout(lift,0);setTimeout(lift,300)}catch(e){}return r}}
/* what goes out to one person's My page: their open tasks, and anything they finished in the last day */
window.tkPack=function(m){if(!m||!Array.isArray(S.tk))return [];const t0=Date.now()-864e5;
  return S.tk.filter(t=>t.mid===m.id&&(!t.dn||t.dn>=t0)).sort((a,b)=>(a.dn?1:0)-(b.dn?1:0)||(a.due||"9999").localeCompare(b.due||"9999")).slice(0,12).map(t=>({id:t.id,t:t.t,d:t.due||"",tm:t.tm||"",dn:t.dn?1:0,note:t.note||""}))};
/* My page card (read-only: your leader ticks it off) */
const myTk=()=>{S.myTk=S.myTk&&typeof S.myTk==="object"?S.myTk:{};return S.myTk};
const eff=x=>{const o=myTk()[x.id];return o&&Date.now()-o.t<864e5?o.v:(x.dn?1:0)};
window.tkMeHTML=function(D){const L=D&&Array.isArray(D.tk)?D.tk:[];if(!L.length)return "";const can=typeof ckPage==="function"&&!!ckPage();const k=dkey();
  const late=x=>!eff(x)&&x.d&&(x.d<k||(x.d===k&&/^\d{4}$/.test(x.tm||"")&&hhmm()>x.tm));const open=L.filter(x=>!eff(x)).length;
  return `<div class="sech"><h2>My tasks</h2><span class="chip" style="background:var(--brass);color:#fff;border:0">${open} open</span></div><div class="card ny" id="meTasks">${L.map(x=>{const d=eff(x),pend=d!==(x.dn?1:0);
    return `<div class="lrow" style="gap:10px"><button type="button" data-metk="${esc(x.id)}" data-v="${d?0:1}" aria-pressed="${!!d}" aria-label="${d?"Mark not done":"Mark done"}: ${esc(x.t)}" style="width:44px;height:44px;flex:none;border-radius:50%;border:2px solid ${d?"var(--s-onhand)":late(x)?"var(--warn)":"var(--line,rgba(128,128,128,.5))"};background:${d?"var(--s-onhand)":"transparent"};color:#fff;font-size:20px;cursor:pointer"${can?"":" disabled"}>${d?"✓":""}</button><span style="flex:1;min-width:0"><span class="t" style="display:block;${d?"text-decoration:line-through;opacity:.6":""}">${esc(x.t)}</span><span class="s" style="display:block">${d?(pend?"Sent to your leader":"Done"):esc(x.d?(x.d===k?"Today":DOWN(x.d))+(x.tm?" "+x.tm:""):"No due date")+(late(x)?" · LATE":"")}${x.note?" · "+esc(x.note):""}</span></span></div>`}).join("")}</div>`};
async function tkSend(id,done){const D=S.me&&S.me.d;const f0=typeof ckFeed==="function"?ckFeed():null,f=f0&&f0.me?f0:null,P=typeof ckPage==="function"?ckPage():null;if(!D||(!f&&!P))return;
  const me=String((D.rank||"")+" "+((String(D.name||"").split(",")[0])||D.name||"")).trim().toUpperCase().slice(0,30);
  const o={k:"tk",cid:"t"+Date.now().toString(36)+rndId(4),me,mid:String(D.mid||""),sec:String(D.sec||""),tid:id,dn:done?1:0,at:Date.now()};
  myTk()[id]={v:done?1:0,t:Date.now()};save();const y=window.scrollY;render();window.scrollTo(0,y);
  try{let r;
    if(f){const ct=await fdEnc(f.ek,o);r=await SB.rpc("feed_req",{p_feed:f.id,p_member_key:f.mk,p_ct:ct},{alert:{alert:"ck",feed:f.id,mk:f.mk}})}
    else{const K=await mpKeys(P.pk);const ct=await sealObj(K,o);r=await SB.rpc("page_req",{p_id:K.id,p_ct:ct})}
    try{buzz()}catch(e){}}
  catch(e){delete myTk()[id];save();const y2=window.scrollY;render();window.scrollTo(0,y2);toast("Couldn't send. Check signal and try again.")}}
document.addEventListener("click",e=>{const b=e.target&&e.target.closest&&e.target.closest("[data-metk]");if(!b||b.disabled)return;e.preventDefault();tkSend(b.dataset.metk,b.dataset.v==="1")},true);
window.tkIn=function(o,mid){if(!o||o.k!=="tk")return;const id=String(o.tid||"").slice(0,24),who=String(mid||o.mid||"");const t=TK().find(x=>x.id===id&&x.mid===who);if(!t)return;
  if(o.dn){if(t.dn)return;t.dn=Math.min(Date.now(),+o.at||Date.now());t.db=String(o.me||t.n||"").slice(0,30);t.via="self";try{actAdd("✔️","Done: "+t.t+" · "+t.n+" (from their phone)","tk")}catch(e){}toast("✔️ "+t.n+" finished: "+t.t)}
  else{if(!t.dn||t.via!=="self")return;t.dn=0;delete t.db;delete t.via}
  push();if(view==="tk"){const y=window.scrollY;render();window.scrollTo(0,y)}};
window.tkLate=()=>real()?TK().filter(isLate):[];
try{if(typeof PRO_FEAT==="object"&&PRO_FEAT&&!PRO_FEAT.tasks)PRO_FEAT.tasks="Tasks and assignments"}catch(e){}
})();
