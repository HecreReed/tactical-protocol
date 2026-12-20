import * as THREE from "three";
import { G } from "./state.js";
import { V3, rayAABB, dist2d } from "./utils.js";
import { MAPS as NEW_MAPS, WORLD } from "./mapData.js";
const HALF = WORLD/2;
import { buildScenery, surfaceTheme } from './scenery.js';

export const MAPS = NEW_MAPS;
export { WORLD };

const inRect = (x,z,r)=> x>=r[0]&&x<=r[2]&&z>=r[1]&&z<=r[3];

export function inSite(pos){
  for(const [key,site] of Object.entries(G.map.sites)){
    if(inRect(pos.x,pos.z,site.rect) && (!G.map.data?.levels || Math.abs(pos.y-site.plant[2])<.8))return key;
  }
  return null;
}
export function levelAt(y,map=G.map.data){
  return map.levels.reduce((a,b)=>Math.abs(a.y-y)<=Math.abs(b.y-y)?a:b);
}
export function liftAt(pos){
  for(const {x,z,from,to} of G.map?.data?.lifts||[]){
    if(Math.hypot(pos.x-x,pos.z-z)>1.4)continue;
    if(Math.abs(pos.y-from)<.4)return V3(x,to,z);
    if(Math.abs(pos.y-to)<.4)return V3(x,from,z);
  }
  return null;
}

export function takeLift(ent,dest){
  if(!dest || G.now<ent.liftReady || ent.channel || ent.abilityState?.cocoon ||
     G.now<ent.abilityState?.tether?.until || G.now<ent.abilityState?.gravnetUntil)return false;
  if(G.dynColliders.some(({min,max})=>dest.y<max.y && dest.y+1.75>min.y &&
     dest.x>min.x-.4 && dest.x<max.x+.4 && dest.z>min.z-.4 && dest.z<max.z+.4))return false;
  ent.pos.copy(dest);
  ent.vel.set(0,0,0);
  ent.liftReady=G.now+1.2;
  return true;
}

export function inAnyOpen(x,z){return G.map.openRects.some(r=>inRect(x,z,r));}

function buildWalls(open){
  const isOpen=(x,z)=>open.some(r=>inRect(x,z,r));
  const boxes=[];
  for(let z=-HALF;z<HALF;z+=1){let rs=null;
    for(let x=-HALF;x<=HALF;x+=1){const solid=x<HALF&&!isOpen(x+.5,z+.5);
      if(solid&&rs===null)rs=x;if((!solid||x===HALF)&&rs!==null){boxes.push({min:V3(rs,0,z),max:V3(x,4,z+1)});rs=null;}}}
  return boxes;
}
function buildStairBoxes(s){
  const boxes=[],steps=Math.max(2,Math.ceil(s.h/.28));
  for(let i=0;i<steps;i++){
    const h=s.h*(i+1)/steps;
    let x1=s.x1,x2=s.x2,z1=s.z1,z2=s.z2;
    if(s.dir==='+x'){const w=(s.x2-s.x1)/steps;x1=s.x1+i*w;x2=x1+w;}
    else if(s.dir==='-x'){const w=(s.x2-s.x1)/steps;x2=s.x2-i*w;x1=x2-w;}
    else if(s.dir==='+z'){const w=(s.z2-s.z1)/steps;z1=s.z1+i*w;z2=z1+w;}
    else if(s.dir==='-z'){const w=(s.z2-s.z1)/steps;z2=s.z2-i*w;z1=z2-w;}
    boxes.push({min:V3(x1,s.base||0,z1),max:V3(x2,(s.base||0)+h,z2),walkable:true});}
  return boxes;
}

// 从地图数据构建碰撞体（外墙 + 内墙 + 平台 + 桥面 + 楼梯 + 箱子）
export function buildColliders(md, open){
  const colliders=[];
  for(const b of buildWalls(open)) colliders.push(b);
  for(const[x1,z1,x2,z2,h,y=0]of(md.innerWalls||[])) colliders.push({min:V3(x1,y,z1),max:V3(x2,y+h,z2)});
  for(const[x1,z1,x2,z2,h]of(md.platforms||[])) colliders.push({min:V3(x1,0,z1),max:V3(x2,h,z2),walkable:true});
  for(const[x1,z1,x2,z2,y]of(md.bridges||[])) colliders.push({min:V3(x1,y-.35,z1),max:V3(x2,y,z2),walkable:true});
  for(const s of md.stairs||[]){
    for(const b of buildStairBoxes(s)){
      colliders.push(b);
      if(s.rails)for(const x of [s.x1,s.x2]){
        colliders.push({min:V3(x-.095,b.max.y-.32,b.min.z),max:V3(x+.095,b.max.y+.85,b.max.z)});
      }
    }
  }
  for(const[cx,cz,s,h,tone,y0]of(md.crates||[])) colliders.push({min:V3(cx-s/2,y0||0,cz-s/2),max:V3(cx+s/2,(y0||0)+h,cz+s/2),wood:!tone});
  // 屋顶碰撞体向上加高：任何跳跃/技能都无法站上屋顶
  for(const[x1,z1,x2,z2,y]of(md.roofs||[])) colliders.push({min:V3(x1,y,z1),max:V3(x2,y+2.6,z2)});
  return colliders;
}

