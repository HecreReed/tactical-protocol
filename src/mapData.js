import {lianqiu} from './lianqiu.js';
import {shanghaiZX} from './zx.js';
const MAPS=[];
export const WORLD=140;

function room(x1, z1, x2, z2){ return [x1, z1, x2, z2]; }

// create an L/Z-shaped corridor from a polyline; w = half-width (total width = 2*w)
function corridor(points, w){
  const rects=[];
  for(let i=0;i<points.length-1;i++){
    const [x1,z1]=points[i], [x2,z2]=points[i+1];
    const minx=Math.min(x1,x2)-w, maxx=Math.max(x1,x2)+w;
    const minz=Math.min(z1,z2)-w, maxz=Math.max(z1,z2)+w;
    rects.push([minx, minz, maxx, maxz]);
  }
  return rects;
}

// 生成一间小房：四面墙带门洞。返回 innerWalls 段数组。
// doors: {s:[x1,x2], n:[x1,x2], w:[z1,z2], e:[z1,z2]} — 各面墙上的门洞范围（可省略 = 实墙）
function house(x1,z1,x2,z2,h,doors={}){
  const T=.55, segs=[];
  const seg=(a,b,c,d)=>{ if(b-a>0.01 && d-c>0.01) segs.push([a,c,b,d,h]); };
  // south (z1)
  if(doors.s){ seg(x1,doors.s[0],z1,z1+T); seg(doors.s[1],x2,z1,z1+T); } else seg(x1,x2,z1,z1+T);
  // north (z2)
  if(doors.n){ seg(x1,doors.n[0],z2-T,z2); seg(doors.n[1],x2,z2-T,z2); } else seg(x1,x2,z2-T,z2);
  // west (x1)
  if(doors.w){ seg(x1,x1+T,z1+T,doors.w[0]); seg(x1,x1+T,doors.w[1],z2-T); } else seg(x1,x1+T,z1+T,z2-T);
  // east (x2)
  if(doors.e){ seg(x2-T,x2,z1+T,doors.e[0]); seg(x2-T,x2,doors.e[1],z2-T); } else seg(x2-T,x2,z1+T,z2-T);
  return segs;
}

function makeMap({id,name,desc,sky,wallTone,accent,rooms,corridors,sites,spawns,barriers,stages,defPostList,atkHolds,smokePoints,chokes,crates,innerWalls,roofs,platforms,stairs,bridges}){
  let open=[];
  for(const r of rooms) open.push(r);
  for(const c of corridors) open=open.concat(c);
  return {id,name,desc,sky,wallTone,accent,open,roomRects:rooms,
    innerWalls:innerWalls||[], roofs:roofs||[], platforms:platforms||[], stairs:stairs||[], bridges:bridges||[],
    crates:crates||[],sites,wps:[],extraEdges:[],stages,defPostList,atkHolds,smokePoints,chokes,spawns,barriers};
}

function spawnSets(){
  return {
    atk:[[-8,36],[0,36],[8,36],[-4,37.2],[4,37.2]], atkYaw:0,
    def:[[-6,-33],[0,-35],[6,-33],[-4,-36.8],[4,-36.8]], defYaw:Math.PI,
  };
}

