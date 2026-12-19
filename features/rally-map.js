/* Accounted For 4.164.0: Rally map.
   When a recall is open and the leader has set a rally point, a card shows how many people are at the rally point,
   close, farther out, checked in with no distance, and not heard from yet. Counts and distance bands only.
   Privacy: nobody's location is ever sent, stored or drawn. The only thing that arrives is the short note the person chose
   to send ("AT RP" or "350 M FROM RP", from the check-in page), so the dots are the same anonymous dots in every ring.
   Names stay in the existing lists. Leaders only. Nothing here changes check-in status or the recall flow. */
(()=>{
const leader=()=>!(typeof memberMode==="function"&&memberMode())&&!(typeof role==="function"&&role()==="view");
/* "AT RP" | "350 M FROM RP" | "1.2 KM FROM RP" -> metres, 0 for at the rally point, null when there is no distance note */
function metres(note){const s=String(note||"").toUpperCase();if(/\bAT RP\b/.test(s))return 0;
  const m=s.match(/(\d+(?:\.\d+)?)\s*(KM|M)\s+FROM RP/);if(!m)return null;return Math.round(parseFloat(m[1])*(m[2]==="KM"?1000:1))}
function bands(){const pool=typeof recallPool==="function"?recallPool():[];const ci=(S.rc&&S.rc.ci)||{};
  const B={at:0,near:0,far:0,noDist:0,unseen:0,total:pool.length,ids:[]};
  for(const m of pool){const x=ci[m.id];if(!x){B.unseen++;B.ids.push(m);continue}
    const d=metres(x.eta);if(d===null)B.noDist++;else if(d===0)B.at++;else if(d<1000)B.near++;else B.far++}
  return B}
window.afRallyBands=bands;window.afRallyMetres=metres;
const COL={at:"#34C759",near:"#4DA3FF",far:"#D4AF5A",noDist:"#8FA3BF",unseen:"none"};
function dots(B){/* anonymous dots: same layout every time, no real positions */
  const rings=[["at",18],["near",34],["far",50]];let s="";
  for(const [k,r] of rings)s+=`<circle cx="60" cy="60" r="${r}" fill="none" stroke="rgba(128,128,128,.35)" stroke-dasharray="3 3"/>`;
  s+=`<circle cx="60" cy="60" r="5" fill="#D4AF5A"/>`;
  for(const [k,r] of rings){const n=Math.min(B[k],16);for(let i=0;i<n;i++){const a=(i/Math.max(n,1))*6.2832+(k==="near"?.5:k==="far"?1:0);
    s+=`<circle cx="${(60+Math.cos(a)*r).toFixed(1)}" cy="${(60+Math.sin(a)*r).toFixed(1)}" r="3" fill="${COL[k]}"/>`}}
  return `<svg viewBox="0 0 120 120" width="120" height="120" role="img" aria-label="Distance rings around the rally point, counts only">${s}</svg>`}
function html(){const rc=S.rc;if(!rc||!rc.open||!rc.rp||!leader())return"";const B=bands();if(!B.total)return"";
  const row=(c,l,n)=>`<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:3px 0"><span><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${c==="none"?"transparent":c};border:2px solid ${c==="none"?"#8FA3BF":c};margin-right:8px"></span>${l}</span><b>${n}</b></div>`;
  const phones=B.ids.filter(m=>m.phone);
  const href=phones.length&&typeof RT==="function"&&typeof ciBody==="function"?"sms:"+phones.map(m=>"+1"+m.phone).join(",")+"?&body="+encodeURIComponent(RT(ciBody())):"";
  return `<div class="panel rally-map" id="afRally"><b>🗺 Rally map</b> <span class="note">counts only</span>
    <div style="display:flex;gap:12px;align-items:center;margin-top:6px">${dots(B)}<div style="flex:1">${row(COL.at,"At rally point",B.at)}${row(COL.near,"Under 1 km",B.near)}${row(COL.far,"1 km or more",B.far)}${row(COL.noDist,"No distance sent",B.noDist)}${row(COL.unseen,"Not heard from",B.unseen)}</div></div>
    ${href?`<a class="btn alt" id="afRallyNudge" href="${esc(href)}" style="margin-top:8px">Text the ${phones.length} not heard from</a>`:""}
    <p class="note" style="margin:6px 0 0">Distances come only from what people choose to send. No one's location is shown or stored.</p></div>`}
const _rr=renderRecall;
renderRecall=function(){_rr.apply(this,arguments);try{const old=document.getElementById("afRally");if(old)old.remove();const h=html();if(!h)return;
  const at=document.querySelector("#main .rp-panel");if(at)at.insertAdjacentHTML("afterend",h)}catch(e){}};
})();
