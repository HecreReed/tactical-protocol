import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,PerspectiveCamera} from 'three';
import {AGENTS,WEAPONS,reloadSeconds} from '../src/config.js';
import {G} from '../src/state.js';
import {makeEnt,makeWeapon,moveEntity} from '../src/combat.js';
import {initAbilities,useAbility,roundRefill,updateProjectiles,updateDeployables,tickHealAndZones,startCast,confirmCast,canRecast,steerControlledUnit} from '../src/abilities.js';
import {initFX,clearRoundFX,updateFX} from '../src/effects.js';

function setup(id){
  G.scene=new Scene();
  initFX(G.scene);
  clearRoundFX();
  G.now=10;G.hooks={};G.ents=[];G.player=null;G.report=null;
  G.match={phase:'live',round:1,allySide:'atk',spike:{state:'carried'}};
  G.map={openRects:[[-70,-70,70,70]]};G.colliders=[];G.colGrid=null;
  function unit(agent,team,x,z){
    const ent=makeEnt({agent,team,name:agent});
    ent.pos.set(x,0,z);initAbilities(ent);G.ents.push(ent);
    return ent;
  }
  const p=unit(id,'ally',0,0),mate=unit('sage','ally',2,-1),foe=unit('sage','enemy',0,-6);
  foe.yaw=Math.PI;
  mate.hp=p.hp=55;p.ult=AGENTS[id].ultCost;p.pitch=-.24;
  return {p,mate,foe};
}

function advance(seconds){
  for(let i=0;i<Math.round(seconds*60);i++){
    G.now+=1/60;
    updateProjectiles(1/60);updateDeployables(1/60);tickHealAndZones(1/60);updateFX(1/60);
  }
}

function effectState(p,mate,foe){
  const fields=e=>[e.hp,e.healQueue,e.armor,e.alive,e.pos.toArray(),e.vel.toArray(),e.slot,
    Object.keys(e.abilityState),e.stimUntil,e.slowUntil,e.revealedUntil,e.dazeUntil,e.flashUntil,
    e.suppressedUntil,e.knifeUlt,e.arrowUlt,e.rocketUlt];
  return [fields(p),fields(mate),fields(foe),G.projectiles.length,G.dynColliders.length,G.smokes.length,
    G.zones.length,G.abilityEvents.length,G.turrets.length,G.traps.length,G.utilities.items.length];
}

for(const [id,agent] of Object.entries(AGENTS))for(const [key,def] of Object.entries(agent.ab)){
  test(agent.name+' '+key.toUpperCase()+' '+def.name+' activates, charges and resets',()=>{
    const {p,mate,foe}=setup(id);
    const slot=p.ab[key],type=def.type;
    slot.n=def.max;
    if(id==='reyna')p.resources.soulOrbs.push({until:G.now+3,pos:p.pos.clone()});
    if(type==='clovePickMeUp')p.abilityState.pickMeUpUntil=G.now+3;
    if(type==='cloveRevive'){p.alive=false;p.hp=0;p.abilityState.cloveReviveUntil=G.now+5;}
    if(type==='rez'||type==='cypherNeuralTheft'){
      const ent=type==='rez'?mate:foe;
      ent.alive=false;ent.hp=0;G.corpses.push({ent,pos:ent.pos.clone(),diedAt:G.now});
    }
    p.suppressedUntil=G.now+.1;
    assert.equal(useAbility(p,key),false);
    assert.equal(slot.n,def.max);
    assert.equal(p.ult,agent.ultCost);
    p.suppressedUntil=0;
    if(type==='jettTailwind'){
      assert.equal(useAbility(p,key),false);
      assert.equal(slot.n,def.max);
      G.now+=.25;
    }
    const before=effectState(p,mate,foe);
    const success=useAbility(p,key);
    assert.notDeepEqual(effectState(p,mate,foe),before,'cast must change the world or a character');
    assert.equal(success,type!=='neonHighGear');
    const keepsCharge=['neonHighGear','chamberHeadhunter','skyeRegrowth'].includes(type);
    if(key==='x')assert.equal(p.ult,0);
    else assert.equal(slot.n,def.max-(keepsCharge?0:1));
    advance(.9);
    if(type==='vectorLift'||type==='vectorGravity'){
      const prev=foe.pos.clone();
      for(let i=0;i<20;i++)moveEntity(foe,1/60);
      assert.ok(type==='vectorLift'?foe.pos.y>1:foe.pos.distanceTo(prev)>.1);
    }
    advance(3);
    if(type==='chamberRendezvous'){
      assert.equal(p.abCd.e,0);
      G.now+=31;updateDeployables(0);
      assert.ok(canRecast(p,type));
      useAbility(p,'e');
      assert.equal(p.abCd.e,G.now+30);
    }
    if(key==='e' && def.cd && type!=='gekkoDizzy'){
      assert.ok(p.abCd.e>G.now);
      G.now=p.abCd.e;
      updateDeployables(0);
      assert.equal(slot.n,def.max);
      assert.equal(p.abCd.e,0);
    }
    clearRoundFX();roundRefill(p);
    assert.equal(G.abilityEvents.length+G.utilities.items.length+G.projectiles.length+G.zones.length+G.smokes.length,0);
    assert.equal(p.abCd.e,0);
    assert.equal(p.ab.e.n,agent.ab.e.start);
    assert.equal(canRecast(p,type),false);
  });
}