(function buildChongqing(){
  const rooms=[
    room(-36,30,36,38),    // atk spawn（北城门）
    room(-30,-38,26,-32),  // def spawn（南码头，非对称）
    room(18,-26,34,-10),   // A site（上城区）
    room(-34,-24,-18,-8),  // B site（崖下老街）
    room(12,0,24,10),      // 上城街
    room(-26,-2,-12,8),    // 索道口
    room(-26,-8.5,-12,-1), // 崖下巷（B 前街）
    room(-8,-6,8,6),       // 山城广场
    room(-14,-26,6,-18),   // 江畔步道（横向长廊）
  ];
  const corridors=[
    corridor([[20,30],[20,20],[16,20],[16,10]],3),            // 城门→上城街
    corridor([[-2,30],[-2,22],[2,22],[2,14],[-2,14],[-2,6]],3),// 城门→广场（S 弯）
    corridor([[-24,30],[-24,20],[-20,20],[-20,8]],3),         // 城门→索道口
    corridor([[20,0],[20,-6],[24,-6],[24,-10]],2.8),          // 上城街→A 正门
    corridor([[24,4],[30,4],[30,-4],[32,-4],[32,-10]],2),     // 上城东巷→A 边门（窄）
    corridor([[0,-6],[0,-12],[-4,-12],[-4,-18]],2.6),         // 广场→江畔（石阶道）
    corridor([[-14,-22],[-18,-22]],2.2),                      // 江畔→B 后巷
    corridor([[6,-22],[12,-22],[12,-20],[18,-20]],2.2),       // 江畔→A 下城口
    corridor([[-26,-32],[-26,-24]],3),                        // 码头→B
    corridor([[-4,-32],[-4,-26]],2.8),                        // 码头→江畔
    corridor([[20,-32],[20,-26]],3),                          // 码头→A
    corridor([[-8,2],[-12,2]],2),                             // 广场↔索道口
    corridor([[8,2],[12,2],[12,4]],2),                        // 广场↔上城街
    corridor([[-25,6],[-29,6],[-29,-2],[-27.5,-2],[-27.5,-8.2]],2), // 索道西崖小道（B 第三路）
    corridor([[8,6],[12,6]],1.4),                             // 广场↔上城街 第二窄门
  ];
  const platforms=[
    [26,-26,34,-16,2.2],   // A 上城高台（吊脚楼台）
    [-34,-24,-30,-18,2],   // B 阁楼
    [4,-6,8,-2,2],         // 广场观景台
  ];
  const stairs=[
    {x1:22,z1:-20,x2:26,z2:-17.4,dir:'+x',h:2.2},     // A 高台西梯
    {x1:28,z1:-16,x2:31.5,z2:-12.2,dir:'-z',h:2.2},   // A 高台北梯
    {x1:-30,z1:-23,x2:-26.2,z2:-19.5,dir:'-x',h:2},   // B 阁楼梯
    {x1:-0.2,z1:-5.5,x2:4,z2:-2.5,dir:'+x',h:2},      // 观景台梯
    {x1:-10.6,z1:-25,x2:-6,z2:-21.5,dir:'+x',h:2.6},  // 过江桥西梯
    {x1:0,z1:-25,x2:4.6,z2:-21.5,dir:'-x',h:2.6},     // 过江桥东梯
  ];
  const bridges=[
    [-6,-25,0,-21.5,2.6],  // 江畔过江桥（横跨步道上空）
  ];
  const innerWalls=[
    ...house(21,-26,26,-21,3.6,{n:[23,25]}),           // A 茶楼
    ...house(-24,-23,-19,-17,3.6,{n:[-22,-20]}),       // B 吊脚楼
    ...house(14,2,19,7,3.6,{s:[15.5,17.5]}),           // 上城街铺面
  ];
  const roofs=[
    [20.5,-26.5,26.5,-20.5,3.6],
    [-24.5,-23.5,-18.5,-16.5,3.6],
    [13.5,1.5,19.5,7.5,3.6],
  ];
  const crates=[
    [24,25,1.8,1,0],[-20,24,1.8,1,0],[0,20,1.6,1,0],
    [21,4,1.4,1,0],[-16,4,1.6,1,0],[-2,1,1.4,1,0],[-22,-5,1.4,1,0],
    [22,-7,1.6,1,0],[31,1,1.4,1,0],
    [20,-14,1.8,1,0],[32,-13,1.6,1,0],[19,-23,1.4,1,0],
    [-21,-11,1.8,1,0],[-31,-10,1.6,1,0],[-27,-16,1.4,1,0],
    [-10,-20,1.6,1,0],[3,-24,1.4,1,0],[-7,-30,1.6,2,1],[10,-34,1.6,2,1],
    [30,-19,1.4,1,0,2.2],[-32,-20,1.3,1,0,2],[-3,-23,1.2,1,0,2.6],   // 高台/阁楼/桥面掩体
  ];
  const sites={
    A:{rect:[18,-26,34,-10], plant:[28.2,-20,2.2]},
    B:{rect:[-34,-24,-18,-8], plant:[-27,-14]},
  };
  MAPS.push(makeMap({
    id:'chongqing', name:'重庆', desc:'穿楼列车横跨两岸，沿崖下老街绕后，或抢占上城茶楼。',
    sky:{ top:'#101232', mid:'#4a4c93', bot:'#fc8873', fog:0x8898a8, fogFar:145, sun:0xffb89a, sunPos:[-22,50,18], hemi:[0x9ea8ee,0x484369] },
    wallTone:0x445270, accent:0xff915a,
    rooms, corridors, innerWalls, roofs, platforms, stairs, bridges, crates, sites,
    stages:{A:[17,4], B:[-19,2]},
    defPostList:[
      {p:[32,-22,2.2], look:[22,-6]},
      {p:[20,-12], look:[31,-6]},
      {p:[-2.6,-16], look:[0,-4]},
      {p:[-23,-9.6], look:[-20,-2]},
      {p:[-31,-21.8,2], look:[-18,-10]},
    ],
    atkHolds:{
      A:[{p:[24.6,-16],look:[20,-28]},{p:[32,-11],look:[19,-16]},{p:[20,-12],look:[30,-20]}],
      B:[{p:[-24,-15],look:[-26,-25]},{p:[-31,-11.8],look:[-19,-12]},{p:[-19.6,-9.3],look:[-30,-18]}],
    },
    chokes:{A:[23,-8], B:[-19,-6]},
    smokePoints:{A:[[23,-11],[32,-11]], B:[[-22,-9],[-19,-12]]},
    spawns:spawnSets(),
    barriers:[
      {rect:[-39,28.5,39,30.5], side:'atk'},
      {rect:[20.5,-10.6,34.5,-9.8], side:'def'},
      {rect:[-30.5,-8.9,-17.5,-8.1], side:'def'},
      {rect:[-7.1,-13.6,3.1,-12.8], side:'def'},
    ],
  }));
})();

