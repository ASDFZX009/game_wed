/* =========================================================
   AWS Fishing — main game logic
   ========================================================= */
(function(){
const G=GFX, S=SCENE, I=INV, D=DATA, A=AUDIO;
const $=id=>document.getElementById(id);
const stage=$('stage'), cv=$('cv'), ctx=cv.getContext('2d'); ctx.imageSmoothingEnabled=false;
const fxc=$('fx').getContext('2d'); fxc.imageSmoothingEnabled=false; // top layer above DOM panels (dragged / flying fish)
const SAVE_KEY='awsfishing.save.v3';
const C=G.CELL;
const PEND={x:236,y:110};
const rand=(a,b)=>a+Math.random()*(b-a);

const newSkins=()=>({duck:['classic'],boat:['wood'],duckOn:'classic',boatOn:'wood'});
const itemPiece=id=>({f:'it_'+id,rot:0,v:D.FISH_BY_ID['it_'+id].val,gx:0,gy:0});
const starterKit=()=>{ st.inv.autoPlace(itemPiece('bandage')); st.inv.autoPlace(itemPiece('bandage')); };

const st = window.ST = {
  scene:'title', theme:'dock', zoneIdx:0,
  coins:40, hp:100, upg:{hp:0,storage:0,rod:0,line:0,book:0,boat:0}, skins:newSkins(), evac:null, ended:false,
  inv:new I.Inventory(), pending:null, drag:null, selected:null,
  fishing:null, event:null, nextEvent:30, shake:0, flash:0, redFlash:0, rodAng:-0.85, rodBend:0,
  stats:{caught:0,correct:0,wrong:0,earned:0,dex:{}}, trans:null, fade:0, quiz:null, casts:0,
};
const maxHp=()=>100+25*st.upg.hp;

/* ------------------------------------------------------------------ */
/* Persistence                                                         */
/* ------------------------------------------------------------------ */
function save(){ try{ localStorage.setItem(SAVE_KEY, JSON.stringify({ coins:st.coins, upg:st.upg, skins:st.skins, ended:st.ended, stats:st.stats, casts:st.casts,
  pieces:st.inv.pieces.map(p=>({f:p.f,rot:p.rot,gx:p.gx,gy:p.gy,v:p.v})) })); }catch(e){} }
function load(){ try{ const raw=localStorage.getItem(SAVE_KEY); if(!raw) return false; const s=JSON.parse(raw);
  st.coins=s.coins|0; Object.assign(st.upg,s.upg||{}); st.skins=Object.assign(newSkins(),s.skins||{}); st.ended=!!s.ended; Object.assign(st.stats,s.stats||{}); st.stats.dex=st.stats.dex||{}; st.casts=s.casts||0;
  st.inv=new I.Inventory(); st.inv.setLevel(st.upg.storage);
  (s.pieces||[]).forEach(p=>{ const def=D.FISH_BY_ID[p.f]; if(!def) return; p.rot=(p.rot|0)%4;
    if(st.inv.canPlace(p,p.gx,p.gy,p.rot)) st.inv.add(p);
    else if(st.inv.autoPlace(p)) {}                                  // รูปทรงปลาเปลี่ยน/เซฟเก่า: หาที่ใหม่ให้
    else if(!def.item){ st.coins+=p.v|0; } });                       // ไม่มีที่เลย: ขายให้แทน ไม่ให้ปลาหาย
  st.hp=maxHp(); return true; }catch(e){ return false; } }
function hasSave(){ try{ return !!localStorage.getItem(SAVE_KEY); }catch(e){ return false; } }

/* ------------------------------------------------------------------ */
/* Layout / scaling (auto-rotates on portrait phones)                  */
/* ------------------------------------------------------------------ */
let rotated=false;
function fit(){
  const w=window.innerWidth, h=window.innerHeight;
  rotated = h>w*1.1;
  if(rotated){ const s=Math.min(h/960, w/540); stage.style.transform=`translate(-50%,-50%) rotate(90deg) scale(${s})`; }
  else { const s=Math.min(w/960, h/540); stage.style.transform=`translate(-50%,-50%) scale(${s})`; }
}
window.addEventListener('resize',fit); window.addEventListener('orientationchange',()=>setTimeout(fit,200)); fit();
function toLogical(e){
  const r=cv.getBoundingClientRect();
  if(rotated) return { x:(e.clientY-r.top)/r.height*480, y:(1-(e.clientX-r.left)/r.width)*270 };
  return { x:(e.clientX-r.left)/r.width*480, y:(e.clientY-r.top)/r.height*270 };
}

/* ------------------------------------------------------------------ */
/* DOM helpers                                                          */
/* ------------------------------------------------------------------ */
function buildFrames(){
  const f=G.canvas(24,24), c=f.ctx;
  const wood=['#1a100a','#c99a62','#9a6c42','#8a5e38','#7a5230','#5c3c22','#1a100a','#8a6a48'];
  for(let y=0;y<24;y++) for(let x=0;x<24;x++){ const e=Math.min(x,y,23-x,23-y); if(e>7) continue; let col=wood[e];
    if(e>1&&e<5){ const along=(y===e||y===23-e)?x:y; if((along*5+e*3)%11<2) col='#6a4428'; }
    G.px(c,x,y,col); }
  const brass=["kkkkkkk","kyyyyyk","kywYYyk","kyYkkkk","kyYk...","kyyk...","kkkk..."], pal={k:'#2a1a06',y:'#e8b848',Y:'#a87820',w:'#fff2b8'};
  [[0,0,false,false],[17,0,true,false],[0,17,false,true],[17,17,true,true]].forEach(([ox,oy,fx,fy])=>{
    brass.forEach((row,r)=>{ for(let k=0;k<7;k++){ const col=pal[row[k]]; if(col) G.px(c,ox+(fx?6-k:k),oy+(fy?6-r:r),col); } }); });
  document.documentElement.style.setProperty('--frame',`url(${f.toDataURL()})`);
  const p=G.canvas(64,64), q=p.ctx; G.rect(q,0,0,64,64,'#ecdcb4');
  const rnd=G.rng(9); for(let n=0;n<260;n++) G.rect(q,Math.floor(rnd()*64),Math.floor(rnd()*64),rnd()<0.2?2:1,1, rnd()<0.6?'#e0cc9e':'#f4e8c8');
  document.documentElement.style.setProperty('--paper',`url(${p.toDataURL()})`);
}
function setIcons(root){ (root||document).querySelectorAll('img[data-icon]').forEach(img=>{ img.src=G.iconURL(img.dataset.icon,3); }); }
function toast(msg,cls,dur){ const d=document.createElement('div'); d.className='toast '+(cls||''); d.innerHTML=msg; $('toasts').appendChild(d);
  if(dur) d.style.animation=`toastIn .2s steps(3),toastOut .3s ${dur}s forwards`; setTimeout(()=>d.remove(), ((dur||1.9)+0.4)*1000);
  while($('toasts').children.length>4) $('toasts').firstChild.remove(); }
function floatText(txt,lx,ly,col){ const d=document.createElement('div'); d.className='float'; d.textContent=txt; d.style.left=(lx*2)+'px'; d.style.top=(ly*2)+'px'; d.style.color=col||'#fff'; $('floats').appendChild(d); setTimeout(()=>d.remove(),1200); }
function stars(n){ return '★'.repeat(n); }
const vib=(ms)=>{ try{ navigator.vibrate&&navigator.vibrate(ms); }catch(e){} };

/* ------------------------------------------------------------------ */
/* HUD                                                                  */
/* ------------------------------------------------------------------ */
let hudCache={};
function updateHud(){
  const hp=Math.max(0,Math.ceil(st.hp)), mh=maxHp();
  if(hudCache.hp!==hp||hudCache.mh!==mh){ hudCache.hp=hp; hudCache.mh=mh; $('hpFill').style.width=(hp/mh*100)+'%'; $('hpText').textContent=hp; }
  if(hudCache.coins!==st.coins){ hudCache.coins=st.coins; $('coins').textContent=st.coins; refreshDock(); }
  const low = st.scene==='sea' && st.hp/mh<0.25; stage.classList.toggle('low',low);
  if(st.scene==='dock'){ const cb=comboCalc(), v=cb.total, key=v+':'+cb.bonus; if(hudCache.sv!==key){ hudCache.sv=key; $('sellVal').innerHTML=cb.n?`(${v}${cb.bonus?` <span style="color:#fff3a0">🔥+${cb.bonus}</span>`:''})`:''; $('btnSellAll').disabled=!cb.n; } }
  // event banner
  if(st.event){ $('evBar').style.width=(st.event.left/st.event.dur*100)+'%'; }
}
function drawPortrait(t){ const p=$('portrait'), c=p.getContext('2d'); c.imageSmoothingEnabled=false; c.fillStyle='#14121a'; c.fillRect(0,0,24,28);
  const hurt=st.redFlash>0; S.drawDuck(c,4,3+Math.round(Math.sin(t*2)*0.6),(t%4)<0.12); if(hurt){ c.globalCompositeOperation='source-atop'; c.fillStyle='rgba(255,40,40,.5)'; c.fillRect(0,0,24,28); c.globalCompositeOperation='source-over'; } }

/* ------------------------------------------------------------------ */
/* Dock: shop + upgrades                                                */
/* ------------------------------------------------------------------ */
function buildDock(){
  const si=$('shopItems'); si.innerHTML='';
  D.ITEMS.forEach(it=>{ const d=document.createElement('div'); d.className='shopItem'; d.title=`${it.name} — ${it.desc}`;
    d.innerHTML=`<span class="cnt" data-cnt="${it.id}"></span><img src="${G.iconURL(it.icon,3)}" alt=""><span class="nm">${it.name}</span><span class="pr">${it.price}</span>`;
    d.addEventListener('click',()=>buyItem(it)); d.addEventListener('pointerenter',()=>showTip(`<b>${it.name}</b> — ${it.desc} · <span class="st">${it.price} G</span>`)); d.addEventListener('pointerleave',hideTip);
    si.appendChild(d); });
  const ul=$('upgList'); ul.innerHTML='';
  D.UPGRADES.forEach(u=>{ const d=document.createElement('div'); d.className='upg'; d.dataset.id=u.id;
    d.innerHTML=`<img src="${G.iconURL(u.icon,3)}" alt=""><div><div class="un">${u.name}</div><div class="pips"></div></div><div class="uc"></div>`;
    d.addEventListener('click',()=>buyUpgrade(u)); d.addEventListener('pointerenter',()=>showTip(`<b>${u.name}</b> — ${u.desc(st.upg[u.id])}`)); d.addEventListener('pointerleave',hideTip);
    ul.appendChild(d); });
  refreshDock();
}
function refreshDock(){
  document.querySelectorAll('[data-cnt]').forEach(el=>{ const n=st.inv.count(el.dataset.cnt); el.textContent=n?('x'+n):''; });
  document.querySelectorAll('.upg').forEach(el=>{ const u=D.UPGRADES.find(x=>x.id===el.dataset.id), l=st.upg[u.id];
    el.querySelector('.pips').innerHTML=Array.from({length:u.max},(_,i)=>`<i class="${i<l?'on':''}"></i>`).join('');
    const uc=el.querySelector('.uc'); if(l>=u.max){ uc.textContent='MAX'; uc.className='uc max'; } else { uc.innerHTML=`<img src="${G.iconURL('coin',2)}" style="width:14px;height:14px;vertical-align:-2px"> ${u.cost[l]}`; uc.className='uc'; }
    el.classList.toggle('cant', l<u.max && st.coins<u.cost[l]); });
  buildItemBar(); updateSkinBtn();
}
function buyItem(it){ A.init();
  if(st.coins<it.price){ toast('เหรียญไม่พอ!','bad'); A.sfx('deny'); return; }
  if(!st.inv.autoPlace(itemPiece(it.id))){ toast('กระเป๋าเต็ม! ขายปลาหรือจัดใหม่ก่อน','bad'); A.sfx('deny'); return; }
  st.coins-=it.price; A.sfx('buy'); toast(`ซื้อ ${it.name} ใส่กระเป๋าแล้ว`,'good'); refreshDock(); save(); }
function buyUpgrade(u){ A.init(); const l=st.upg[u.id];
  if(l>=u.max){ toast('อัปเกรดสูงสุดแล้ว'); return; }
  if(st.coins<u.cost[l]){ toast('เหรียญไม่พอ!','bad'); A.sfx('deny'); return; }
  st.coins-=u.cost[l]; st.upg[u.id]++; A.sfx('levelup');
  if(u.id==='storage') st.inv.setLevel(st.upg.storage);
  if(u.id==='hp') st.hp=maxHp();
  toast(`${u.name} → Lv.${st.upg[u.id]}`,'gold'); showTip(`<b>${u.name}</b> — ${u.desc(st.upg[u.id])}`); refreshDock(); save(); }
function showTip(html){ const t=$('tip'); t.innerHTML=html; t.style.display='block'; }
function hideTip(){ $('tip').style.display='none'; }

/* ------------------------------------------------------------------ */
/* Sea: item bar                                                        */
/* ------------------------------------------------------------------ */
function buildItemBar(){ const bar=$('itemBar'); bar.innerHTML='';
  D.ITEMS.forEach(it=>{ const n=st.inv.count(it.id); const d=document.createElement('div'); d.className='itm'+(n?'':' zero'); d.dataset.id=it.id; d.title=`${it.name} — ${it.desc}`;
    d.innerHTML=`<img src="${G.iconURL(it.icon,3)}" alt=""><b>${n}</b>`; d.addEventListener('pointerdown',e=>{ e.stopPropagation(); useItem(it); }); bar.appendChild(d); });
  markNeeded(); }
function markNeeded(){ document.querySelectorAll('.itm').forEach(el=>{ const it=D.ITEM_BY_ID[el.dataset.id]; el.classList.toggle('need', !!(st.event && it.cures.includes(st.event.id) && st.inv.count(it.id)>0)); }); }
function useItem(it){ A.init(); if(st.scene!=='sea') return;
  if(!st.inv.count(it.id)){ toast(`ไม่มี ${it.name} — ซื้อได้ที่ท่าเรือ`,'bad'); A.sfx('deny'); return; }
  const cures = st.event && it.cures.includes(st.event.id);
  if(!cures && (!it.heal || st.hp>=maxHp())){ toast(it.heal?'HP เต็มแล้ว':'ยังไม่จำเป็นต้องใช้ตอนนี้','bad'); A.sfx('deny'); return; }
  const used=st.inv.pieces.filter(p=>p.f==='it_'+it.id).pop(); st.inv.remove(used); if(st.selected===used) selectPiece(null);
  if(it.heal){ const h=Math.min(it.heal, maxHp()-st.hp); st.hp+=h; if(h>0){ floatText('+'+Math.round(h),330,150,'#9af09a'); A.sfx('heal'); } }
  if(cures){ const ev=st.event; endEvent(true);
    if(it.id==='flare'){ A.sfx('flare'); st.flash=0.6; for(let i=0;i<30;i++) S.addP({x:st.boatPos.x+20,y:st.boatPos.y-30,vx:rand(-60,60),vy:rand(-90,-20),g:80,life:1.2,max:1.2,col:i%2?'#ffe066':'#ff7a3a',fade:true}); }
    toast(`${it.name}: ${ev.def.name.replace('!','')} หายไปแล้ว`,'good'); }
  buildItemBar(); save(); }

/* ------------------------------------------------------------------ */
/* Scenes & transitions                                                 */
/* ------------------------------------------------------------------ */
/* ------------------------------------------------------------------ */
/* Skins: เป้าหมายของเกม                                                 */
/* ------------------------------------------------------------------ */
const skinTotal=()=>D.SKINS.duck.length+D.SKINS.boat.length;
const skinOwned=()=>st.skins.duck.length+st.skins.boat.length;
function updateSkinBtn(){ $('btnSkin').textContent=`🦆 สกิน ${skinOwned()}/${skinTotal()}`; }
function skinPreview(kind,k){ const cv=G.canvas(34,24), c=cv.ctx;
  if(kind==='duck') S.drawDuck(c,8,3,false,k.id);
  else { G.rect(c,3,13,28,2,k.trim); G.rect(c,4,15,26,3,k.a); G.rect(c,6,18,22,2,k.line); G.rect(c,8,20,18,2,k.b); if(k.head){ G.rect(c,25,6,6,6,k.a); G.rect(c,26,11,3,3,k.a); G.rect(c,31,9,3,2,'#f28a22'); G.px(c,29,8,'#14101a'); } }
  return cv.toDataURL(); }
function openSkins(){
  const row=kind=>`<div class="skinRow">`+D.SKINS[kind].map(k=>{ const own=st.skins[kind].includes(k.id), on=st.skins[kind+'On']===k.id;
    return `<button class="skin ${on?'on':''} ${!own&&st.coins<k.price?'cant':''}" data-kind="${kind}" data-id="${k.id}"><img src="${skinPreview(kind,k)}" alt=""><span>${k.name}</span><b>${on?'ใช้อยู่':own?'เลือก':k.price+' G'}</b></button>`; }).join('')+`</div>`;
  message(`ร้านสกินของเถ้าแก่กบ (${skinOwned()}/${skinTotal()})`, `<div class="c">เหรียญ <b style="color:#ffd860">${st.coins} G</b></div>`+row('duck')+row('boat'), [['ปิด','']]);
  document.querySelectorAll('#msgBody .skin').forEach(b=>b.addEventListener('click',()=>pickSkin(b.dataset.kind,b.dataset.id)));
}
function pickSkin(kind,id){ const k=D.SKINS[kind].find(x=>x.id===id);
  if(!st.skins[kind].includes(id)){
    if(st.coins<k.price){ toast(`ขาดอีก ${k.price-st.coins} G`,'bad'); A.sfx('deny'); return; }
    st.coins-=k.price; st.skins[kind].push(id); A.sfx('levelup'); toast(`ได้ ${k.name} แล้ว!`,'gold'); }
  st.skins[kind+'On']=id; updateSkinBtn(); save(); closeModal('msgModal');
  if(!st.ended && skinOwned()===skinTotal()){ st.ended=true; save(); ending(); } else openSkins(); }
function ending(){ message('ราชาเป็ดแห่งท่าเรือ 👑', `<div class="c">ทะเลกว้างใหญ่ยังรออยู่อีกมาก<br>และทุกคนที่ท่าเรือรู้แล้วว่า เป็ดตัวหนึ่งเก่งขึ้นได้ด้วย<b>ความรู้</b><br><br>ตอบถูก <b style="color:#9af09a">${st.stats.correct}</b> ครั้ง · ผิด <b style="color:#ff8a7a">${st.stats.wrong}</b> ครั้ง · จับปลา <b>${st.stats.caught}</b> ตัว</div>`, [['เล่นต่อ','go']]); }
function story(){ message('ยินดีต้อนรับสู่ทะเลแห่งความรู้', `<div class="c">คุณคือเป็ดน้อยนักตกปลา กับเรือไม้ลำเล็กหนึ่งลำ<br>เถ้าแก่กบรับซื้อปลา และมี<b style="color:#ffd860">สกินเป็ดกับเรือสุดเก๋</b>รออยู่<br><br>ปลาจะยอมขึ้นเรือก็ต่อเมื่อคุณ<b>ตอบคำถาม AWS</b> ได้<br>ยิ่งตอบถูก ยิ่งได้ปลาตัวใหญ่ ยิ่งได้เหรียญเยอะ<br><br>สะสมสกินให้ครบ แล้วเป็นราชาเป็ดแห่งท่าเรือ</div>`, [['ออกเดินทาง','go',howTo]]); }

/* ------------------------------------------------------------------ */
/* Evacuation: กลับท่าเรือต้องรอดจนนับถอยหลังหมด                          */
/* ------------------------------------------------------------------ */
function setEvacBtn(){ const b=$('btnExtract'); b.innerHTML = st.evac ? `✕ ยกเลิก <b>${Math.ceil(st.evac.left)}</b>` : '<b>◀</b> กลับท่าเรือ'; b.classList.toggle('evac',!!st.evac); }
function toggleEvac(){ if(st.quiz||st.dying||st.scene!=='sea'||st.trans) return;
  if(st.evac){ st.evac=null; setEvacBtn(); toast('ยกเลิกการอพยพ'); return; }
  resetLine(); st.spaceCharge=false; st.chargePid=null;
  st.evac={left:5+st.zoneIdx*2, beep:0}; setEvacBtn(); toast('เร่งเครื่องกลับ! เอาตัวรอดให้ได้','big',1.6); A.sfx('sail'); }
function updateEvac(dt){ const e=st.evac; if(!e) return; const before=Math.ceil(e.left); e.left-=dt;
  if(e.left<=0){ st.evac=null; setEvacBtn(); transition(()=>goDock('extract'),0.6); return; }
  if(Math.ceil(e.left)!==before){ A.sfx('tick'); setEvacBtn(); } }

function setSceneClass(){ hideTip(); stage.classList.remove('scene-dock','scene-sea','scene-title'); stage.classList.add('scene-'+st.scene);
  const dz=$('dropZone'); const sell=st.scene==='dock'; dz.classList.toggle('sell',sell); $('dropIcon').src=G.iconURL(sell?'coin':'trash',3); $('dropTxt').textContent=sell?'ลากมาขาย':'ลากมาทิ้ง'; dz.style.display=st.scene==='title'?'none':'flex'; }
function transition(mid,dur){ st.trans={t:0,dur:dur||0.45,mid,phase:'out'}; }
function goDock(reason){
  st.scene='dock'; st.theme='dock'; st.evac=null; setEvacBtn(); st.fishing=null; st.event=null; st.rodAng=-1.35; st.rodBend=0; S.waveAmp=1; A.setStorm(false);
  if(st.pending){ if(!st.inv.autoPlace(st.pending)){ const v=st.pending.v; st.coins+=v; st.stats.earned+=v; toast(`กระเป๋าเต็ม ขายปลาที่ถืออยู่ให้เลย +${v} G`,'gold'); } st.pending=null; }
  st.hp=maxHp(); setSceneClass(); $('eventBanner').classList.remove('on'); refreshDock(); save();
  if(reason==='extract'){ toast('กลับถึงท่าเรือ — HP เต็มแล้ว','good'); if(st.inv.fish().length) sellAll(); }
}
function goSea(zi){
  const z=D.ZONES[zi]; st.zoneIdx=zi; st.scene='sea'; st.theme=z.theme; st.event=null; st.evac=null; setEvacBtn(); st.nextEvent=rand(z.ev[0],z.ev[1])*0.8;
  st.fishing={state:'idle',power:0,dir:1}; st.rodAng=-0.85; S.waveAmp = z.theme==='storm'?2:1; A.setStorm(z.theme==='storm');
  setSceneClass(); buildItemBar();
  $('zoneTitle').innerHTML=`${z.name} <span style="color:#f6c040">${'★'.repeat(Math.min(5,zi+1))}</span><small>${z.en} · HP −${z.drain}/วิ</small>`;
  $('hint').style.opacity = st.casts<6 ? 1 : 0;
  toast(z.name,'big',2.2); A.sfx('sail');
}

/* ------------------------------------------------------------------ */
/* Map / zone select                                                    */
/* ------------------------------------------------------------------ */
function openMap(){
  const list=$('zoneList'); list.innerHTML='';
  D.ZONES.forEach((z,i)=>{ const locked=st.upg.boat<z.boat; const row=document.createElement('div'); row.className='zone'+(locked?' locked':'');
    const th=G.canvas(96,54); const L=S.theme(z.theme); th.ctx.drawImage(L.sky,0,0,480,148,0,0,96,30); th.ctx.drawImage(L.far,0,0,480,148,0,0,96,30); th.ctx.drawImage(L.sea,0,0,480,54,0,30,96,11); th.ctx.drawImage(L.under,0,0,480,70,0,40,96,14);
    const sw=z.starW, tot=sw.reduce((a,b)=>a+b,0);
    const chance=sw.map((w,k)=>w?`<span>${k+1}★ ${Math.round(w/tot*100)}%</span>`:'').join('');
    row.innerHTML=`<div></div><div><div class="zn">${z.name}<small>${z.en}</small></div><div class="zs">${chance}<span class="d">HP −${z.drain}/วิ</span><span>ราคา ×${z.mul}</span></div></div><div></div>`;
    row.children[0].appendChild(th);
    const b=document.createElement('button'); b.className='btn '+(locked?'':'go'); b.innerHTML= locked?`🔒 เรือ Lv.${z.boat}`:'ออกเรือ ▶'; b.disabled=locked;
    b.addEventListener('click',()=>{ A.sfx('click'); closeModal('mapModal'); transition(()=>goSea(i),0.6); });
    row.children[2].appendChild(b); list.appendChild(row); });
  openModal('mapModal');
}
function openModal(id){ $(id).classList.add('on'); }
function closeModal(id){ $(id).classList.remove('on'); }
document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>{ A.sfx('click'); closeModal(b.dataset.close); }));

