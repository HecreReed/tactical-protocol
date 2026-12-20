import {G} from './state.js';
import {AGENTS,WIDE} from './config.js';
import {V3,yawTo} from './utils.js';
import {makeWeapon,eyePos,losBlocked,resetBody,updateBodyPose,moveEntity} from './combat.js';
import {initAbilities,roundRefill} from './abilities.js';
import {clearRoundFX} from './effects.js';

function lanes(p){
  const eye=eyePos(p);
  const points=G.map.wps.filter(w=>w.z<p.pos.z-4 && w.z>p.pos.z-42 &&
    Math.abs(w.x-p.pos.x)<18 && !losBlocked(eye,w));
  const chosen=[];
  for(const [x,d] of [[0,12],[-5,18],[6,23],[-10,28],[11,32],[-4,6]]){
    const ideal=V3(p.pos.x+x,p.pos.y+1.1,p.pos.z-d);
    const best=points.filter(w=>chosen.every(c=>Math.abs(yawTo(p.pos,c)-yawTo(p.pos,w))>.085 && c.distanceTo(w)>2))
      .sort((a,b)=>a.distanceToSquared(ideal)-b.distanceToSquared(ideal))[0];
    chosen.push(best||points.find(w=>!chosen.includes(w))||G.map.wps[chosen.length]);
  }
  return chosen.map(w=>w.clone().setY(w.y-1.1));
}

function restore(ent){
  Object.assign(ent,{alive:true,hp:ent.team==='ally'&&!ent.isPlayer?45:100,channel:null,healQueue:0,
    crouch:false,walking:false,grounded:true,slowUntil:0,stimUntil:0,speedMul:1,dashUntil:0,
    respawnAt:0,ads:false,scopeToggle:false,_zoneDmg:0});
  ent.pos.copy(ent.home);
  ent.vel.set(0,0,0);
  roundRefill(ent);
  if(!ent.isPlayer){
    ent.yaw=yawTo(ent.pos,G.player.pos);
    resetBody(ent);
  }
}

export function startTraining(){
  const p=G.player,m=G.match;
  m.phase='live';m.tPhase=Infinity;m.allySide='atk';
  p.home=G.map.spawns.atk.reduce((a,b)=>Math.abs(a.pos.x)<Math.abs(b.pos.x)?a:b).pos.clone();
  p.pos.copy(p.home);
  p.weapons.primary=makeWeapon('vandal');
  clearRoundFX();
  const spots=lanes(p);
  for(const e of G.ents)if(e!==p)e.home=spots[e.team==='ally'?5:e.ai.role];
  m.aim=yawTo(p.home,spots[0]);
  resetTraining();
}

export function resetTraining(){
  clearRoundFX();
  for(const e of G.ents){
    restore(e);
    e.kills=e.deaths=e.roundKills=0;
    e.stats={damage:0,hits:0,heads:0};
  }
  const p=G.player;
  p.yaw=G.match.aim;p.pitch=0;
  p.slot=p.weapons.primary?'primary':'secondary';
  for(const k of ['primary','secondary'])if(p.weapons[k])p.weapons[k]=makeWeapon(p.weapons[k].id);
  G.hooks.releaseInput?.(true);
  G.hooks.resetAim?.();
  refill(p);
  G.hooks.rebuildViewModel?.();
}

function refill(p){
  for(const key of ['c','q','e'])p.ab[key].n=p.ab[key].def.max;
  p.abCd.e=0;
  p.ult=AGENTS[p.agent].ultCost;
  for(const k of ['primary','secondary']){
    const w=p.weapons[k];
    if(w)w.reserve=w.def.res;
  }
  const r=p.resources;
  if(p.agent==='astra')r.stars=4;
  if(p.agent==='skye')r.regrowth=100;
  if(p.agent==='neon'){r.energy=100;r.slideCharges=1;}
  if(p.agent==='viper')r.fuel=100;
}

export function trainAs(agent){
  if(!G.match?.training || !AGENTS[agent])return;
  const p=G.player;
  const pos=p.pos.clone(),{yaw,pitch}=p;
  p.agent=agent;
  initAbilities(p);
  resetTraining();
  p.pos.copy(pos);p.yaw=yaw;p.pitch=pitch;
}

export function trainWeapon(id){
  if(!G.match?.training || !WIDE(id))return;
  const p=G.player;
  p.knifeUlt=p.arrowUlt=p.rocketUlt=0;
  p.slot=WIDE(id).cat==='pistol'?'secondary':'primary';
  p.weapons[p.slot]=makeWeapon(id);
  p.scopeToggle=p.ads=false;
  G.hooks.resetAim?.();
  G.hooks.rebuildViewModel?.();
}

export function updateTraining(dt){
  refill(G.player);
  for(const e of G.ents){
    if(!e.alive){
      if(!e.respawnAt)e.respawnAt=G.now+1.5;
      if(G.now<e.respawnAt)continue;
      restore(e);
      G.corpses=G.corpses.filter(c=>c.ent!==e);
      if(e.isPlayer)G.hooks.rebuildViewModel?.();
    }
    if(!e.isPlayer){
      e.vel.x*=.86;e.vel.z*=.86;
      moveEntity(e,dt);
      updateBodyPose(e);
    }
  }
}
