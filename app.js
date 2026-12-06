const $=i=>document.getElementById(i),L=localStorage;
const KEY='quest_data',CNT='quest_changes',BACKUP_AT=25;
const PAL=['#4da3ff','#34d399','#a78bfa','#f472b6','#facc15','#2dd4bf','#ff8a1f','#9ca3af','#84cc16'];
const DATE_RE=/^\d{4}-\d{2}-\d{2}$/,HEX=/^#[0-9a-f]{6}$/i;
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const p2=n=>String(n).padStart(2,'0');
const iso=d=>d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate());
const pd=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const today=()=>iso(new Date());
const fmt=n=>String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g,'\u00A0');
const num=s=>{s=String(s==null?'':s).replace(/\s/g,'').replace(',','.');if(s==='')return null;const x=Number(s);return isFinite(x)?x:null};
const fd=s=>pd(s).toLocaleDateString('en-US',{month:'short',day:'numeric'});
const wd=s=>pd(s).toLocaleDateString('en-US',{weekday:'short'});
const col=c=>HEX.test(c)?c:PAL[0];
const dayDiff=(a,b)=>Math.round((pd(b)-pd(a))/864e5);

/* ---------- data cleaning + migration ---------- */
function cleanRow(r){return{id:String(r.id||uid()),name:String(r.name||''),coin:Math.max(0,Number(r.coin)||0)}}
function cleanCat(c){return{id:String(c.id||uid()),name:String(c.name||'Category'),type:c.type==='daily'?'daily':'once',color:col(c.color),
  rows:(Array.isArray(c.rows)?c.rows:[]).filter(r=>r&&r.name).map(cleanRow)}}
function cleanEv(e){
  if(!e||typeof e!=='object'||!DATE_RE.test(e.start)||!DATE_RE.test(e.end)||e.end<e.start)return null;
  const done={};
  if(e.done&&typeof e.done==='object'&&!Array.isArray(e.done))Object.keys(e.done).forEach(k=>{if(e.done[k])done[k]=1});
  return{id:String(e.id||uid()),name:String(e.name||'Event'),color:col(e.color),start:e.start,end:e.end,
    cats:(Array.isArray(e.cats)?e.cats:[]).filter(c=>c).map(cleanCat),
    counters:(Array.isArray(e.counters)?e.counters:[]).filter(k=>k).map(k=>({id:String(k.id||uid()),name:String(k.name||'Counter'),cur:Math.max(0,Number(k.cur)||0),target:Math.max(0,Number(k.target)||0)})),
    done,created:+e.created||Date.now()};
}
function cleanGoal(g){return{id:String(g.id||uid()),name:String(g.name||'Goal'),amount:Math.max(0,Number(g.amount)||0)}}
function cleanShop(s){
  if(!s||typeof s!=='object')return null;
  return{id:String(s.id||uid()),name:String(s.name||'Shop'),currency:String(s.currency||'Coin'),color:col(s.color),
    goals:(Array.isArray(s.goals)?s.goals:[]).filter(g=>g).map(cleanGoal),
    events:(Array.isArray(s.events)?s.events:[]).map(cleanEv).filter(Boolean),created:+s.created||Date.now()};
}
function cleanTpl(t){return t&&t.name?{id:String(t.id||uid()),name:String(t.name),type:t.type==='daily'?'daily':'once',color:col(t.color),
  rows:(Array.isArray(t.rows)?t.rows:[]).filter(r=>r&&r.name).map(r=>({name:String(r.name),coin:Math.max(0,Number(r.coin)||0)}))}:null}
function normalize(d){
  const tpl=(Array.isArray(d.tpl)?d.tpl:[]).map(cleanTpl).filter(Boolean);
  let shops=[];
  if(Array.isArray(d.shops))shops=d.shops.map(cleanShop).filter(Boolean);
  else if(Array.isArray(d.events)&&d.events.length){
    const evs=d.events.filter(e=>e),goals=[],seen=new Set();
    evs.forEach(e=>(Array.isArray(e.goals)?e.goals:[]).forEach(g=>{
      if(!g)return;const k=String(g.name)+'|'+g.amount;
      if(!seen.has(k)){seen.add(k);goals.push({name:g.name,amount:g.amount})}
    }));
    shops=[cleanShop({name:'Imported events',currency:evs[0].currency,color:evs[0].color,goals,events:evs})];
  }
  return{shops,tpl};
}

