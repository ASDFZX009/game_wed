/* =========================================================
   Inventory grid (polyomino fish packing) + panel rendering
   ========================================================= */
(function(){
const G = window.GFX;
const I = window.INV = {};
const C = G.CELL;
I.COLS=8; I.ROWS=11; I.GX=16; I.GY=34;
I.STAR_COL = {1:'#a8aeb8',2:'#6ad06a',3:'#5aa8f0',4:'#c070f0',5:'#f6c040'};

// unlock order: grows as a blob from the centre
const ORDER=[]; (function(){ const cells=[]; for(let r=0;r<I.ROWS;r++) for(let c=0;c<I.COLS;c++){ const dx=(c-3.5), dy=(r-5)/1.3; cells.push({c,r,d:dx*dx+dy*dy+G.hash(c,r,5)*0.9}); }
  cells.sort((a,b)=>a.d-b.d); cells.forEach(o=>ORDER.push([o.c,o.r])); })();

class Inventory{
  constructor(){ this.pieces=[]; this.open=new Set(); this.uid=1; this.setLevel(0); }
  setLevel(l){ const n=DATA.STORAGE[Math.min(l,DATA.STORAGE.length-1)]; this.open=new Set(ORDER.slice(0,n).map(([c,r])=>r*I.COLS+c)); }
  isOpen(c,r){ return c>=0&&r>=0&&c<I.COLS&&r<I.ROWS&&this.open.has(r*I.COLS+c); }
  occMap(ignore){ const m=new Map(); for(const p of this.pieces){ if(p===ignore) continue; for(const [c,r] of G.mask(p.f,p.rot).cells) m.set((p.gy+r)*I.COLS+(p.gx+c),p); } return m; }
  canPlace(p,gx,gy,rot,ignore){ const occ=this.occMap(ignore); for(const [c,r] of G.mask(p.f,rot).cells){ const cc=gx+c, rr=gy+r; if(!this.isOpen(cc,rr)||occ.has(rr*I.COLS+cc)) return false; } return true; }
  pieceAt(c,r){ return this.occMap().get(r*I.COLS+c)||null; }
  add(p){ if(!p.uid) p.uid=this.uid++; if(!this.pieces.includes(p)) this.pieces.push(p); }
  remove(p){ const i=this.pieces.indexOf(p); if(i>=0) this.pieces.splice(i,1); }
  autoPlace(p){ for(let rot=0;rot<4;rot++){ const m=G.mask(p.f,rot); for(let gy=0;gy<=I.ROWS-m.h;gy++) for(let gx=0;gx<=I.COLS-m.w;gx++) if(this.canPlace(p,gx,gy,rot)){ p.gx=gx;p.gy=gy;p.rot=rot; this.add(p); return true; } } return false; }
  usedCells(){ let n=0; for(const p of this.pieces) n+=G.mask(p.f,p.rot).cells.length; return n; }
  value(){ return this.fish().reduce((s,p)=>s+p.v,0); }
  fish(){ return this.pieces.filter(p=>!DATA.FISH_BY_ID[p.f].item); }
  count(id){ return this.pieces.filter(p=>p.f==='it_'+id).length; }
}
I.Inventory = Inventory;

I.cellAt = function(lx,ly){ const c=Math.floor((lx-I.GX)/C), r=Math.floor((ly-I.GY)/C); if(c<0||r<0||c>=I.COLS||r>=I.ROWS) return null; return {c,r}; };
I.inPanel = (lx,ly)=> lx>=4 && lx<158 && ly>=4 && ly<266;

/* ---------------- panel art (static) ---------------- */
let frameCv=null;
function plate(c,x,y,w,h){ G.rect(c,x,y,w,h,'#0e0c10'); G.rect(c,x+1,y+1,w-2,h-2,'#c99a62'); G.rect(c,x+2,y+2,w-4,h-4,'#4a3220'); G.rect(c,x+2,y+2,w-4,1,'#6a4a30'); G.rect(c,x+2,y+h-3,w-4,1,'#2a1a10');
  [[x+3,y+3],[x+w-4,y+3],[x+3,y+h-4],[x+w-4,y+h-4]].forEach(([a,b])=>{ G.px(c,a,b,'#e8b848'); }); }
I.plate = plate;
function woodFrame(c,x,y,w,h){ // leather satchel body
  const rnd=G.rng(31);
  for(let yy=y;yy<y+h;yy++) for(let xx=x;xx<x+w;xx++){ const e=Math.min(xx-x,yy-y,x+w-1-xx,yy-y>=0?y+h-1-yy:9); if(e>9) continue;
    let col=['#5a2e10','#ffc888','#f0b068','#e8a458','#e8a458','#e09a4c','#e09a4c','#d68e44','#d68e44','#9a5a24'][e];
    if(e>1&&e<9){ const n=rnd(); if(n<0.07) col='#d8903c'; else if(n<0.12) col='#c8802e'; if(yy<y+4&&e>1) col='#ffd29c'; }
    G.px(c,xx,yy,col); }
  // stitching
  for(let k=6;k<w-6;k+=4){ G.rect(c,x+k,y+4,2,1,'#e8d49a'); G.rect(c,x+k,y+h-5,2,1,'#e8d49a'); }
  for(let k=6;k<h-6;k+=4){ G.rect(c,x+4,y+k,1,2,'#e8d49a'); G.rect(c,x+w-5,y+k,1,2,'#e8d49a'); }
  [[x+3,y+3],[x+w-8,y+3],[x+3,y+h-8],[x+w-8,y+h-8]].forEach(([a,b])=>{ G.rect(c,a,b,5,5,'#2a1a06'); G.rect(c,a+1,b+1,3,3,'#e8b848'); G.px(c,a+1,b+1,'#fff2b8'); G.px(c,a+3,b+3,'#a87820'); });
}
function buildFrame(){
  const cv=G.canvas(160,270), c=cv.ctx;
  // header plates
  plate(c,6,5,92,18); plate(c,100,5,54,18);
  // grid frame
  woodFrame(c,6,25,148,202);
  G.rect(c,I.GX-3,I.GY-3,I.COLS*C+6,I.ROWS*C+6,'#5a2e10'); G.rect(c,I.GX-2,I.GY-2,I.COLS*C+4,I.ROWS*C+4,'#5a9a94');
  // bottom plates
  plate(c,6,230,58,34); plate(c,66,230,30,34); plate(c,98,230,56,34);
  G.rect(c,69,233,24,28,'#14121a');
  G.rect(c,102,240,48,14,'#120a0c');
  return cv;
}

/* ---------------- per-frame draw ---------------- */
I.draw = function(c, st, t){
  if(!frameCv) frameCv=buildFrame();
  c.drawImage(frameCv,0,0);
  const inv=st.inv; const occ=inv.occMap(st.drag&&st.drag.piece);
  for(let r=0;r<I.ROWS;r++) for(let col=0;col<I.COLS;col++){
    const x=I.GX+col*C, y=I.GY+r*C;
    if(inv.isOpen(col,r)){
      const p=occ.get(r*I.COLS+col);
      G.rect(c,x,y,C,C,'#a9d8d2');
      G.rect(c,x+1,y+1,C-2,C-2, p? G.mix('#d8f4ef',I.STAR_COL[DATA.FISH_BY_ID[p.f].star],0.16) : '#d8f4ef');
      G.rect(c,x+1,y+1,C-2,1,'#ffffff'); G.px(c,x+2,y+2,'#ffffff'); G.px(c,x+C-3,y+C-3,'#9ccac4'); G.rect(c,x+1,y+1,1,C-2,'#bfe6e0'); G.rect(c,x+1,y+C-2,C-2,1,'#8cc0ba');
    } else {
      G.rect(c,x,y,C,C,'#9cb4b0'); G.rect(c,x+1,y+1,C-2,C-2,'#b8ccc8'); for(let k=-C;k<C;k+=4){ for(let m=0;m<C;m++){ const px=x+k+m, py=y+m; if(px>=x+1&&px<x+C-1&&py>=y+1&&py<y+C-1) G.px(c,px,py,'#c8dad6'); } }
    }
  }
  // drop preview
  const d=st.drag;
  if(d && d.active){ const m=G.mask(d.piece.f,d.piece.rot); const gx=d.gx, gy=d.gy; if(gx!=null){ const ok=d.ok;
      for(const [cc,rr] of m.cells){ const X=gx+cc, Y=gy+rr; if(X<0||Y<0||X>=I.COLS||Y>=I.ROWS) continue; c.globalAlpha=0.45; G.rect(c,I.GX+X*C+1,I.GY+Y*C+1,C-2,C-2, ok?'#5af07a':'#f05a5a'); c.globalAlpha=1; } } }
  // pieces
  for(const p of inv.pieces){ if(d&&d.piece===p&&d.active) continue; const x=I.GX+p.gx*C, y=I.GY+p.gy*C;
    const def=DATA.FISH_BY_ID[p.f]; if(def.star>=4) glow(c,p,x,y,t,def);
    { const ol=G.fishTint(p.f,I.STAR_COL[def.star],glowCache); c.globalAlpha=def.item?0.0:0.55; G.drawFish(c,p.f,p.rot,x-1,y,ol); G.drawFish(c,p.f,p.rot,x+1,y,ol); G.drawFish(c,p.f,p.rot,x,y-1,ol); G.drawFish(c,p.f,p.rot,x,y+1,ol); c.globalAlpha=1; }
    G.drawFish(c,p.f,p.rot,x,y); G.drawEat(c,p.f,p.rot,x,y,t);
    if(st.selected===p){ const m=G.mask(p.f,p.rot); c.globalAlpha=0.5+Math.sin(t*8)*0.3; for(const [cc,rr] of m.cells){ const X=x+cc*C, Y=y+rr*C; c.strokeStyle='#ffe066'; c.lineWidth=1; c.strokeRect(X+0.5,Y+0.5,C-1,C-1);} c.globalAlpha=1; } }
  // fill indicator
  const used=inv.usedCells(), total=inv.open.size;
  G.rect(c,I.GX,I.GY+I.ROWS*C+3,I.COLS*C,2,'#1a1418'); G.rect(c,I.GX,I.GY+I.ROWS*C+3,Math.round(I.COLS*C*used/total),2, used/total>0.85?'#e85a4a':'#7ac06a');
};
function glow(c,p,x,y,t,def){ const col=def.star===5?'#ffe070':'#d890ff'; const img=G.fishTint(p.f,col,glowCache); c.globalAlpha=0.35+Math.sin(t*3+p.uid)*0.2;
  G.drawFish(c,p.f,p.rot,x-1,y,img); G.drawFish(c,p.f,p.rot,x+1,y,img); G.drawFish(c,p.f,p.rot,x,y-1,img); G.drawFish(c,p.f,p.rot,x,y+1,img); c.globalAlpha=1; }
const glowCache={};
I.glow = glow;

I.drawFloating = function(c,p,x,y,t,lift){ const def=DATA.FISH_BY_ID[p.f]; const m=G.mask(p.f,p.rot);
  if(lift){ c.globalAlpha=0.35; G.drawFish(c,p.f,p.rot,x+3,y+4,G.fishTint(p.f,'#000000')); c.globalAlpha=1; }
  if(def.star>=3) glow(c,p,x,y,t,def);
  G.drawFish(c,p.f,p.rot,x,y); G.drawEat(c,p.f,p.rot,x,y,t); return m; };
})();