function message(title,body,btns){ $('msgTitle').innerHTML=title; $('msgBody').innerHTML=body; const bb=$('msgBtns'); bb.innerHTML='';
  btns.forEach(([label,cls,fn])=>{ const b=document.createElement('button'); b.className='btn '+(cls||''); b.innerHTML=label; b.addEventListener('click',()=>{ A.sfx('click'); closeModal('msgModal'); fn&&fn(); }); bb.appendChild(b); });
  openModal('msgModal'); }
function howTo(){ message('วิธีเล่น',`<ul>
  <li><b>คอมโบขาย</b> ปลาชนิดเดียวกัน 2/3/4+ ตัว โบนัส +10/25/50% · ขายหลายชนิดพร้อมกัน 3/4/5/6+ ชนิด +10/20/35/50% (ใช้ตอนกลับท่าเรือหรือกด ขายทั้งหมด)</li>
  <li><b>ออกเรือ</b> เลือกน่านน้ำ — ยิ่งไกล ปลายิ่งหายาก ราคาดี แต่คำถามยากและอันตรายขึ้น</li>
  <li><b>กดค้าง</b> เพื่อเหวี่ยงเบ็ด ปล่อยเมื่อแรงพอดี แล้ว<b>แตะ</b>ทันทีเมื่อทุ่นจม <span style="color:#ff6a4a">!</span></li>
  <li>ปลาติดเบ็ดแล้วต้อง<b>ตอบคำถาม</b>ก่อน <b>เกจแรงดิ้นหนี</b> หมด — ตอบผิดเกจจะลดฮวบ</li>
  <li>ปลา ★1 = ถูก/ผิด · ★2+ = 4 ตัวเลือก · ★3+ ต้องตอบถูกหลายข้อ</li>
  <li>ลากปลาใส่<b>กระเป๋า</b>ด้านซ้าย หมุนด้วย คลิกขวา / ปุ่ม R / แตะที่ปลา (มือถือ: แตะนิ้วที่สองระหว่างลาก)</li>
  <li>กลางทะเล <b>HP ลดลงตลอดเวลา</b> และมีอีเวนต์อันตราย ใช้ไอเท็มเอาตัวรอด แล้ว<b>กลับท่าเรือ</b>ก่อน HP หมด (กดกลับแล้วต้องรอดจนนับถอยหลังจบ) — ถ้าหมดสติ ของในกระเป๋าหายหมด!</li>
  <li>ปลาบางชนิดมี<b>ฟองกินที่เพิ่ม</b> (ปักเป้า ปลาสลิดหิน มอเรย์ ปลาเก๋า ฉลาม) ฟองคือช่องว่างที่ต้องเว้นไว้ แต่ปลาพวกนี้ขายแพงกว่า</li>
  <li>ไอเท็ม<b>กินช่องกระเป๋า</b>เหมือนปลา เลือกให้ดีว่าจะพกอะไร</li>
  <li>ใต้กระเป๋ามีปุ่ม <b>หมุน</b> · <b>จัดให้</b> (เรียงของให้ประหยัดที่) · <b>ขาย/ใช้/ทิ้ง</b> ของที่เลือก — ลากเข้ากระเป๋าแล้วเกมจะดูดเข้าช่องที่ใกล้ที่สุดให้</li>
  <li>ขายปลาที่ท่าเรือ แล้วอัปเกรด HP กระเป๋า คันเบ็ด สายเบ็ด ตำรา และเรือ แล้วสะสม<b>สกินเป็ดกับเรือ</b>ให้ครบ</li></ul>`,[['เข้าใจแล้ว','go']]); }