// 重庆沿用旧版比例。
const K = 1.65;
const sc = v => Math.round(v * K * 100) / 100;
for(const m of MAPS){
  for(const r of m.open){ r[0]=sc(r[0]); r[1]=sc(r[1]); r[2]=sc(r[2]); r[3]=sc(r[3]); }
  for(const w of m.innerWalls){ w[0]=sc(w[0]); w[1]=sc(w[1]); w[2]=sc(w[2]); w[3]=sc(w[3]); }
  for(const r of m.roofs){ r[0]=sc(r[0]); r[1]=sc(r[1]); r[2]=sc(r[2]); r[3]=sc(r[3]); }
  for(const p of m.platforms){ p[0]=sc(p[0]); p[1]=sc(p[1]); p[2]=sc(p[2]); p[3]=sc(p[3]); }
  for(const b of m.bridges){ b[0]=sc(b[0]); b[1]=sc(b[1]); b[2]=sc(b[2]); b[3]=sc(b[3]); }
  for(const st of m.stairs){ st.x1=sc(st.x1); st.z1=sc(st.z1); st.x2=sc(st.x2); st.z2=sc(st.z2); }
  for(const c of m.crates){ c[0]=sc(c[0]); c[1]=sc(c[1]); }
  for(const k of Object.keys(m.sites)){
    const st=m.sites[k];
    st.rect=[sc(st.rect[0]),sc(st.rect[1]),sc(st.rect[2]),sc(st.rect[3])];
    st.plant=[sc(st.plant[0]),sc(st.plant[1]),...st.plant.slice(2)];
  }
  for(const b of m.barriers){
    b.rect=[sc(b.rect[0]),sc(b.rect[1]),sc(b.rect[2]),sc(b.rect[3])];
    // 缩放后厚度方向外扩 0.5m：防止光幕带与 1m 导航格网错位产生缝隙
    const w=b.rect[2]-b.rect[0], d=b.rect[3]-b.rect[1];
    if(w<d){ b.rect[0]-=.5; b.rect[2]+=.5; } else { b.rect[1]-=.5; b.rect[3]+=.5; }
  }
  for(const k of Object.keys(m.stages||{})) m.stages[k]=[sc(m.stages[k][0]),sc(m.stages[k][1]),...m.stages[k].slice(2)];
  for(const p of m.defPostList){ p.p=[sc(p.p[0]),sc(p.p[1]),...p.p.slice(2)]; p.look=[sc(p.look[0]),sc(p.look[1]),...p.look.slice(2)]; }
  for(const k of Object.keys(m.atkHolds||{})) for(const h of m.atkHolds[k]){ h.p=[sc(h.p[0]),sc(h.p[1]),...h.p.slice(2)]; h.look=[sc(h.look[0]),sc(h.look[1]),...h.look.slice(2)]; }
  for(const k of Object.keys(m.smokePoints||{})) m.smokePoints[k]=m.smokePoints[k].map(pt=>[sc(pt[0]),sc(pt[1])]);
  for(const k of Object.keys(m.chokes||{})) m.chokes[k]=[sc(m.chokes[k][0]),sc(m.chokes[k][1])];
  m.spawns.atk = m.spawns.atk.map(p=>[sc(p[0]),sc(p[1])]);
  m.spawns.def = m.spawns.def.map(p=>[sc(p[0]),sc(p[1])]);
  m.sky.fogFar = Math.round(m.sky.fogFar * 1.7);
  for(const r of (m.roomRects||[])){ r[0]=r[0]; }   // roomRects 与 open 前段共享引用，已随 open 缩放
}

// ============================================================
// 走廊收窄：等比放大后的通道过宽，短轴收窄回贴近原始宽度（窄入宽出手感）
// 关键点（下包位/驻点/集结/要道/烟点）若在走廊内则自动保证仍在通道中
// ============================================================
for(const m of MAPS){
  const nRooms = (m.roomRects||[]).length;
  const keyPts = [];
  for(const k of Object.keys(m.sites)) keyPts.push(m.sites[k].plant);
  for(const p of m.defPostList){ keyPts.push(p.p); }
  for(const k of Object.keys(m.atkHolds||{})) for(const h of m.atkHolds[k]) keyPts.push(h.p);
  for(const k of Object.keys(m.stages||{})) keyPts.push(m.stages[k]);
  for(const k of Object.keys(m.chokes||{})) keyPts.push(m.chokes[k]);
  for(const k of Object.keys(m.smokePoints||{})) for(const pt of m.smokePoints[k]) keyPts.push(pt);
  for(const sp of m.spawns.atk) keyPts.push(sp);
  for(const sp of m.spawns.def) keyPts.push(sp);
  for(let i=nRooms; i<m.open.length; i++){
    const r = m.open[i];
    const w = r[2]-r[0], d = r[3]-r[1];
    const short = Math.min(w,d);
    if(short <= 3.6) continue;
    let half = Math.max(1.2, short*.32);       // 目标半宽（≈原始宽度）
    const axis = w <= d ? 0 : 1;               // 收窄短轴
    const c = axis===0 ? (r[0]+r[2])/2 : (r[1]+r[3])/2;
    for(const pt of keyPts){
      const px = pt[0], pz = pt[1];
      if(px>=r[0] && px<=r[2] && pz>=r[1] && pz<=r[3]){
        const v = axis===0 ? px : pz;
        half = Math.max(half, Math.abs(v - c) + 1.1);
      }
    }
    half = Math.min(half, short/2);
    if(axis===0){ r[0]=+(c-half).toFixed(2); r[2]=+(c+half).toFixed(2); }
    else { r[1]=+(c-half).toFixed(2); r[3]=+(c+half).toFixed(2); }
  }
}

