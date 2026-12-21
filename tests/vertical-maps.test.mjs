import test from 'node:test';
import assert from 'node:assert/strict';
import { G } from '../src/state.js';
import { V3 } from '../src/utils.js';
import { moveEntity, rayWalls } from '../src/combat.js';
import { MAPS, inSite, tacticalPoint, pathClear, dropPosition, buildColliders, buildColliderGrid, buildNav, findPath, navDistance, snapToNav } from '../src/map.js';

const NEW_IDS=['chongqing','meridian','lianqiu','iceberg','ballast','solstice','cloudline','zx'];

function point3(raw){
  if(Array.isArray(raw))return V3(raw[0],raw[2]??0,raw[1]);
  if(raw?.p)return V3(raw.p[0],raw.y??raw.p[2]??0,raw.p[1]);
  return V3(raw.x,raw.y??0,raw.z);
}

function install(md){
  const colliders=buildColliders(md,md.open);
  const nav=buildNav(md,colliders);
  G.colliders=colliders;G.dynColliders=[];
  G.map={id:md.id,wps:nav.wps,edges:nav.edges,openRects:md.open};
  return nav;
}

function tacticalPoints(md){
  const out=[];
  for(const site of Object.values(md.sites))out.push(site.plant);
  out.push(...Object.values(md.stages||{}));
  out.push(...(md.defPostList||[]));
  for(const holds of Object.values(md.atkHolds||{}))out.push(...holds);
  return out;
}

test('catalog includes eight arenas with two Shanghai maps',()=>{
  assert.equal(MAPS.length,NEW_IDS.length);
  assert.deepEqual(Object.keys(MAPS.find(m=>m.id==='meridian').sites),['A','B','C','D']);
  assert.deepEqual(NEW_IDS.filter(id=>!MAPS.some(map=>map.id===id)),[]);
});

for(const id of NEW_IDS){
  test(`${id} has complex multi-level combat structure`,()=>{
    const md=MAPS.find(map=>map.id===id);
    assert.ok(md,id);
    assert.ok(md.open.length>=16 || md.levels?.length>=3 && md.bridges.length>=16,`${id} open areas`);
    assert.ok(md.stairs.length>=3,`${id} stairs`);
    assert.ok(md.bridges.length>=1,`${id} bridge`);
    assert.ok(md.platforms.length>=2,`${id} platforms`);
    const heightBands=new Set([0,...md.platforms.map(p=>p[4]),...md.bridges.map(b=>b[4])]);
    assert.ok(heightBands.size>=3,`${id} height bands`);
    assert.ok(md.stairs.some(st=>md.bridges.some(bridge=>Math.abs(st.h-bridge[4])<.3)),`${id} bridge access`);
    const elevated=tacticalPoints(md).some(raw=>{
      if(Array.isArray(raw))return (raw[2]||0)>1;
      return (raw.y??raw.p?.[2]??0)>1;
    });
    assert.equal(elevated,true,`${id} elevated tactical point`);
    assert.ok(Object.keys(md.sites).length>=2,`${id} sites`);
  });

  test(`${id} connects every spawn to every tactical objective`,()=>{
    const md=MAPS.find(map=>map.id===id);
    if(!md)return assert.fail(`${id} missing`);
    const nav=install(md);
    for(const raw of tacticalPoints(md)){
      const target=point3(raw);
      if(target.y<=0) continue;
      assert.ok(nav.wps.some(w=>Math.abs(w.y-1.1-target.y)<.35 &&
        Math.hypot(w.x-target.x,w.z-target.z)<1.4), `${id} missing elevated approach at ${target.toArray()}`);
    }
    const failures=[];
    for(const spawn of [...md.spawns.atk,...md.spawns.def]){
      const from=point3(spawn);
      for(const raw of tacticalPoints(md)){
        const to=snapToNav(point3(raw));
        if(navDistance(from,to)>1.1&&!findPath(from,to,2).length)failures.push([spawn,raw]);
      }
    }
    assert.deepEqual(failures,[]);
  });
}