/* ------------------------------------------------------------------ */
/* Fishing                                                              */
/* ------------------------------------------------------------------ */
function rollFish(power){
  const zi=st.zoneIdx, z=D.ZONES[zi]; const w=z.starW.slice(); const tot=w.reduce((a,b)=>a+b,0); let r=Math.random()*tot, star=1;
  for(let i=0;i<5;i++){ if(r<w[i]){ star=i+1; break; } r-=w[i]; }
  if(star<5 && w[star]>0 && Math.random()<power*0.18) star++; // perfect cast bonus
  for(let s=star;s>=1;s--){ let pool=D.FISH.filter(f=>f.star===s && f.z[0]<=zi && f.z[1]>=zi); if(!pool.length) pool=D.FISH.filter(f=>f.star===s); if(pool.length) return pool[Math.floor(Math.random()*pool.length)]; }
  return D.FISH[0];
}
function startCharge(){ const f=st.fishing; if(!f||f.state!=='idle'||st.evac) return;
  if(st.pending){ toast('เก็บปลาใส่กระเป๋า หรือทิ้งก่อนนะ','bad'); A.sfx('deny'); return; }
  f.state='charge'; f.power=0; f.dir=1; }
function releaseCast(){ const f=st.fishing; if(!f||f.state!=='charge') return; const tip=st.rodTip||{x:400,y:150};
  const tx=Math.min(472, tip.x+14+f.power*40); const T=0.6; const vy=-70; const g=2*(S.WATER - tip.y - vy*T)/(T*T);
  f.bob={air:true,x:tip.x,y:tip.y,vx:(tx-tip.x)/T,vy,g}; f.state='cast'; f.castPow=f.power; A.sfx('cast'); st.casts++;
  if(st.casts>=6) $('hint').style.opacity=0; }