// ============================================================
// 视线遮断墙：长直通道/长厅自动插入交错挡板墙（h3.6）
// 杜绝"一条线看到对面/开局对狙"，同时保留 ≥2.6m 通行口（左右交错 = 蛇形走位）
// ============================================================
for(const m of MAPS){
  const keyPts = [];
  for(const k of Object.keys(m.sites)) keyPts.push(m.sites[k].plant);
  for(const p of m.defPostList) keyPts.push(p.p);
  for(const k of Object.keys(m.atkHolds||{})) for(const h of m.atkHolds[k]) keyPts.push(h.p);
  for(const k of Object.keys(m.stages||{})) keyPts.push(m.stages[k]);
  for(const k of Object.keys(m.chokes||{})) keyPts.push(m.chokes[k]);
  for(const sp of m.spawns.atk) keyPts.push(sp);
  for(const sp of m.spawns.def) keyPts.push(sp);
  for(const r of m.open){
    const w = r[2]-r[0], d = r[3]-r[1];
    const mn = Math.min(w,d), mx = Math.max(w,d);
    if(!((mn<=9 && mx>=22) || mx>=40)) continue;
    if(mn < 4.2) continue;
    const nB = mx>=34 ? 2 : 1;
    for(let bi=0; bi<nB; bi++){
      const t = nB===1 ? .5 : (bi===0 ? .35 : .68);
      const cover = Math.min(mn-2.6, mn*.62);
      if(cover < 1.4) continue;
      let bx1,bz1,bx2,bz2;
      if(w >= d){
        const cx = r[0] + w*t;
        bx1=cx-.4; bx2=cx+.4;
        if(bi%2===0){ bz1=r[1]; bz2=r[1]+cover; } else { bz2=r[3]; bz1=r[3]-cover; }
      } else {
        const cz = r[1] + d*t;
        bz1=cz-.4; bz2=cz+.4;
        if(bi%2===0){ bx1=r[0]; bx2=r[0]+cover; } else { bx2=r[2]; bx1=r[2]-cover; }
      }
      if(keyPts.some(p=> p[0]>bx1-2.2 && p[0]<bx2+2.2 && p[1]>bz1-2.2 && p[1]<bz2+2.2)) continue;
      m.innerWalls.push([+bx1.toFixed(2), +bz1.toFixed(2), +bx2.toFixed(2), +bz2.toFixed(2), 3.6]);
    }
  }
}

// ============================================================
// 自动战场复杂化：在每个房间内程序化布置掩体阵（箱堆/立柱/矮墙）
// 规则：避开出生房、包点下包位、驻守位、楼梯/高台/桥/建筑，走廊不放（保证连通）
// ============================================================
function mulberry(seedStr){
  let h = 1779033703;
  for(const ch of seedStr) h = Math.imul(h ^ ch.charCodeAt(0), 3432918353);
  return ()=>{ h = Math.imul(h ^ (h>>>16), 2246822507); h = Math.imul(h ^ (h>>>13), 3266489909); return ((h ^= h>>>16) >>> 0) / 4294967296; };
}
for(const m of MAPS){
  const rng = mulberry(m.id + 'detail');
  const rooms = m.roomRects || [];
  const avoidPts = [];
  for(const k of Object.keys(m.sites)) avoidPts.push([...m.sites[k].plant, 3.2]);
  for(const p of m.defPostList) avoidPts.push([p.p[0], p.p[1], 2.6]);
  for(const k of Object.keys(m.atkHolds||{})) for(const h of m.atkHolds[k]) avoidPts.push([h.p[0], h.p[1], 2.4]);
  for(const k of Object.keys(m.stages||{})) avoidPts.push([m.stages[k][0], m.stages[k][1], 2.4]);
  for(const sp of m.spawns.atk) avoidPts.push([sp[0], sp[1], 2.6]);
  for(const sp of m.spawns.def) avoidPts.push([sp[0], sp[1], 2.6]);
  const solidRects = [];
  for(const w of m.innerWalls) solidRects.push([w[0]-1, w[1]-1, w[2]+1, w[3]+1]);
  for(const p of m.platforms) solidRects.push([p[0]-1, p[1]-1, p[2]+1, p[3]+1]);
  for(const b of m.bridges) solidRects.push([b[0]-1, b[1]-1, b[2]+1, b[3]+1]);
  for(const st of m.stairs) solidRects.push([st.x1-1.2, st.z1-1.2, st.x2+1.2, st.z2+1.2]);
  const inRect2 = (x,z,r)=> x>=r[0] && x<=r[2] && z>=r[1] && z<=r[3];
  for(let ri=2; ri<rooms.length; ri++){         // 跳过 0/1 = 双方出生房
    const r = rooms[ri];
    const w = r[2]-r[0], d = r[3]-r[1];
    const area = w*d;
    if(area < 110) continue;
    const n = Math.min(6, Math.max(2, Math.floor(area/95)));
    let placed = 0, tries = 0;
    while(placed < n && tries < 40){
      tries++;
      const x = r[0] + 1.6 + rng()*(w-3.2);
      const z = r[1] + 1.6 + rng()*(d-3.2);
      if(avoidPts.some(([px,pz,pr])=> Math.hypot(x-px,z-pz) < pr + 1.4)) continue;
      if(solidRects.some(sr=> inRect2(x,z,sr))) continue;
      if(m.crates.some(c=> Math.hypot(x-c[0], z-c[1]) < (c[2]||1.6)/2 + 2)) continue;
      const roll = rng();
      if(roll < .5)      m.crates.push([+x.toFixed(1), +z.toFixed(1), 1.2+rng()*0.9, 1, 0]);
      else if(roll < .72) m.crates.push([+x.toFixed(1), +z.toFixed(1), 1.5+rng()*0.8, 2, 1]);
      else if(roll < .88) m.crates.push([+x.toFixed(1), +z.toFixed(1), 3.4+rng()*1.6, 1.1, 0]);   // 矮长掩体
      else               m.crates.push([+x.toFixed(1), +z.toFixed(1), 1.1, 3, 1]);                 // 高立柱
      placed++;
    }
  }
}

