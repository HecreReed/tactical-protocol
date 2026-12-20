import test from 'node:test';
import assert from 'node:assert/strict';
import { G } from '../src/state.js';
import { V3 } from '../src/utils.js';
import { moveEntity, rayWalls } from '../src/combat.js';
import { MAPS, inSite, liftAt, takeLift, tacticalPoint, pathClear, dropPosition, buildColliders, buildNav, findPath, navDistance, snapToNav } from '../src/map.js';

const NEW_IDS=['chongqing','meridian','orchid','iceberg','ballast','solstice','cloudline','zx'];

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

test('catalog includes Chongqing, Shanghai ZX and six original arenas',()=>{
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
  assert.equal(tacticalPoint(0,0,6),null);
  assert.equal(tacticalPoint(0,0,3).y,12);
  assert.equal(tacticalPoint(0,0,5).y,20);
  assert.equal(tacticalPoint(0,0,1).y,4.25);
  assert.equal(tacticalPoint(0,30,0),null);
  assert.equal(pathClear(V3(-9,9.1,0),V3(9,9.1,0)),false);
  assert.equal(pathClear(V3(-9,13.1,0),V3(9,13.1,0)),true);
});

test('ZX connects every landing without the express lifts and supports downhill travel',()=>{
  const md={...MAPS.find(m=>m.id==='zx'),lifts:[]};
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

test('ZX express lifts require a valid landing and respect barriers and cooldowns',()=>{
  const md=MAPS.find(m=>m.id==='zx');
  install(md);G.map.data=md;
  for(const {x,z,from,to} of md.lifts){
    const p={pos:V3(x,from,z),vel:V3(5,0,3)};
    const dest=liftAt(p.pos);
    assert.equal(dest.y,to);
    assert.equal(liftAt(p.pos.clone().setY(12)),null);
    assert.equal(liftAt(p.pos.clone().setX(x+2)),null);
    G.dynColliders=[{min:V3(x-1,to,z-1),max:V3(x+1,to+2,z+1)}];
    assert.equal(takeLift(p,dest),false);
    G.dynColliders=[];
    assert.equal(takeLift(p,dest),true);
    assert.equal(p.vel.length(),0);
    assert.equal(takeLift(p,liftAt(p.pos)),false);
    G.now+=2;
    assert.equal(takeLift(p,liftAt(p.pos)),true);
    assert.equal(p.pos.y,from);
  }
});
