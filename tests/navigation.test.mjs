import test from 'node:test';
import assert from 'node:assert/strict';
import { G } from '../src/state.js';
import { V3 } from '../src/utils.js';
import {
  MAPS, buildColliders, buildNav, findPath, getLastPathStats,
  navDistance, atNavGoal, snapToNav,
} from '../src/map.js';

function point3(point, fallbackY=0){
  if(Array.isArray(point)) return V3(point[0], point[2] ?? fallbackY, point[1]);
  if(point?.p) return V3(point.p[0], point.y ?? point.p[2] ?? fallbackY, point.p[1]);
  return V3(point.x, point.y ?? fallbackY, point.z);
}

function installMap(md){
  const colliders = buildColliders(md, md.open);
  const nav = buildNav(md, colliders);
  G.colliders = colliders;
  G.dynColliders = [];
  G.map = { id:md.id, wps:nav.wps, edges:nav.edges, openRects:md.open };
  return nav;
}

function tacticalPoints(md){
  const points = [];
  for(const [site, data] of Object.entries(md.sites)) points.push([`${site} plant`, data.plant]);
  for(const [site, point] of Object.entries(md.stages || {})) points.push([`${site} stage`, point]);
  for(const [index, post] of (md.defPostList || []).entries()) points.push([`def post ${index}`, post]);
  for(const [site, holds] of Object.entries(md.atkHolds || {})){
    holds.forEach((hold, index)=>points.push([`${site} hold ${index}`, hold]));
  }
  return points;
}

test('all existing map spawns can reach every critical tactical point', () => {
  const failures = [];
  for(const md of MAPS){
    installMap(md);
    const spawns = [...md.spawns.atk, ...md.spawns.def];
    for(let spawnIndex=0; spawnIndex<spawns.length; spawnIndex++){
      const from = point3(spawns[spawnIndex]);
      for(const [label, raw] of tacticalPoints(md)){
        const to = snapToNav(point3(raw));
        const path = findPath(from, to, 0);
        if(!path.length && navDistance(from, to) > 1.1){
          failures.push(`${md.id} spawn ${spawnIndex} -> ${label}`);
        }
      }
    }
  }
  assert.deepEqual(failures, []);
});

test('route seeds are deterministic and never finalize a waypoint twice', () => {
  const md = MAPS[0];
  installMap(md);
  const from = point3(md.spawns.atk[0]);
  const to = snapToNav(point3(Object.values(md.sites)[0].plant));
  const first = findPath(from, to, 3).map(p=>[p.x,p.y,p.z]);
  const firstStats = getLastPathStats();
  const second = findPath(from, to, 3).map(p=>[p.x,p.y,p.z]);
  const secondStats = getLastPathStats();
  assert.deepEqual(first, second);
  assert.equal(firstStats.duplicateFinalized, 0);
  assert.equal(secondStats.duplicateFinalized, 0);
  assert.ok(firstStats.finalized <= G.map.wps.length);
});

test('floor-aware goal checks reject a position directly below the goal', () => {
  const feet = V3(4, 0, 7);
  const bridge = V3(4, 3, 7);
  assert.ok(navDistance(feet, bridge) > 2.5);
  assert.equal(atNavGoal(feet, bridge, 1.1), false);
  assert.equal(atNavGoal(V3(4.4, 3, 7.3), bridge, 1.1), true);
});

test('snapToNav respects an explicitly requested floor', () => {
  G.map = {
    wps:[V3(5,1.1,5), V3(5,4.1,5)],
    edges:[[],[]],
  };
  const upper = snapToNav(V3(5.1,3,5.1));
  const lower = snapToNav(V3(5.1,0,5.1));
  assert.ok(Math.abs(upper.y - 3) < 1e-9);
  assert.ok(Math.abs(lower.y) < 1e-9);
});

test('Solstice takes the central crossing without looping around defender spawn',()=>{
  const md=MAPS.find(m=>m.id==='solstice');
  installMap(md);
  const path=findPath(V3(0,0,57),point3(md.stages.C),2);
  assert.ok(path.length>0 && path.length<85);
  assert.ok(path.every(p=>p.z>=0));
});

test('navigation goes around temporary walls and reopens the lane after destruction',()=>{
  G.map={wps:[V3(0,1.1,0),V3(1,1.1,0),V3(2,1.1,0),V3(1,1.1,1)],
    edges:[[1,3],[0,2],[1,3],[0,2]]};
  const route=()=>findPath(V3(0,0,0),V3(2,0,0))[1].z;
  G.dynColliders=[{min:V3(.78,0,-.21),max:V3(1.2,2.2,.21),hp:180}];
  assert.equal(route(),1);
  G.dynColliders[0].hp=0;
  assert.equal(route(),0);
  G.dynColliders=[];
});

test('standing space around authored targets stays clear of walls and crates',()=>{
  for(const map of MAPS){
    const boxes=buildColliders(map,map.open);
    for(const [label,raw] of tacticalPoints(map)){
      const {x,y,z}=point3(raw);
      const blocked=boxes.some(b=>b.max.y>y+.35 && b.min.y<y+1.75 &&
        x>b.min.x-1 && x<b.max.x+1 && z>b.min.z-1 && z<b.max.z+1);
      assert.equal(blocked,false,map.id+' '+label);
    }
  }
});

test('a burning choke diverts opponents but does not send allies around their own fire',()=>{
  G.map={wps:[V3(0,1.1,0),V3(3,1.1,0),V3(6,1.1,0),V3(3,1.1,3)],
    edges:[[1,3],[0,2],[1,3],[0,2]]};
  G.dynColliders=[];
  G.zones=[{pos:V3(3,0,0),dps:20,owner:{team:'ally'},r:1,until:G.now+3}];
  const route=team=>findPath(V3(0,0,0),V3(6,0,0),0,team)[1].z;
  assert.equal(route('enemy'),3);
  assert.equal(route('ally'),0);
  G.zones=[];
});
