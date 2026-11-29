/* Accounted For 4.156.0: "Who can do what". One screen that lays every access level side by side.
   Tools → People & access → Who can do what.
   - A card at the top says what this phone is (OIC, Same rights as the OIC, Editor, View only, Co-leader view, section
     leader, or member) and what that means in one line.
   - A matrix lists what each level can do, with this phone's column marked, so an OIC can see at a glance what an Editor or
     a View-only link can and can't touch before handing one out.
   - Section leaders and members get their own short cards, since they join through links, not access levels.
   It is read-only: nothing here changes access. Change access under Permissions and message keys, Invite and Logins. */
(()=>{
const mem=()=>typeof memberMode==="function"&&memberMode();
/* the four access levels, in the order of the columns */
const COLS=[["oic","OIC","OIC (owner)"],["co","Co-OIC","Same rights as the OIC"],["editor","Editor","SNCOIC (can edit)"],["view","View","View only"]];
/* what each level can do. 1 = yes, 0 = no. Order matches COLS. */
const ROWS=[
  ["See the roster, statuses and reports",[1,1,1,1]],
  ["Change statuses, duty and due-outs",[1,1,1,0]],
  ["Run musters and add calendar events",[1,1,1,0]],
  ["Post in Word of Mouth",[1,1,1,0]],
  ["Add, move or remove people",[1,1,1,0]],
  ["Invite people and give logins",[1,1,0,0]],
  ["See who has access and cut phones off",[1,1,0,0]],
  ["Turn on Gear and Licensing, choose who gets them",[1,1,0,0]],
  ["Reset message keys",[1,0,0,0]]];
/* which column is this phone? "" when it isn't one of the four levels */
function mine(){if(mem())return "member";if(S.link&&!S.board&&S.source==="sample")return "section";
  if(S.lite)return "co";const r=S.role||"oic";return r==="sncoic"?"editor":r==="view"?"view":r==="co"?"co":"oic"}
const LINE={
  oic:"You own this board. You can do everything on it, including access and message keys.",
  co:S_=>S.lite?"Co-leader view. You still edit the board, but Logins, the access list, security and the Inbox are hidden on this phone.":"Same rights as the OIC. You can do everything except reset message keys.",
  editor:"Editor. You update statuses, posts and the calendar. You can't manage access.",
  view:"View only. You see everything and change nothing.",
  section:"Section leader. You update your own section and post to Word of Mouth from your link.",
  member:"Member. You check in, read Word of Mouth and keep your own page."};
const NAME={oic:"OIC (owner)",co:"Same rights as the OIC",editor:"Editor (SNCOIC)",view:"View only",section:"Section leader",member:"Member"};
function nameNow(){const k=mine();if(k==="co"&&S.lite)return "Co-leader view";return NAME[k]||"OIC (owner)"}
function lineNow(){const k=mine(),v=LINE[k];return typeof v==="function"?v(S):v}
function cell(on,here){return `<span class="pmc${on?" y":""}${here?" h":""}" role="cell" aria-label="${on?"Yes":"No"}">${on?"✓":"–"}</span>`}
function panel(){const k=mine(),colHere=k==="co"?"co":k;
  const head=`<div class="pmr pmh" role="row"><span role="columnheader">Can they…</span>${COLS.map(c=>`<span class="pmc${c[0]===colHere?" h":""}" role="columnheader" title="${esc(c[2])}">${esc(c[1])}</span>`).join("")}</div>`;
  const rows=ROWS.map(r=>`<div class="pmr" role="row"><span role="rowheader">${esc(r[0])}</span>${r[1].map((v,i)=>cell(v,COLS[i][0]===colHere)).join("")}</div>`).join("");
  return `<button class="chip" data-go="tools" style="cursor:pointer;margin-top:12px">◂ Tools</button><h2>Who can do what</h2>
  <p class="note">Every access level side by side. This screen only shows access. To change it, use Invite, Logins or Permissions and message keys.</p>
  <div class="panel" id="pmYou" style="border-color:var(--brass)"><div class="note" style="margin:0 0 2px">THIS PHONE</div><b>${esc(nameNow())}</b><p class="note" style="margin:4px 0 0">${esc(lineNow())}</p></div>
  <div class="panel pmx" id="pmMat" role="table" aria-label="What each access level can do">${head}${rows}</div>
  <div class="panel" id="pmSec"><b>Section leaders</b><p class="note" style="margin:4px 0 0">Joined by a section link. They update their own section's people and statuses and post to Word of Mouth. They don't see other sections' details or manage access.</p></div>
  <div class="panel" id="pmMem"><b>Members</b><p class="note" style="margin:4px 0 0">Joined by My page or a Word of Mouth link. They check in, read Word of Mouth and keep their own page. They never see the roster tools.</p></div>
  <p class="note">The OIC can lower any phone's access by cutting it off and sending a new link with a different level, and can lower their own phone under Permissions and message keys.</p>`}
function css(){if(document.getElementById("pmCss"))return;const s=document.createElement("style");s.id="pmCss";
  s.textContent=`.pmx{padding:6px 8px}.pmr{display:grid;grid-template-columns:minmax(0,1fr) repeat(4,46px);align-items:center;gap:2px;padding:9px 0;border-bottom:1px solid var(--line,#ddd);font-size:13.5px;line-height:1.25}
.pmr:last-child{border-bottom:0}.pmr>span:first-child{padding-right:6px}.pmh{font-size:12px;font-weight:700;letter-spacing:.02em;border-bottom-width:2px}.pmh>span:first-child{opacity:.6;font-weight:600}
.pmc{text-align:center;border-radius:8px;padding:3px 0;opacity:.45}.pmc.y{opacity:1;color:var(--s-onhand,#2e7d32);font-weight:700}.pmc.h{background:color-mix(in srgb,var(--brass,#b8963e) 22%,transparent);opacity:1}.pmh .pmc.h{color:var(--brass,#b8963e)}`;
  document.head.appendChild(s)}
css();
/* drawn by the existing render hook in access-level.js (the repo caps how many render overrides there can be) */
window.permsRender=()=>{renderTabs();$("#main").innerHTML=panel();if(typeof animateView==="function")animateView()};
{const _to=tabOf;tabOf=function(v){return v==="perms"?"tools":_to.apply(this,arguments)}}
/* a tile in Tools, for every leader phone (members don't have the Tools tab) */
{const _rt=renderTools;renderTools=function(){const r=_rt.apply(this,arguments);try{
  if(mem())return r;let g=[...document.querySelectorAll("#main .tgrid")].find(x=>x.id!=="sgGrid");if(!g){g=document.createElement("div");g.className="tgrid";$("#main").appendChild(g)}
  g.insertAdjacentHTML("beforeend",`<button data-go="perms"><span class="ic">${svg("people")}</span><span><b>Who can do what</b><small>${esc(nameNow())} · every access level side by side</small></span></button>`);
  if(typeof sgRegroup==="function")sgRegroup()}catch(e){}return r}}
window.permsMatrix=()=>({cols:COLS.map(c=>c[0]),rows:ROWS.map(r=>[r[0],r[1].slice()])});
window.permsMine=mine;
if(typeof HELP==="object"){HELP.perms=["Who can do what","Every access level side by side, with this phone's level marked.",["Tools → People & access → Who can do what.","Your column is highlighted. A check means that level can do it.","To change access, use Invite, Logins or Permissions and message keys."]]}
})();