let S={shops:[],tpl:[]};
try{const d=JSON.parse(L.getItem(KEY));if(d){S=normalize(d);if(!Array.isArray(d.shops))L.setItem(KEY,JSON.stringify(S))}}catch(e){}
const save=()=>L.setItem(KEY,JSON.stringify(S));
const SH=id=>S.shops.find(s=>s.id===id);
let curShop=null,curEv=null,selDay=null,homeView='active',folded=new Set();
const shopObj=()=>curShop&&SH(curShop);
const evObj=()=>{const s=shopObj();return s&&curEv?s.events.find(e=>e.id===curEv):null};

/* ---------- backup counter, undo ---------- */
function bump(){L.setItem(CNT,(+L.getItem(CNT)||0)+1)}
function banner(){
  const n=+L.getItem(CNT)||0,b=$('banner');
  if(n>=BACKUP_AT){b.style.display='block';b.textContent=n+' changes since your last backup. Time to export! (⚙ → Export)'}
  else b.style.display='none';
}
let undoSnap=null,tt=null;
const snap=()=>JSON.stringify(S);
function toast(msg,s,ms){
  undoSnap=s||null;$('tmsg').textContent=msg;$('tundo').style.display=s?'block':'none';
  $('toast').classList.add('on');clearTimeout(tt);
  tt=setTimeout(()=>{$('toast').classList.remove('on');undoSnap=null},ms||7000);
}
$('tundo').onclick=()=>{
  if(undoSnap){try{S=JSON.parse(undoSnap);save();render();if($('st').classList.contains('on'))renderSt()}catch(e){}}
  $('toast').classList.remove('on');undoSnap=null;
};

/* ---------- calculations ---------- */
function daysOf(ev){const a=[],d=pd(ev.start),e=pd(ev.end);let n=0;while(d<=e&&n<60){a.push(iso(d));d.setDate(d.getDate()+1);n++}return a}
const daysLeftN=ev=>{const t=today();return daysOf(ev).filter(d=>d>=t).length};
const clampDay=ev=>{const t=today();return t<ev.start?ev.start:t>ev.end?ev.end:t};
function calc(ev){
  const days=daysOf(ev),t=today();let earned=0,total=0,left=0;
  ev.cats.forEach(c=>c.rows.forEach(r=>{
    if(c.type==='daily')days.forEach(d=>{total+=r.coin;if(ev.done[r.id+'|'+d])earned+=r.coin;else if(d>=t)left+=r.coin});
    else{total+=r.coin;if(ev.done[r.id])earned+=r.coin;else if(t<=ev.end)left+=r.coin}
  }));
  return{days,earned,total,left,possible:earned+left};
}
function catCalc(ev,c,days){
  let e=0,t=0;
  c.rows.forEach(r=>{
    if(c.type==='daily')days.forEach(d=>{t+=r.coin;if(ev.done[r.id+'|'+d])e+=r.coin});
    else{t+=r.coin;if(ev.done[r.id])e+=r.coin}
  });
  return{e,t};
}
function shopCalc(sh){
  let earned=0,total=0,left=0;
  sh.events.forEach(e=>{const c=calc(e);earned+=c.earned;total+=c.total;left+=c.left});
  return{earned,total,left,possible:earned+left};
}
const shopStart=sh=>sh.events.length?sh.events.map(e=>e.start).sort()[0]:null;
const shopEnd=sh=>sh.events.length?sh.events.map(e=>e.end).sort().slice(-1)[0]:null;
function daysLeftShop(sh){
  const t=today(),n=new Set();
  sh.events.forEach(e=>daysOf(e).forEach(d=>{if(d>=t)n.add(d)}));
  return n.size;
}
function rangeStatus(s,e){
  const t=today();
  if(!s)return'no events yet';
  if(t<s)return'starts in '+dayDiff(t,s)+' d';
  if(t>e)return'ended';
  const n=dayDiff(t,e)+1;return n===1?'last day':n+' days left';
}
function purge(ev){
  const ok=new Set(),days=daysOf(ev);
  ev.cats.forEach(c=>c.rows.forEach(r=>{ok.add(r.id);days.forEach(d=>ok.add(r.id+'|'+d))}));
  Object.keys(ev.done).forEach(k=>{if(!ok.has(k))delete ev.done[k]});
}