function hook(){ const f=st.fishing; if(f.state==='bite'){ f.state='quiz'; A.sfx('reel'); vib(40); startQuiz(f.fish); }
  else if(f.state==='wait'){ f.state='idle'; f.bob=null; f.approach=null; A.sfx('click'); } }
function updateFishing(dt,t){
  const f=st.fishing; if(!f) return;
  const baseAng=-0.85;
  switch(f.state){
    case 'idle': st.rodAng+=(baseAng-st.rodAng)*Math.min(1,dt*6); st.rodBend=0; f.biteDip=0; break;
    case 'charge': f.power+=dt*1.25*f.dir; if(f.power>=1){f.power=1;f.dir=-1;} if(f.power<=0){f.power=0;f.dir=1;} st.rodAng=baseAng-f.power*1.35; break;
    case 'cast': { st.rodAng+=(-0.45-st.rodAng)*Math.min(1,dt*14); const b=f.bob; b.vy+=b.g*dt; b.x+=b.vx*dt; b.y+=b.vy*dt;
      if(b.vy>0 && b.y>=S.waveY(b.x|0,t)){ b.air=false; f.state='wait'; f.timer=rand(2.2,5.2)*(1-f.castPow*0.3); A.sfx('splash');
        for(let i=0;i<12;i++) S.addP({x:b.x,y:b.y,vx:rand(-30,30),vy:rand(-60,-20),g:160,life:0.6,max:0.6,col:'#e8f0f4'}); }
      break; }
    case 'wait': st.rodAng+=(-0.55-st.rodAng)*Math.min(1,dt*4); f.timer-=dt; f.biteDip=Math.round(Math.sin(t*3)*0.6);
      if(f.timer<1.8 && !f.fish){ f.fish=rollFish(f.castPow||0); f.approach={id:f.fish.id, x:(f.bob.x-90), y:S.WATER+40}; }
      if(f.timer<=0){ f.state='bite'; f.timer=1.25+st.upg.rod*0.1; A.sfx('bite'); vib(80); for(let i=0;i<8;i++) S.addP({x:f.bob.x,y:S.WATER,vx:rand(-25,25),vy:rand(-50,-15),g:150,life:0.5,max:0.5,col:'#ffffff'}); }
      break;
    case 'bite': f.biteDip=3+Math.round(Math.sin(t*28)*2); st.rodBend=3+Math.sin(t*30)*2; f.timer-=dt;
      if(f.timer<=0){ toast('ช้าไป! ปลาหลุดเบ็ด','bad'); A.sfx('escape'); resetLine(); }
      break;
    case 'quiz': f.biteDip=2+Math.round(Math.sin(t*20)*2); st.rodBend=4+Math.sin(t*24)*2.5; st.rodAng+=(-0.35-st.rodAng)*Math.min(1,dt*4); break;
    case 'reel': { f.fly.t+=dt/0.8; const k=Math.min(1,f.fly.t); const sx=f.fly.sx, sy=f.fly.sy; f.fly.x=sx+(PEND.x-sx)*k; f.fly.y=sy+(PEND.y-sy)*k - Math.sin(k*Math.PI)*60; st.rodAng+=(-1.6-st.rodAng)*Math.min(1,dt*8); st.rodBend=0;
      if(Math.random()<0.6) S.addP({x:f.fly.x,y:f.fly.y,vx:rand(-10,10),vy:rand(-10,10),life:0.5,max:0.5,col:'#fff6c0',fade:true});
      if(k>=1){ st.pending=f.piece; f.state='idle'; f.bob=null; f.piece=null; f.fly=null; } break; }
  }
}
function resetLine(){ const f=st.fishing; if(!f) return; f.state='idle'; f.bob=null; f.fish=null; f.approach=null; f.biteDip=0; st.rodBend=0; }

