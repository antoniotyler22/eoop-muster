/* Accounted For: everyone checks in, not just members.
   A "My check-in" card at the top of Home for every phone that isn't a member's My page: the OIC, co-leaders,
   editors, section leaders and view-only phones. Same choices as a member: status (SIQ and Other included),
   From/To and Location for anything but On Hand, and a note.
   - Phones that can edit (OIC, co-leader, editor, section leader): the check-in goes straight onto their own row on
     the roster, so it shows on the board, syncs and rolls up like any other status change.
   - View-only phones: it goes to the leader as a check-in to Confirm (through the team Word of Mouth), like a member's.
   First time, the phone asks "Which one is you?" (pick from the roster) and remembers it (S.who). */
(()=>{
let c={open:false,st:"",v:{}};
const real=()=>S.source!=="sample"&&Array.isArray(S.roster)&&S.roster.length>0;
const viewOnly=()=>typeof role==="function"&&role()==="view";
const isMemberPhone=()=>!!(S.me&&S.me.d)&&!S.board&&!S.link&&!(S.sync&&S.sync.on)&&!S.feeds.some(f=>f.lk);
const memberFeed=()=>(S.feeds||[]).find(f=>!f.lk&&f.mk&&f.ek)||null;
const me=()=>{const w=S.who&&S.who.id;if(!w)return null;return S.roster.find(m=>m.id===w||m.uid===w)||null};
const pool=()=>{const L=S.link;return sorted(L&&L.mysec&&!L.whole?S.roster.filter(m=>m.sec===L.mysec):S.roster)};
const inp="width:100%;padding:9px;border:1px solid var(--line);border-radius:8px;background:var(--surface-2)";
const show=()=>real()&&!isMemberPhone()&&(!viewOnly()||!!memberFeed());
/* 4.77.1: picking a status only stages it; "Last … ago" changes when you slide. While something is staged and not
   sent, the chip says so instead of showing the old time, so it doesn't look like the change failed. */
function pendingChip(m){if(!m)return"";const io=x=>x?(typeof isoOf==="function"&&isoOf(x))||String(x):"";
  const v=c.v||{};const dirty=c.open&&c.st&&(c.st!==m.status||(c.st!=="On Hand"&&((v.from||"")!==io(m.start)||(v.to||"")!==io(m.end)||(v.loc||"")!==(m.loc||""))));
  if(dirty)return `<span class="chip" style="background:var(--brass);color:#fff">Not sent: slide to check in</span>`;
  return m.ckAt?`<span class="chip">Last ${esc(ago(m.ckAt))}</span>`:""}
/* 4.82.2: "Which one is you?" is tap-to-pick, not a phone wheel. The app refreshes itself while you scroll a wheel and the wheel closed before
   a name could be chosen. Now: a one-tap "Yes, that's me" when the app knows your name, a type-to-find box, and the full wheel as a last resort. */
let wq="";
const pname=x=>x.rank+" "+x.name;
function whoGuess(){const n=String(S.myName||"").trim().toUpperCase();if(!n)return null;const hit=pool().filter(x=>(x.rank+" "+lastOf(x)).toUpperCase()===n);return hit.length===1?hit[0]:null}
function whoListHTML(){const q=wq.trim().toUpperCase();if(!q)return `<p class="note" style="margin:0">Type part of your name.</p>`;
  const L=pool().filter(x=>(pname(x)+" "+x.sec).toUpperCase().includes(q)).slice(0,8);
  return L.length?L.map(x=>`<button type="button" class="btn alt" data-mywho="${esc(x.id)}" style="width:100%;text-align:left;margin-top:6px">${esc(pname(x))}${S.link&&S.link.whole||!S.link?" · "+esc(x.sec):""}</button>`).join(""):`<p class="note" style="margin:0">No match. Try just your last name.</p>`}
function whoHTML(){const g=whoGuess();
  return `<label for="myWhoQ">Which one is you?</label>${g?`<button type="button" class="btn" data-mywho="${esc(g.id)}" style="width:100%;margin:4px 0">Yes, I'm ${esc(pname(g))}</button>`:""}
    <input type="search" id="myWhoQ" autocomplete="off" autocapitalize="characters" value="${esc(wq)}" placeholder="Type your last name…" style="${inp}"><div id="myWhoList">${whoListHTML()}</div>
    <details style="margin-top:6px"><summary class="note" style="cursor:pointer">Pick from the full list</summary><select id="myWho" class="wsel"><option value="">Pick your name…</option>${pool().map(x=>`<option value="${esc(x.id)}">${esc(pname(x))}${S.link&&S.link.whole||!S.link?" · "+esc(x.sec):""}</option>`).join("")}</select></details>`}
function pickWho(id){const m=S.roster.find(x=>x.id===id);if(!m)return;
  S.who=Object.assign({},S.who||{},{id:m.id,n:m.rank+" "+lastOf(m),t:Date.now()});S.myName=S.myName||m.rank+" "+lastOf(m);wq="";rawSave();redraw()}
document.addEventListener("input",e=>{if(e.target.id!=="myWhoQ")return;wq=e.target.value;const l=document.getElementById("myWhoList");if(l)l.innerHTML=whoListHTML()},true);
function cardHTML(){const m=me();
  let h=`<div class="card" id="myCk" style="gap:8px;margin-top:10px"><div style="display:flex;justify-content:space-between;align-items:baseline"><span class="lbl">MY CHECK-IN</span>${pendingChip(m)}</div>`;
  if(!m){h+=whoHTML()+`<p class="note" style="margin:0">Not on the list? Add yourself in your section first.</p></div>`;return h}
  const cur=`<span class="dot" style="background:var(${SVAR[m.status]||"--line"})"></span> <b>${esc(SHORT[m.status]||m.status)}</b>${m.end?" thru "+esc(fmtD(isoOf(m.end)||m.end)):""}${m.loc?" · 📍 "+esc(m.loc):""}`;
  h+=`<div class="note" style="margin:0">${esc(m.rank+" "+m.name)} · ${cur}</div>`;
  /* 4.53: the choices and the slider show right away, with your current status picked */
  if(!c.open){const st=STATUSES.includes(m.status)?m.status:"On Hand";const io=x=>x?(typeof isoOf==="function"&&isoOf(x))||String(x):"";
    c={open:true,st,v:st==="On Hand"?{}:{from:io(m.start),to:io(m.end),loc:m.loc||"",note:m.detail||""},auto:1}}
  const v=c.v;
  h+=`<button type="button" id="myStBtn" class="mst" aria-haspopup="true" aria-expanded="${!!c.pick}" aria-label="Your status: ${esc(SHORT[c.st]||c.st)}. Tap to change"><span class="dot" style="background:var(${SVAR[c.st]||"--line"})"></span><b>${esc(SHORT[c.st]||c.st)}</b><span class="mst-c" aria-hidden="true">▾</span></button>`;
  if(c.pick)h+=`<div class="evts mst-list" role="radiogroup" aria-label="Your status">${STATUSES.map(s=>`<button type="button" data-myst="${esc(s)}" aria-pressed="${c.st===s}" role="radio" aria-checked="${c.st===s}">${s==="Other"?"✎ Other":`<span class="dot" style="background:var(${SVAR[s]})"></span>${esc(SHORT[s]||s)}`}</button>`).join("")}</div>`;
  if(c.st==="Other")h+=`<label for="myO">What's going on?</label><input type="text" id="myO" maxlength="80" value="${esc(v.oth||"")}" placeholder="Write it in">`;
  if(c.st&&c.st!=="On Hand")h+=`<div class="row2"><div><label for="myF">From</label><input type="date" id="myF" value="${esc(v.from||dkey())}" style="${inp}"></div><div><label for="myT">To</label><input type="date" id="myT" value="${esc(v.to||"")}" style="${inp}"></div></div>
    <label for="myL">Location</label><input type="text" id="myL" maxlength="60" value="${esc(v.loc||"")}" placeholder="Where you are: base, city, clinic">`;
  if(c.st)h+=`<label for="myN">Note (optional)</label><input type="text" id="myN" maxlength="80" value="${esc(v.note||"")}" placeholder="Add a note…">`;
  return h+`<div class="row2"><button class="btn" id="myCkSend"${c.st?"":" disabled"}>Check in</button>${c.auto?"":`<button class="btn alt" id="myCkX">Cancel</button>`}</div>${viewOnly()?`<p class="note" style="margin:0">Goes to your leader to confirm.</p>`:""}<button class="chip" id="myCkWho" style="cursor:pointer;align-self:flex-start">Not you? Change</button></div>`}
function grab(){for(const [k,id] of [["from","myF"],["to","myT"],["loc","myL"],["oth","myO"],["note","myN"]]){const el=document.getElementById(id);if(el)c.v[k]=el.value}}
function redraw(){const el=document.getElementById("myCk");if(el)el.outerHTML=cardHTML()}
function place(){if(!show())return;const main=$("#main");if(!main||$("#myCk"))return;
  const after=main.querySelector(".greet,.hero,.sech");if(after&&after.parentElement===main)after.insertAdjacentHTML(after.classList.contains("sech")?"beforebegin":"afterend",cardHTML());else main.insertAdjacentHTML("afterbegin",cardHTML())}
{const _rb=renderBoard;renderBoard=function(){const r=_rb.apply(this,arguments);try{place()}catch(e){}return r}}
async function send(){grab();const m=me();if(!m)return;const st=c.st,v=c.v;
  if(st==="Other"&&!String(v.oth||"").trim()){toast("Write what's going on.");return}
  if(st!=="On Hand"){if(!v.from){toast("Pick the From date.");return}if(v.to&&v.to<v.from){toast("To can't be before From.");return}}
  const x={st,oth:st==="Other"?String(v.oth||"").trim().slice(0,80):"",from:st==="On Hand"?"":String(v.from||"").slice(0,10),to:st==="On Hand"?"":String(v.to||"").slice(0,10),loc:st==="On Hand"?"":String(v.loc||"").trim().slice(0,60),note:String(v.note||"").trim().slice(0,80)};
  if(viewOnly()){const f=memberFeed();if(!f){toast("No team Word of Mouth on this phone to send it through.");return}
    const o={k:"ck",cid:"c"+Date.now().toString(36)+rndId(4),me:m.rank+" "+lastOf(m),mid:m.uid||m.id,sec:m.sec||"",st,oth:x.oth,from:x.from,to:x.to,loc:x.loc,note:x.note,at:Date.now()};
    try{const ct=await fdEnc(f.ek,o);const meta={alert:{alert:"ck",feed:f.id,mk:f.mk}};const r=await SB.rpc("feed_req",{p_feed:f.id,p_member_key:f.mk,p_ct:ct},meta);if(r!==null)try{SB.notify(null,Object.assign({},meta.alert,{who:o.me,act:("Now: "+(o.st===(typeof CK_OTHER!=="undefined"?CK_OTHER:"Other")&&o.oth?o.oth:o.st)+(o.loc?" · "+o.loc:"")).slice(0,90)}))}catch(e){}
      m.ckAt=Date.now();c={open:false,st:"",v:{}};rawSave();redraw();toast("📍 Sent. Your leader confirms it.")}catch(e){toast("Couldn't send. Check signal and try again.")}return}
  if(st!==m.status){delete m.start;delete m.end;delete m.loc;delete m.detail}
  m.status=st;delete m.noAuto;
  if(st==="On Hand"){delete m.start;delete m.end;delete m.loc;delete m.detail}
  else{if(x.from)m.start=x.from;if(x.to)m.end=x.to;else delete m.end;if(x.loc)m.loc=x.loc;else delete m.loc;const det=[x.oth,x.note].filter(Boolean).join(" · ");if(det)m.detail=det.slice(0,80);else delete m.detail}
  m.ckAt=Date.now();S.secAt=S.secAt||{};S.secAt[m.sec]=m.ckAt;
  try{actAdd("📍",m.rank+" "+lastOf(m)+" checked in: "+(SHORT[st]||st)+(x.to?" thru "+x.to:"")+(x.loc?" · "+x.loc:""),"board")}catch(e){}
  c={open:false,st:"",v:{}};save();try{if(S.board&&typeof rpPublish==="function")rpPublish(true)}catch(e){}
  const y=window.scrollY;render();window.scrollTo(0,y);toast("📍 Checked in: "+(SHORT[st]||st))}
/* 4.74.11: one-tap "I'm safe" (Lock Screen / Control Center / Action button, or the #safe link). Same as picking On Hand
   and tapping Check in. Returns "ok", "who" (this phone doesn't know which person you are yet) or "no" (nothing to check in to). */
window.quickSafe=async function(){if(!real()||isMemberPhone())return "no";if(!me()){view="board";try{render()}catch(e){}toast("Pick which one is you first, then tap I'm safe again.");return "who"}
  c={open:true,st:"On Hand",v:{},auto:1};await send();return "ok"};
document.addEventListener("click",e=>{const t=e.target;if(!t.closest||!t.closest("#myCk"))return;
  const w=t.closest("[data-mywho]");if(w){pickWho(w.dataset.mywho);return}
  if(t.closest("#myCkOpen")){const m=me();c={open:true,st:"",v:{}};redraw();return}
  if(t.closest("#myCkX")){c={open:false,st:"",v:{}};redraw();return}
  if(t.closest("#myCkWho")){S.who=null;rawSave();redraw();return}
  if(t.closest("#myStBtn")){grab();c.pick=!c.pick;redraw();return}
  const s=t.closest("[data-myst]");if(s){grab();c.st=s.dataset.myst;c.pick=false;redraw();try{buzz()}catch(e2){}return}
  if(t.closest("#myCkSend")){send();return}},true);
document.addEventListener("change",e=>{if(e.target.id!=="myWho"||!e.target.value)return;pickWho(e.target.value)});
window.myCkShow=show;window.myCkCard=cardHTML;
})();