/* ---------- render ---------- */
function render(){
  banner();
  if(curShop&&!SH(curShop)){curShop=null;curEv=null}
  if(curEv&&!evObj())curEv=null;
  $('home').style.display=curShop?'none':'block';
  $('view').style.display=curShop?'block':'none';
  $('fab').style.display=curShop?'none':'block';
  if(!curShop)renderHome();else if(curEv)renderEvent();else renderShop();
}
function renderHome(){
  const t=today();
  document.querySelectorAll('#hv .chip').forEach(c=>c.classList.toggle('on',c.dataset.v===homeView));
  const isAct=s=>!s.events.length||shopEnd(s)>=t;
  const list=S.shops.filter(s=>homeView==='active'?isAct(s):!isAct(s))
    .sort((a,b)=>homeView==='active'?(shopEnd(a)||'9999').localeCompare(shopEnd(b)||'9999'):(shopEnd(b)||'').localeCompare(shopEnd(a)||''));
  $('elist').innerHTML=list.map(s=>{
    const c=shopCalc(s),g=s.goals[0],target=g?g.amount:c.total,pct=target?Math.min(100,Math.round(c.earned/target*100)):0;
    return`<div class="ec" data-id="${esc(s.id)}" style="--c:${s.color}">
      <div class="eh"><i class="dot" style="background:${s.color}"></i><b>${esc(s.name)}</b><span>${rangeStatus(shopStart(s),shopEnd(s))}</span></div>
      <div class="ed">${s.events.length} event${s.events.length===1?'':'s'}${s.events.length?' · '+fd(shopStart(s))+' – '+fd(shopEnd(s)):''} · ${esc(s.currency)}</div>
      <div class="bar"><i style="width:${pct}%;background:${s.color}"></i></div>
      <div class="bl"><span>${fmt(c.earned)} / ${fmt(target)} ${esc(g?g.name:'total available')}</span><span>${pct}%</span></div></div>`;
  }).join('');
  $('empty').textContent=list.length?'':(S.shops.length?'Nothing here.':'No shops yet. Tap + Shop.');
}
$('hv').onclick=e=>{const c=e.target.closest('.chip');if(c){homeView=c.dataset.v;renderHome()}};
$('elist').onclick=e=>{const c=e.target.closest('.ec');if(c){curShop=c.dataset.id;curEv=null;render();window.scrollTo(0,0)}};

function renderShop(){
  const sh=shopObj(),c=shopCalc(sh),dl=daysLeftShop(sh),y=window.scrollY;
  let h=`<div class="evh"><button class="ib" data-a="back">‹</button><i class="dot big" style="background:${sh.color}"></i>
    <div class="evt"><b>${esc(sh.name)}</b><small>${esc(sh.currency)} · ${rangeStatus(shopStart(sh),shopEnd(sh))}</small></div>
    <button class="ib" data-a="dupshop" aria-label="Duplicate shop">⧉</button><button class="ib" data-a="editshop" aria-label="Edit">✎</button></div>`;
  h+=`<div class="sum"><div>Earned<b>${fmt(c.earned)}</b></div><div>Max possible<b>${fmt(c.possible)}</b></div><div>Days left<b>${dl}</b></div></div>`;
  if(sh.goals.length){
    h+='<div class="card">'+sh.goals.map(g=>{
      const pct=g.amount?Math.min(100,Math.round(c.earned/g.amount*100)):0,miss=Math.max(0,g.amount-c.earned);
      let note,cls='';
      if(c.earned>=g.amount){note='Reached ✓';cls='ok'}
      else if(c.possible>=g.amount){note='Reachable · '+fmt(miss)+' missing'+(dl?' · about '+fmt(Math.ceil(miss/dl))+' per day':'')}
      else{note='Not reachable · short by '+fmt(g.amount-c.possible)+' even if everything is done';cls='no'}
      return`<div class="gl"><div class="gt"><b>${esc(g.name)}</b><span>${fmt(c.earned)} / ${fmt(g.amount)}</span></div>
        <div class="bar"><i style="width:${pct}%;background:${sh.color}"></i></div><div class="gn ${cls}">${note}</div></div>`;
    }).join('')+'</div>';
  }else h+='<div class="msg" style="margin:10px 0">No goals yet. Tap ✎ to add one.</div>';
  h+='<div class="sec">Events</div>';
  h+=sh.events.map(e=>{
    const ec=calc(e),pct=ec.total?Math.min(100,Math.round(ec.earned/ec.total*100)):0;
    return`<div class="ec" data-a="openev" data-e="${esc(e.id)}" style="--c:${e.color}">
      <div class="eh"><i class="dot" style="background:${e.color}"></i><b>${esc(e.name)}</b><span>${rangeStatus(e.start,e.end)}</span></div>
      <div class="ed">${fd(e.start)} – ${fd(e.end)}</div>
      <div class="bar"><i style="width:${pct}%;background:${e.color}"></i></div>
      <div class="bl"><span>${fmt(ec.earned)} / ${fmt(ec.total)} ${esc(sh.currency)}</span><span>${pct}%</span></div></div>`;
  }).join('');
  if(!sh.events.length)h+='<div class="msg" style="margin:10px 0">No events yet.</div>';
  h+='<button class="btn pri" data-a="addev">+ Event</button>';
  $('view').innerHTML=h;window.scrollTo(0,y);
}

