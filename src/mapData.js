const MAPS=[];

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
    {x1:22,z1:-24,x2:26,z2:-20.5,dir:'+x',h:2.2},     // A 高台西梯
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

// 坐标以米为单位。各图单独绘制进攻路线、横向通道、中庭与包点入口。
function district({id,name,desc,colors,points,lanes,deck,blocks,extra=[],arches=[]}){
  const [top,mid,bot,sun,accent]=colors;
  const sky={top,mid,bot,fog:0xacc4cf,fogFar:245,sun,sunPos:[-45,65,21],hemi:[0xe4ecff,0x585560]};
  const rooms=[[-51,47,51,62],[-52,-62,52,-49]], corridors=[];
  const innerWalls=blocks,roofs=[],stairs=[],platforms=[],bridges=[],crates=[];
  const sites={},stages={},smokePoints={},chokes={},atkHolds={},defPostList=[];
  for(const [width,...path] of lanes)corridors.push(corridor(path,width));
  for(const [x,z,w,d] of arches){
    rooms.push([x-w-2,z-d-2,x+w+2,z+d+2]);
    innerWalls.push(...house(x-w,z-d,x+w,z+d,3.8,{n:[x-2,x+2],s:[x-2,x+2],w:[z-1.5,z+1.5],e:[z-1.5,z+1.5]}));
    roofs.push([x-w-.45,z-d-.45,x+w+.45,z+d+.45,3.8]);
  }
  // 高架步道下方保留地面通道，桥两端各有一段坡梯。
  for(const [x,z,across] of [deck,...extra]){
    const rect=(a,b,c,d)=>across?[x+a,z+b,x+c,z+d]:[x+b,z+a,x+d,z+c];
    rooms.push(rect(-17,-8,17,8));
    bridges.push([...rect(-6,-2,6,2),3]);
    for(const sign of [-1,1]){
      const [x1,z1,x2,z2]=rect(sign===1?6:-13,-2,sign===1?13:-6,2);
      stairs.push({x1,z1,x2,z2,dir:(sign===1?'-':'+')+(across?'x':'z'),h:3});
      crates.push([x+sign*(across?3:5),z+sign*(across?5:3),2.6,2,1]);
    }
  }
  points.forEach(([x,z,stageX,stageZ,side],i)=>{
    const key='ABCD'[i],h=i%2?1.6:2.2;
    const rect=[x-10,z-9,x+10,z+9];
    rooms.push(rect,[stageX-6,stageZ-5,stageX+6,stageZ+5]);
    sites[key]={rect,plant:[x,z]};
    stages[key]=[stageX,stageZ];
    const front=x+4*side,back=x-5*side;
    corridors.push(corridor([[back,-52],[back,z]],3),
      corridor([[stageX,stageZ],[stageX,-10],[front,-10],[front,z+7]],3.1),
      corridor([[stageX,stageZ],[back,stageZ],[back,z+7]],2.15));
    chokes[key]=[front,z+11];
    smokePoints[key]=[[back,z-8],[x+7*side,z-3]];
    platforms.push([x-4,z-9,x+4,z-5,h]);
    stairs.push({x1:x-2,z1:z-5,x2:x+2,z2:z-1,dir:'-z',h});
    const perch=[x,z-7,h];
    defPostList.push({p:perch,look:[front,z+9]});
    atkHolds[key]=[{p:[x-7,z+4],look:[back,z-11]},{p:[x+7,z+5],look:[front,z+11]},{p:perch,look:[back,z-12]}];
    crates.push([x+side*3,z+3,2.5,2,1],[x-side*5,z-2,2,1,0],[x+side*8,z-6,2.4,2,1],
      [stageX+side*4,stageZ+2,1.8,1,0]);
    innerWalls.push([x-2,z+6,x+2,z+7,3.2]);
  });
  for(let i=0;defPostList.length<5;i++){
    const key='ABCD'[i%points.length];
    defPostList.push({...atkHolds[key][Math.floor(i/points.length)],look:chokes[key]});
  }
  const spawns={atk:[[0,56],[-5,56],[5,56],[-9,57],[9,57]],atkYaw:0,
    def:[[0,-56],[-5,-56],[5,-56],[-9,-57],[9,-57]],defYaw:Math.PI};
  const barriers=[{rect:[-63,44,63,46],side:'atk'},{rect:[-63,-16,63,-14],side:'def'}];
  MAPS.push(makeMap({id,name,desc,sky,accent,wallTone:0xb8ccdb,rooms,corridors,innerWalls,roofs,
    platforms,bridges,stairs,crates,spawns,sites,stages,chokes,smokePoints,atkHolds,defPostList,barriers}));
}