/* ------------------------------------------------------------------ */
/* Quiz                                                                 */
/* ------------------------------------------------------------------ */
const recentQ=[];
/* ข้อที่เคยตอบผิด: เก็บแยกจากเซฟเกม (เริ่มเกมใหม่ก็ยังจำ) ใช้ข้อความคำถามเป็น key */
const MISS_KEY='awsfishing.missed', REVIEW_CHANCE=0.35;
let missed=new Set(); try{ missed=new Set(JSON.parse(localStorage.getItem(MISS_KEY)||'[]')); }catch(e){}
function markMissed(q,wrong){ if(wrong) missed.add(q.q); else missed.delete(q.q); try{ localStorage.setItem(MISS_KEY,JSON.stringify([...missed])); }catch(e){} }
function pickQuestion(star){
  const rule=D.STAR_RULES[star]; let wantTF=false, lv=[1];
  switch(rule.type){ case 'tf': wantTF=true; break; case 'mix': wantTF=Math.random()<0.5; lv=[1]; break; case 'mc12': lv=Math.random()<0.4?[1]:[2]; break; case 'mc23': lv=Math.random()<0.5?[2]:[3]; break; case 'mc3': lv=Math.random()<0.8?[3]:[2]; break; }
  let pool=QUESTIONS.map((q,i)=>({q,i})).filter(o=> wantTF ? o.q.tf!==undefined : (o.q.c && lv.includes(o.q.lv)));
  let fresh=pool.filter(o=>!recentQ.includes(o.i)); if(!fresh.length) fresh=pool;
  const review=fresh.filter(o=>missed.has(o.q.q));
  if(review.length && Math.random()<REVIEW_CHANCE) fresh=review;
  const pick=fresh[Math.floor(Math.random()*fresh.length)]; recentQ.push(pick.i); if(recentQ.length>40) recentQ.shift(); return pick.q;
}
function startQuiz(fish){
  const rule=D.STAR_RULES[fish.star]; let n=rule.n; if(fish.star>=3) n=Math.max(Math.ceil(rule.n/2), rule.n-st.upg.book);
  st.quiz={fish, n, got:0, gauge:1, drain:(1/rule.sec)*(1-0.12*st.upg.rod), pen:rule.pen*(1-0.15*st.upg.line), locked:false, q:null, done:false};
  $('qTitle').textContent='ปลาติดเบ็ด!'; $('qStars').textContent=stars(fish.star); $('qStars').style.color=I.STAR_COL[fish.star];
  drawQuizFish(fish,true); openModal('quiz'); nextQuestion();
}
function drawQuizFish(fish,sil){ const c=$('qFish').getContext('2d'); c.imageSmoothingEnabled=false; c.clearRect(0,0,96,64);
  const img = sil ? G.fishTint(fish.id,'#0a0810') : G.fish(fish.id); const fit=Math.min(88/img.width,58/img.height); const sc=fit>=2?2:(fit>=1?1:fit);
  const w=img.width*sc, h=img.height*sc; c.drawImage(img,Math.round((96-w)/2),Math.round((64-h)/2),Math.round(w),Math.round(h));
  if(sil){ c.fillStyle='#ffe070'; c.font='bold 20px "Pixelify Sans"'; c.textAlign='center'; c.fillText('?',48,40); } }
function nextQuestion(){
  const Q=st.quiz; Q.q=pickQuestion(Q.fish.star); Q.locked=false; const q=Q.q;
  const len=q.q.length+(q.c?q.c.join('').length:0), sec=D.STAR_RULES[Q.fish.star].sec, extra=Math.min(12,Math.max(0,len-60)/12);
  Q.drain=(1/(sec+extra))*(1-0.12*st.upg.rod);
  $('qText').textContent=(missed.has(q.q)?'🔁 ':'')+q.q; $('qExp').innerHTML=''; $('qProg').textContent='ตอบถูก '+'●'.repeat(Q.got)+'○'.repeat(Q.n-Q.got);
  const box=$('qAns'); box.innerHTML='';
  if(q.tf!==undefined){ box.className='qans tf'; Q.opts=[{t:'✔ ถูก',ok:q.tf===true,cls:'t'},{t:'✘ ผิด',ok:q.tf===false,cls:'f'}]; }
  else { box.className='qans'; const o=q.c.map((t,i)=>({t,ok:i===0})); for(let i=o.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [o[i],o[j]]=[o[j],o[i]]; } Q.opts=o; }
  Q.opts.forEach((o,i)=>{ const b=document.createElement('button'); b.className='ans '+(o.cls||''); b.innerHTML=(q.tf===undefined?`<span class="k">${'ABCD'[i]}</span>`:'')+escapeHtml(o.t); b.addEventListener('click',()=>answer(i)); box.appendChild(b); o.el=b; });
}
function escapeHtml(s){ return String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])); }
function answer(i){ const Q=st.quiz; if(!Q||Q.locked||Q.done) return; Q.locked=true; const o=Q.opts[i];
  markMissed(Q.q,!o.ok);
  Q.opts.forEach(x=>{ if(x.ok) x.el.classList.add('right'); else if(x!==o) x.el.classList.add('dim'); });
  let delay;
  if(o.ok){ Q.got++; st.stats.correct++; Q.gauge=Math.min(1,Q.gauge+0.12); A.sfx('correct'); $('qExp').innerHTML=`<b>ถูกต้อง!</b> ${escapeHtml(Q.q.e||'')}`; delay=2200; }
  else { o.el.classList.add('wrong'); st.stats.wrong++; Q.gauge-=Q.pen; A.sfx('wrong'); vib(120); $('quiz').querySelector('.qbox').classList.remove('shake'); void $('quiz').offsetWidth; $('quiz').querySelector('.qbox').classList.add('shake');
    $('qExp').innerHTML=`<b class="no">ผิด!</b> ${escapeHtml(Q.q.e||'')}`; delay=0; }
  $('qProg').textContent='ตอบถูก '+'●'.repeat(Q.got)+'○'.repeat(Q.n-Q.got);
  $('qExp').innerHTML+=`<span class="cont">แตะเพื่อไปต่อ</span>`;
  const go=()=>{ if(Q.adv || st.quiz!==Q) return; Q.adv=true; clearTimeout(Q.timer); $('quiz').removeEventListener('pointerdown',skip);
    if(Q.gauge<=0) quizFail(); else if(Q.got>=Q.n) quizWin(); else { Q.adv=false; nextQuestion(); } };
  const skip=(e)=>{ if(e.target.closest('.ans')) return; go(); };
  Q.adv=false; Q.next=go; if(delay) Q.timer=setTimeout(go,delay); setTimeout(()=>$('quiz').addEventListener('pointerdown',skip),250);
  save();
}
function updateQuiz(dt){ const Q=st.quiz; if(!Q||Q.done) return;
  if(!Q.locked){ Q.gauge-=Q.drain*dt; if(Q.gauge<=0){ Q.gauge=0; Q.locked=true; quizFail(); } else if(Q.gauge<0.25 && Math.floor(Q.gauge*40)!==Q.lastTick){ Q.lastTick=Math.floor(Q.gauge*40); A.sfx('tick'); } }
  const g=Math.max(0,Q.gauge); const el=$('qGauge'); el.style.width=`calc(${g*100}% - 6px)`; el.className=g<0.3?'low':(g<0.6?'mid':'');
  const fi=$('qFishIcon'); fi.style.left=`calc(${g*100}% - 6px)`; fi.style.marginTop=(Math.sin(performance.now()/((g<0.3)?40:90))*3)+'px'; }
function quizFail(){ const Q=st.quiz; Q.done=true; A.sfx('escape'); $('qText').innerHTML='<div class="qreveal">ปลาดิ้นหลุดไปแล้ว...<small>ลองใหม่อีกครั้ง!</small></div>'; $('qAns').innerHTML='';
  setTimeout(()=>{ closeModal('quiz'); st.quiz=null; resetLine(); toast(`${stars(Q.fish.star)} ปลาหนีไปได้`,'bad'); },1300); }
function quizWin(){ const Q=st.quiz; Q.done=true; const fish=Q.fish; A.sfx('catch'); vib([40,40,80]);
  const z=D.ZONES[st.zoneIdx]; const v=Math.round(fish.val*z.mul*rand(0.9,1.15));
  drawQuizFish(fish,false); $('qTitle').textContent='จับได้แล้ว!';
  $('qText').innerHTML=`<div class="qreveal">${fish.name} <span style="color:${I.STAR_COL[fish.star]}">${stars(fish.star)}</span><small>${fish.en} · มูลค่า ${v} G</small></div>`; $('qAns').innerHTML=''; $('qExp').innerHTML='';
  st.stats.caught++; st.stats.dex[fish.id]=(st.stats.dex[fish.id]||0)+1; const isNew=st.stats.dex[fish.id]===1;
  setTimeout(()=>{ closeModal('quiz'); st.quiz=null; const f=st.fishing; if(!f) return;
    f.piece={f:fish.id,rot:0,v,gx:0,gy:0}; f.state='reel'; f.approach=null; f.fly={t:0,sx:f.bob?f.bob.x:400,sy:S.WATER,x:0,y:0};
    if(isNew) toast('✦ ปลาชนิดใหม่! บันทึกลงสมุดปลา','gold'); save(); },1500); }

/* ------------------------------------------------------------------ */
/* Sea events & HP                                                      */
/* ------------------------------------------------------------------ */
function startEvent(){ const z=D.ZONES[st.zoneIdx]; const pool=D.EVENTS.filter(e=>e.minZone<=st.zoneIdx); const def=pool[Math.floor(Math.random()*pool.length)];
  st.event={id:def.id,def,left:def.dur,dur:def.dur,tick:def.tick||0};
  $('evName').textContent=def.name; $('evTip').textContent=def.tip; const b=$('eventBanner'); b.classList.remove('on'); void b.offsetWidth; b.classList.add('on');
  A.sfx('alarm'); vib([60,60,60]);
  if(def.id==='storm'){ S.waveAmp=2; A.setStorm(true); }
  markNeeded(); }