// 以米为单位，包点边界与房间分开。各点单独指定进场、回防和交叉掩护位置。
function site(rect,plant,stage,entry,retake,...holds){
  return {rect,plant,stage,entry,retake,holds};
}
function arena({id,name,desc,colors,rooms,lanes,targets,innerWalls=[],roofs=[],platforms,
  bridges,steps,crates,levels,campus,span=WORLD,sightlines=[],defenseSpawns,supportPosts=[],postLooks={},tunnels=[],attack=[0,56],defense=[0,-56],gates=[44,-13]}){
  const [top,mid,bot,sun,accent]=colors;
  const sky={top,mid,bot,fog:0xacc4cf,fogFar:245,sun,sunPos:[-45,65,21],hemi:[0xe4ecff,0x585560]};
  const sites={},stages={},smokePoints={},chokes={},atkHolds={},defPostList=[];
  for(const [key,{rect,plant,stage,entry,retake,holds}] of Object.entries(targets)){
    sites[key]={rect,plant};
    stages[key]=stage;
    chokes[key]=entry;
    smokePoints[key]=[entry,retake];
    atkHolds[key]=holds.map((p,i)=>({p,look:i===1?entry:retake}));
    defPostList.push({p:holds[0],look:postLooks[key]??entry});
  }
  const keys=Object.keys(sites);
  defPostList.push(...supportPosts);
  for(let i=0;defPostList.length<5;i++){
    const key=keys[i%keys.length];
    defPostList.push({p:targets[key].holds[1+Math.floor(i/keys.length)],look:chokes[key]});
  }
  const squad=([x,z,...height])=>[0,-4,4,-8,8].map(dx=>[x+dx,z+Number(Math.abs(dx)>5),...height]);
  const spawns={atk:squad(attack),atkYaw:0,def:defenseSpawns??squad(defense),defYaw:Math.PI};
  const edge=span/2-1;
  const barriers=gates.map((z,i)=>({rect:[-edge,z-1,edge,z+1],side:i?'def':'atk'}));
  const corridors=lanes.map(([width,...path])=>corridor(path,width));
  const stairs=steps.map(([x1,z1,x2,z2,dir,h,base=0,rails=false])=>({x1,z1,x2,z2,dir,h,base,rails}));
  MAPS.push({...makeMap({id,name,desc,sky,accent,wallTone:0xb8ccdb,rooms,corridors,innerWalls,roofs,
    platforms,bridges,stairs,crates,spawns,sites,stages,chokes,smokePoints,atkHolds,defPostList,barriers}),levels,tunnels,sightlines,campus,span});
}

// 外环连近点，内环高架通往纵深双点。中央空井迫使队伍分流。
arena({
  id:'meridian',name:'子午环',desc:'外环直达 A、D，抢占环形高架可夹击 B、C。中井两侧能切换进攻方向。',
  colors:['#397dd5','#85d3f5','#fff7cd',0xffedcf,0x37eac9],
  rooms:[[-21,47,21,62],[-29,-63,29,-50],[-26,1,26,33],[-26,-11,26,1],
    [33,-35,56,-13],[5,-49,24,-26],[-27,-47,-6,-29],[-57,-33,-32,-14],
    [-50,-3,-35,9],[35,-4,50,10]],
  lanes:[
    [4,[0,49],[0,24]],[4,[-14,51],[-14,39],[-43,39],[-43,3]],
    [4,[14,51],[14,39],[43,39],[43,3]],
    [3,[-43,8],[-43,19],[43,19],[43,8]],[3,[-43,3],[-43,-18]],
    [3,[43,2],[43,-21]],[3,[-42,3],[-55,3],[-55,-22]],
    [3,[44,3],[55,3],[55,-23]],[3,[-22,9],[-22,-5],[-35,-5],[-35,-19]],
    [3,[22,10],[22,-5],[35,-5],[35,-20]],
    [3,[-16,-4],[-16,-19],[-10,-19],[-10,-34]],
    [3,[16,-4],[16,-21],[11,-21],[11,-29]],
    [3,[-42,-26],[-22,-26],[-22,-38]],[3,[37,-29],[21,-29]],
    [3,[-11,-41],[12,-41]],[3,[-18,-44],[-18,-53]],[3,[18,-44],[18,-53]],
    [3,[-47,-29],[-47,-54],[-22,-54]],[3,[46,-31],[46,-55],[24,-55]],
  ],
  targets:{
    A:site([36,-31,53,-16],[45,-22],[42,2],[43,-13],[46,-34],[51,-29,2],[38,-22],[49,-17]),
    B:site([6,-46,21,-30],[13,-36],[16,-5],[11,-26],[18,-47],[9,-43],[20,-32],[9,-31]),
    C:site([-24,-44,-9,-30],[-17,-37],[-16,-5],[-10,-29],[-18,-46],[-23,-41,1.6],[-12,-33],[-21,-32]),
    D:site([-55,-28,-34,-16],[-46,-22],[-42,3],[-43,-14],[-47,-33],[-36,-26],[-52,-18],[-39,-17]),
  },
  innerWalls:[[-7,13,7,22,5],[-3,25,3,26,3.1],[-3,-8,3,-2,4],[-47,23,-43,24,3], [42,29,47,30,3],
    [39,-19,45,-18,2.9],[16,-40,17,-34,3.3],[-16,-34,-15,-29,3],[-51,-26,-45,-25,3.4],[-41,-24,-40,-20,2.7]],
  platforms:[[48,-34,56,-27,2],[-27,-46,-21,-39,1.6]],
  bridges:[[-17,9,-12,23,3],[12,9,17,23,3],[-12,9,12,13,3],[-12,19,12,23,3]],
  steps:[[-17,23,-12,30,'-z',3],[12,23,17,30,'-z',3],[-17,2,-12,9,'+z',3],[12,2,17,9,'+z',3],
    [48,-27,52,-22,'-z',2],[-21,-44,-17,-40,'-x',1.6]],
  crates:[[46,-26,2,1,0],[39,-29,3,2,1],[12,-40,2,2,1],[11,-33,1.6,1,0],[-19,-35,2,2,1],[-48,-19,2,2,1],
    [-43,-29,2.5,2,1],[10,16,2,2,1],[-10,16,2,2,1],[4,11,1.8,1,1,3],[-23,23,2,2,1],[21,13,2,1,0]],
});

