import {damageUtility} from '../src/abilityRuntime.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,PerspectiveCamera} from 'three';
import {G} from '../src/state.js';
import {deg,V3,angDiff} from '../src/utils.js';
import {makeEnt,fireShot,losBlocked} from '../src/combat.js';
import {initAbilities,useAbility,startCast,confirmCast,confirmTargets,updateProjectiles,botCast} from '../src/abilities.js';
import {initFX,clearRoundFX,updateFX,screenWall} from '../src/effects.js';
import {isBolt,LAUNCH,makeProjectile,stepFlight} from '../src/flight.js';
import {FollowView,selectTarget} from '../src/viewMotion.js';
import {gadget} from '../src/models.js';
import {recordAgentDeath} from '../src/agentMechanics.js';

test.beforeEach(()=>{
  clearRoundFX();
  G.scene=new Scene();initFX(G.scene);
  Object.assign(G,{player:null,now:1,ents:[],hooks:{},keys:{},colliders:[],colGrid:null,
    map:{openRects:[[-70,-70,70,70]]},match:{phase:'live',allySide:'atk',diff:1}});
});
function unit(agent,team='ally',x=0,z=0){
  const e=makeEnt({agent,team,name:agent});
  e.pos.set(x,0,z);e.yaw=e.pitch=0;
  initAbilities(e);G.ents.push(e);
  return e;
}
function step(dt){
  for(let i=0;i<Math.round(dt*60);i++){
    G.now+=1/60;updateProjectiles(1/60);updateFX(1/60);
  }
}
const wall=()=>G.colliders.push({min:V3(-3,0,-3.1),max:V3(3,4,-3)});
const shoot=e=>fireShot(e,V3(0,0,-1),{name:'test',cat:'pistol',dmg:{0:{h:30,b:30,l:30}}},0);
test('spectating preserves identity, cuts on switch and rejects small oscillations',()=>{
  const [a,b,c]=[unit('jett'),unit('sage'),unit('viper')];
  assert.equal(selectTarget([b,c],b,0),b);
  assert.equal(selectTarget([b,c],b,1),c);
  const view=new FollowView(),cam=new PerspectiveCamera();
  const tick=t=>view.update(cam,t,true,1/60,true,(_,__,d)=>d);
  tick(a);
  for(let i=0;i<90;i++){a.yaw=Math.sin(i)*.02;tick(a);}
  assert.equal(cam.rotation.y,0);
  a.yaw=2.8;tick(a);
  assert.ok(Math.abs(cam.rotation.y)<=deg(155)/60);
  b.pos.x=60;b.yaw=Math.PI-.04;tick(b);
  assert.equal(cam.position.x,60);
  b.yaw=-Math.PI+.04;tick(b);
  assert.ok(angDiff(Math.PI-.04,cam.rotation.y)>0);
  assert.equal(cam.rotation.z,0);
});
test('third person stays in front of cover and eases back when clear',()=>{
  const cam=new PerspectiveCamera(),view=new FollowView(),e=unit('jett');
  view.update(cam,e,false,.02,true,()=>.85);
  assert.ok(cam.position.z<.61);
  view.update(cam,e,false,.02,true,()=>5);
  assert.ok(cam.position.z<1 && cam.position.z>.6);
});
test('every thrown skill has finite preview geometry and a bounded flight',()=>{
  const p=unit('sova');
  const silhouettes=new Set();
  for(const [skill,[type]] of Object.entries(LAUNCH)){
    const shot=makeProjectile(p,skill,{charge:.7,bounces:isBolt(type)?2:0});
    assert.equal(stepFlight(shot,4),true,skill);
    assert.ok(Number.isFinite(shot.pos.length()));
    const model=gadget(type,0x77ffff,true);
    model.traverse(part=>{
      if(!part.isMesh)return;
      part.geometry.computeBoundingSphere();
      assert.ok(part.geometry.boundingSphere.radius>0);
      silhouettes.add(part.geometry.attributes.position.count);
    });
  }
  assert.ok(silhouettes.size>=9);
});
test('charge controls distance and a bolt rebounds only when armed',()=>{
  const p=unit('sova');
  const close=makeProjectile(p,'recon',{charge:0}),far=makeProjectile(p,'recon',{charge:1});
  stepFlight(close,.2);stepFlight(far,.2);
  assert.ok(far.pos.z<close.pos.z-4);
  wall();
  const hit=makeProjectile(p,'recon'),bounce=makeProjectile(p,'recon',{bounces:1});
  assert.equal(stepFlight(hit,.13),true);
  assert.equal(stepFlight(bounce,.13),false);
  assert.ok(bounce.vel.z>0);
  assert.equal(bounce.bounces,0);
});
test('curve flash bends on opposite sides for primary and alternate fire',()=>{
  const p=unit('phoenix');
  for(const alt of [true,false]){
    const shot=makeProjectile(p,'flash',{alt});
    assert.equal(stepFlight(shot,.4),false);
    assert.ok(shot.pos.x*(alt?1:-1)>.5);
  }
});
test('scan requires sight and destroying the node cancels its next pulse',()=>{
  const p=unit('sova'),foe=unit('sage','enemy',0,-5);
  wall();useAbility(p,'e');step(.52);
  assert.equal(foe.revealedUntil,0);
  G.colliders=[];
  const u=G.utilities.items.find(e=>e.type==='recon');
  const gunner=unit('raze','enemy',0,-1);
  gunner.pos.y=u.pos.y-1.55;shoot(gunner);
  assert.equal(u.active,false);
  step(2);assert.equal(foe.revealedUntil,0);
  assert.equal(u.mesh.parent,null);
});
test('visible recon pulse marks enemies and a shock burst leaves no burning ground',()=>{
  const p=unit('sova'),foe=unit('sage','enemy',1,-2);
  wall();useAbility(p,'e');step(.6);
  assert.ok(foe.revealedUntil>G.now);
  useAbility(p,'q');step(.25);
  assert.ok(foe.hp<100);
  assert.equal(G.zones.length,0);
});
test('AI throws use swept flight and do not hit through a wall',()=>{
  const bot=unit('sova'),foe=unit('sage','enemy',0,-7);
  wall();assert.ok(botCast(bot,'q',foe.pos,foe));
  assert.equal(G.projectiles.length,1);
  step(.5);assert.equal(foe.hp,100);
});
test('manual glider detonation consumes only the first charge',()=>{
  const p=unit('skye');p.isPlayer=true;
  startCast(p,'e');confirmCast();step(.12);
  assert.equal(p.ab.e.n,1);assert.equal(G.projectiles[0].type,'glider');
  startCast(p,'e');step(.1);
  assert.equal(p.ab.e.n,1);assert.equal(G.projectiles.length,0);
});
test('directional screens block only intersecting rays, expire and stop bullets',()=>{
  const p=unit('iso'),foe=unit('sage','enemy',0,-6);
  screenWall([V3(-2,0,-3),V3(2,0,-3)],1,0xff55ff,true);
  assert.equal(losBlocked(V3(0,1,0),V3(0,1,-6)),true);
  assert.equal(losBlocked(V3(3,1,0),V3(3,1,-6)),false);
  shoot(p);assert.equal(foe.hp,100);
  step(1.1);shoot(p);assert.ok(foe.hp<100);
});
test('AI decoy neither takes player control nor scans enemies',()=>{
  const p=unit('sova'),bot=unit('yoru'),foe=unit('sage','enemy',0,-4);
  p.isPlayer=true;useAbility(p,'c');
  const view=G.controlMode;assert.ok(view);
  useAbility(bot,'c');assert.equal(G.controlMode,view);
  step(1);assert.equal(foe.revealedUntil,0);
});
test('tactical casts spend resources only after selecting a valid target',()=>{
  const p=unit('tejo');p.isPlayer=true;
  assert.equal(useAbility(p,'e'),false);
  assert.equal(p.ab.e.n,1);
  assert.ok(confirmTargets(p,'e',[V3(1,0,-6),V3(-4,0,-8)]));
  assert.equal(p.ab.e.n,0);assert.equal(p.abilityState.tejoTargets.length,2);
  const c=unit('clove');c.isPlayer=true;c.alive=false;recordAgentDeath(c,G.now);
  assert.ok(confirmTargets(c,'e',[V3(4,0,-4)]));
  assert.equal(G.smokes[0].pos.x,4);
  G.now+=31;assert.equal(confirmTargets(c,'e',[V3()]),false);
});
test('directional capture ignores enemies behind the caster and targets behind cover',()=>{
  const p=unit('deadlock');p.ult=9;
  unit('jett','enemy',0,1);wall();unit('sage','enemy',0,-5);
  assert.equal(useAbility(p,'x'),false);assert.equal(p.ult,9);
  G.colliders=[];assert.ok(useAbility(p,'x'));
});