function endEvent(cured){ const e=st.event; if(!e) return; st.event=null; $('eventBanner').classList.remove('on');
  const z=D.ZONES[st.zoneIdx]; st.nextEvent=rand(z.ev[0],z.ev[1]);
  if(e.id==='storm' && z.theme!=='storm'){ S.waveAmp=1; A.setStorm(false); }
  if(!cured){ if(e.def.hit){ hurt(e.def.hit*z.dmg); toast(e.id==='shark'?'ฉลามงับเรือ!':'หนวดหมึกยักษ์ฟาดเรือ!','bad'); } else toast(e.id==='storm'?'ฝนหยุดแล้ว':(e.id==='gas'?'ละอองฝุ่นจางไป':e.id==='rad'?'แดดอ่อนลงแล้ว':'ฝูงแมงกะพรุนว่ายจากไป')); }
  markNeeded(); }
function hurt(n){ st.hp-=n; st.redFlash=0.55; st.shake=4; A.sfx('hurt'); vib(150); floatText('-'+Math.round(n),75,248,'#ff6a5a'); }
function updateSea(dt,t){
  if((st.quiz && st.quiz.locked && !st.quiz.done) || st.trans) return;
  const z=D.ZONES[st.zoneIdx]; let drain=z.drain;
  if(st.event){ const e=st.event; e.left-=dt; if(e.def.drain) drain+=e.def.drain*z.dmg;
    if(e.def.tick){ e.tick-=dt; if(e.tick<=0){ e.tick=e.def.tick; hurt(e.def.tickDmg*z.dmg); st.flash=0.35; } }
    if(e.id==='shark' && e.left<1.2 && !e.warned){ e.warned=true; A.sfx('alarm'); }
    if(e.left<=0) endEvent(false); }
  else if(!st.quiz){ st.nextEvent-=dt; if(st.nextEvent<=0) startEvent(); }
  if(st.quiz) drain*=0.5;
  st.hp-=drain*dt;
  // lightning
  const stormy = st.theme==='storm' || (st.event&&st.event.id==='storm');
  if(stormy && Math.random()<dt*0.12){ st.flash=0.9; setTimeout(()=>A.sfx('thunder'),300+Math.random()*600); }
  // low hp beep
  if(st.hp/maxHp()<0.25){ st.lowBeep=(st.lowBeep||0)-dt; if(st.lowBeep<=0){ st.lowBeep=2.2; A.sfx('deny'); } }
  if(st.hp<=0){ st.hp=0; die(); return; }
  updateEvac(dt);
}
function die(){ if(st.dying) return; st.dying=true; const n=st.inv.fish().length+(st.pending?1:0), val=st.inv.value()+(st.pending?st.pending.v:0);
  st.evac=null; setEvacBtn(); A.sfx('death'); closeModal('quiz'); st.quiz=null; st.fishing=null; st.event=null; $('eventBanner').classList.remove('on');
  message('หมดสติกลางทะเล...',`<div class="c">ชาวประมงช่วยลากคุณกลับมาที่ท่าเรือ<br>แต่ปลาในกระเป๋า <b>${n} ตัว</b> (มูลค่า <b style="color:#ffd860">${val} G</b>) และไอเท็มในกระเป๋าสูญหายทั้งหมด<br><br><small style="color:#a8987a">เคล็ดลับ: ซื้อไอเท็มฟื้น HP และกลับท่าเรือก่อน HP หมด</small></div>`,
    [['ฟื้นที่ท่าเรือ','go',()=>{ st.inv.pieces=[]; st.pending=null; transition(()=>{ st.dying=false; goDock(); },0.6); }]]); }

/* ------------------------------------------------------------------ */
/* Dex                                                                  */
/* ------------------------------------------------------------------ */
function openDex(){ const g=$('dexGrid'); g.innerHTML=''; let got=0;
  D.FISH.forEach(f=>{ const n=st.stats.dex[f.id]||0; if(n) got++; const d=document.createElement('div'); d.className='dx';
    const c=G.canvas(112,64); const img=n?G.fish(f.id):G.fishTint(f.id,'#1a1418'); const sc=Math.min(1,104/img.width,60/img.height); c.ctx.drawImage(img,Math.round((112-img.width*sc)/2),Math.round((64-img.height*sc)/2),Math.round(img.width*sc),Math.round(img.height*sc));
    d.appendChild(c); d.insertAdjacentHTML('beforeend',`<div>${n?f.name:'???'}</div><div class="s" style="color:${I.STAR_COL[f.star]}">${stars(f.star)}</div><div class="n">${n?('จับได้ '+n+' ตัว · '+f.val+'G'):'ยังไม่พบ'}</div>`); g.appendChild(d); });
  $('dexCount').textContent=`(${got}/${D.FISH.length})`; openModal('dexModal'); }

/* ------------------------------------------------------------------ */
/* Input: drag & drop fish, casting                                     */
/* ------------------------------------------------------------------ */
const pointers=new Set();
function anyModal(){ return document.querySelector('.modal.on') || st.scene==='title' || st.trans; }
function pendingRect(){ if(!st.pending) return null; const m=G.mask(st.pending.f,st.pending.rot); const x=Math.round(PEND.x-m.w*C/2), y=Math.round(PEND.y-m.h*C/2); return {x,y,m}; }
function hitPiece(m,x,y,lx,ly){ const c=Math.floor((lx-x)/C), r=Math.floor((ly-y)/C); return m.cells.some(([a,b])=>a===c&&b===r); }
function inDrop(lx,ly){ return lx>=218&&lx<=326&&ly>=210&&ly<=256; }
function rotateDrag(){ const d=st.drag; if(!d) return; d.piece.rot=(d.piece.rot+1)%4; const m=G.mask(d.piece.f,d.piece.rot); d.ox=m.w*C/2; d.oy=m.h*C/2; A.sfx('rotate'); updateDragTarget(); }
function updateDragTarget(){ const d=st.drag; const tx=d.x-d.ox, ty=d.y-d.oy; const m=G.mask(d.piece.f,d.piece.rot);
  let gx=Math.round((tx-I.GX)/C), gy=Math.round((ty-I.GY)/C); const ign=d.from==='grid'?d.piece:null;
  if(tx+m.w*C>I.GX && tx<I.GX+I.COLS*C && ty+m.h*C>I.GY && ty<I.GY+I.ROWS*C){ let ok=st.inv.canPlace(d.piece,gx,gy,d.piece.rot,ign);
    if(!ok){ for(const [dx,dy] of [[0,-1],[0,1],[-1,0],[1,0],[-1,-1],[1,-1],[-1,1],[1,1]]) if(st.inv.canPlace(d.piece,gx+dx,gy+dy,d.piece.rot,ign)){ gx+=dx; gy+=dy; ok=true; break; } }
    d.gx=gx; d.gy=gy; d.ok=ok; } else { d.gx=null; d.ok=false; }
  $('dropZone').classList.toggle('hot', d.gx==null && inDrop(d.x,d.y)); }
function selectPiece(p){ st.selected=p; if(p){ const f=D.FISH_BY_ID[p.f]; showTip(f.item?`<b>${f.name}</b> — ${D.ITEM_BY_ID[f.item].desc} · กดใช้จากแถบไอเท็มกลางทะเล`:`<b>${f.name}</b> <span class="st" style="color:${I.STAR_COL[f.star]}">${stars(f.star)}</span> · ${p.v} G${f.shape.join('').includes('E')?` · 🫧 กินที่เพิ่ม ${f.shape.join('').split('E').length-1} ช่อง (ขายแพงกว่า)`:''}`); } else hideTip(); }