function renderEvent(){
  const sh=shopObj(),ev=evObj(),c=calc(ev),dl=daysLeftN(ev),y=window.scrollY,t=today();
  if(!selDay||!c.days.includes(selDay))selDay=clampDay(ev);
  const hasDaily=ev.cats.some(k=>k.type==='daily');
  const dayE=d=>{let s=0;ev.cats.forEach(k=>{if(k.type==='daily')k.rows.forEach(r=>{if(ev.done[r.id+'|'+d])s+=r.coin})});return s};
  let h=`<div class="evh"><button class="ib" data-a="back">‹</button><i class="dot big" style="background:${ev.color}"></i>
    <div class="evt"><b>${esc(ev.name)}</b><small>${esc(sh.name)} · ${fd(ev.start)} – ${fd(ev.end)} · ${rangeStatus(ev.start,ev.end)}</small></div>
    <button class="ib" data-a="dupev" aria-label="Duplicate">⧉</button><button class="ib" data-a="editev" aria-label="Edit">✎</button></div>`;
  h+=`<div class="sum"><div>Earned (${esc(sh.currency)})<b>${fmt(c.earned)}</b></div><div>Max possible<b>${fmt(c.possible)}</b></div><div>Days left<b>${dl}</b></div></div>`;
  h+='<div class="sec">Counters</div>';
  h+=ev.counters.map(k=>{
    const pct=k.target?Math.min(100,Math.round(k.cur/k.target*100)):0,need=Math.max(0,k.target-k.cur);
    let note;
    if(k.target&&k.cur>=k.target)note='Done ✓';
    else if(!k.target)note='';
    else if(dl)note=fmt(need)+' left · about '+fmt(Math.ceil(need/dl))+' per day ('+dl+' d)';
    else note='Event over or not started';
    return`<div class="kc"><div class="kt"><b>${esc(k.name)}</b><span>${fmt(k.cur)}${k.target?' / '+fmt(k.target):''}</span><button class="sm" data-a="cedit" data-k="${esc(k.id)}">Edit</button></div>
      <div class="bar" style="margin-top:8px"><i style="width:${pct}%;background:${ev.color}"></i></div>
      ${note?`<div class="gn ${k.target&&k.cur>=k.target?'ok':''}">${note}</div>`:''}
      <div class="kb"><button data-a="cadd" data-k="${esc(k.id)}" data-n="1">+1</button><button data-a="cadd" data-k="${esc(k.id)}" data-n="5">+5</button><button data-a="cadd" data-k="${esc(k.id)}" data-n="10">+10</button><button data-a="cset" data-k="${esc(k.id)}">Set</button></div></div>`;
  }).join('');
  h+='<button class="btn" data-a="addcn">+ Counter</button>';
  if(hasDaily){
    h+='<div class="sec">Day (for Daily tasks)</div><div class="chips">'+c.days.map(d=>{
      const e=dayE(d);
      return`<button class="dc ${d===selDay?'on':''} ${d===t?'td':''}" data-a="day" data-d="${d}">${wd(d)}<b>${pd(d).getDate()}</b>${e?fmt(e):'·'}</button>`;
    }).join('')+'</div>';
  }
  h+='<div class="sec">Sub-categories</div>';
  h+=ev.cats.map(k=>{
    const cc=catCalc(ev,k,c.days),open=!folded.has(k.id);
    const rows=open?k.rows.map(r=>{
      const on=k.type==='daily'?!!ev.done[r.id+'|'+selDay]:!!ev.done[r.id];
      return`<div class="row ${on?'on':''}" data-a="row" data-c="${esc(k.id)}" data-r="${esc(r.id)}"><span class="bx"></span><span class="rn">${esc(r.name)}</span><em>${fmt(r.coin)}</em></div>`;
    }).join(''):'';
    return`<div class="cat" style="--c:${k.color}"><div class="ch" data-a="fold" data-c="${esc(k.id)}"><i class="dot" style="background:${k.color}"></i><b>${esc(k.name)}</b><small>${k.type==='daily'?'Daily':'Once'}</small><em>${fmt(cc.e)} / ${fmt(cc.t)}</em><button class="sm" data-a="editcat" data-c="${esc(k.id)}">Edit</button></div>${rows}</div>`;
  }).join('');
  h+='<button class="btn pri" data-a="addcat">+ Sub-category</button>';
  $('view').innerHTML=h;window.scrollTo(0,y);
}