test('recharging the first smoke does not block the second or restart the clock',()=>{
  const {p}=setup('clove');
  assert.ok(useAbility(p,'e'));
  const deadline=p.abCd.e;
  G.now++;
  assert.ok(useAbility(p,'e'));
  assert.equal(p.abCd.e,deadline);
  assert.equal(useAbility(p,'e'),false);
  G.now=deadline;updateDeployables(0);
  assert.equal(p.ab.e.n,1);
  G.now=p.abCd.e;updateDeployables(0);
  assert.equal(p.ab.e.n,2);
});

test('suppression interrupts an equipped throw without consuming it',()=>{
  const {p}=setup('sova');p.isPlayer=true;
  assert.ok(startCast(p,'e'));
  assert.equal(G.castMode.key,'e');
  p.suppressedUntil=G.now+2;
  assert.equal(confirmCast(),false);
  assert.equal(p.ab.e.n,1);
  assert.equal(G.projectiles.length,0);
});

test('weapon slots, pellet count, and Outlaw reload durations',()=>{
  assert.equal(new Set(WEAPONS.map(w=>w.id)).size,21);
  const shorty=makeWeapon('shorty'),outlaw=makeWeapon('outlaw');
  assert.equal(shorty.def.cat,'pistol');
  assert.equal(shorty.def.pellets,15);
  assert.equal(makeWeapon('bandit').ammo,8);
  assert.equal(makeWeapon('warden').def.alt,true);
  outlaw.ammo=1;assert.equal(reloadSeconds(outlaw),2.3);
  outlaw.ammo=0;assert.equal(reloadSeconds(outlaw),3.8);
});

test('triggering a trap removes its recall handle',()=>{
  const {p,foe}=setup('cypher');
  useAbility(p,'c');
  const trap=G.traps[0];
  foe.pos.copy(trap.pos);
  updateDeployables(1/60);
  assert.ok(foe.revealedUntil>G.now);
  assert.equal(G.traps.length,0);
  assert.equal(G.utilities.items.length,0);
});

test('Cypher can rotate the camera without moving its mount',()=>{
  const {p}=setup('cypher');
  G.camera=new PerspectiveCamera();
  p.isPlayer=true;
  useAbility(p,'e');
  const unit=G.controlMode.unit,pos=unit.pos.clone();
  G.keys.KeyW=true;
  p.yaw=1.2;
  steerControlledUnit(p,.1);
  updateProjectiles(.1);
  assert.deepEqual(unit.pos,pos);
  assert.equal(G.camera.rotation.y,1.2);
  G.keys.KeyW=false;
});

test('Miks alternate pulse heals instead of stunning',()=>{
  const {p,foe,mate}=setup('miks');
  p.isPlayer=true;mate.pos.copy(foe.pos);
  assert.ok(startCast(p,'c'));
  assert.ok(confirmCast(true));
  assert.equal(mate.hp,90);
  assert.equal(foe.dazeUntil,0);
});

import {applyDamage,fireShot,fireOverdrive} from '../src/combat.js';
import {assistBot,findTarget,initBotAI} from '../src/bots.js';
import {recallUtility} from '../src/abilityRuntime.js';
import {V3} from '../src/utils.js';