cv.addEventListener('contextmenu',e=>e.preventDefault());
cv.addEventListener('pointerdown',e=>{
  A.init(); pointers.add(e.pointerId);
  if(anyModal()) return;
  const {x:lx,y:ly}=toLogical(e);
  if(st.drag && st.drag.active){ if(pointers.size>1||e.button===2) rotateDrag(); return; }
  if(e.button===2){ // right-click rotate in place
    const cell=I.cellAt(lx,ly); const p=cell&&st.inv.pieceAt(cell.c,cell.r); if(p) rotateInPlace(p); return; }
  cv.setPointerCapture(e.pointerId);
  const pr=pendingRect();
  if(pr && hitPiece(pr.m,pr.x,pr.y,lx,ly)){ st.drag={piece:st.pending,from:'pending',ox:lx-pr.x,oy:ly-pr.y,x:lx,y:ly,sx:lx,sy:ly,active:false,pid:e.pointerId,lift:e.pointerType==='touch'?26:0}; return; }
  const cell=I.cellAt(lx,ly);
  if(cell){ const p=st.inv.pieceAt(cell.c,cell.r); if(p){ st.drag={piece:p,from:'grid',ox:lx-(I.GX+p.gx*C),oy:ly-(I.GY+p.gy*C),x:lx,y:ly,sx:lx,sy:ly,active:false,orig:{gx:p.gx,gy:p.gy,rot:p.rot},pid:e.pointerId,lift:e.pointerType==='touch'?26:0}; return; } }
  if(I.inPanel(lx,ly)){ selectPiece(null); return; }
  selectPiece(null);
  if(st.scene==='sea' && st.fishing){ const f=st.fishing; if(f.state==='idle'){ startCharge(); st.chargePid=e.pointerId; } else hook(); }
});
cv.addEventListener('pointermove',e=>{ const d=st.drag; if(!d||d.pid!==e.pointerId) return; const {x,y}=toLogical(e); d.x=x; d.y=y-(d.lift||0);
  if(!d.active && Math.hypot(x-d.sx,y-d.sy)>3){ d.active=true; A.sfx('pick'); selectPiece(d.piece); }
  if(d.active) updateDragTarget(); });
function endPointer(e){ pointers.delete(e.pointerId);
  if(st.chargePid===e.pointerId){ st.chargePid=null; releaseCast(); }
  const d=st.drag; if(!d||d.pid!==e.pointerId) return; st.drag=null; $('dropZone').classList.remove('hot');
  if(!d.active){ // tap
    if(d.from==='pending'){ if(st.inv.autoPlace(st.pending)){ st.pending=null; A.sfx('place'); save(); } else { toast('กระเป๋าเต็ม! ลากไปทิ้งหรือจัดใหม่','bad'); A.sfx('deny'); } }
    else { if(st.selected===d.piece) rotateInPlace(d.piece); selectPiece(d.piece); }
    return; }
  if(d.gx!=null && d.ok){ d.piece.gx=d.gx; d.piece.gy=d.gy; if(d.from==='pending'){ st.inv.add(d.piece); st.pending=null; } A.sfx('place'); save(); return; }
  if(inDrop(d.x,d.y)){ if(st.scene==='dock'){ sellPiece(d.piece,d.from); } else { trashPiece(d.piece,d.from); } return; }
  // revert
  if(d.from==='grid'){ Object.assign(d.piece,d.orig); } else { d.piece.rot=d.piece.rot; }
  A.sfx('deny');
}
cv.addEventListener('pointerup',endPointer); cv.addEventListener('pointercancel',endPointer);
function sortBag(){ const inv=st.inv; if(inv.pieces.length<2){ toast('ยังไม่มีของให้จัด'); return; }
  const old=inv.pieces.map(p=>({p,gx:p.gx,gy:p.gy,rot:p.rot})), n=p=>G.mask(p.f,0).cells.length;
  const list=inv.pieces.slice().sort((a,b)=>n(b)-n(a)||(a.f<b.f?-1:1)); inv.pieces=[]; let ok=true;
  for(const p of list){ if(!inv.autoPlace(p)){ ok=false; break; } }
  if(!ok){ inv.pieces=[]; old.forEach(o=>{ o.p.gx=o.gx; o.p.gy=o.gy; o.p.rot=o.rot; inv.pieces.push(o.p); }); toast('จัดไม่ลงตัว คงของเดิมไว้','bad'); A.sfx('deny'); return; }
  A.sfx('place'); toast('จัดกระเป๋าให้แล้ว','good'); save(); }
function bagAction(){ const p=st.selected; if(!p||!st.inv.pieces.includes(p)) return; const f=D.FISH_BY_ID[p.f];
  if(f.item&&st.scene==='sea'){ useItem(D.ITEM_BY_ID[f.item]); selectPiece(null); }
  else if(st.scene==='dock') sellPiece(p,'grid'); else trashPiece(p,'grid'); }
function bagRotate(){ if(st.drag&&st.drag.active) rotateDrag(); else if(st.selected&&st.inv.pieces.includes(st.selected)) rotateInPlace(st.selected); else if(st.pending){ st.pending.rot=(st.pending.rot+1)%4; A.sfx('rotate'); } else { toast('แตะของในกระเป๋าก่อนแล้วกดหมุน'); } }
let barKey='';
function updateBagBar(){ const p=(st.selected&&st.inv.pieces.includes(st.selected))?st.selected:null; if(!p&&st.selected) st.selected=null;
  const used=st.inv.usedCells(), tot=st.inv.open.size, f=p&&D.FISH_BY_ID[p.f];
  const lab=!p?'เลือกของ':(f.item&&st.scene==='sea')?'ใช้':(st.scene==='dock'?`ขาย ${p.v}G`:'ทิ้ง');
  const key=lab+used+tot+st.scene; if(key===barKey) return; barKey=key;
  $('bAct').textContent=lab; $('bAct').disabled=!p; $('invTitle').textContent=`กระเป๋า ${used}/${tot}`; }
$('bRot').addEventListener('click',()=>{ A.init(); bagRotate(); });
$('bSort').addEventListener('click',()=>{ A.init(); A.sfx('click'); sortBag(); });
$('bAct').addEventListener('click',()=>{ A.init(); bagAction(); });
function rotateInPlace(p){ const m0=G.mask(p.f,p.rot);
  for(let k=1;k<4;k++){ const r=(p.rot+k)%4, m=G.mask(p.f,r); const cx=p.gx+m0.w/2, cy=p.gy+m0.h/2;
    const cands=[[p.gx,p.gy],[Math.round(cx-m.w/2),Math.round(cy-m.h/2)],[p.gx-1,p.gy],[p.gx,p.gy-1],[p.gx-1,p.gy-1],[p.gx+1,p.gy],[p.gx,p.gy+1]];
    for(const [gx,gy] of cands) if(st.inv.canPlace(p,gx,gy,r,p)){ p.rot=r; p.gx=gx; p.gy=gy; A.sfx('rotate'); save(); return true; } }
  A.sfx('deny'); toast('ไม่มีที่ว่างให้หมุน','bad'); return false; }
function sellPiece(p,from){ if(from==='grid') st.inv.remove(p); else st.pending=null; st.coins+=p.v; st.stats.earned+=p.v; A.sfx('coin'); floatText('+'+p.v+' G',272,206,'#ffd860'); selectPiece(null); save(); }
function trashPiece(p,from){ if(from==='grid') st.inv.remove(p); else st.pending=null; A.sfx('trash'); toast(`ทิ้ง ${D.FISH_BY_ID[p.f].name} แล้ว`); selectPiece(null); save(); }
/* ---- คอมโบการขาย: ขายปลาชนิดเดียวกันหลายตัว / ขายหลายชนิดพร้อมกัน ได้โบนัส ---- */
const SAME_BONUS=[0,0,0.10,0.25,0.50], VARIETY_BONUS=[0,0,0,0.10,0.20,0.35,0.50];
function comboCalc(){ const fish=st.inv.fish(); const base=fish.reduce((s,p)=>s+p.v,0); const groups={};
  fish.forEach(p=>{ (groups[p.f]=groups[p.f]||[]).push(p); }); const lines=[]; let bonus=0;
  Object.keys(groups).forEach(id=>{ const arr=groups[id], n=arr.length, r=SAME_BONUS[Math.min(4,n)]; if(r>0){ const b=Math.round(arr.reduce((s,p)=>s+p.v,0)*r); bonus+=b; lines.push({t:`${D.FISH_BY_ID[id].name} ×${n}`,pct:Math.round(r*100),b}); } });
  const kinds=Object.keys(groups).length, vr=VARIETY_BONUS[Math.min(6,kinds)];
  if(vr>0){ const b=Math.round(base*vr); bonus+=b; lines.push({t:`หลากหลาย ${kinds} ชนิด`,pct:Math.round(vr*100),b}); }
  return {n:fish.length,base,bonus,total:base+bonus,lines}; }
function sellAll(){ const cb=comboCalc(); if(!cb.n) return; const v=cb.total; st.inv.pieces=st.inv.pieces.filter(p=>D.FISH_BY_ID[p.f].item); st.coins+=v; st.stats.earned+=v; A.sfx('coin'); setTimeout(()=>A.sfx('coin'),120);
  floatText('+'+v+' G',272,190,'#ffd860');
  toast(`กลับถึงท่าเรือ ขายปลา ${cb.n} ตัว = ${cb.base} G`.replace('กลับถึงท่าเรือ ',''),'gold',2.6);
  cb.lines.forEach((l,i)=>setTimeout(()=>{ toast(`🔥 คอมโบ ${l.t} +${l.pct}% <b>(+${l.b} G)</b>`,'gold',2.4); A.sfx('coin'); },350*(i+1)));
  if(cb.lines.length) setTimeout(()=>toast(`ได้รวม <b>${v} G</b> (โบนัสคอมโบ +${cb.bonus})`,'gold',2.8),350*(cb.lines.length+1));
  for(let i=0;i<20+cb.lines.length*10;i++) S.addP({x:280,y:150,vx:rand(-50,50),vy:rand(-90,-30),g:180,life:1,max:1,col:i%2?'#ffd860':'#fff2b0'}); selectPiece(null); save(); }