test('forward anchor stops against cover and reactivation moves only the owner',()=>{
  const p=unit('yoru');p.isPlayer=true;
  wall();
  assert.ok(startCast(p,'e'));
  assert.equal(p.ab.e.n,1);
  assert.equal(G.utilities.items.length,0);
  assert.ok(confirmCast());
  assert.equal(p.ab.e.n,0);
  const gate=p.abilityState.yoruAnchor;
  step(1);
  assert.ok(gate.foot.z<-2.4 && gate.foot.z>=-2.62);
  assert.equal(p.pos.z,0);
  startCast(p,'e');
  assert.equal(p.pos.z,gate.foot.z);
  assert.equal(p.ab.e.n,0);
  assert.equal(p.abilityState.yoruAnchor,undefined);
  assert.equal(gate.active,false);
});
test('parked anchor rejects a blocked destination and breaks under enemy fire',()=>{
  const p=unit('yoru');p.isPlayer=true;
  startCast(p,'e');confirmCast(true);
  const gate=p.abilityState.yoruAnchor;
  p.pos.z=5;step(.6);
  assert.equal(gate.foot.z,0);
  G.dynColliders.push({min:V3(-1,0,-1),max:V3(1,3,1)});
  startCast(p,'e');
  assert.equal(p.pos.z,5);
  assert.ok(gate.active);
  G.dynColliders.length=0;
  damageUtility(G.utilities,gate.id,100,'enemy');
  assert.equal(p.abilityState.yoruAnchor,undefined);
  assert.equal(startCast(p,'e'),false);
});
test('parked mirror starts in its stored direction and flashes opponents when shot',()=>{
  const p=unit('yoru'),foe=unit('sage','enemy',0,-6);
  p.isPlayer=true;
  startCast(p,'c');confirmCast(true);
  const marker=p.abilityState.mirror;
  p.pos.x=4;p.yaw=Math.PI/2;step(.3);
  assert.equal(marker.foot.z,0);
  startCast(p,'c');step(.3);
  const decoy=G.utilities.items.find(u=>u.type==='decoy');
  assert.equal(marker.active,false);
  assert.ok(decoy.foot.z<-2 && decoy.foot.x===0);
  assert.equal(p.ab.c.n,0);
  foe.yaw=Math.PI;
  fireShot(foe,V3(0,0,1),{name:'test',cat:'pistol',dmg:{0:{h:30,b:30,l:30}}},0);
  assert.equal(decoy.active,false);
  assert.ok(foe.flashUntil>G.now);
  assert.equal(p.flashUntil,0);
});
test('scouts, cameras and remote anchors can be unequipped without consuming a charge',()=>{
  for(const [agent,key] of [['yoru','c'],['yoru','e'],['cypher','e'],['sova','c'],['chamber','e'],['fade','e'],['gekko','e'],['skye','q'],['tejo','c']]){
    const p=unit(agent);p.isPlayer=true;
    p.ab[key].n=1;
    startCast(p,key);
    assert.equal(G.castMode?.ent,p,agent);
    startCast(p,key);
    assert.equal(G.castMode,null,agent);
    assert.equal(p.ab[key].n,1,agent);
    assert.equal(G.controlMode,null,agent);
    assert.equal(G.projectiles.length,0,agent);
  }
});