test('independent Crosscut, Interceptor, Rendezvous recall and finite Sky Smoke',()=>{
  let {p}=setup('veto');
  useAbility(p,'c');useAbility(p,'e');
  assert.equal(p.abCd.e,50);
  G.now=50;updateDeployables(0);
  assert.ok(canRecast(p,'vetoCrosscut'));
  const dest=p.abilityState.vetoAnchor.pos.clone();
  useAbility(p,'c');
  assert.ok(p.pos.equals(dest));
  ({p}=setup('chamber'));
  useAbility(p,'e');
  G.now+=33;
  assert.ok(recallUtility(G.utilities,p.abilityState.rendezvous.node.id,p.id));
  assert.equal(p.abCd.e,G.now+30);
  assert.equal(canRecast(p,'chamberRendezvous'),false);
  ({p}=setup('brimstone'));
  for(let i=0;i<3;i++)assert.ok(useAbility(p,'e'));
  G.now+=60;updateDeployables(0);
  assert.equal(p.ab.e.n,0);
  assert.equal(p.abCd.e,0);
});

test('immune and shielded targets do not produce headshot markers',()=>{
  const {p,foe,mate}=setup('neon');
  p.isPlayer=true;let hits=0;G.hooks.hitmarker=()=>hits++;
  initBotAI(mate,1);mate.pos.x=0;mate.pos.z=1;
  const shoot=()=>fireShot(p,V3(0,0,-1),p.weapons.secondary.def,0);
  foe.abilityState.dismissUntil=12;shoot();
  assert.equal(findTarget(mate),null);
  foe.abilityState.dismissUntil=0;
  foe.abilityState.duel={target:mate,until:16};shoot();
  assert.equal(applyDamage(foe,20,p,'test','h'),'immune');
  delete foe.abilityState.duel;
  foe.agent='iso';foe.abilityState.isoShield=true;shoot();
  assert.equal(foe.hp,100);assert.equal(hits,0);
  useAbility(p,'x');fireOverdrive(p,V3(0,0,-1));
  assert.equal(foe.hp,46);assert.equal(hits,1);
  assert.equal(p.resources.energy,98);
});

test('AI can revive downed K/O and respects the three second channel',()=>{
  const {p,mate,foe}=setup('kayo');foe.alive=false;
  initBotAI(mate,2);
  useAbility(p,'x');applyDamage(p,500,foe,'test','b');
  assert.equal(p.channel,'downed');
  for(let i=0;i<179;i++){G.now+=1/60;assert.ok(assistBot(mate,1/60));}
  assert.equal(p.channel,'downed');
  assistBot(mate,1/60);assert.equal(p.hp,100);assert.equal(p.channel,null);assert.equal(mate.channel,null);
});

test('shooting a friendly captive free cancels Annihilation',()=>{
  const {p,foe,mate}=setup('deadlock');
  useAbility(p,'x');
  mate.team=foe.team;mate.pos.set(0,0,-2);
  assert.equal(foe.channel,'cocoon');
  for(let i=0;i<5;i++)fireShot(mate,V3(0,0,-1),mate.weapons.secondary.def,0);
  assert.equal(foe.channel,null);
  advance(7.2);assert.equal(foe.hp,100);
});

test('Fade decay recovers without undoing real damage',()=>{
  const {p,foe}=setup('fade');
  useAbility(p,'x');assert.equal(foe.hp,75);
  applyDamage(foe,12,p,'test','b');
  advance(4.1);assert.equal(foe.hp,88);
});

for(const id of ['fade','harbor'])test(id+' cone excludes upper deck, rear, cover and immune targets',()=>{
  for(const variant of ['above','behind','immune','cover']){
    const {p,foe}=setup(id);
    if(variant==='above')foe.pos.y=3;
    if(variant==='behind')foe.pos.z=2;
    if(variant==='immune'){foe.agent='veto';foe.abilityState.evolutionUntil=30;}
    if(variant==='cover')G.colliders=[{min:V3(-1,0,-4),max:V3(1,3,-3)}];
    useAbility(p,'x');
    assert.deepEqual([foe.flashUntil,foe.dazeUntil,foe.revealedUntil,foe.hp],[0,0,0,100],variant);
  }
});

test('moving shield cannot cross thin cover between frames',()=>{
  const {p}=setup('iso');
  G.colliders=[{min:V3(1,0,-3.07),max:V3(2,3,-3)}];
  useAbility(p,'c');updateFX(1);
  assert.ok(G.smokes[0].pos.z>=-3);
  assert.equal(G.smokes[0].velocity,null);
});