test('Cloudline tunnels cross beneath the promenade without mixing floors',()=>{
  const md=MAPS.find(m=>m.id==='cloudline');
  install(md);
  const low=V3(0,0,2),high=V3(0,3,2);
  for(const p of [low,high]){
    assert.equal(dropPosition(p.clone().add(V3(0,.7,0))).y,p.y);
    assert.ok(Math.abs(snapToNav(p.clone()).y-p.y)<1e-6);
  }
  assert.ok(rayWalls(V3(0,1.6,2),V3(0,1,0),6)<1.1);
  assert.ok(rayWalls(V3(0,4.6,2),V3(0,-1,0),6)<1.7);
  const walk=(x,y,z,dx,dz,metres)=>{
    const ent={pos:V3(x,y,z),vel:V3(dx*5,0,dz*5)};
    for(let i=0;i<metres*12;i++)moveEntity(ent,1/60);
    return ent.pos;
  };
  assert.ok(walk(-26,0,2,1,0,52).distanceTo(V3(26,0,2))<.1);
  assert.ok(walk(0,0,16,0,-1,30).distanceTo(V3(0,0,-14))<.1);
  assert.ok(walk(-11,0,21,0,-1,14).distanceTo(V3(-11,3,7))<.1);
  const route=findPath(low,high);
  assert.ok(route.length>4 && route.some(p=>p.z>=13 || Math.abs(p.x)>=24));
  const across=findPath(V3(-20,0,2),V3(20,0,2));
  assert.ok(across.length && across.every(p=>Math.abs(p.y-1.1)<.01));
});

test('every stair has a clear approach and can be climbed without jumping',()=>{
  for(const md of MAPS){
    G.colliders=buildColliders(md,md.open);G.dynColliders=[];
    for(const s of md.stairs){
      const axis=s.dir[1],sign=s.dir[0]==='+'?1:-1;
      const start=V3((s.x1+s.x2)/2,s.base||0,(s.z1+s.z2)/2);
      start[axis]=s[axis+(sign>0?'1':'2')]-sign*1.15;
      const walker={pos:start.clone(),vel:V3()};
      walker.vel[axis]=sign*4.5;
      const distance=s[axis+'2']-s[axis+'1']+1.55;
      for(let i=0;i<distance*60/4.5;i++)moveEntity(walker,1/60);
      const end=start.clone().setY(s.h+(s.base||0));
      end[axis]+=sign*distance;
      assert.ok(walker.pos.distanceTo(end)<.1,md.id+' '+s.dir+' '+start.toArray());
    }
  }
});

test('ZX gives each defending bot a clear start on its assigned floor before the first frame',()=>{
  const md=MAPS.find(m=>m.id==='zx');
  install(md);
  const spawns=md.spawns.def;
  assert.deepEqual(spawns.map(p=>p[2]),[0,12,24,20,8]);
  for(const [i,spawn] of spawns.entries()){
    const from=point3(spawn),post=point3(md.defPostList[i]);
    assert.equal(from.y,post.y);
    assert.ok(from.distanceTo(post)<=4);
    assert.equal(dropPosition(from).y,from.y);
    const walker={pos:from.clone(),vel:V3()};
    moveEntity(walker,1/60);
    assert.ok(walker.pos.distanceTo(from)<.01);
  }
});

