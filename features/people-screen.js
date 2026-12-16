/* Accounted For 4.127.0: one People screen.
   The People tab used to be section cards plus a separate "Move people between sections" box. Now it's one screen:
   - Filter chips: All, each section, ATT.
   - Select people (tick them), pick a section on the dock at the bottom, then slide to move them all at once (4.160.0).
     Nothing moves until the slide finishes, and Undo stays for 9 seconds after.
   - The owner sees a Sections summary first: each section's leader, how many are on hand, and who's missing (Off Hand:
     no check-in or update in 15 hours). A section with no leader has "Assign leader": pick the person, then text them
     their section leader link.
   - A section leader (section leader link) sees and edits only their own section, and can't move people out of it.
   - Members don't have the People tab. */
(()=>{
let pf="all",sel=new Set(),selOn=false,dest="",undo=null,undoT=0;
const own=()=>typeof isOwner==="function"&&isOwner();
const leaderLink=()=>!!(S.link&&!S.link.whole);
const canMove=()=>typeof canEdit==="function"&&canEdit()&&!leaderLink()&&!(typeof memberMode==="function"&&memberMode());
const mySecs=()=>leaderLink()?[S.link.mysec||S.link.sec]:SECTIONS.map(s=>s[0]).concat("ATT");
const secName=k=>k==="ATT"?"Attached":((SECTIONS.find(x=>x[0]===k)||[])[1]||k);
const stale=m=>{try{return typeof window.ckStale==="function"&&window.ckStale(m)}catch(e){return false}};
const people=()=>{const ok=new Set(mySecs());return (typeof sorted==="function"?sorted(S.roster):S.roster.slice()).filter(m=>ok.has(m.sec)&&(pf==="all"||m.sec===pf))};
const lead=k=>{const L=(S.secLead||{})[k];if(L&&L.n)return {n:L.n,set:true};const r=typeof secLast==="function"?secLast(k):null;/* a change made on this phone isn't a leader */return r&&r.by&&!r.local&&r.by!=="this phone"?{n:r.by,set:false}:null};
function summary(){if(!own()||leaderLink())return "";const {c}=counts();
  const rows=SECTIONS.map(([k])=>{const o=c[k]||{total:0,"On Hand":0};const ms=S.roster.filter(m=>m.sec===k&&stale(m));const L=lead(k);
    return `<tr data-secsum="${esc(k)}"><td><b>${esc(k)}</b><div class="note" style="margin:0">${esc(secName(k))}</div></td>
      <td>${L?esc(L.n)+(L.set?"":` <span class="note" style="margin:0">(sent last update)</span>`):`<button class="chip" data-seclead="${esc(k)}" style="cursor:pointer">Assign leader</button>`}</td>
      <td style="text-align:right">${o["On Hand"]}/${o.total}</td>
      <td>${ms.length?`<span style="color:var(--warn);font-weight:700">${ms.length}</span> <span class="note" style="margin:0">${esc(ms.slice(0,3).map(m=>m.rank+" "+lastOf(m)).join(", "))}${ms.length>3?" +"+(ms.length-3):""}</span>`:`<span class="note" style="margin:0">None</span>`}</td></tr>`}).join("");
  return `<div class="panel" id="secSum"><b>Sections</b><table class="v11tb" style="width:100%"><thead><tr><th>Section</th><th>Leader</th><th style="text-align:right">On hand</th><th>Missing</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="note" style="margin:4px 0 0">Missing: On Hand with no check-in or update in 9 hours, any other status in 15 (Off Hand).</p></div>`}
function chips(){const ks=mySecs();if(ks.length<2)return "";return `<div class="evts" id="pplChips" role="group" aria-label="Filter by section">${["all"].concat(ks).map(k=>`<button data-pchip="${esc(k)}" aria-pressed="${pf===k}">${k==="all"?"All":esc(k)}</button>`).join("")}</div>`}
function rowsHTML(){const L=people();if(!L.length)return `<div class="panel"><p class="note">No one here yet.</p></div>`;
  return `<div class="alist" id="pplList">${L.slice(0,600).map(m=>{const st=stale(m)?"Off Hand":(typeof SHORT==="object"&&SHORT[m.status])||m.status;
    return `<div class="rrow ppl-row" style="--sc:var(${stale(m)?"--warn":(typeof SVAR==="object"&&SVAR[m.status])||"--line"})">${selOn&&canMove()?`<input type="checkbox" class="ppl-ck" data-psel="${esc(m.id)}" aria-label="Select ${esc(m.rank+" "+m.name)}"${sel.has(m.id)?" checked":""}>`:""}
      <div class="who" data-pcard="${esc(m.id)}" style="cursor:pointer;flex:1;min-width:0"><b>${esc(m.rank)} ${esc(m.name)}</b><div class="ph">${esc(m.sec)} · ${esc(st)}</div></div></div>`}).join("")}</div>`}
const ARROW=`<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>`;
const CHECK=`<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
const ini=m=>{const t=String(m.name||"").trim();const p=t.split(",");const a=p.length>1?[(p[1].trim().split(/\s+/)[0]||""),p[0].trim()]:t.split(/\s+/);return (((a[0]||"")[0]||"")+((a[a.length-1]||"")[0]||"")).toUpperCase()};
const picked=()=>[...sel].map(id=>S.roster.find(x=>x.id===id)).filter(Boolean);
const movers=()=>dest?picked().filter(m=>m.sec!==dest):[];
function bar(){if(!canMove())return "";
  if(undo&&!selOn)return `<div id="pmBar" class="pm-dock pm-undo" role="status"><b style="flex:1">Moved ${undo.moves.length} to ${esc(undo.to)}</b><button class="btn" id="pmUndo" style="width:auto;margin:0">Undo</button></div>`;
  if(!selOn)return "";
  const ps=picked(),mv=movers().length,ks=SECTIONS.map(s=>s[0]).concat("ATT"),cnt=dest?S.roster.filter(m=>m.sec===dest).length:0;
  const prev=!ps.length?"Tick people above":!dest?"Pick a section":!mv?"Already in "+dest:dest+": "+cnt+" → "+(cnt+mv);
  const off=!mv,label=!ps.length?"Select people first":!dest?"Pick a section":!mv?"Nothing to move":"slide to move "+mv+(mv===1?" person":" people");
  return `<div id="pmBar" class="pm-dock" role="region" aria-label="Move selected people">
  <div class="pm-top"><span class="pm-stack" aria-hidden="true">${ps.slice(0,4).map(m=>`<i>${esc(ini(m))}</i>`).join("")}</span><b class="pm-n">${ps.length} selected</b><button class="chip" id="pmClear" style="cursor:pointer">${ps.length?"Clear":"Done"}</button></div>
  <div class="evts pm-dest" role="group" aria-label="Move to">${ks.map(k=>`<button data-pmdest="${esc(k)}" aria-pressed="${dest===k}">${esc(k)}</button>`).join("")}</div>
  <div class="note pm-prev" aria-live="polite" style="margin:6px 2px 8px">${esc(prev)}</div>
  <div class="slck pm-slck${off?" off":""}"><div class="slck-fill"></div><div class="slck-txt">${esc(label)}</div><div class="slck-knob" role="slider" tabindex="${off?-1:0}" aria-label="Slide to move selected people" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"${off?' aria-disabled="true"':""}>${ARROW}</div></div></div>`}
function buzzy(ms){try{if(navigator.vibrate)navigator.vibrate(ms)}catch(e){}try{if(window.Capacitor&&typeof NP==="function"){const H=NP("Haptics");if(H)H.impact({style:ms>15?"MEDIUM":"LIGHT"})}}catch(e){}}
function commit(){if(!canMove())return;const k=dest,ms=movers();if(!k||!ms.length||typeof window.doMove!=="function")return;
  const moves=ms.map(m=>({id:m.id,from:m.sec}));for(const o of moves)window.doMove(o.id,k);
  const u=undo={moves,to:k};sel.clear();selOn=false;dest="";clearTimeout(undoT);undoT=setTimeout(()=>{if(undo===u){undo=null;redraw()}},9000);
  closeSheetSafe();redraw();toast("Moved "+moves.length+" to "+k)}
function closeSheetSafe(){try{const sh=$("#sheet");if(sh&&!sh.hidden&&typeof closeSheet==="function")closeSheet()}catch(e){}}
function doUndo(){if(!undo||!canMove())return;const u=undo;undo=null;clearTimeout(undoT);let n=0;
  for(const o of u.moves){const m=S.roster.find(x=>x.id===o.id);if(m&&m.sec===u.to&&typeof window.doMove==="function"){window.doMove(o.id,o.from);n++}}
  redraw();toast(n?"Put "+n+" back":"Nothing to undo")}
function wire(){const b=document.getElementById("pmBar"),w=b&&b.querySelector(".pm-slck");if(!w||w.dataset.w||w.classList.contains("off"))return;w.dataset.w="1";
  const knob=w.querySelector(".slck-knob"),fill=w.querySelector(".slck-fill"),txt=w.querySelector(".slck-txt");let drag=false,x0=0,pos=0,done=false;
  const kw=()=>knob.offsetWidth||52,max=()=>Math.max(1,(w.clientWidth||280)-kw()-8);
  function set(v,anim){pos=Math.max(0,Math.min(max(),v));const tr=anim?"transform .35s cubic-bezier(.3,1.4,.5,1),width .35s cubic-bezier(.3,1.4,.5,1)":"none";
    knob.style.transition=tr;fill.style.transition=tr;knob.style.transform=`translateX(${pos}px)`;fill.style.width=(pos+kw()+8)+"px";
    txt.style.opacity=String(Math.max(0,1-pos/max()*1.6));knob.setAttribute("aria-valuenow",String(Math.round(pos/max()*100)))}
  function finish(){if(done)return;done=true;set(max(),true);w.classList.add("done");knob.innerHTML=CHECK;txt.textContent="Moving…";txt.style.opacity="1";buzzy(25);setTimeout(commit,260)}
  knob.addEventListener("pointerdown",e=>{if(done)return;drag=true;x0=e.clientX-pos;try{knob.setPointerCapture(e.pointerId)}catch(_){}buzzy(8);e.preventDefault()});
  knob.addEventListener("pointermove",e=>{if(!drag)return;set(e.clientX-x0,false);if(pos>=max()*.92){drag=false;finish()}});
  const end=()=>{if(!drag)return;drag=false;if(pos>=max()*.85)finish();else set(0,true)};
  knob.addEventListener("pointerup",end);knob.addEventListener("pointercancel",end);knob.addEventListener("lostpointercapture",end);
  knob.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "||e.key==="ArrowRight"||e.key==="End"){e.preventDefault();finish()}});
  w.addEventListener("click",e=>{if(done||e.target.closest(".slck-knob"))return;w.classList.remove("nudge");void w.offsetWidth;w.classList.add("nudge")});set(0,false)}
function refreshBar(){const b=document.getElementById("pmBar");if(!b)return;const o=document.createElement("div");o.innerHTML=bar();const n=o.firstElementChild;if(n){b.replaceWith(n);wire()}else b.remove()}
{const st=document.createElement("style");st.textContent=`
.pm-dock{position:sticky;bottom:calc(76px + env(safe-area-inset-bottom,0px));z-index:5;background:var(--surface);border:1px solid var(--line);border-radius:26px;padding:12px;margin:10px 0;box-shadow:0 -8px 28px rgba(0,0,0,.22)}
.pm-top{display:flex;align-items:center;gap:10px;margin-bottom:10px}
.pm-stack{display:flex}.pm-stack i{width:34px;height:34px;border-radius:50%;margin-right:-10px;display:grid;place-items:center;font-style:normal;font-size:12px;font-weight:700;background:var(--olive);color:var(--olive-ink);border:2px solid var(--surface)}
.pm-n{flex:1;margin-left:14px}.pm-dest{margin:0}
.pm-undo{display:flex;align-items:center;gap:10px}
.pm-slck{margin-top:0}
`;document.head.appendChild(st)}
window.peopleScreen=function(){if(leaderLink()&&!mySecs().includes(pf))pf="all";
  setTimeout(()=>{try{wire()}catch(e){}},0);/* the slider is wired once the screen is in the page */
  return (typeof canEdit==="function"&&canEdit()&&!leaderLink()&&typeof isLeaderPhone==="function"&&isLeaderPhone()?`<button class="btn" data-addm="" style="width:100%;margin-top:10px">＋ Add people</button>`:"")
    +`<div id="pplWrap"><div style="margin-top:12px"><input class="search" id="gq" type="search" placeholder="Find anyone: name, rank or section" autocomplete="off" style="margin:0"><div id="gqr" class="alist" style="margin-top:6px"></div></div>
    ${summary()}
    <div class="sech"><h2>${leaderLink()?"Your section · "+esc(mySecs()[0]):"People"}</h2>${canMove()?`<button class="chip" id="pplSel" style="cursor:pointer">${selOn?"Cancel":"Select"}</button>`:`<span class="note" style="margin:0">${people().length}</span>`}</div>
    ${chips()}${rowsHTML()}${bar()}</div>`};
function redraw(){const y=window.scrollY;if(typeof view!=="undefined"&&view==="people")render();window.scrollTo(0,y)}
function assign(k){sheetCtx={kind:"slead",k};const ms=(typeof sorted==="function"?sorted(S.roster):S.roster).filter(m=>m.sec===k);
  $("#sheetT").innerHTML=`Leader for ${esc(k)}<small>${esc(secName(k))}. Pick who runs this section.</small>`;
  $("#sheetOpts").innerHTML=(ms.length?ms.map(m=>`<button data-sleadid="${esc(m.id)}"><b>${esc(m.rank)}</b> ${esc(m.name)}</button>`).join(""):`<p class="note">No one is in ${esc(k)} yet.</p>`)+`<button class="btn alt" data-sclose="1" style="margin-top:8px">Cancel</button>`;
  const sh=$("#sheet");sh.hidden=false;void sh.offsetWidth;sh.classList.add("open")}
function assigned(k,m){S.secLead=Object.assign({},S.secLead||{},{[k]:{id:m.id,n:(m.rank+" "+lastOf(m)).trim(),t:Date.now()}});save();
  const link=S.board&&typeof boardLink==="function"?boardLink(k):"";
  $("#sheetT").innerHTML=`${esc(m.rank+" "+lastOf(m))} leads ${esc(k)}<small>Send them their section leader link so their phone runs ${esc(k)}.</small>`;
  $("#sheetOpts").innerHTML=link?`<a class="btn" href="${esc("sms:"+(m.phone?m.phone:"")+"?&body="+encodeURIComponent(unitName()+" · Accounted For: you lead "+k+". Open this on your phone to run your section: "+link))}">Text their link</a><button class="btn alt" data-sclose="1">Done</button>`
    :`<p class="note">Turn on live section updates first; then their link is ready.</p><button class="btn" data-go="live">Set up live section updates</button><button class="btn alt" data-sclose="1">Done</button>`;
  try{redraw()}catch(e){}}
document.addEventListener("click",e=>{const t=e.target;if(!t||!t.closest)return;
  const ch=t.closest("[data-pchip]");if(ch&&t.closest("#pplWrap")){e.stopImmediatePropagation();pf=ch.dataset.pchip;redraw();return}
  if(t.closest("#pplSel")){e.stopImmediatePropagation();selOn=!selOn;sel.clear();dest="";redraw();return}
  if(t.closest("#pmClear")){e.stopImmediatePropagation();if(sel.size){sel.clear();dest="";refreshBar();document.querySelectorAll("[data-psel]").forEach(c=>{c.checked=false})}else{selOn=false;dest="";redraw()}return}
  const pd=t.closest("[data-pmdest]");if(pd){e.stopImmediatePropagation();dest=dest===pd.dataset.pmdest?"":pd.dataset.pmdest;refreshBar();return}
  if(t.closest("#pmUndo")){e.stopImmediatePropagation();doUndo();return}
  const sl=t.closest("[data-seclead]");if(sl){e.stopImmediatePropagation();if(!own())return;assign(sl.dataset.seclead);return}
  const si=t.closest("[data-sleadid]");if(si&&sheetCtx&&sheetCtx.kind==="slead"){e.stopImmediatePropagation();const m=S.roster.find(x=>x.id===si.dataset.sleadid);if(m)assigned(sheetCtx.k,m);return}},true);
document.addEventListener("change",e=>{const t=e.target;if(!t||!t.dataset||!t.dataset.psel)return;if(t.checked)sel.add(t.dataset.psel);else sel.delete(t.dataset.psel);
  refreshBar()});
})();