// 多层网格只采样指定的楼板、展台和扶梯。
// 相邻格高差 ≤.62 才连边（楼梯提供渐变），支持 AI 在高低差地图上寻路
export function buildNav(md, colliders){
  const open = md.open;
  const MARGIN = 0.45;
  const inAny = (x,z)=>open.some(r=>inRect(x,z,r));
  const overlapsM = (b,x,z)=> x>b.min.x-MARGIN && x<b.max.x+MARGIN && z>b.min.z-MARGIN && z<b.max.z+MARGIN;

  // ---- 碰撞体分桶（空间哈希）：大世界下加速楼层采样与 LOS ----
  const BS = 5, BN = Math.ceil(WORLD/BS)+1;
  const buckets = new Map();
  const bkey = (bx,bz)=> bx*1000+bz;
  for(const b of colliders){
    const x0=Math.max(0,Math.floor((b.min.x+HALF)/BS)), x1=Math.min(BN-1,Math.floor((b.max.x+HALF)/BS));
    const z0=Math.max(0,Math.floor((b.min.z+HALF)/BS)), z1=Math.min(BN-1,Math.floor((b.max.z+HALF)/BS));
    for(let bx=x0;bx<=x1;bx++) for(let bz=z0;bz<=z1;bz++){
      const k=bkey(bx,bz);
      if(!buckets.has(k)) buckets.set(k,[]);
      buckets.get(k).push(b);
    }
  }
  let qStamp = 0;
  const qOut = [];
  const query = (minx,minz,maxx,maxz)=>{
    qOut.length = 0; qStamp++;
    const x0=Math.max(0,Math.floor((minx+HALF)/BS)), x1=Math.min(BN-1,Math.floor((maxx+HALF)/BS));
    const z0=Math.max(0,Math.floor((minz+HALF)/BS)), z1=Math.min(BN-1,Math.floor((maxz+HALF)/BS));
    for(let bx=x0;bx<=x1;bx++) for(let bz=z0;bz<=z1;bz++){
      const arr=buckets.get(bkey(bx,bz)); if(!arr) continue;
      for(const b of arr){ if(b._q===qStamp) continue; b._q=qStamp; qOut.push(b); }
    }
    return qOut;
  };

  const cells = new Map();       // "ix,iz,f" -> {x,z,y:f}
  const byCell = new Map();      // "ix,iz" -> [f,...]
  for(let ix=-HALF;ix<HALF;ix++){
    for(let iz=-HALF;iz<HALF;iz++){
      const x=ix+.5, z=iz+.5;
      if(!inAny(x,z)) continue;
      const near = query(x-1, z-1, x+1, z+1);
      const floors=new Set([0]);
      for(const b of near){
        if(md.levels ? !b.walkable : b.max.y>3.2 || b.max.y<.25) continue;
        if(x>b.min.x-.15 && x<b.max.x+.15 && z>b.min.z-.15 && z<b.max.z+.15) floors.add(Math.round(b.max.y*20)/20);
      }
      for(const f of floors){
        let blocked=false;
        for(const b of near){
          if(b.max.y<=f+.45 || b.min.y>=f+1.65) continue;
          if(overlapsM(b,x,z)){ blocked=true; break; }
        }
        if(blocked) continue;
        cells.set(`${ix},${iz},${f}`, {x,z,y:f});
        const ck=`${ix},${iz}`;
        if(!byCell.has(ck)) byCell.set(ck,[]);
        byCell.get(ck).push(f);
      }
    }
  }

  const idx = new Map(), wps=[], edges=[];
  let id=0;
  for(const [key,c] of cells){
    idx.set(key,id++);
    wps.push(V3(c.x, c.y+1.1, c.z));
    edges.push([]);
  }

  const _los=(a,b)=>{const dir=V3(b.x-a.x,b.y-a.y,b.z-a.z);const len=dir.length();if(len<1e-4)return true;dir.divideScalar(len);
    const near=query(Math.min(a.x,b.x)-.6,Math.min(a.z,b.z)-.6,Math.max(a.x,b.x)+.6,Math.max(a.z,b.z)+.6);
    for(const box of near)if(rayAABB(a,dir,box,len)<len)return false;return true;};
  const _edge=(a,b)=>{const dx=b.x-a.x,dz=b.z-a.z,l=Math.hypot(dx,dz)||1,px=-dz/l*.35,pz=dx/l*.35;
    for(const[ox,oz]of[[0,0],[px,pz],[-px,-pz]]){const A=V3(a.x+ox,a.y,a.z+oz),B=V3(b.x+ox,b.y,b.z+oz);if(!_los(A,B))return false;const Al=V3(A.x,a.y-.55,A.z),Bl=V3(B.x,b.y-.55,B.z);if(!_los(Al,Bl))return false;}return true;};
  const nearFloor=(ck,f)=>{
    const fl=byCell.get(ck); if(!fl) return null;
    let best=null,bd=.63;
    for(const g of fl){ const d=Math.abs(g-f); if(d<bd){bd=d;best=g;} }
    return best;
  };

  const STEP = .62;
  for(const [key,c] of cells){
    const i=idx.get(key);
    const [ix,iz] = key.split(',').map(Number);
    const f = c.y;
    const dirs = [[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];
    for(const [dx,dz] of dirs){
      const nf = nearFloor(`${ix+dx},${iz+dz}`, f);
      if(nf===null || Math.abs(nf-f)>STEP) continue;
      const k2=`${ix+dx},${iz+dz},${nf}`;
      if(!cells.has(k2)) continue;
      const j=idx.get(k2);
      if(dx!==0 && dz!==0){
        const o1=nearFloor(`${ix+dx},${iz}`, f), o2=nearFloor(`${ix},${iz+dz}`, f);
        if(o1===null || o2===null || Math.abs(o1-f)>STEP || Math.abs(o2-f)>STEP) continue;
      }
      if(edges[i].includes(j)) continue;
      const c2=cells.get(k2);
      if(!_edge(V3(c.x,f+1.1,c.z), V3(c2.x,nf+1.1,c2.z))) continue;
      edges[i].push(j); edges[j].push(i);
    }
  }

  for(const {x,z,from,to} of md.lifts||[]){
    const node=y=>idx.get(`${Math.floor(x)},${Math.floor(z)},${y}`);
    const a=node(from),b=node(to);
    if(a==null||b==null)throw new Error('直梯出口被阻挡');
    edges[a].push(b);edges[b].push(a);
  }
  // 先找出进攻出生点可达的最大连通区域，再在该区域内剪死胡同
  const startCells = md.spawns.atk.map(([x,z,y=0])=>`${Math.floor(x)},${Math.floor(z)},${y}`).filter(k=>cells.has(k));
  const start = startCells.length ? idx.get(startCells[0]) : 0;
  const mainSet=new Set([start]), q=[start];
  while(q.length){const c=q.shift();for(const n of edges[c])if(!mainSet.has(n)){mainSet.add(n);q.push(n);}}
  if(mainSet.size!==wps.length) console.warn(`[map ${md.id}] nav disconnected cells: ${wps.length-mainSet.size}`);

  return pruneDeadEnds(wps, edges, md, mainSet);
}

function pruneDeadEnds(wps, edges, md, mainSet){
  const n=wps.length;
  const keep=new Array(n).fill(false);
  for(const i of mainSet) keep[i]=true;
  const protect=new Array(n).fill(false);
  const inRectW=(w,r)=> w.x>=r[0]-.5 && w.x<=r[2]+.5 && w.z>=r[1]-.5 && w.z<=r[3]+.5;
  for(let i=0;i<n;i++){
    if(!keep[i]) continue;
    const w=wps[i];
    const near=(x,z,rad)=>Math.hypot(w.x-x,w.z-z)<rad;
    for(const [x,z] of md.spawns.atk) if(near(x,z,3)){ protect[i]=true; break; }
    for(const [x,z] of md.spawns.def) if(near(x,z,3)){ protect[i]=true; break; }
    if(!protect[i]) for(const k of Object.keys(md.sites||{})) if(inRectW(w,md.sites[k].rect)){ protect[i]=true; break; }
    if(!protect[i]) for(const p of md.defPostList||[]) if(near(p.p[0],p.p[1],3)){ protect[i]=true; break; }
    if(!protect[i]) for(const k of Object.keys(md.atkHolds||{})) for(const h of md.atkHolds[k]) if(near(h.p[0],h.p[1],3)){ protect[i]=true; break; }
    if(!protect[i]) for(const k of Object.keys(md.stages||{})){ const s=md.stages[k]; if(near(s[0],s[1],3)){ protect[i]=true; break; } }
    if(!protect[i]) for(const k of Object.keys(md.chokes||{})){ const c=md.chokes[k]; if(near(c[0],c[1],2.5)){ protect[i]=true; break; } }
    if(!protect[i]) for(const k of Object.keys(md.smokePoints||{})) for(const p of md.smokePoints[k]) if(near(p[0],p[1],2)){ protect[i]=true; break; }
  }
  const deg=edges.map(e=>e.length);
  let changed=true;
  while(changed){
    changed=false;
    for(let i=0;i<n;i++) if(keep[i] && !protect[i] && deg[i]<=1){
      keep[i]=false; changed=true;
      for(const nb of edges[i]) if(keep[nb]) deg[nb]--;
    }
  }
  const remap=new Map(), outW=[], outE=[];
  for(let i=0;i<n;i++) if(keep[i]){ remap.set(i,outW.length); outW.push(wps[i]); outE.push([]); }
  for(let i=0;i<n;i++) if(keep[i]) for(const j of edges[i]) if(keep[j]) outE[remap.get(i)].push(remap.get(j));
  // 二次验证连通性
  const comp=new Array(outW.length).fill(-1); let cid=0;
  for(let i=0;i<outW.length;i++) if(comp[i]===-1){ const q=[i]; comp[i]=cid; while(q.length){ const c=q.shift(); for(const nb of outE[c]) if(comp[nb]===-1){ comp[nb]=cid; q.push(nb);} } cid++; }
  if(cid>1) console.warn(`[map ${md.id}] nav components after prune: ${cid}`);
  return {wps:outW, edges:outE};
}

let wt, ct, mt;
function wallTexture(){
  if(wt)return wt;
  const c=document.createElement('canvas');c.width=256;c.height=256;
  const g=c.getContext('2d');
  g.fillStyle='#8f989e';g.fillRect(0,0,256,256);
  // 细颗粒噪声
  for(let i=0;i<900;i++){
    g.fillStyle=`rgba(${Math.random()<.5?255:0},${Math.random()<.5?255:20},${Math.random()<.5?255:30},${.02+Math.random()*.05})`;
    g.fillRect(Math.random()*256,Math.random()*256,2+Math.random()*3,2+Math.random()*3);
  }
  // 大板块分缝
  g.strokeStyle='rgba(20,26,32,.5)';g.lineWidth=3;
  for(let y=0;y<=256;y+=64){g.beginPath();g.moveTo(0,y);g.lineTo(256,y);g.stroke();}
  for(let x=0;x<=256;x+=128){g.beginPath();g.moveTo(x,0);g.lineTo(x,256);g.stroke();}
  g.strokeStyle='rgba(255,255,255,.10)';g.lineWidth=1;
  for(let y=2;y<=256;y+=64){g.beginPath();g.moveTo(0,y);g.lineTo(256,y);g.stroke();}
  // 风化流痕
  for(let i=0;i<14;i++){
    const x=Math.random()*256, h=30+Math.random()*90;
    const gr=g.createLinearGradient(0,64,0,64+h);
    gr.addColorStop(0,'rgba(30,36,42,.22)');gr.addColorStop(1,'rgba(30,36,42,0)');
    g.fillStyle=gr;g.fillRect(x,64*(1+Math.floor(Math.random()*3)),3+Math.random()*5,h);
  }
  // 螺栓
  g.fillStyle='rgba(24,30,36,.7)';
  for(let y=8;y<256;y+=64)for(let x=8;x<256;x+=32){g.beginPath();g.arc(x,y,2.2,0,7);g.fill();}
  // 底部污渍带
  const dirt=g.createLinearGradient(0,200,0,256);
  dirt.addColorStop(0,'rgba(26,30,26,0)');dirt.addColorStop(1,'rgba(26,30,26,.35)');
  g.fillStyle=dirt;g.fillRect(0,200,256,56);
  wt=new THREE.CanvasTexture(c);wt.wrapS=wt.wrapT=THREE.RepeatWrapping;wt.colorSpace=THREE.SRGBColorSpace;
  return wt;
}
const fts = {};
export function clearTextureCache(){
  wt=ct=mt=null;
  for(const key of Object.keys(fts))delete fts[key];
}
function floorTexture(theme='stone'){
  if(fts[theme]) return fts[theme];
  const c=document.createElement('canvas');c.width=256;c.height=256;
  const g=c.getContext('2d');
  if(theme==='terrace'){
    // 山地梯田：弯弯曲曲的等高线曲面感
    g.fillStyle='#a89a86';g.fillRect(0,0,256,256);
    for(let i=0;i<900;i++){
      g.fillStyle=`rgba(${Math.random()<.5?80:200},${Math.random()<.5?70:190},${Math.random()<.5?60:170},${.03+Math.random()*.05})`;
      g.fillRect(Math.random()*256,Math.random()*256,2,2);
    }
    // 多层不规则等高曲线
    for(let ring=0;ring<9;ring++){
      const cx=128+Math.sin(ring*2.3)*40, cy=128+Math.cos(ring*1.7)*40;
      const baseR=22+ring*16;
      g.beginPath();
      for(let a=0;a<=Math.PI*2+.01;a+=.22){
        const rr=baseR+Math.sin(a*3+ring)*8+Math.cos(a*5-ring*2)*5;
        const x=cx+Math.cos(a)*rr, y=cy+Math.sin(a)*rr;
        a===0?g.moveTo(x,y):g.lineTo(x,y);
      }
      g.closePath();
      g.strokeStyle=`rgba(70,58,46,${.34-ring*.02})`;g.lineWidth=2.4;g.stroke();
      g.fillStyle=`rgba(${150+ring*6},${138+ring*5},${118+ring*4},.10)`;g.fill();
    }
  } else if(theme==='snow'){
    g.fillStyle='#dee6ec';g.fillRect(0,0,256,256);
    for(let i=0;i<26;i++){
      const x=Math.random()*256,y=Math.random()*256,r=14+Math.random()*36;
      const gr=g.createRadialGradient(x,y,2,x,y,r);
      gr.addColorStop(0,'rgba(255,255,255,.5)');gr.addColorStop(1,'rgba(255,255,255,0)');
      g.fillStyle=gr;g.beginPath();g.arc(x,y,r,0,7);g.fill();
    }
    g.strokeStyle='rgba(120,140,160,.24)';g.lineWidth=1.6;
    for(let i=0;i<8;i++){
      let x=Math.random()*256,y=Math.random()*256;
      g.beginPath();g.moveTo(x,y);
      for(let j=0;j<4;j++){x+=(Math.random()-.5)*70;y+=(Math.random()-.5)*70;g.lineTo(x,y);}
      g.stroke();
    }
  } else if(theme==='tile'){
    g.fillStyle='#c2b598';g.fillRect(0,0,256,256);
    for(let i=0;i<700;i++){
      g.fillStyle=`rgba(${Math.random()<.5?90:220},${Math.random()<.5?80:205},${Math.random()<.5?60:180},${.04+Math.random()*.05})`;
      g.fillRect(Math.random()*256,Math.random()*256,2.5,2.5);
    }
    g.strokeStyle='rgba(72,60,44,.5)';g.lineWidth=3;
    for(let v=0;v<=256;v+=64){g.beginPath();g.moveTo(v,0);g.lineTo(v,256);g.stroke();g.beginPath();g.moveTo(0,v);g.lineTo(256,v);g.stroke();}
    g.strokeStyle='rgba(72,60,44,.25)';g.lineWidth=1.4;
    for(let v=32;v<256;v+=64){g.beginPath();g.moveTo(v,0);g.lineTo(v,256);g.stroke();g.beginPath();g.moveTo(0,v);g.lineTo(256,v);g.stroke();}
  } else if(theme==='asphalt'){
    g.fillStyle='#75797f';g.fillRect(0,0,256,256);
    for(let i=0;i<1400;i++){
      g.fillStyle=`rgba(${Math.random()<.5?40:180},${Math.random()<.5?44:184},${Math.random()<.5?50:190},${.04+Math.random()*.05})`;
      g.fillRect(Math.random()*256,Math.random()*256,1.6,1.6);
    }
    g.strokeStyle='rgba(226,214,150,.55)';g.lineWidth=5;g.setLineDash([26,20]);
    g.beginPath();g.moveTo(128,0);g.lineTo(128,256);g.stroke();g.setLineDash([]);
    g.strokeStyle='rgba(36,40,46,.5)';g.lineWidth=1.6;
    for(let i=0;i<6;i++){
      let x=Math.random()*256,y=Math.random()*256;
      g.beginPath();g.moveTo(x,y);
      for(let j=0;j<5;j++){x+=(Math.random()-.5)*50;y+=(Math.random()-.5)*50;g.lineTo(x,y);}
      g.stroke();
    }
  } else if(theme==='deck'){
    g.fillStyle='#95a2ac';g.fillRect(0,0,256,256);
    g.strokeStyle='rgba(40,50,58,.5)';g.lineWidth=3;
    for(let v=0;v<=256;v+=85){g.beginPath();g.moveTo(v,0);g.lineTo(v,256);g.stroke();}
    for(let v=0;v<=256;v+=85){g.beginPath();g.moveTo(0,v);g.lineTo(256,v);g.stroke();}
    g.fillStyle='rgba(52,62,70,.6)';
    for(let y=12;y<256;y+=28)for(let x=12;x<256;x+=28)g.fillRect(x,y,7,3);
  } else {
    g.fillStyle='#a8b0b5';g.fillRect(0,0,256,256);
    for(let i=0;i<1200;i++){
      g.fillStyle=`rgba(${Math.random()<.5?70:200},${Math.random()<.5?76:206},${Math.random()<.5?82:210},${.03+Math.random()*.06})`;
      g.fillRect(Math.random()*256,Math.random()*256,1.5+Math.random()*2.5,1.5+Math.random()*2.5);
    }
    g.strokeStyle='rgba(40,48,54,.5)';g.lineWidth=3;
    g.strokeRect(0,0,256,256);
    g.beginPath();g.moveTo(128,0);g.lineTo(128,256);g.stroke();
    g.beginPath();g.moveTo(0,128);g.lineTo(256,128);g.stroke();
    g.strokeStyle='rgba(50,56,62,.45)';g.lineWidth=1.4;
    for(let i=0;i<7;i++){
      let x=Math.random()*256,y=Math.random()*256;
      g.beginPath();g.moveTo(x,y);
      for(let j=0;j<5;j++){x+=(Math.random()-.5)*44;y+=(Math.random()-.5)*44;g.lineTo(x,y);}
      g.stroke();
    }
    g.fillStyle='rgba(36,42,48,.8)';g.fillRect(196,196,40,40);
    g.strokeStyle='rgba(90,100,108,.9)';g.lineWidth=2;
    for(let i=0;i<5;i++){g.beginPath();g.moveTo(200,200+i*8);g.lineTo(232,200+i*8);g.stroke();}
  }
  const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;
  fts[theme]=t;
  return t;
}
function crateTexture(){
  if(ct)return ct;
  const c=document.createElement('canvas');c.width=256;c.height=256;
  const g=c.getContext('2d');
  g.fillStyle='#7d6850';g.fillRect(0,0,256,256);
  // 木纹
  for(let i=0;i<40;i++){
    g.strokeStyle=`rgba(${40+Math.random()*30},${28+Math.random()*22},${16+Math.random()*14},${.14+Math.random()*.18})`;
    g.lineWidth=1+Math.random()*2;
    const y=Math.random()*256;
    g.beginPath();g.moveTo(0,y);
    g.bezierCurveTo(64,y+(Math.random()-.5)*10,192,y+(Math.random()-.5)*10,256,y+(Math.random()-.5)*8);
    g.stroke();
  }
  // 板条
  g.strokeStyle='rgba(30,22,14,.6)';g.lineWidth=5;
  for(let y=0;y<=256;y+=42){g.beginPath();g.moveTo(0,y);g.lineTo(256,y);g.stroke();}
  g.strokeStyle='rgba(255,235,200,.14)';g.lineWidth=2;
  for(let y=20;y<=256;y+=42){g.beginPath();g.moveTo(0,y);g.lineTo(256,y);g.stroke();}
  // 金属包角
  g.fillStyle='rgba(52,58,64,.95)';
  g.fillRect(0,0,34,10);g.fillRect(0,0,10,34);
  g.fillRect(222,0,34,10);g.fillRect(246,0,10,34);
  g.fillRect(0,246,34,10);g.fillRect(0,222,10,34);
  g.fillRect(222,246,34,10);g.fillRect(246,222,10,34);
  // 铆钉
  g.fillStyle='rgba(180,190,200,.85)';
  for(const [x,y] of [[6,6],[28,6],[6,28],[250,6],[228,6],[250,28],[6,250],[28,250],[6,228],[250,250],[228,250],[250,228]]){
    g.beginPath();g.arc(x,y,2.4,0,7);g.fill();
  }
  // 印刷标识
  g.fillStyle='rgba(30,24,16,.5)';
  g.font='700 26px Arial';g.textAlign='center';
  g.fillText('TP-07',128,140);
  g.strokeStyle='rgba(30,24,16,.5)';g.lineWidth=2;g.strokeRect(88,112,80,40);
  ct=new THREE.CanvasTexture(c);ct.wrapS=ct.wrapT=THREE.RepeatWrapping;ct.colorSpace=THREE.SRGBColorSpace;
  return ct;
}
function metalTexture(){
  if(mt)return mt;
  const c=document.createElement('canvas');c.width=256;c.height=256;
  const g=c.getContext('2d');
  g.fillStyle='#7e8a92';g.fillRect(0,0,256,256);
  // 拉丝
  for(let i=0;i<160;i++){
    g.strokeStyle=`rgba(${Math.random()<.5?230:60},${Math.random()<.5?236:70},${Math.random()<.5?240:80},${.03+Math.random()*.05})`;
    g.lineWidth=1;
    const y=Math.random()*256;
    g.beginPath();g.moveTo(0,y);g.lineTo(256,y);g.stroke();
  }
  // 面板缝 + 螺丝
  g.strokeStyle='rgba(30,38,44,.6)';g.lineWidth=3;
  g.strokeRect(14,14,228,228);
  g.fillStyle='rgba(30,38,44,.8)';
  for(const [x,y] of [[22,22],[234,22],[22,234],[234,234],[128,22],[128,234],[22,128],[234,128]]){
    g.beginPath();g.arc(x,y,3,0,7);g.fill();
  }
  // 警示斜纹带
  g.save();g.beginPath();g.rect(0,108,256,40);g.clip();
  for(let x=-40;x<300;x+=28){
    g.fillStyle=x/28%2?'rgba(220,180,40,.5)':'rgba(30,34,38,.5)';
    g.beginPath();g.moveTo(x,148);g.lineTo(x+14,108);g.lineTo(x+28,108);g.lineTo(x+14,148);g.closePath();g.fill();
  }
  g.restore();
  mt=new THREE.CanvasTexture(c);mt.wrapS=mt.wrapT=THREE.RepeatWrapping;mt.colorSpace=THREE.SRGBColorSpace;
  return mt;
}
function letterTexture(ch,color){
  const c=document.createElement('canvas');c.width=256;c.height=256;
  const g=c.getContext('2d');
  g.strokeStyle=color;g.lineWidth=14;g.globalAlpha=.9;
  g.font='900 190px Arial';g.textAlign='center';g.textBaseline='middle';
  g.strokeText(ch,128,138);
  g.lineWidth=4;g.globalAlpha=.55;g.strokeText(ch,128,138);
  return new THREE.CanvasTexture(c);
}

export function buildMap(scene, mapId){
  const md = MAPS.find(m=>m.id===mapId)||MAPS[0];
  const open = md.open.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const walls = buildWalls(open);
  const colliders=buildColliders(md,open);
  const floor=floorTexture(surfaceTheme(md.id));
  floor.repeat.set(26,26);
  floor.anisotropy=8;
  buildScenery(scene,md,walls,WORLD,buildStairBoxes,{
    wall:wallTexture(),crate:crateTexture(),metal:metalTexture(),floor,
    letter:key=>letterTexture(key,'#ffd47a'),
  });
  const mmExtra=[];
  for(const [type,rects] of [['wall',md.innerWalls],['plat',md.platforms],['plat',md.bridges]]){
    for(const [x1,z1,x2,z2] of rects)mmExtra.push({x1,z1,x2,z2,type});
  }
  for(const [x,z,s] of md.crates) mmExtra.push({x1:x-s/2,z1:z-s/2,x2:x+s/2,z2:z+s/2,type:'crate'});

  G.colliders = colliders;
  G.colGrid = buildColliderGrid(colliders);

  // 自动生成网格导航图
  const nav = buildNav(md, colliders);
  const wps = nav.wps, edges = nav.edges;

  G.map = {
    id:md.id,name:md.name,data:md,
    walls,wps,edges,
    openRects:open,
    sites:Object.fromEntries(Object.entries(md.sites).map(([k,s])=>[k,{min:{x:s.rect[0],z:s.rect[1]},max:{x:s.rect[2],z:s.rect[3]},plant:s.plant,rect:s.rect}])),
    siteKeys:Object.keys(md.sites),
    defPostList:md.defPostList,atkHolds:md.atkHolds,
    smokePoints:md.smokePoints,chokes:md.chokes,stages:md.stages,
    spawns:{atk:md.spawns.atk.map(([x,z,y=0])=>({pos:V3(x,y,z),yaw:md.spawns.atkYaw})),def:md.spawns.def.map(([x,z,y=0])=>({pos:V3(x,y,z),yaw:md.spawns.defYaw}))},
    barriers:md.barriers.map(b=>({min:V3(b.rect[0],0,b.rect[1]),max:V3(b.rect[2],md.levels?30:md.tunnels?.length?7:4,b.rect[3]),side:b.side})),
    accent:md.accent,mmExtra
  };

  // 确保出生点不在墙里 / 地图外：若非法则吸附到最近可用导航格
  function safeSpawn(pos){
    const open=G.map.openRects;
    const inAny=(x,z)=>open.some(r=>x>=r[0]&&x<=r[2]&&z>=r[1]&&z<=r[3]);
    const inSolid=(x,z)=>G.colliders.some(b=>b.max.y>pos.y+.5 && b.min.y<=pos.y+1.4 && x>=b.min.x-0.35 && x<=b.max.x+0.35 && z>=b.min.z-0.35 && z<=b.max.z+0.35);
    if(inAny(pos.x,pos.z) && !inSolid(pos.x,pos.z)) return;
    let best=null,bd=Infinity;
    for(const w of G.map.wps){
      if(!inAny(w.x,w.z)) continue;
      if(inSolid(w.x,w.z)) continue;
      const d=Math.hypot(w.x-pos.x,w.z-pos.z);
      if(d<bd){ bd=d; best=w; }
    }
    if(best){ pos.x=best.x; pos.z=best.z; }
  }
  for(const s of G.map.spawns.atk) safeSpawn(s.pos);
  for(const s of G.map.spawns.def) safeSpawn(s.pos);
}

export function validateMaps(){
  const out={};
  const previousMap=G.map, previousColliders=G.colliders;
  const point=(raw)=>{
    if(Array.isArray(raw)) return V3(raw[0],raw[2]??0,raw[1]);
    if(raw?.p) return V3(raw.p[0],raw.y??raw.p[2]??0,raw.p[1]);
    return V3(raw.x,raw.y??0,raw.z);
  };
  for(const md of MAPS){
    const open=md.open.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    const colliders=buildColliders(md, open);
    const nav=buildNav(md, colliders);
    G.map={id:md.id,wps:nav.wps,edges:nav.edges,openRects:md.open};
    G.colliders=colliders;
    const destinations=[];
    for(const [site,data] of Object.entries(md.sites)) destinations.push([`${site}:plant`,data.plant]);
    for(const [site,data] of Object.entries(md.stages||{})) destinations.push([`${site}:stage`,data]);
    (md.defPostList||[]).forEach((data,i)=>destinations.push([`def:${i}`,data]));
    for(const [site,holds] of Object.entries(md.atkHolds||{})) holds.forEach((data,i)=>destinations.push([`${site}:hold:${i}`,data]));
    const failures=[];
    let criticalRoutes=0;
    [...md.spawns.atk,...md.spawns.def].forEach((spawn,spawnIndex)=>{
      const from=point(spawn);
      for(const [label,raw] of destinations){
        criticalRoutes++;
        const to=snapToNav(point(raw));
        if(navDistance(from,to)>1.1&&!findPath(from,to,spawnIndex+1).length) failures.push(`spawn:${spawnIndex}->${label}`);
      }
    });
    out[md.id]={totalCells:nav.wps.length,criticalRoutes,unreachable:failures.length,failures};
  }
  G.map=previousMap;G.colliders=previousColliders;
  return out;
}

export function nearestWp(pos, yw=2){
  let best=0,bd=Infinity;
  G.map.wps.forEach((w,i)=>{const d=dist2d(w,pos)+Math.abs((w.y-1.1)-pos.y)*yw;if(d<bd){bd=d;best=i;}});
  return best;
}

// Navigation goals use feet height. Vertical separation must never count as
// arrival just because two points overlap on the minimap.
export function navDistance(a,b, verticalWeight=1.5){
  return Math.hypot(a.x-b.x, a.z-b.z, (a.y-b.y)*verticalWeight);
}
export function atNavGoal(pos, goal, radius=1.1, floorTolerance=.8){
  return Math.abs(pos.y-goal.y) <= floorTolerance && navDistance(pos, goal) <= radius;
}
// 路径线段是否畅通（带玩家半径余量，检查静态和动态碰撞体；高度相对判定，支持高台/桥面）
export function pathClear(a,b, margin=.45){
  const dx=b.x-a.x, dy=b.y-a.y, dz=b.z-a.z;
  const len = Math.hypot(dx,dy,dz); if(len<1e-4) return true;
  const l2 = Math.hypot(dx,dz)||1;
  const px = -dz/l2*margin, pz = dx/l2*margin;
  const feet = Math.min(a.y,b.y) - 1.1;
  // 射线能越过中庭和梯井，走捷径前还要检查脚下是否连续。
  if(G.map?.data?.levels){
    const count=Math.ceil(l2/.65);
    for(let i=1;i<count;i++){
      const t=i/count,x=a.x+dx*t,z=a.z+dz*t,y=a.y+dy*t-1.1;
      if(y>.6 && !colQuery(x,z,x,z).some(box=>box.walkable && Math.abs(box.max.y-y)<.68 &&
         x>=box.min.x && x<=box.max.x && z>=box.min.z && z<=box.max.z))return false;
    }
  }
  const statics = colQuery(Math.min(a.x,b.x)-1, Math.min(a.z,b.z)-1, Math.max(a.x,b.x)+1, Math.max(a.z,b.z)+1);
  for(const list of [statics, G.dynColliders]){
    for(const box of list){
      if(box.max.y < feet + .45) continue;         // 脚下楼层 / 可跨矮台阶
      if(box.min.y > feet + 1.8) continue;         // 高于头顶（桥面/屋顶下穿行）
      for(const off of [[0,0],[px,pz],[-px,-pz]]){
        const o = V3(a.x+off[0], a.y, a.z+off[1]);
        const dir = V3(dx,dy,dz); dir.divideScalar(len);
        if(rayAABB(o, dir, box, len) < len) return false;
        if(rayAABB(V3(o.x,o.y-.55,o.z), dir, box, len) < len) return false;
      }
    }
  }
  return true;
}

// ---- 运行时碰撞体空间网格：moveEntity / rayWalls / pathClear 加速 ----
export function buildColliderGrid(colliders){
  const BS = 6, BN = Math.ceil(WORLD/BS) + 2;
  const map = new Map();
  const key = (bx,bz)=> bx*1000+bz;
  for(const b of colliders){
    const x0=Math.max(0,Math.floor((b.min.x+HALF)/BS)), x1=Math.min(BN-1,Math.floor((b.max.x+HALF)/BS));
    const z0=Math.max(0,Math.floor((b.min.z+HALF)/BS)), z1=Math.min(BN-1,Math.floor((b.max.z+HALF)/BS));
    for(let bx=x0;bx<=x1;bx++) for(let bz=z0;bz<=z1;bz++){
      const k=key(bx,bz);
      if(!map.has(k)) map.set(k,[]);
      map.get(k).push(b);
    }
  }
  return { BS, BN, map, key };
}
let _qStamp = 0;
const _qOut = [];
export function colQuery(minx, minz, maxx, maxz){
  const grid = G.colGrid;
  _qOut.length = 0;
  if(!grid){ for(const b of G.colliders) _qOut.push(b); return _qOut; }
  _qStamp++;
  const x0=Math.max(0,Math.floor((minx+HALF)/grid.BS)), x1=Math.min(grid.BN-1,Math.floor((maxx+HALF)/grid.BS));
  const z0=Math.max(0,Math.floor((minz+HALF)/grid.BS)), z1=Math.min(grid.BN-1,Math.floor((maxz+HALF)/grid.BS));
  for(let bx=x0;bx<=x1;bx++) for(let bz=z0;bz<=z1;bz++){
    const arr = grid.map.get(grid.key(bx,bz)); if(!arr) continue;
    for(const b of arr){ if(b.__q===_qStamp) continue; b.__q=_qStamp; _qOut.push(b); }
  }
  return _qOut;
}

export function groundAt(x,z,ceiling){
  return dropPosition(V3(x,ceiling,z));
}

export function bridgeAt(x,z){
  return G.map?.data?.bridges?.find(([l,t,r,b])=>x>=l && x<=r && z>=t && z<=b);
}

export function tacticalPoint(x,z,level){
  const floor=G.map?.data?.levels?.[level];
  if(floor){
    const p=groundAt(x,z,floor.y+.35);
    if(Math.abs(p.y-floor.y)>.6 || colQuery(x-.38,z-.38,x+.38,z+.38).some(b=>
      b.max.y>p.y+.35 && b.min.y<p.y+1.75 && x>b.min.x-.38 && x<b.max.x+.38 && z>b.min.z-.38 && z<b.max.z+.38))return null;
    return p;
  }
  const bridge=bridgeAt(x,z);
  if(!bridge)return groundAt(x,z,3.25);
  return groundAt(x,z,level?bridge[4]:bridge[4]-.4);
}

export function sameFloor(a,b,limit=1.25){
  return Math.abs(a.y-b.y)<=limit;
}

// 掉落物落在脚下最近的静态表面，保留桥下与桥上的高度差。
export function dropPosition(pos){
  const p = pos.clone();
  p.y = 0;
  for(const b of colQuery(pos.x,pos.z,pos.x,pos.z)){
    if(pos.x < b.min.x || pos.x > b.max.x || pos.z < b.min.z || pos.z > b.max.z) continue;
    if(b.max.y <= pos.y + .05) p.y = Math.max(p.y, b.max.y);
  }
  return p;
}

// 把目标点吸附到与请求高度最接近的导航节点楼层。
export function snapToNav(p){
  let best=null,bd=Infinity;
  for(const w of G.map.wps){
    const feetY = w.y - 1.1;
    const d = Math.hypot(w.x-p.x, w.z-p.z, (feetY-p.y)*2);
    if(d<bd){ bd=d; best=w; }
  }
  if(best) p.y = Math.max(0, best.y - 1.1);
  return p;
}

// ---- A* pathfinding with diagonal edges ----
function heappush(h, id, f){
  let i = h.length; h.push({id, f});
  while(i>0){ const p=(i-1)>>1; if(h[p].f <= f) break; h[i]=h[p]; i=p; }
  h[i] = {id, f};
}
function heappop(h){
  if(h.length===1)return h.pop();
  const root=h[0],last=h.pop();
  let i=0;
  while(i*2+1<h.length){
    let child=i*2+1;
    if(child+1<h.length && h[child+1].f<h[child].f)child++;
    if(last.f<=h[child].f)break;
    h[i]=h[child];
    i=child;
  }
  h[i]=last;
  return root;
}
// A* 复用缓冲（generation 标记）：消除每次寻路 70KB+ 分配导致的 GC 卡顿
let _pfG = null, _pfFrom = null, _pfGen = null, _pfClosed = null, _pfGenId = 0, _pfN = 0;
let _lastPathStats = {found:false, finalized:0, duplicateFinalized:0, stalePops:0, pushes:0};

function routeBias(seed, from, to){
  if(!seed) return 0;
  let h = (Math.imul((seed|0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(from+1, 0xc2b2ae35) ^ Math.imul(to+1, 0x27d4eb2f)) >>> 0;
  h ^= h >>> 16;
  return (h & 1023) / 1023 * .035;
}

export function getLastPathStats(){ return {..._lastPathStats}; }

export function findPath(fromPos, toPos, routeSeed=0, team=null){
  const { wps, edges } = G.map;
  const a = nearestWp(fromPos), b = nearestWp(toPos);
  if(a===b){
    _lastPathStats = {found:true, finalized:0, duplicateFinalized:0, stalePops:0, pushes:0};
    return [];
  }
  const n = wps.length;
  if(_pfN < n){
    _pfN = n;
    _pfG = new Float64Array(n);
    _pfFrom = new Int32Array(n);
    _pfGen = new Int32Array(n);
    _pfClosed = new Int32Array(n);
  }
  if(_pfGenId >= 0x7ffffffe){ _pfGen.fill(0); _pfClosed.fill(0); _pfGenId = 0; }
  _pfGenId++;
  const gen = _pfGenId, g = _pfG, cameFrom = _pfFrom, seen = _pfGen, closed = _pfClosed;
  const c2d = (i,j)=>{ const dx=wps[i].x-wps[j].x, dz=wps[i].z-wps[j].z; return Math.hypot(dx,dz); };
  // 临时墙优先绕行。封路时保留代价较高的破墙路线。
  const walls=G.dynColliders.filter(box=>box.hp>0 && Number.isFinite(box.hp));
  const hazards=team?G.zones.filter(z=>z.dps>0 && z.until>G.now && z.owner?.team!==team):[];
  const cost=(i,j)=>{
    const w=wps[j];
    const lift=Math.abs(wps[i].y-w.y)>1;
    let cost=lift?12:c2d(i,j)*(Math.abs(wps[i].y-w.y)>.2?1.35:1)*(1+routeBias(routeSeed,i,j));
    for(const z of hazards){
      if(Math.abs(w.y-1.1-z.pos.y)<1.25 &&
          (w.x-z.pos.x)**2+(w.z-z.pos.z)**2<(z.r+1.4)**2)cost+=18;
    }
    for(const {min,max} of walls){
      if(w.y>=min.y && w.y<=max.y && w.x>=min.x-.44 && w.x<=max.x+.44 &&
          w.z>=min.z-.44 && w.z<=max.z+.44)return cost+(lift?150:8);
    }
    return cost;
  };
  seen[a] = gen; g[a] = 0; cameFrom[a] = -1;
  const open = [];
  heappush(open, a, c2d(a,b));
  let found = false;
  let finalized = 0, stalePops = 0, pushes = 1;
  while(open.length){
    const cur = heappop(open).id;
    if(closed[cur] === gen){ stalePops++; continue; }
    closed[cur] = gen;
    finalized++;
    if(cur === b){ found = true; break; }
    for(const nx of edges[cur]){
      if(closed[nx] === gen) continue;
      const tg = g[cur] + cost(cur, nx);
      if(seen[nx] !== gen || tg < g[nx]){
        seen[nx] = gen;
        g[nx] = tg; cameFrom[nx] = cur;
        heappush(open, nx, tg + c2d(nx, b));
        pushes++;
      }
    }
  }
  _lastPathStats = {found, finalized, duplicateFinalized:0, stalePops, pushes};
  if(!found) return [];
  const raw=[]; let c=b; while(c!==a){ raw.push(c); c=cameFrom[c]; } raw.push(a); raw.reverse();
  return raw.map(i=> V3(wps[i].x, wps[i].y, wps[i].z));
}