test('ZX distinguishes stacked objectives and rejects targets over the open atrium',()=>{
  const md=MAPS.find(m=>m.id==='zx');
  install(md);
  Object.assign(G.map,{data:md,sites:md.sites});
  assert.equal(md.levels.length,7);
  for(const [key,{plant}] of Object.entries(md.sites)){
    const p=point3(plant);
    assert.equal(inSite(p),key);
    for(const {y} of md.levels){
      if(Math.abs(y-p.y)<1)continue;
      assert.notEqual(inSite(p.clone().setY(y)),key);
    }
  }
  for(const [i,{y}] of md.levels.entries())assert.equal(tacticalPoint(-11,-11,i).y,y);
  assert.equal(tacticalPoint(-5,0,6),null);
  assert.equal(tacticalPoint(0,0,6).y,24);
  assert.equal(tacticalPoint(0,0,3).y,12);
  assert.equal(tacticalPoint(0,0,5).y,20);
  assert.equal(tacticalPoint(0,0,1).y,4.25);
  assert.equal(tacticalPoint(0,30,0),null);
  assert.equal(pathClear(V3(-9,9.1,0),V3(9,9.1,0)),false);
  assert.equal(pathClear(V3(-9,13.1,0),V3(9,13.1,0)),true);
});

test('ZX connects every landing by stairs and supports downhill travel',()=>{
  const md=MAPS.find(m=>m.id==='zx');
  install(md);
  G.map.data=md;
  const street=point3(md.spawns.atk[0]);
  for(const {y} of md.levels){
    const route=findPath(street,V3(-11,y,-11));
    assert.ok(route.length);
    assert.ok(route.every((w,i)=>!i || Math.abs(w.y-route[i-1].y)<.63));
  }
  for(const s of md.stairs){
    const direction=s.dir==='+z'?-1:1;
    const walker={pos:V3((s.x1+s.x2)/2,s.base+s.h,-direction*7),vel:V3(0,0,direction*4.5)};
    for(let i=0;i<195;i++)moveEntity(walker,1/60);
    assert.ok(Math.abs(walker.pos.y-s.base)<.01 && walker.pos.z*direction>7);
  }
});

test('ZX has no plant area on 1F and no vertical shortcuts in navigation',()=>{
  const md=MAPS.find(m=>m.id==='zx');
  const {wps,edges}=install(md);
  Object.assign(G.map,{data:md,sites:md.sites});
  assert.deepEqual(Object.keys(md.sites),['A','B','C']);
  assert.deepEqual(Object.values(md.sites).map(s=>s.plant[2]),[0,12,24]);
  assert.equal(inSite(V3(0,4.25,-2)),null);
  for(const [i,w] of wps.entries()){
    if(Math.abs(w.y-5.1)<.6)assert.equal(inSite(w.clone().setY(w.y-1.1)),null);
    for(const j of edges[i])assert.ok(Math.abs(w.y-wps[j].y)<.63);
  }
});

test('ZX has walkable firing lanes on all three objective floors',()=>{
  const md=MAPS.find(m=>m.id==='zx');
  install(md);
  assert.deepEqual(md.sightlines.map(l=>l.from[2]),[0,12,24]);
  for(const {name,from,to} of md.sightlines){
    for(const [start,end] of [[from,to],[to,from]]){
      const a=point3(start),b=point3(end),length=a.distanceTo(b);
      assert.ok(length>=36);
      const dir=b.clone().sub(a).normalize();
      for(const offset of [-.65,0,.65]){
        const side=V3(-dir.z*offset,0,dir.x*offset);
        for(const h of [1.18,1.64]){
          const eye=a.clone().add(side).setY(a.y+h);
          assert.equal(rayWalls(eye,dir,length),length,name+' line of fire');
        }
        const e={pos:a.clone().add(side),vel:dir.clone().multiplyScalar(5)};
        for(let i=0;i<length*12;i++)moveEntity(e,1/60);
        assert.ok(e.pos.distanceTo(b.clone().add(side))<.1,name+' walk '+e.pos.toArray());
      }
    }
  }
});

