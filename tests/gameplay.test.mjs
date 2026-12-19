import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {G} from '../src/state.js';
import {V3} from '../src/utils.js';
import {applyDamage,makeEnt,makeWeapon,traceRay} from '../src/combat.js';
import {initAbilities,useAbility,tickHealAndZones,updateDeployables,aimPoint,smokePoint,updateProjectiles} from '../src/abilities.js';
import {initFX,clearRoundFX,spawnSmoke,spawnZone,spawnWall,updateFX} from '../src/effects.js';
import {botAbilities,initBotAI,tryBotCast} from '../src/bots.js';
import {onNoise} from '../src/game.js';
import {buildColliders,MAPS} from '../src/map.js';
import {facades,surfaceTheme} from '../src/scenery.js';

function unit(agent,team='ally'){
  const p=makeEnt({agent,team});
  initAbilities(p);initBotAI(p,0);
  G.ents.push(p);return p;
}

test.beforeEach(()=>{
  G.scene=new THREE.Scene();
  initFX(G.scene);
  clearRoundFX();
  G.match={phase:'live',round:1,allySide:'atk',spike:{state:'carried'},plan:{site:'A'},
    contact:{ally:{pos:V3()},enemy:{pos:V3()}},diff:.8};
  G.map={sites:{A:{plant:[0,-8]}},smokePoints:{A:[[0,-6]]},openRects:[[-20,-20,20,20]]};
  G.now=10;G.ents=[];G.colliders=[];G.colGrid=null;G.player=null;G.report=null;
});

test('all maps have themed paving and only exposed edges get facades',()=>{
  for(const m of MAPS)assert.ok(surfaceTheme(m.id));
  const runs=facades([{min:V3(-1,0,-1),max:V3(1,4,1)}],6);
  assert.equal(runs.length,4);
  assert.ok(runs.every(f=>f.width===2));
});

test('silent steps leave no AI contact while a shot is heard',()=>{
  const p=unit('sage'),enemy=unit('jett','enemy');
  onNoise(p.pos,p,false);
  assert.equal(enemy.ai.pendingContact,null);
  onNoise(p.pos,p);
  assert.equal(enemy.ai.pendingContact.sourceId,p.id);
});

test('failed casts do not consume the AI ability window, a primed dash can finish',()=>{
  const reyna=unit('reyna'),jett=unit('jett');
  reyna.ab.q.n=1;
  assert.equal(tryBotCast(reyna,'q'),false);
  assert.equal(reyna.ai.abGate,0);
  jett.ai.state='execute';jett.ai.goal=V3(0,0,-6);
  botAbilities(jett);
  assert.ok(jett.abilityState.jettDash);
  assert.equal(jett.ai.abGate,0);
  G.now+=.25;botAbilities(jett);
  assert.ok(jett.dashUntil>G.now);
  assert.ok(jett.ai.abGate>G.now);
});

test('bots heal a nearby ally and smoke a planned entrance',()=>{
  const sage=unit('sage'),brim=unit('brimstone');
  brim.hp=33;brim.pos.x=2;
  botAbilities(sage);
  assert.ok(brim.healQueue>0);
  brim.ai.state='execute';brim.ai.goal=V3(0,0,-6);brim.ab.e.n=1;
  botAbilities(brim);
  G.now+=1.2;updateProjectiles(0);
  assert.equal(G.smokes.length,1);
  assert.equal(G.smokes[0].pos.z,-6);
});

test('aim previews, thrown fire and a damaging slow stay on the bridge',()=>{
  G.colliders=[{min:V3(-10,2.65,-10),max:V3(10,3,10)}];
  const p=unit('vyse'),a=unit('jett','enemy'),b=unit('raze','enemy');
  p.pos.y=a.pos.y=3;p.pitch=-.5;
  assert.equal(aimPoint(p,15).y,3);
  assert.equal(smokePoint(p).y,3);
  G.projectiles.push({type:'molly',owner:p,pos:V3(0,3.13,0),vel:V3(0,-1,0),born:G.now});
  updateProjectiles(.02);
  assert.equal(G.zones[0].pos.y,3);
  spawnZone('slow',p.pos,4,5,18,p);
  tickHealAndZones(1);
  assert.equal(a.hp,27);
  assert.ok(a.slowUntil>G.now);
  assert.equal(b.hp,100);
  assert.equal(b.slowUntil,0);
});

test('diagonal walls have five narrow elevated segments',()=>{
  spawnWall(V3(0,3,0),Math.PI/4,30);
  assert.equal(G.dynColliders.length,5);
  for(const b of G.dynColliders){
    assert.equal(b.min.y,3);
    assert.ok(b.max.x-b.min.x<1.1);
  }
});

