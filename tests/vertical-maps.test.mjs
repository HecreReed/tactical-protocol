import test from 'node:test';
import assert from 'node:assert/strict';
import { G } from '../src/state.js';
import { V3 } from '../src/utils.js';
import { moveEntity, rayWalls } from '../src/combat.js';
import { MAPS, dropPosition, buildColliders, buildNav, findPath, navDistance, snapToNav } from '../src/map.js';

const NEW_IDS=['chongqing','meridian','orchid','iceberg','ballast','solstice','cloudline'];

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

test('catalog includes Chongqing and six original arenas',()=>{
  assert.equal(MAPS.length,NEW_IDS.length);
  assert.deepEqual(Object.keys(MAPS.find(m=>m.id==='meridian').sites),['A','B','C','D']);
  assert.deepEqual(NEW_IDS.filter(id=>!MAPS.some(map=>map.id===id)),[]);
});

for(const id of NEW_IDS){
  test(`${id} has complex multi-level combat structure`,()=>{
    const md=MAPS.find(map=>map.id===id);
    assert.ok(md,id);
    assert.ok(md.open.length>=16,`${id} open areas`);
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
      const start=V3((s.x1+s.x2)/2,0,(s.z1+s.z2)/2);
      start[axis]=s[axis+(sign>0?'1':'2')]-sign*1.15;
      const walker={pos:start.clone(),vel:V3()};
      walker.vel[axis]=sign*4.5;
      const distance=s[axis+'2']-s[axis+'1']+1.55;
      for(let i=0;i<distance*60/4.5;i++)moveEntity(walker,1/60);
      const end=start.clone().setY(s.h);
      end[axis]+=sign*distance;
      assert.ok(walker.pos.distanceTo(end)<.1,md.id+' '+s.dir+' '+start.toArray());
    }
  }
});