$('view').onclick=e=>{
  const t=e.target.closest('[data-a]');if(!t||!curShop)return;
  const sh=shopObj(),a=t.dataset.a;
  if(!curEv){
    if(a==='back'){curShop=null;render();return}
    if(a==='editshop'){openSh(sh.id);return}
    if(a==='dupshop'){dupShop(sh);return}
    if(a==='openev'){curEv=t.dataset.e;const ev=evObj();if(ev)selDay=clampDay(ev);render();window.scrollTo(0,0);return}
    if(a==='addev'){openEv(null);return}
    return;
  }
  const ev=evObj();if(!ev)return;
  if(a==='back'){curEv=null;render();return}
  if(a==='editev'){openEv(ev.id);return}
  if(a==='dupev'){dupEv(ev);return}
  if(a==='day'){selDay=t.dataset.d;renderEvent();return}
  if(a==='fold'){const id=t.dataset.c;folded.has(id)?folded.delete(id):folded.add(id);renderEvent();return}
  if(a==='editcat'){openCt(t.dataset.c);return}
  if(a==='addcat'){openTp();return}
  if(a==='addcn'){openCn(null);return}
  if(a==='cedit'){openCn(t.dataset.k);return}
  if(a==='row'){
    const c=ev.cats.find(x=>x.id===t.dataset.c);if(!c)return;
    const k=c.type==='daily'?t.dataset.r+'|'+selDay:t.dataset.r;
    if(ev.done[k])delete ev.done[k];else ev.done[k]=1;
    bump();save();renderEvent();banner();return;
  }
  if(a==='cadd'||a==='cset'){
    const k=ev.counters.find(x=>x.id===t.dataset.k);if(!k)return;
    if(a==='cadd')k.cur+=Number(t.dataset.n);
    else{const v=num(prompt('Set current value:',k.cur));if(v==null)return;k.cur=Math.max(0,Math.round(v))}
    bump();save();renderEvent();banner();
  }
};

/* ---------- swatches, line parsing ---------- */
function drawSw(el,c,pick){
  $(el).innerHTML=PAL.map(x=>`<i data-c="${x}" class="${c===x?'sel':''}" style="background:${x}"></i>`).join('');
  $(el).onclick=e=>{const i=e.target.closest('i');if(i)pick(i.dataset.c)};
}
function parseLines(txt){
  return txt.split('\n').map(l=>l.trim()).filter(Boolean).map(l=>{
    const i=l.lastIndexOf('=');
    if(i<0)return{name:l,coin:0};
    const c=num(l.slice(i+1));
    return{name:l.slice(0,i).trim(),coin:c==null?0:Math.max(0,c)};
  }).filter(r=>r.name);
}