arena(lianqiu(site,house));

// 雪谷的两个纵桥分别跨越运冰道。B 的安放区在两侧楼梯之间。
arena({
  id:'iceberg',name:'浮冰站',desc:'两座纵桥横跨运冰道。西侧冰洞通往后场，B 在观测台顶，东西两梯可夹击。',
  colors:['#4481bf','#a5d4ed','#eef8ff',0xf2faff,0x53dafe],
  rooms:[[-40,49,42,62],[-16,-63,12,-50],[23,-37,54,-15],[-19,-41,15,-19],
    [-53,-50,-29,-26],[-49,-9,-20,34],[24,-6,45,37],[-11,4,11,23],[-9,-10,8,-2]],
  lanes:[
    [4,[-33,53],[-33,32]],[4,[34,51],[34,34]],[3,[0,53],[0,37],[7,37],[7,18]],
    [4,[-40,14],[32,14]],[3.5,[-33,-7],[-33,-17],[-42,-17],[-42,-29]],
    [2.5,[-45,23],[-58,23],[-58,-32],[-48,-32]],[3,[30,-4],[30,-22]],
    [3,[40,0],[48,0],[48,-20]],[3,[0,9],[0,-24]],
    [3,[-23,-4],[-16,-4],[-16,-24]],[3,[25,3],[15,3],[15,-25]],
    [3,[-34,-34],[-15,-34]],[3,[12,-25],[29,-25]],[4,[-1,-38],[-1,-54]],
    [3,[-35,-47],[-35,-55],[-12,-55]],[3,[38,-35],[38,-54],[6,-54]],
  ],
  targets:{
    A:site([28,-34,50,-20],[38,-27],[31,0],[30,-15],[38,-37],[48,-31],[27,-23],[40,-18]),
    B:site([-8,-36,6,-25],[0,-30,2.4],[0,-6],[0,-18],[-1,-41],[4,-33,2.4],[-13,-23],[10,-36]),
    C:site([-49,-46,-33,-31],[-42,-38],[-33,-5],[-42,-26],[-35,-50],[-48,-44,1.8],[-36,-31],[-50,-33]),
  },
  innerWalls:[[-40,1,-38,9,3.5],[-29,18,-24,19,3.4],[30,21,31,32,3.4],
    [-3,8,3,10,3.4],[-47,-36,-39,-35,3.8],[33,-25,36,-19,3.5],[42,-32,45,-24,4],[8,-28,9,-22,2.6]],
  roofs:[[-61,-24,-55,16,3.5],[-53,-49,-29,-26,5.2]],
  platforms:[[-8,-36,6,-25,2.4],[-53,-50,-45,-41,1.8]],
  bridges:[[-35,4,-30,23,3],[34,6,39,26,2.8]],
  steps:[[-35,-3,-30,4,'+z',3],[-35,23,-30,30,'-z',3],[34,-1,39,6,'+z',2.8],[34,26,39,33,'-z',2.8],
    [-14,-33,-8,-29,'+x',2.4],[6,-34,12,-30,'-x',2.4],[-3,-25,3,-19,'-z',2.4],
    [-45,-47,-40,-43,'-x',1.8]],
  crates:[[-33,-41,3,2,1],[-39,-32,2,1,1],[31,-31,2.6,2,1],[49,-23,2,1,0],[-4,-32,2.5,2,1,2.4],
    [4,-27,2,1,1,2.4],[-26,11,3,2,1],[28,11,3,2,1],[7,18,2,1,1],[-44,18,2.5,2,1],[41,9,2,1,1]],
});