test('Lianqiu tram cover, shallow crossing and rainbow bridge use the same layout',()=>{
  const md=MAPS.find(m=>m.id==='lianqiu');
  install(md);
  Object.assign(G.map,{data:md,sites:md.sites});
  assert.equal(new Set(md.campus.stations.map(([name])=>name)).size,8);
  for(const [x,z] of md.campus.trams){
    assert.ok(rayWalls(V3(x,1.6,z+4),V3(0,0,-1),7)<3);
  }
  for(const level of [0,1])assert.equal(tacticalPoint(-40,0,level).y,level*3);
  const walk=(x,y,z,dx,dz,d)=>{
    const ent={pos:V3(x,y,z),vel:V3(dx*5,0,dz*5)};
    for(let i=0;i<12*d;i++)moveEntity(ent,1/60);
    assert.ok(ent.pos.distanceTo(V3(x+dx*d,y,z+dz*d))<.05,ent.pos.toArray().join(','));
  };
  walk(-40,0,4,0,-1,24);
  walk(-53,3,1.45,1,0,21);
  walk(44,0,20,0,-1,40);
  walk(38,0,1,1,0,11);
  assert.equal(rayWalls(V3(69,1.6,22),V3(0,0,-1),48),48);
  assert.equal(inSite(V3(-54,0,-32)),'A');
  assert.equal(inSite(V3(54,0,-28)),'B');
});

test('Lianqiu rejects casts inside solid blocks, including the player radius at a door',()=>{
  const md=MAPS.find(m=>m.id==='lianqiu');
  G.map={data:md};G.colliders=buildColliders(md,md.open);
  G.colGrid=buildColliderGrid(G.colliders,md.span);
  try{
    for(const [x,z] of [[14,-19],[-50,10],[-9,5.8],[7.7,-5]])assert.equal(tacticalPoint(x,z,0),null);
    for(const [x,z] of [[9,-5],[9,-9],[-16,0],[-21,8]])assert.equal(tacticalPoint(x,z,0).y,0);
    for(const level of [0,1])assert.equal(tacticalPoint(-40,0,level).y,level*3);
  }finally{G.colGrid=null;}
});

test('Lianqiu extends both sidelines and keeps the buy barriers across the entire court',()=>{
  const md=MAPS.find(m=>m.id==='lianqiu');
  install(md);
  G.map.data=md;
  G.colGrid=buildColliderGrid(G.colliders,md.span);
  try{
    for(const {rect:[l,,r]} of md.barriers)assert.ok(l<=-80 && r>=80);
    for(const s of [-1,1]){
      const player={pos:V3(s*68,0,-2),vel:V3(s*5,0,0)};
      for(let i=0;i<180;i++)moveEntity(player,1/60);
      assert.ok(Math.abs(s*player.pos.x-79.62)<.01);
      assert.equal(rayWalls(V3(s*71,1.6,-2),V3(s,0,0),14),9);
      assert.ok(findPath(V3(s*77,0,0),V3(0,0,56)).length);
    }
    for(const site of Object.values(md.sites)){
      const path=findPath(point3(md.spawns.atk[0]),point3(site.plant));
      const distance=path.slice(1).reduce((sum,p,i)=>sum+p.distanceTo(path[i]),0);
      assert.ok(distance>100 && distance<130);
    }
  }finally{G.colGrid=null;}
});

test('Lianqiu blocks crossfire at the fountain but keeps a 48 m lane through the east gallery',()=>{
  const md=MAPS.find(m=>m.id==='lianqiu');
  G.map={data:md};G.dynColliders=[];
  G.colliders=buildColliders(md,md.open);
  const shot=(x,y,z,d)=>rayWalls(V3(x,y,z),V3(0,0,-1),d);
  assert.equal(shot(0,1.64,6,12),4.75);
  assert.equal(shot(-9,1.64,12,20),6);
  assert.equal(shot(-9,1.64,-1,8),3.45);
  assert.equal(shot(-9,1.64,1,6),5.45);
  assert.ok(Math.abs(shot(3,1,8,3)-.7)<.01);
  assert.equal(shot(3,1.64,8,3),3);
  for(const offset of [-.65,0,.65]){
    const x=9+offset;
    assert.equal(shot(x,1.18,24,48),48);
    const ent={pos:V3(x,0,24),vel:V3(0,0,-5)};
    for(let i=0;i<48*12;i++)moveEntity(ent,1/60);
    assert.ok(ent.pos.distanceTo(V3(x,0,-24))<.01);
  }
});