window.addEventListener('keydown',e=>{
  if(e.repeat) return; A.init();
  if(st.quiz && st.quiz.locked && !st.quiz.done && st.quiz.next && (e.key==='Enter'||e.code==='Space')){ e.preventDefault(); st.quiz.next(); return; }
  if(st.quiz && !st.quiz.locked){ const k=e.key.toLowerCase(); const map={'1':0,'2':1,'3':2,'4':3,a:0,b:1,c:2,d:3,t:0,f:1}; if(map[k]!==undefined && map[k]<st.quiz.opts.length){ answer(map[k]); return; } }
  if(e.key==='r'||e.key==='R'){ if(st.drag&&st.drag.active) rotateDrag(); else if(st.selected) rotateInPlace(st.selected); }
  if(e.code==='Space' && !anyModal() && st.scene==='sea' && st.fishing){ e.preventDefault(); const f=st.fishing; if(f.state==='idle'){ startCharge(); st.spaceCharge=true; } else hook(); }
});
window.addEventListener('keyup',e=>{ if(e.code==='Space' && st.spaceCharge){ st.spaceCharge=false; releaseCast(); } });

/* buttons */
$('btnSail').addEventListener('click',()=>{ A.init(); A.sfx('click'); openMap(); });
$('btnExtract').addEventListener('click',()=>{ A.init(); A.sfx('click'); toggleEvac(); });
$('btnSkin').addEventListener('click',()=>{ A.init(); A.sfx('click'); openSkins(); });
$('btnSellAll').addEventListener('click',()=>{ A.init(); sellAll(); });
$('btnDex').addEventListener('click',()=>{ A.init(); A.sfx('click'); openDex(); });
$('btnHelp').addEventListener('click',()=>{ A.init(); A.sfx('click'); howTo(); });
$('btnHow').addEventListener('click',()=>{ A.init(); A.sfx('click'); howTo(); });
$('vol').addEventListener('input',e=>{ A.init(); A.setVolume(+e.target.value); try{ localStorage.setItem('awsfishing.vol',e.target.value);}catch(_){} });
$('btnFull').addEventListener('click',()=>{ A.init(); const el=document.documentElement; if(!document.fullscreenElement){ (el.requestFullscreen||el.webkitRequestFullscreen||(()=>{})).call(el); try{ screen.orientation.lock('landscape').catch(()=>{}); }catch(e){} } else document.exitFullscreen&&document.exitFullscreen(); });
$('btnNew').addEventListener('click',()=>{ A.init(); A.sfx('click');
  const start=()=>{ try{ localStorage.removeItem(SAVE_KEY);}catch(e){} st.coins=40; st.upg={hp:0,storage:0,rod:0,line:0,book:0,boat:0}; st.skins=newSkins(); st.ended=false; st.stats={caught:0,correct:0,wrong:0,earned:0,dex:{}}; st.casts=0; st.inv=new I.Inventory(); st.pending=null; starterKit();
    $('title').classList.remove('on'); transition(()=>{ goDock(); setTimeout(story,300); },0.5); };
  if(hasSave()) message('เริ่มเกมใหม่?','<div class="c">ข้อมูลที่บันทึกไว้จะถูกลบทั้งหมด</div>',[['ยกเลิก',''],['เริ่มใหม่','back',start]]); else start(); });
$('btnContinue').addEventListener('click',()=>{ A.init(); A.sfx('click'); load(); $('title').classList.remove('on'); transition(()=>goDock(),0.5); });
document.addEventListener('pointerdown',()=>A.init(),{once:true});
document.addEventListener('touchmove',e=>{ if(e.target.closest && e.target.closest('#dexGrid')) return; e.preventDefault(); },{passive:false});

/* ------------------------------------------------------------------ */
/* Main loop                                                            */
/* ------------------------------------------------------------------ */
let last=performance.now(), T=0;
function update(dt){
  st.shake=Math.max(0,st.shake-dt*10); st.flash=Math.max(0,st.flash-dt*2.5); st.redFlash=Math.max(0,st.redFlash-dt*1.6);
  if(st.trans){ const tr=st.trans; tr.t+=dt; if(tr.phase==='out'){ st.fade=Math.min(1,tr.t/tr.dur); if(tr.t>=tr.dur){ tr.mid&&tr.mid(); tr.phase='in'; tr.t=0; } } else { st.fade=Math.max(0,1-tr.t/tr.dur); if(tr.t>=tr.dur){ st.trans=null; st.fade=0; } } }
  if(st.scene==='sea' && !st.dying){ updateFishing(dt,T); updateQuiz(dt); if(!st.trans || st.trans.phase==='in') updateSea(dt,T); }
  updateHud(); updateBagBar();
}
function render(dt){
  S.render(ctx,st,T,dt);
  fxc.clearRect(0,0,480,270);
  const f=st.fishing;
  if(st.scene==='sea' && f && st.boatPos){ const bp=st.boatPos;
    if(f.state==='charge'){ const x=bp.x+34, y=bp.y-50; G.rect(ctx,x-1,y-1,34,7,'#0e0a08'); G.rect(ctx,x,y,32,5,'#2a2024'); const w=Math.round(30*f.power); G.rect(ctx,x+1,y+1,w,3, f.power>0.85?'#ffe066':(f.power>0.5?'#8ae06a':'#5ab0e8')); G.rect(ctx,x+1,y+1,w,1,'#ffffff'); }
    if(f.state==='bite'){ const x=bp.x+46, y=bp.y-44+Math.round(Math.sin(T*20)*2); G.rect(ctx,x-1,y-1,6,12,'#0e0a08'); G.rect(ctx,x,y,4,7,'#ffd23a'); G.rect(ctx,x,y+8,4,2,'#ffd23a'); G.rect(ctx,x,y,1,7,'#fff6c0'); }
    if(f.state==='reel' && f.fly){ const p=f.piece; const m=G.mask(p.f,0); G.drawFish(fxc,p.f,0,f.fly.x-m.w*C/2,f.fly.y-m.h*C/2); }
  }
  if(st.scene!=='title') I.draw(ctx,st,T);
  // pending fish
  const pl=$('pendLabel');
  if(st.pending && !(st.drag&&st.drag.active&&st.drag.from==='pending')){ const pr=pendingRect(); const bob=Math.round(Math.sin(T*2.5)*2);
    ctx.globalAlpha=0.25+Math.sin(T*3)*0.1; ctx.fillStyle='#fff3c0'; ctx.beginPath(); ctx.ellipse(PEND.x,PEND.y+bob,pr.m.w*C/2+8,pr.m.h*C/2+8,0,0,7); ctx.fill(); ctx.globalAlpha=1;
    I.drawFloating(ctx,st.pending,pr.x,pr.y+bob,T,false);
    pl.style.display='block'; pl.style.left=(PEND.x*2)+'px'; pl.style.top=((pr.y+pr.m.h*C+10)*2)+'px'; }
  else pl.style.display='none';
  // dragged
  const d=st.drag; if(d&&d.active){ I.drawFloating(fxc,d.piece,Math.round(d.x-d.ox),Math.round(d.y-d.oy),T,true); }
  S.fade(ctx,st.fade);
  drawPortrait(T);
}
// debug/test helper: advance the simulation manually (used for automated testing)
window.__step=function(n,dt){ dt=dt||1/60; for(let i=0;i<(n||1);i++){ T+=dt; update(dt); } render(dt); };
function frame(now){ const dt=Math.max(0,Math.min(0.05,(now-last)/1000)); last=now; T+=dt; try{ update(dt); render(dt); }catch(err){ console.error(err); } requestAnimationFrame(frame); }

/* ------------------------------------------------------------------ */
/* Boot                                                                 */
/* ------------------------------------------------------------------ */
buildFrames(); setIcons(); buildDock();
try{ const l=document.createElement('link'); l.rel='icon'; l.href=G.spriteCanvas(G.ICONS.rod.r,G.ICONS.rod.p,4).toDataURL(); document.head.appendChild(l); }catch(e){}
try{ const v=localStorage.getItem('awsfishing.vol'); if(v!==null){ $('vol').value=v; A.vol=+v; } }catch(e){}
st.inv.setLevel(0); st.hp=maxHp();
setSceneClass(); stage.classList.add('scene-title');
$('btnContinue').style.display = hasSave()?'':'none';
$('title').classList.add('on');
['shopPanel','upgPanel'].forEach(id=>$(id).addEventListener('pointerleave',hideTip));
requestAnimationFrame(frame);
})();