test('a single wood crate allows penetration, a wall behind it still stops shots',()=>{
  G.colliders=buildColliders({crates:[[0,-3,2,2,0]]},[[-70,-70,70,70]]);
  const target=unit('jett','enemy');target.pos.z=-6;
  const ray=pierce=>traceRay(V3(0,1.18,0),V3(0,0,-1),20,null,pierce);
  assert.equal(ray(false).ent,null);
  assert.equal(ray(true).ent,target);
  G.colliders.push({min:V3(-2,0,-5),max:V3(2,3,-4.5)});
  assert.equal(ray(true).ent,null);
});

test('Viper fuel cuts off both cloud and wall and permits a later restart',()=>{
  const v=unit('viper');v.ab.q.n=1;
  assert.ok(useAbility(v,'q'));assert.ok(useAbility(v,'e'));
  assert.ok(G.smokes.length>1);
  v.resources.fuel=1;
  updateDeployables(.1);updateFX(.1);
  assert.equal(G.smokes.length,0);assert.equal(G.zones.length,0);
  assert.equal(v.abilityState.toxicSmoke.active,false);
  updateDeployables(4);useAbility(v,'q');
  assert.equal(G.smokes.length,1);
});

test('smoke shell, core, and zone dispose once when a round resets',()=>{
  const smoke=spawnSmoke(V3(),3,10),zone=spawnZone('slow',V3(),1,4,0,null);
  let disposed=0;
  for(const obj of [smoke.mesh,smoke.core,zone.mesh]){
    for(const res of [obj.geometry,obj.material])res.addEventListener('dispose',()=>disposed++);
  }
  clearRoundFX();clearRoundFX();
  assert.equal(disposed,6);
  assert.equal(G.scene.children.length,0);
});

test('a second lethal hit finishes a downed ally and reports include armor',()=>{
  const p=unit('jett'),t=unit('kayo','enemy');
  p.isPlayer=true;G.report={dealt:{},taken:{}};
  t.armor=50;t.abilityState.nullCmdUntil=G.now+10;
  applyDamage(t,39,p,'test','b');
  assert.equal(G.report.dealt[t.id].dmg,39);
  applyDamage(t,150,p,'test','b');
  assert.equal(t.channel,'downed');
  applyDamage(t,99,p,'test','b');
  assert.equal(t.alive,false);assert.equal(t.deaths,1);
});

test('Chamber switching retains purchased weapons and loaded ability ammo',()=>{
  const p=unit('chamber');
  p.weapons.primary=makeWeapon('phantom');p.weapons.secondary=makeWeapon('ghost');
  p.ab.q.n=8;p.ult=9;
  assert.ok(useAbility(p,'q'));assert.equal(p.ab.q.n,8);
  p.ab.q.n=p.weapons.hunter.ammo=6;
  assert.ok(useAbility(p,'x'));
  p.weapons.tour.ammo=3;
  useAbility(p,'q');useAbility(p,'x');
  assert.deepEqual(['primary','secondary','hunter','tour'].map(k=>p.weapons[k].ammo),[30,15,6,3]);
});

test('the last Clove can revive once and clears the corpse',()=>{
  const p=unit('clove');
  p.ult=9;applyDamage(p,999,null,'test','b');
  assert.equal(G.corpses.length,1);
  assert.ok(useAbility(p,'x'));
  assert.equal(p.alive,true);assert.equal(G.corpses.length,0);
  assert.equal(useAbility(p,'x'),false);
});

test('a new barrier cannot trap a player standing across the middle segment',()=>{
  const p=unit('sage');
  const pieces=spawnWall(p.pos,0,10);
  assert.equal(pieces.length,4);
  assert.ok(pieces.every(w=>w.max.x<-.38||w.min.x>.38));
});

test('smoke, ground effects and their particles share the same clock and lifetime',()=>{
  const s=spawnSmoke(V3(0,0,-2),3,2);
  const z=spawnZone('orbital',V3(1,0,1),4,2,0,null);
  G.now+=1;
  updateFX(1);
  assert.equal(s.mesh.material.depthWrite,true);
  for(const part of [s.mesh,z.mesh,z.sparks,z.beam]){
    assert.equal(part.material.uniforms.phase.value,.5);
  }
  G.now+=1;
  updateFX(1);
  assert.equal(G.smokes.length+G.zones.length,0);
  assert.equal(G.scene.children.length,0);
});