test('Lianqiu halls have four passable doors, connected routes and solid ceilings',()=>{
  const md=MAPS.find(m=>m.id==='lianqiu');
  install(md);
  G.map.data=md;
  assert.equal(md.campus.halls.length,9);
  for(const {name,rect:[l,t,r,b],doors,ceiling,partitions} of md.campus.halls){
    const inside=({x,z})=>x>l && x<r && z>t && z<b;
    const {wps,edges}=G.map;
    const connected=new Set([wps.findIndex(inside)]);
    assert.ok(!connected.has(-1),name);
    for(const i of connected)for(const j of edges[i])if(inside(wps[j]))connected.add(j);
    assert.equal(connected.size,wps.filter(inside).length,name+' indoor route');
    assert.equal(Object.keys(doors).length,4);
    for(const [side,[i,j]] of Object.entries(doors)){
      const u=(i+j)/2;
      const threshold=V3(side==='w'?l:side==='e'?r:u,0,side==='s'?t:side==='n'?b:u);
      const dir=V3(side==='w'?1:side==='e'?-1:0,0,side==='s'?1:side==='n'?-1:0);
      const start=threshold.clone().addScaledVector(dir,-1.1);
      const end=start.clone().addScaledVector(dir,2.75);
      const ent={pos:start.clone(),vel:dir.clone().multiplyScalar(5)};
      const door=name+' '+side;
      assert.equal(rayWalls(start.clone().setY(1.6),dir,2.75),2.75,door);
      for(let i=0;i<33;i++)moveEntity(ent,1/60);
      assert.ok(ent.pos.distanceTo(end)<.01,door);
      assert.equal(rayWalls(end.clone().setY(1.6),V3(0,1,0),20),ceiling-1.6,door);
      const navPoint=end.clone().setY(1.1);
      assert.ok([...connected].some(i=>wps[i].distanceTo(navPoint)<1),door);
      assert.ok(findPath(point3(md.spawns.atk[0]),end).length,door);
    }
    for(const [x,z,x2,z2] of partitions){
      const left=x-l>1;
      const start=V3(left?x-.5:x2+.5,1.6,(z+z2)/2);
      assert.equal(rayWalls(start,V3(left?1:-1,0,0),1),.5,name);
    }
  }
});

test('Lianqiu lobby links the bookshop and east gallery to opposite shores without jumping',()=>{
  const md=MAPS.find(m=>m.id==='lianqiu');
  G.map={data:md};G.dynColliders=[];
  G.colliders=buildColliders(md,md.open);
  const walk=points=>{
    const ent={pos:V3(2.5,0,25),vel:V3(0,0,0)};
    for(const [x,z,y=0] of points){
      const delta=V3(x,ent.pos.y,z).sub(ent.pos);
      const frames=Math.ceil(delta.length()*12);
      ent.vel.copy(delta).multiplyScalar(60/frames);
      for(let i=0;i<frames;i++)moveEntity(ent,1/60);
      assert.ok(ent.pos.distanceTo(V3(x,y,z))<.01,x+','+z);
    }
  };
  walk([[2.5,14.8],[-9,14.8],[-9,19.5],[-20.5,19.5],[-20.5,13],[-19,13],
    [-19,10],[-21,10],[-21,0],[-16,0],[-16,-7.5],[-22.75,-7.5],[-22.75,0],[-40,0,3]]);
  walk([[2.5,18],[9,18],[9,-13.5],[24,-13.5],[24,-20],[44,-20]]);
});