// 港区无贯通中路。近点走仓库，远点靠岸；回防要么绕船尾，要么过吊桥。
arena({
  id:'ballast',name:'沉箱港',desc:'仓库与栈桥分走两翼。沿岸长线可绕到 A 背后，仓库夹层能截住 B 的回防。',
  colors:['#38669a','#f9b782','#ffe894',0xffd59c,0xff9137],
  attack:[8,56],defense:[-15,-55],gates:[43,-11],
  rooms:[[-13,46,29,63],[-34,-62,7,-48],[17,-47,54,-21],[-55,-37,-21,-12],
    [-47,-6,-18,23],[8,6,31,29],[36,-6,57,14],[-17,-40,12,-22]],
  lanes:[
    [4,[0,51],[0,35],[-36,35],[-36,18]],[3,[-6,50],[-52,50],[-52,9],[-40,9]],
    [3,[-42,-3],[-42,-16]],[4,[-25,-3],[-25,-19]],
    [4,[17,49],[17,23]],[4,[21,8],[21,-8],[30,-8],[30,-25]],
    [3,[24,51],[50,51],[50,10]],[3,[49,0],[49,-26]],
    [3,[24,11],[40,11]],[3,[-27,14],[-9,14],[-9,23],[11,23]],
    [3,[-26,-29],[-9,-29]],[3,[8,-36],[22,-36]],[3,[0,-37],[0,-52]],
    [3,[-44,-34],[-44,-53],[-30,-53]],[3,[37,-42],[37,-53],[2,-53]],
  ],
  targets:{
    A:site([28,-41,49,-26],[40,-33],[44,3],[49,-21],[37,-47],[25,-40,2.4],[47,-37],[33,-25]),
    B:site([-48,-31,-26,-16],[-37,-23],[-29,4],[-25,-12],[-44,-37],[-50,-19,2.8],[-28,-25],[-45,-32]),
  },
  innerWalls:[[-40,5,-36,18,4],[-33,-3,-30,9,3.6],[-25,12,-22,23,4],
    [-40,-28,-35,-26,3.5],[-34,-22,-32,-13,4.5],[-31,-35,-29,-29,3],
    [26,-32,35,-30,3],[38,-44,40,-38,4.1],[43,-30,53,-28,3],
    [20,14,23,25,3.6],[9,10,14,17,3],[45,18,50,19,3.2],[40,1,42,10,3.5],[4,-34,6,-26,2.4]],
  roofs:[[-55,-37,-21,-12,6.8],[-47,-6,-18,23,5.6],[-55,18,-49,40,4.4]],
  platforms:[[-55,-25,-48,-14,2.8],[17,-46,29,-38,2.4],[42,11,55,14,1.4]],
  bridges:[[-48,-18,-36,-14,2.8],[-8,-39,-4,-27,2.8]],
  steps:[[-45,-25,-41,-18,'+z',2.8],[-55,-32,-51,-25,'+z',2.8],
    [29,-43,35,-39,'-x',2.4],[-14,-39,-8,-35,'+x',2.8],[-4,-30,2,-27,'-x',2.8],
    [42,7,46,11,'+z',1.4]],
  crates:[[-38,-19,2,2,0],[-29,-18,2,1,1],[-36,-33,2.6,2,0],[43,-38,2.8,2,1],[37,-29,2,1,0],
    [51,-35,2,1,0],[30,-36,2,2,1],[-43,0,2,2,0],[-21,5,2,1,0],[26,17,3,2,1],
    [50,6,2.5,1,0],[-16,34,2.4,2,1],[6,-25,2,2,0]],
});

// 日晷城以钟塔为轴，塔廊的三处出口能分头进点；外侧窄路绕开中庭。
arena({
  id:'solstice',name:'日晷城',desc:'围绕钟塔争夺中庭，三扇门各通一处包点。西市近、东殿远，外侧小径适合静步绕后。',
  colors:['#524480','#ef9979','#ffcf85',0xffc787,0xff8841],
  rooms:[[-18,49,18,62],[-18,-62,20,-51],[-24,-6,24,34],[-52,-33,-26,-14],
    [-11,-47,12,-23],[26,-50,51,-24],[31,-12,50,9],[-47,-7,-27,14]],
  lanes:[
    [4,[0,53],[0,29]],[3,[-14,51],[-14,43],[-32,43],[-32,10]],
    [3,[14,51],[14,40],[38,40],[38,4]],[3,[-42,9],[-20,9]],
    [3,[20,0],[36,0]],[3,[-34,-4],[-34,-17]],[2.5,[-44,1],[-55,1],[-55,-24],[-48,-24]],
    [3,[-16,-4],[-16,-21],[-29,-21]],[3,[0,-4],[0,-26]],
    [3,[15,-2],[15,-13],[7,-13],[7,-27]],[3,[36,-9],[36,-28]],
    [2.5,[46,6],[57,6],[57,-39],[45,-39]],[3,[-29,-29],[-8,-29]],
    [3,[9,-40],[29,-40]],[3,[-37,-31],[-37,-55],[-15,-55]],
    [3,[39,-47],[39,-55],[15,-55]],[4,[0,-45],[0,-54]],
  ],
  targets:{
    A:site([29,-46,47,-29],[41,-39],[37,2],[36,-24],[39,-50],[31,-45,2.2],[46,-32],[32,-32]),
    B:site([-9,-42,9,-26],[-3,-34],[0,-2],[0,-23],[-1,-47],[8,-37],[3,-28],[-8,-39]),
    C:site([-48,-31,-30,-17],[-39,-24],[-38,3],[-34,-14],[-37,-33],[-47,-28,1.6],[-30,-23],[-43,-18]),
  },
  innerWalls:[[-6,7,6,19,5.2],[-12,28,-4,30,4],[4,28,12,30,4],[-15,1,-11,3,3],[9,21,15,23,3.6],
    [-4,-29,0,-27,3.8],[3,-41,4,-32,4.3],[-36,-27,-34,-19,3.6],[34,-37,42,-35,3.8],
    [43,-47,45,-41,3.3],[34,20,39,21,3],[-32,24,-29,26,3],[39,-7,45,-5,3.6]],
  roofs:[[-6,7,6,19,5.2],[26,-50,51,-24,5.8],[-19,-19,-13,-5,4]],
  platforms:[[26,-50,35,-42,2.2],[-52,-33,-44,-24,1.6]],
  bridges:[[-21,5,-16,22,3],[15,6,20,23,2.6],[-16,17,-6,22,3]],
  steps:[[-21,22,-16,29,'-z',3],[-21,-2,-16,5,'+z',3],[15,23,20,29,'-z',2.6],[15,0,20,6,'+z',2.6],
    [29,-42,33,-37,'-z',2.2],[-44,-31,-40,-27,'-x',1.6]],
  crates:[[-39,-20,2,1,0],[-31,-28,2,2,0],[37,-42,2.6,2,0],[44,-37,1.8,1,0],[-5,-39,2,2,0],[7,-31,2,1,0],
    [-11,10,2.4,2,0],[10,6,2,1,0],[-10,24,2,1,0],[13,13,2,2,0],[-45,8,2,2,0],[33,-8,2,1,0]],
});