district({
  id:'meridian',name:'子午环',desc:'四座信标，双层环路。外圈逼近 A、D，中央连桥可转 B、C。',
  colors:['#397dd5','#85d3f5','#fff7cd',0xffedcf,0x37eac9],
  points:[[45,-29,40,4,1],[15,-36,13,-3,-1],[-15,-36,-13,-3,1],[-45,-29,-40,4,-1]],
  deck:[0,18,true],
  lanes:[
    [4,[0,52],[0,18]],[3.5,[-42,52],[-42,32],[-51,32],[-51,4],[-40,4]],
    [3.5,[42,52],[42,32],[51,32],[51,4],[40,4]],
    [3,[-40,7],[-26,7],[-26,18],[26,18],[26,7],[40,7]],
    [3,[-13,18],[-13,-3],[13,-3],[13,18]],
    [3,[-45,-31],[45,-31]],[3,[-30,48],[-30,34],[30,34],[30,48]],
  ],blocks:[[-2,27,2,28,3.4],[-33,4,-32,9,2.5],[32,4,33,9,2.5],[-1,-5,1,-2,2.3]],
  arches:[[-26,18,5,5],[26,18,5,5]],
});
district({
  id:'orchid',name:'兰庭',desc:'穿过戏楼截断回防，或从西廊登桥，俯瞰小院。',
  colors:['#2876c1','#8cd4ff','#ffefcf',0xffe4bc,0xffb244],
  points:[[35,-34,26,-2,-1],[-30,-27,-26,4,1]],deck:[-16,21,true],
  lanes:[[3,[0,53],[0,21],[0,-29],[31,-29]],[3,[-30,-29],[0,-29]],
    [3,[-35,50],[-35,34],[-26,34],[-26,4]],[4,[34,50],[34,24],[26,24],[26,-2]],
    [3,[-26,3],[26,3]],[2.4,[42,25],[42,-29]],[3,[0,35],[35,35]]],
  blocks:[[-2,12,1,13,3.6],[32,30,33,36,2.5],[12,1,13,5,2.3]],arches:[[0,1,6,5],[36,24,6,4]],
});
district({
  id:'iceberg',name:'浮冰站',desc:'两座纵桥连接雪谷和观测站。中路可切入三个包点。',
  colors:['#4481bf','#a5d4ed','#eef8ff',0xf2faff,0x53dafe],
  points:[[38,-28,35,0,1],[0,-33,0,7,-1],[-38,-37,-31,-4,1]],
  deck:[-31,21,false],extra:[[35,21,false]],
  lanes:[[3,[0,52],[0,31],[9,31],[9,7],[0,7]],[4,[-31,50],[-31,-4]],
    [4,[35,51],[35,0]],[3,[-31,21],[35,21]],[2.3,[-31,-4],[-16,-4],[-16,7],[35,7]],
    [3,[-38,-37],[0,-37]],[2.8,[0,-26],[38,-26]],[2.8,[-38,33],[-51,33],[-51,-4],[-31,-4]]],
  blocks:[[-11,18,-10,22,3.5],[6,19,8,23,2.2],[20,5,21,8,2],[-52,15,-50,17,2.7]],
});
district({
  id:'ballast',name:'沉箱港',desc:'从堆场夹击东码头，西侧货梯接通仓库后巷。',
  colors:['#38669a','#f9b782','#ffe894',0xffd59c,0xff9137],
  points:[[24,-27,19,4,1],[-43,-36,-37,0,-1]],deck:[-4,-2,true],
  lanes:[[3.2,[0,49],[0,34],[-15,34],[-15,15],[-4,15],[-4,-2]],
    [4,[-39,51],[-39,28],[-48,28],[-48,0],[-37,0]],
    [3,[27,50],[27,35],[19,35],[19,4]], [3,[45,51],[45,-24],[33,-24]],
    [3,[-37,0],[-4,0]],[3,[11,4],[45,4]],[3,[-4,-2],[-4,-37],[-43,-37]],
    [3,[-48,22],[45,22]],[3,[3,-33],[20,-33]]],
  blocks:[[-26,20,-25,24,3],[5,22,6,25,3.5],[42,12,46,13,3.6],[17,14,20,15,2.5]],
  arches:[[-15,22,6,6],[-4,-32,7,5]],
});
district({
  id:'solstice',name:'日晷城',desc:'钟塔下三路交汇，借北侧回廊绕开正门，控制内庭。',
  colors:['#524480','#ef9979','#ffcf85',0xffc787,0xff8841],
  points:[[43,-36,37,5,-1],[6,-28,6,0,1],[-36,-29,-38,3,-1]],deck:[7,25,true],
  lanes:[[4,[0,50],[0,26]],[3,[-29,49],[-29,31],[-38,31],[-38,3]],
    [3,[38,49],[38,28],[27,28],[27,5],[37,5]],
    [3,[-38,3],[-17,3],[-17,25],[28,25]],[3,[6,25],[6,0]],
    [2.5,[37,5],[6,5]],[3,[-36,-29],[-17,-29],[-17,-20],[6,-20]],
    [3,[6,-35],[43,-35]],[2.2,[38,37],[54,37],[54,-30],[43,-30]]],
  blocks:[[-19,13,-16,14,2.8],[18,3,19,6,3],[-1,35,3,36,2.2],[52,5,55,6,3.4]],
  arches:[[-17,3,6,6],[28,25,5,6]],
});

export const WORLD=140;
export { MAPS };
export default MAPS;