/* ---------- shop editor ---------- */
let shc=null;
function openSh(id){
  const sh=id?SH(id):null;
  shc={id:id||null,color:sh?sh.color:PAL[S.shops.length%PAL.length]};
  $('sh-t').textContent=sh?'Edit shop':'New shop';
  $('sh-n').value=sh?sh.name:'';
  $('sh-c').value=sh?sh.currency:'';
  $('sh-g').value=sh?sh.goals.map(g=>g.name+' = '+g.amount).join('\n'):'';
  $('sh-del').style.display=sh?'block':'none';
  const pick=c=>{shc.color=c;drawSw('sh-sw',c,pick)};drawSw('sh-sw',shc.color,pick);
  $('sh').classList.add('on');
}
$('fab').onclick=()=>openSh(null);
$('sh-cancel').onclick=()=>$('sh').classList.remove('on');
$('sh-save').onclick=()=>{
  const name=$('sh-n').value.trim();
  if(!name){alert('Enter a shop name.');return}
  const cur=$('sh-c').value.trim()||'Coin';
  const goals=parseLines($('sh-g').value).map(g=>({id:uid(),name:g.name,amount:g.coin}));
  if(shc.id){Object.assign(SH(shc.id),{name,currency:cur,color:shc.color,goals})}
  else{const s={id:uid(),name,currency:cur,color:shc.color,goals,events:[],created:Date.now()};S.shops.push(s);curShop=s.id;curEv=null;homeView='active'}
  bump();save();$('sh').classList.remove('on');render();
};
$('sh-del').onclick=()=>{
  if(!confirm('Delete this whole shop with all its events?'))return;
  const s=snap();S.shops=S.shops.filter(x=>x.id!==shc.id);curShop=null;curEv=null;
  bump();save();$('sh').classList.remove('on');render();toast('Shop deleted',s);
};
function dupShop(sh){
  const s=snap(),ns=JSON.parse(JSON.stringify(sh));
  let shift=7;
  if(sh.events.length)shift=Math.max(7,Math.ceil((dayDiff(shopStart(sh),shopEnd(sh))+1)/7)*7);
  ns.id=uid();ns.name=sh.name+' (copy)';ns.created=Date.now();
  ns.events.forEach(e=>{
    e.id=uid();
    const a=pd(e.start),b=pd(e.end);a.setDate(a.getDate()+shift);b.setDate(b.getDate()+shift);
    e.start=iso(a);e.end=iso(b);e.done={};e.counters.forEach(k=>{k.cur=0});
  });
  S.shops.push(ns);curShop=ns.id;curEv=null;homeView='active';
  bump();save();render();toast('Shop copied, dates moved forward',s);
  openSh(ns.id);
}

/* ---------- event editor ---------- */
let evc=null;
function openEv(id,base){
  const sh=shopObj(),ev=id?evObj():base;
  let ds=today(),de=iso(new Date(Date.now()+6*864e5));
  if(!ev&&sh.events.length){const l=sh.events[sh.events.length-1];ds=l.start;de=l.end}
  evc={id:id||null,base:base||null,color:ev?ev.color:PAL[sh.events.length%PAL.length]};
  $('ev-t').textContent=id?'Edit event':(base?'New event (copy)':'New event');
  $('ev-n').value=ev?ev.name:'';
  $('ev-s').value=ev?ev.start:ds;
  $('ev-e').value=ev?ev.end:de;
  $('ev-del').style.display=id?'block':'none';
  const pick=c=>{evc.color=c;drawSw('ev-sw',c,pick)};drawSw('ev-sw',evc.color,pick);
  $('ev').classList.add('on');
}
$('ev-cancel').onclick=()=>$('ev').classList.remove('on');
$('ev-save').onclick=()=>{
  const name=$('ev-n').value.trim(),s=$('ev-s').value,e=$('ev-e').value,sh=shopObj();
  if(!name){alert('Enter an event name.');return}
  if(!DATE_RE.test(s)||!DATE_RE.test(e)||e<s){alert('Check the first and last day.');return}
  if(dayDiff(s,e)>=60){alert('An event can be 60 days long at most.');return}
  if(evc.id){
    const ev=evObj();Object.assign(ev,{name,color:evc.color,start:s,end:e});purge(ev);selDay=clampDay(ev);
  }else{
    const ev=evc.base||{id:uid(),cats:[],counters:[],done:{},created:Date.now()};
    Object.assign(ev,{name,color:evc.color,start:s,end:e});
    sh.events.push(ev);curEv=ev.id;selDay=clampDay(ev);
  }
  bump();save();$('ev').classList.remove('on');render();
};
$('ev-del').onclick=()=>{
  if(!confirm('Delete this event?'))return;
  const s=snap(),sh=shopObj();sh.events=sh.events.filter(e=>e.id!==evc.id);curEv=null;
  bump();save();$('ev').classList.remove('on');render();toast('Event deleted',s);
};
function dupEv(ev){
  const base=JSON.parse(JSON.stringify(ev));
  Object.assign(base,{id:uid(),name:ev.name+' (copy)',done:{},created:Date.now()});
  base.counters.forEach(k=>{k.cur=0});
  openEv(null,base);
}