// 云端。四块实心基座和十字桥面拼成上层广场，下层地道通向两翼和北侧分岔。
arena({
  id:'cloudline',name:'云端',desc:'天桥攻 B，地道转 A、C。青色虚线标地道，金色标楼梯。',
  colors:['#2956ac','#7ad7fc','#fff5df',0xffeac8,0xf5ac49],
  attack:[0,57],defense:[-4,-56],gates:[43,-16],
  rooms:[[-26,47,25,62],[-26,-63,20,-50],[-17,19,17,37],[-32,-9,34,13],
    [-10,-18,10,20],[-15,12,15,21],[-18,-47,18,-18],[29,-39,57,-18],[-56,-48,-30,-23],
    [34,-9,53,13],[-49,-12,-32,11],[-42,21,-22,34],[26,19,49,30]],
  lanes:[
    [4,[0,49],[0,31]],[3,[-18,50],[-18,40],[-31,40],[-31,29]],
    [3,[17,50],[17,39],[38,39],[38,24]],
    [3,[-38,25],[-38,4]],[3,[44,23],[44,3]],
    [3,[-26,25],[-26,17],[-12,17],[-12,25]],[3,[30,25],[13,25]],
    [3,[-12,21],[-12,11]],[3,[11,21],[11,11]],
    [3,[-43,6],[-43,-19],[-49,-19],[-49,-29]],
    [3,[26,2],[40,2]],[3,[40,-5],[40,-21]],
    [2.5,[46,8],[58,8],[58,-31],[50,-31]],
    [2.5,[-44,8],[-59,8],[-59,-36],[-51,-36]],
    [3,[-36,-14],[36,-14]],[3,[-34,-7],[-34,-30]],[3,[35,-6],[35,-24]],
    [3,[-1,-12],[-1,-21]],[3,[-35,-31],[-15,-31]],[3,[15,-26],[34,-26]],
    [3,[-39,-45],[-39,-54],[-21,-54]],[3,[47,-35],[47,-55],[16,-55]],
    [4,[0,-45],[0,-53]],[3,[11,-44],[11,-53]],
    [2.5,[15,-40],[25,-40],[25,-34],[33,-34]],
  ],
  targets:{
    A:site([34,-36,53,-22],[46,-28],[43,3],[40,-18],[47,-39],[53,-34,1.8],[35,-30],[50,-23]),
    B:site([-9,-35,9,-20],[0,-27,3],[-1,6,3],[0,-18,3],[-9,-43],[6,-32,3],[-7,-23,3],[12,-38]),
    C:site([-52,-44,-34,-27],[-44,-34],[-40,0],[-34,-23],[-39,-48],[-50,-43,2.2],[-37,-36],[-47,-27]),
  },
  platforms:[[-24,-9,-3,-1,3],[3,-9,24,-1,3],[-24,5,-3,13,3],[3,5,24,13,3],
    [-10,-36,10,-18,3],[50,-39,57,-31,1.8],[-56,-48,-47,-40,2.2]],
  bridges:[[-24,-1,24,5,3],[-3,-9,3,-1,3],[-3,5,3,13,3],[-5,-18,5,-9,3]],
  tunnels:[[[-27,2],[27,2]],[[0,16],[0,-14]],[[-12,-14],[12,-14]]],
  steps:[[-14,13,-9,20,'-z',3],[9,13,14,20,'-z',3],[-31,-7,-24,-3,'+x',3],
    [24,6,31,10,'-x',3],[-17,-32,-10,-27,'+x',3],[10,-28,17,-23,'-x',3],
    [-3,-43,3,-36,'+z',3],[45,-37,50,-33,'+x',1.8],[-54,-40,-50,-35,'-z',2.2]],
  innerWalls:[[-4,27,4,29,4],[4,18,6,23,3.6],[-38,22,-33,23,3.6],[36,21,37,27,3],
    [-44,-4,-40,-3,2.8],[45,-8,48,-2,3.6],[37,-25,44,-24,3.8],[-46,-31,-38,-30,3.4],
    [-42,-46,-41,-38,3.8],[-22,-17,-21,-14,3.6],[21,-14,22,-11,3.6]],
  roofs:[[-62,-24,-56,-3,3.8],[34,18,47,30,5.2]],
  crates:[[-2,0,1.6,2,1],[12,4,1.5,1,1],[-15,0,1.6,1,1],[1.8,-6,1.4,2,1],
    [-8,4,3,2,1,3],[6,8,2.8,2,1,3],[15,-3,3,2,1,3],[-18,7,2,1,0,3],[1,-4,3,2,1,3],
    [-3,-14,2,1,1,3],[-4,-30,3,2,1,3],[4,-24,2.5,2,1,3],[-7,-34,1.6,1,0,3],
    [41,-32,3,2,0],[49,-27,1.8,1,1],[-47,-37,2,1,0],[-35,-40,3,2,1],
    [9,32,2.4,2,1],[-7,23,2,1,0],[36,7,2,2,0],[-44,7,3,2,0]],
});
arena(shanghaiZX(site));
export { MAPS };
export default MAPS;