/* Needs attention: a quiet section isn't a problem to fix. Its tile already says when it last updated, so the
   "hasn't sent an update in 15 hr" line no longer sits on Home. */
{const _hi=healthIssues;healthIssues=function(){return _hi.apply(this,arguments).filter(x=>!/hasn't sent an update in/.test(String(x&&x.t||"")))}}

/* compact My check-in: status button and slider share one line */
{const k=document.createElement("style");k.textContent=`#myCk{display:grid;grid-template-columns:auto minmax(0,1fr);gap:8px}#myCk>*{grid-column:1/-1}
#myCk>.mst{grid-column:1;grid-row:3;align-self:center}#myCk>.slck{grid-column:2;grid-row:3;margin:0;min-width:0}
.mst{display:inline-flex;align-items:center;gap:8px;height:52px;padding:0 14px;border:1.5px solid var(--line);border-radius:999px;background:var(--surface-2,#f3f5f8);color:var(--ink);font:inherit;font-size:15px;cursor:pointer;white-space:nowrap}
.mst b{font-weight:800}.mst-c{color:var(--muted);font-size:12px}.mst:focus-visible{outline:2px solid var(--brass);outline-offset:2px}.mst[aria-expanded="true"]{border-color:var(--brass)}
.mst-list{flex-wrap:wrap!important;overflow:visible!important}#myCk .slck-txt{font-size:14px}#myCk label[for="myN"]{display:none}`;document.head.appendChild(k)}