/* ---------- sub-category editor ---------- */
let ctc=null;
function openCt(id){
  const ev=evObj(),c=id&&ev.cats.find(x=>x.id===id);
  ctc={id:id||null,type:c?c.type:'once',color:c?c.color:PAL[ev.cats.length%PAL.length]};
  $('ct-t').textContent=c?'Edit sub-category':'New sub-category';
  $('ct-n').value=c?c.name:'';
  $('ct-r').value=c?c.rows.map(r=>r.name+' = '+r.coin).join('\n'):'';
  $('ct-del').style.display=c?'block':'none';
  drawCtTy();
  const pick=x=>{ctc.color=x;drawSw('ct-sw',x,pick)};drawSw('ct-sw',ctc.color,pick);
  $('ct').classList.add('on');
}
function drawCtTy(){document.querySelectorAll('#ct-ty button').forEach(b=>b.classList.toggle('on',b.dataset.t===ctc.type))}
$('ct-ty').onclick=e=>{const b=e.target.closest('button');if(b){ctc.type=b.dataset.t;drawCtTy()}};
$('ct-cancel').onclick=()=>$('ct').classList.remove('on');
function mergeRows(old,nw){
  const used=new Set(),res=new Array(nw.length);
  nw.forEach((r,i)=>{const o=old.find(x=>!used.has(x.id)&&x.name.toLowerCase()===r.name.toLowerCase());if(o){used.add(o.id);res[i]={id:o.id,name:r.name,coin:r.coin}}});
  nw.forEach((r,i)=>{if(res[i])return;const o=old[i];if(o&&!used.has(o.id)){used.add(o.id);res[i]={id:o.id,name:r.name,coin:r.coin}}else res[i]={id:uid(),name:r.name,coin:r.coin}});
  return res;
}
$('ct-save').onclick=()=>{
  const name=$('ct-n').value.trim();
  if(!name){alert('Enter a name.');return}
  const ev=evObj(),rows=parseLines($('ct-r').value);
  if(ctc.id){const c=ev.cats.find(x=>x.id===ctc.id);Object.assign(c,{name,type:ctc.type,color:ctc.color,rows:mergeRows(c.rows,rows)})}
  else ev.cats.push({id:uid(),name,type:ctc.type,color:ctc.color,rows:mergeRows([],rows)});
  purge(ev);bump();save();$('ct').classList.remove('on');render();
};
$('ct-tpl').onclick=()=>{
  const name=$('ct-n').value.trim();
  if(!name){alert('Enter a name first.');return}
  const rows=parseLines($('ct-r').value);
  if(!rows.length){alert('Add at least one task.');return}
  const ex=S.tpl.find(t=>t.name.toLowerCase()===name.toLowerCase());
  if(ex){if(!confirm('"'+ex.name+'" template exists. Overwrite it?'))return;Object.assign(ex,{name,type:ctc.type,color:ctc.color,rows})}
  else S.tpl.push({id:uid(),name,type:ctc.type,color:ctc.color,rows});
  bump();save();toast('Template saved',null,2500);
};
$('ct-del').onclick=()=>{
  if(!confirm('Delete this sub-category?'))return;
  const s=snap(),ev=evObj();
  ev.cats=ev.cats.filter(c=>c.id!==ctc.id);purge(ev);
  bump();save();$('ct').classList.remove('on');render();toast('Sub-category deleted',s);
};

/* ---------- template picker ---------- */
function openTp(){
  $('tp-list').innerHTML=S.tpl.length?S.tpl.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(t=>
    `<div class="ti" data-id="${esc(t.id)}"><i class="dot" style="background:${t.color}"></i><div class="hm"><b>${esc(t.name)}</b><small>${t.type==='daily'?'Daily':'Once'} · ${t.rows.length} tasks · ${fmt(t.rows.reduce((a,r)=>a+r.coin,0))}</small></div></div>`).join('')
    :'<div class="msg" style="margin:10px 0">No templates yet. Build a sub-category and tap "Save as template".</div>';
  $('tp').classList.add('on');
}
$('tp-list').onclick=e=>{
  const r=e.target.closest('.ti');if(!r)return;
  const t=S.tpl.find(x=>x.id===r.dataset.id),ev=evObj();if(!t||!ev)return;
  const c={id:uid(),name:t.name,type:t.type,color:t.color,rows:t.rows.map(x=>({id:uid(),name:x.name,coin:x.coin}))};
  ev.cats.push(c);bump();save();$('tp').classList.remove('on');render();openCt(c.id);
};
$('tp-new').onclick=()=>{$('tp').classList.remove('on');openCt(null)};
$('tp-close').onclick=()=>$('tp').classList.remove('on');

