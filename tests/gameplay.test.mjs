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

test('Vyse holds her timed flash until she sees a target on her floor',()=>{
  const bot=unit('vyse','enemy');
  Object.assign(bot.ai,{state:'post',hold:bot.pos.clone(),holdLook:V3(0,0,-9)});
  bot.ab.c.n=bot.ab.q.n=0;
  botAbilities(bot);
  assert.equal(bot.ab.e.n,1);
  const target=bot.ai.target=unit('sage');
  target.pos.set(0,4,-10);
  botAbilities(bot);
  assert.equal(bot.ab.e.n,1);
  target.pos.y=0;
  botAbilities(bot);
  assert.equal(bot.ab.e.n,0);
});

test('silent steps leave no AI contact while a shot is heard',()=>{
  const p=unit('sage'),enemy=unit('jett','enemy');
  onNoise(p.pos,p,false);
  assert.equal(enemy.ai.pendingContact,null);
  onNoise(p.pos,p);
  assert.equal(enemy.ai.pendingContact.sourceId,p.id);
});

test('ZX ignores pre-round movement and sounds through slabs but hears the atrium',()=>{
  const md=MAPS.find(m=>m.id==='zx');
  G.map={data:md};G.colliders=buildColliders(md,md.open);
  const source=unit('sage'),guard=unit('jett','enemy');
  source.pos.set(-11,4,-11);
  guard.pos.set(-11,12,-11);
  onNoise(source.pos,source);
  assert.equal(guard.ai.pendingContact,null);
  guard.pos.y=4;
  G.match.phase='buy';
  onNoise(source.pos,source);
  assert.equal(guard.ai.pendingContact,null);
  G.match.phase='live';
  onNoise(source.pos,source);
  assert.equal(guard.ai.pendingContact.sourceId,source.id);
  guard.ai.pendingContact=null;
  guard.pos.set(0,12,1.8);source.pos.set(0,4,5);
  onNoise(source.pos,source);
  assert.equal(guard.ai.pendingContact?.sourceId,source.id);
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

import {assistBot,findTarget,updateBots} from '../src/bots.js';
import {spatialSound} from '../src/audio.js';
import {startStats,finishStats,standings} from '../src/matchStats.js';
import {fireShot,smokeBlocks} from '../src/combat.js';
import {coneDaze,coneFlash,popSuppress,confirmTargets} from '../src/abilities.js';
import {tacticalPoint} from '../src/map.js';

test('Neon AI consumes energy while preserving her rifle magazine',()=>{
  const p=unit('neon'),target=unit('sage','enemy');
  target.isPlayer=true;target.pos.set(0,0,-6);
  p.weapons.primary=makeWeapon('vandal');p.slot='primary';p.ult=9;
  p.ai.target=target;p.ai.nextThink=10;
  botAbilities(p);
  assert.ok(p.abilityState.overdriveUntil>G.now);
  updateBots(.05);
  assert.equal(p.resources.energy,98);
  assert.equal(p.weapons.primary.ammo,25);
  assert.equal(p.lastShotAt,G.now);
});

test('Chamber AI keeps a loaded ultimate or ability weapon out after combat',()=>{
  const p=unit('chamber');
  p.weapons.primary=makeWeapon('phantom');
  p.ab.q.n=8;p.ult=9;p.ai.nextThink=10;
  G.map.wps=[];
  p.ai.state='hold';p.ai.goal=p.pos.clone();
  for(const [key,slot] of [['q','hunter'],['x','tour']]){
    useAbility(p,key);
    updateBots(.01);
    assert.equal(p.slot,slot);
  }
});

test('AI switches off invulnerable and third-party duel targets',()=>{
  const a=unit('chamber'),b=unit('iso','enemy'),c=unit('jett','enemy'),d=unit('yoru');
  b.pos.z=-6;c.pos.z=-8;c.pos.x=1;
  b.abilityState.duel={target:d,until:25};
  assert.equal(findTarget(a),c);
  c.abilityState.dismissUntil=25;
  assert.equal(findTarget(a),null);
  a.abilityState.duel={target:c,until:25};
  assert.equal(findTarget(a),null);
});

test('AI fires at a cocoon without damaging the captured ally',()=>{
  const owner=unit('deadlock','enemy'),ally=unit('sage'),rescuer=unit('chamber');
  owner.ult=9;ally.pos.z=-6;rescuer.pos.z=-2;rescuer.pos.x=3;
  useAbility(owner,'x');owner.alive=false;
  assert.equal(ally.channel,'cocoon');
  for(let i=0;i<5;i++){assert.ok(assistBot(rescuer,.1));G.now+=.5;}
  assert.equal(ally.channel,null);assert.equal(ally.hp,100);
});

test('tunnel and deck select distinct floors for suppression, cones, and smoke',()=>{
  G.map.data={bridges:[[-10,-8,10,8,3]]};
  G.colliders=[{min:V3(-10,2.65,-8),max:V3(10,3,8)}];
  const ground=tacticalPoint(0,0,0),upper=tacticalPoint(0,0,1);
  assert.equal(ground.y,0);assert.equal(upper.y,3);
  const p=unit('kayo'),a=unit('sage','enemy'),b=unit('jett','enemy');
  a.pos.set(0,0,-3);b.pos.set(0,3,-3);
  popSuppress(V3(0,1.55,0),10,4,p);coneDaze(p,10,.5,3);coneFlash(p);
  for(const k of ['suppressedUntil','dazeUntil','flashUntil']){
    assert.ok(a[k]>G.now,k);assert.equal(b[k],0,k);
  }
  const below=spawnSmoke(ground,4.5,10),above=spawnSmoke(upper,4.5,10);
  for(const y of [1.5,4.5]){
    const x=V3(-6,y,0),z=V3(6,y,0);
    assert.equal(smokeBlocks(below,x,z),y<3);
    assert.equal(smokeBlocks(above,x,z),y>3);
  }
});

test('sound follows the camera, controlled unit and observer',()=>{
  const player=G.player=unit('sova');
  const pos=V3(10,0,0);
  assert.deepEqual(spatialSound(pos),{distance:10,pan:1});
  G.controlMode={unit:{pos:V3(14,0,0)},owner:player};
  assert.deepEqual(spatialSound(pos),{distance:4,pan:-1});
  G.controlMode=null;player.alive=false;
  G.observerTarget=unit('chamber');G.observerTarget.yaw=Math.PI;
  assert.deepEqual(spatialSound(pos),{distance:10,pan:-1});
  G.observerTarget=null;
});

test('round stats count applied damage, first kills, clutch wins and bullet hits',()=>{
  const a=unit('sage'),mate=unit('neon'),b=unit('iso','enemy');
  mate.pos.x=4;b.pos.z=-8;
  startStats(G.match,G.ents);
  applyDamage(mate,150,b,'skill','b');
  applyDamage(b,17,a,'skill','b');
  fireShot(a,V3(0,0,-1),makeWeapon('vandal').def,0);
  finishStats(G.match,G.ents,'ally','test');
  assert.deepEqual(a.stats,{damage:100,hits:1,heads:1,first:0,clutch:1});
  assert.equal(b.stats.first,1);
  const row=standings(G.ents,2).find(r=>r.e===a);
  assert.equal(row.hs,100);assert.equal(row.adr,50);
});

import {startTraining,trainAs,trainWeapon,updateTraining} from '../src/training.js';
import {buildNav} from '../src/map.js';
import {eyePos,losBlocked} from '../src/combat.js';

test('each map offers five reachable practice targets and a friendly patient',()=>{
  const p=G.player=unit('yoru');p.isPlayer=true;delete p.ai;
  const ally=unit('sage'),targets=Array.from({length:5},(_,i)=>{
    const e=unit('jett','enemy');e.ai.role=i;return e;
  });
  G.match.training=true;
  for(const md of MAPS){
    G.colliders=buildColliders(md,md.open);
    G.map={data:md,openRects:md.open,wps:buildNav(md,G.colliders).wps,
      spawns:{atk:md.spawns.atk.map(([x,z,y=0])=>({pos:V3(x,y,z)}))}};
    startTraining();
    assert.equal(ally.hp,45);
    assert.equal(new Set(targets.map(t=>t.pos.toArray().join())).size,5);
    for(const t of targets)assert.equal(losBlocked(eyePos(p),eyePos(t)),false,md.id+' '+t.pos.toArray());
    trainAs('brimstone');trainWeapon('operator');
    assert.equal(p.weapons.primary.id,'operator');
    useAbility(p,'e');updateTraining(.016);
    assert.equal(p.ab.e.n,3);
  }
});

test('guided salvo detonates on the selected deck without hitting the tunnel',()=>{
  G.map.data={bridges:[[-10,-8,10,8,3]]};
  G.colliders=[{min:V3(-10,2.65,-8),max:V3(10,3,8)}];
  const p=unit('tejo'),low=unit('sage','enemy'),high=unit('neon','enemy');
  low.pos.set(1,0,0);high.pos.set(1,3,0);
  confirmTargets(p,'e',[tacticalPoint(0,0,1)]);
  G.now+=1.3;updateProjectiles(.02);
  assert.ok(high.hp<100);
  assert.equal(low.hp,100);
});
