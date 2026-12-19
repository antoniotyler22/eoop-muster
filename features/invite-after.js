/* Accounted For 4.164.0: Invite after 100%.
   After a real "everyone accounted for" win, a leader sees one line: "Know another team that needs this?" with Send invite and
   Not now. It sends the existing "start your own team" text (nothing shared back), through the phone's share sheet or Messages.
   Rules: a success moment only, never an emergency check-in; leaders only; at most once every 30 days; never on top of the
   Pro offer (that one goes first and this waits); Not now or Send both count as shown. No reward is promised.
   No names, counts, places or rosters are in the text. */
(()=>{
const DAY=864e5,GAP=30*DAY;
const leader=()=>!(typeof memberMode==="function"&&memberMode())&&S.source!=="sample"&&!(typeof role==="function"&&role()==="view");
const G=()=>{S.grow=S.grow&&typeof S.grow==="object"?S.grow:{};return S.grow};
const text=()=>typeof window.invStartText==="function"?window.invStartText():"I use Accounted For to count our team in seconds. Try it with yours: https://apps.apple.com/app/id6826541947";
new MutationObserver(ms=>{for(const m of ms)for(const n of m.addedNodes){
  if(!(n&&n.id==="wWin")||!n.querySelector('[data-wshare="now"]')||n.querySelector("#afInv"))continue;
  if(!leader()||(S.rc&&S.rc.em))continue;
  if(n.querySelector("#afUp"))continue;            /* the Pro offer has this moment */
  const g=G();if(g.invAt&&Date.now()-g.invAt<GAP)continue;g.invAt=Date.now();save();
  const o=document.createElement("div");o.id="afInv";o.style.cssText="margin:12px 0 0;padding-top:10px;border-top:1px solid rgba(128,128,128,.25);text-align:left";
  o.innerHTML=`<span style="display:block;font-weight:700;font-size:16px">Know another team that needs this?</span><div class="note" style="margin:3px 0 8px">Send them a link to start their own team. Nothing of yours is shared.</div><div class="row2"><button class="btn" data-afinv="send">Send invite</button><button class="btn alt" data-afinv="no">Not now</button></div>`;
  const row=n.querySelector(".row2");if(row)row.after(o);else n.appendChild(o)}}).observe(document.body,{childList:true});
document.addEventListener("click",async e=>{const b=e.target.closest&&e.target.closest("[data-afinv]");if(!b)return;e.preventDefault();
  const box=document.getElementById("afInv");
  if(b.dataset.afinv==="send"){const t=text();let done=false;
    try{if(navigator.share){await navigator.share({text:t});done=true}}catch(x){done=true/* closed the share sheet */}
    if(!done)location.href="sms:?&body="+encodeURIComponent(t)}
  if(box)box.remove()});
})();