/* ---------- counter editor ---------- */
let cnId=null;
function openCn(id){
  const k=id&&evObj().counters.find(x=>x.id===id);cnId=id||null;
  $('cn-t').textContent=k?'Edit counter':'New counter';
  $('cn-n').value=k?k.name:'';$('cn-c').value=k?k.cur:'0';$('cn-g').value=k&&k.target?k.target:'';
  $('cn-del').style.display=k?'block':'none';
  $('cn').classList.add('on');
}
$('cn-cancel').onclick=()=>$('cn').classList.remove('on');
$('cn-save').onclick=()=>{
  const name=$('cn-n').value.trim();
  if(!name){alert('Enter a name.');return}
  const c=Math.max(0,Math.round(num($('cn-c').value)||0)),g=Math.max(0,Math.round(num($('cn-g').value)||0)),ev=evObj();
  if(cnId){Object.assign(ev.counters.find(x=>x.id===cnId),{name,cur:c,target:g})}
  else ev.counters.push({id:uid(),name,cur:c,target:g});
  bump();save();$('cn').classList.remove('on');render();
};
$('cn-del').onclick=()=>{
  const s=snap(),ev=evObj();ev.counters=ev.counters.filter(x=>x.id!==cnId);
  bump();save();$('cn').classList.remove('on');render();toast('Counter deleted',s);
};

/* ---------- settings, backup ---------- */
function renderSt(){
  $('st-tpl').innerHTML=S.tpl.length?S.tpl.map(t=>`<div class="ti"><i class="dot" style="background:${t.color}"></i><div class="hm"><b>${esc(t.name)}</b><small>${t.type==='daily'?'Daily':'Once'} · ${t.rows.length} tasks</small></div><button class="sm" data-a="ren" data-id="${esc(t.id)}">Rename</button><button class="sm d" data-a="del" data-id="${esc(t.id)}">Delete</button></div>`).join('')
    :'<div class="msg" style="margin:10px 0">No templates yet.</div>';
}
$('gear').onclick=()=>{renderSt();$('st').classList.add('on')};
$('st-close').onclick=()=>$('st').classList.remove('on');
$('st').addEventListener('click',e=>{
  const b=e.target.closest('.sm');if(!b)return;
  const t=S.tpl.find(x=>x.id===b.dataset.id);if(!t)return;
  if(b.dataset.a==='ren'){
    const n=(prompt('Rename template:',t.name)||'').trim();
    if(!n||n===t.name)return;
    if(S.tpl.some(x=>x.id!==t.id&&x.name.toLowerCase()===n.toLowerCase())){alert('A template with this name already exists.');return}
    t.name=n;bump();save();renderSt();
  }else{
    const s=snap();S.tpl=S.tpl.filter(x=>x.id!==t.id);bump();save();renderSt();toast('Template deleted',s);
  }
});
$('st-exp').onclick=async()=>{
  const name='quest-'+today()+'.json';
  const file=new File([JSON.stringify({version:2,shops:S.shops,tpl:S.tpl},null,2)],name,{type:'application/json'});
  try{
    if(navigator.canShare&&navigator.canShare({files:[file]}))await navigator.share({files:[file],title:'Gaben Quest backup'});
    else{const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;a.click()}
    L.setItem(CNT,0);banner();
  }catch(e){}
};
$('st-imp').onclick=()=>$('file').click();
$('file').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  try{
    const d=JSON.parse(await f.text());
    if(!d||(!Array.isArray(d.shops)&&!Array.isArray(d.events)))throw 0;
    const n=normalize(d);
    if(!confirm('Replace ALL current data with this backup?\n'+n.shops.length+' shops, '+n.tpl.length+' templates.'))return;
    const s=snap();S=n;curShop=null;curEv=null;
    L.setItem(CNT,0);save();$('st').classList.remove('on');render();toast('Backup restored',s,12000);
  }catch(err){alert('Invalid file.')}
  e.target.value='';
};

/* ---------- start ---------- */
document.addEventListener('visibilitychange',()=>{if(!document.hidden){const ev=evObj();if(ev)selDay=clampDay(ev);render()}});
if(navigator.storage&&navigator.storage.persist)navigator.storage.persist();
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
render();
