import * as THREE from 'three';
import { G } from './state.js';
import { V3, dirFromYawPitch, dist2d, yawTo, deg, rand, angDiff, clamp, gauss } from './utils.js';
import { AGENTS } from './config.js';
import { castFX, gravityFX, healingFX, spawnSmoke, spawnZone, spawnWall, targetRing, teleportFX, flashFX, spawnTurret, spawnTrap, spawnDevice, suppressFX, explosionFX, tracer, removeMesh, attachProjectileVisual, updateProjectileVisual, removeProjectileVisual } from './effects.js';
import { resetBody, eyePos, rayWalls, traceRay, makeWeapon, applyDamage, killEnt, hitSpheres, losBlocked } from './combat.js';
import { inAnyOpen, colQuery, dropPosition, groundAt, sameFloor } from './map.js';
import { sfx } from './audio.js';
import { raySphere } from './utils.js';
import { commitAbility, runAbilityEvents, scheduleAbilityEvent } from './abilityCore.js';
import { removeUtility, beginControl, endControl, interceptProjectile, registerUtility, tickUtilities } from './abilityRuntime.js';
import { activateCloveRevive, activateReturnAnchor, applySkyeRegrowth, canClovePostDeathCast, canNeuralTheft, consumeAstraStar, consumeJettDash, consumeReynaSoul, harmonizePair, initAgentState, isDebuffImmune, placeAstraStar, placeRendezvous, placeReturnAnchor, primeJettDash, returnToLightAnchor, selectTejoTarget, setViperEmitter, startNeonSprint, tickAgentState, useNeonSlide, useRendezvous } from './agentMechanics.js';

export function initAbilities(ent){
  const a = AGENTS[ent.agent];
  ent.ab = {};
  for(const k of ['c','q','e','x']){
    ent.ab[k] = { n: a.ab[k].start, def: a.ab[k] };
  }
  ent.abCd = { e: 0 };
  ent.abilityState = {};
  ent.resources = {};
  initAgentState(ent);
}

export function roundRefill(ent){
  const a = AGENTS[ent.agent];
  for(const k of ['c','q','e']){
    if(a.ab[k].free || a.ab[k].cost===0) ent.ab[k].n = Math.max(ent.ab[k].n, a.ab[k].start);
  }
  delete ent.weapons.hunter; delete ent.weapons.tour;
  ent.abCd.e = 0;
  ent.knifeUlt = 0;
  ent.arrowUlt = 0;
  ent.rocketUlt = 0;
  ent.flashUntil = 0; ent.revealedUntil = 0; ent.resistUntil = 0;
  ent.suppressedUntil = 0; ent.dazeUntil = 0;
  ent.empressUntil = 0;
  ent.abilityState = {};
  ent.resources = {};
  initAgentState(ent);
}

function throwProj(ent, type, speed=16, upBoost=3){
  const dir = dirFromYawPitch(ent.yaw, ent.pitch);
  const o = eyePos(ent);
  G.projectiles.push({
    type, owner: ent,
    pos: o.clone().addScaledVector(dir,.6),
    vel: dir.clone().multiplyScalar(speed).add(V3(0,upBoost,0)),
    born: G.now,
  });
}

export function aimPoint(ent,maxD){
  const dir=dirFromYawPitch(ent.yaw,ent.pitch), origin=eyePos(ent);
  const floor=dir.y<0 ? -origin.y/dir.y : Infinity;
  const distance=Math.min(floor,rayWalls(origin,dir,maxD));
  return dropPosition(origin.addScaledVector(dir,Math.max(0,distance-.025)));
}

export function smokePoint(ent){
  const dir=dirFromYawPitch(ent.yaw,ent.pitch), origin=eyePos(ent);
  // 忽略竖墙，保留瞄线首先触及的水平承接面。
  let d=dir.y<-.04?clamp(-origin.y/dir.y,4,45):clamp(45*(1-dir.y*1.4),10,45);
  if(dir.y<-.04)for(const b of G.colliders){
    const t=(b.max.y-origin.y)/dir.y;
    if(t<0 || t>d || b.max.y>3.25)continue;
    const x=origin.x+t*dir.x,z=origin.z+t*dir.z;
    if(x>=b.min.x&&x<=b.max.x&&z>=b.min.z&&z<=b.max.z)d=t;
  }
  return dropPosition(origin.addScaledVector(dir,d));
}

// ---------- 闪光 ----------
export function popFlash(point, owner){
  flashFX(point);
  sfx.flashPop(G.player? point.distanceTo(G.player.pos):0);
  for(const e of G.ents){
    if(!e.alive) continue;
    if(isDebuffImmune(e,G.now)) continue;
    const eye = eyePos(e);
    const d = eye.distanceTo(point);
    if(d > 30) continue;
    if(losBlocked(eye, point)) continue;
    const look = dirFromYawPitch(e.yaw, e.pitch);
    const toP = point.clone().sub(eye).normalize();
    const dot = look.dot(toP);
    let dur = 0;
    if(dot > .35) dur = 2.0;
    else if(dot > -.1) dur = 1.0;
    else dur = .4;
    dur *= Math.max(.4, 1 - d/40);
    if(dur > .2){
      e.flashUntil = Math.max(e.flashUntil||0, G.now + dur);
      if(e.isPlayer) sfx.blinded();
      if(!e.isPlayer && e.ai) e.ai.target = null;
    }
  }
}

export function coneFlash(ent, dur=1.8){
  const look = dirFromYawPitch(ent.yaw, 0);
  for(const e of G.ents){
    if(!e.alive || e.team === ent.team) continue;
    const to = V3(e.pos.x-ent.pos.x, 0, e.pos.z-ent.pos.z);
    const d = to.length();
    if(d > 22) continue;
    to.normalize();
    if(look.dot(to) < .8) continue; // ~37° cone, 穿墙
    e.flashUntil = Math.max(e.flashUntil||0, G.now + dur*Math.max(.5,1-d/30));
    if(e.isPlayer) sfx.blinded();
    if(!e.isPlayer && e.ai) e.ai.target = null;
  }
  sfx.flashPop(0);
}

// ---------- 侦查 ----------
export function revealArea(point, r, dur, team){
  targetRing(point,r,680,team==='ally'?0x49e8ff:0xff5275);
  let any = false;
  for(const e of G.ents){
    if(!e.alive || e.team === team) continue;
    if(dist2d(e.pos, point) > r) continue;
    e.revealedUntil = Math.max(e.revealedUntil||0, G.now + dur);
    any = true;
    if(e.isPlayer) sfx.revealed();
    // 通知本方 bot 前往猎杀
    for(const b of G.ents){
      if(b.team !== team || b.isPlayer || !b.alive || !b.ai) continue;
      if(!b.ai.target && dist2d(b.pos, e.pos) < 45){
        b.ai.lastSeenPos.copy(e.pos);
        b.ai.lastSeenAt = G.now;
        if(b.ai.state==='post'||b.ai.state==='hold'||b.ai.state==='push') b.ai.state='hunt';
      }
    }
  }
  if(any && team === G.player?.team) sfx.reveal();
  targetRing(point, r, 900);
  return any;
}

// ---------- 传送 ----------
function shadowStep(ent, dist, throughWalls){
  const dir = dirFromYawPitch(ent.yaw, 0);
  const o = V3(ent.pos.x, ent.pos.y+1, ent.pos.z);
  let d = dist;
  if(!throughWalls){
    d = Math.min(dist, rayWalls(o, dir, dist) - .7);
    if(d < 1) d = Math.max(0, rayWalls(o, dir, dist) - .7);
  }
  let tx = ent.pos.x + dir.x*d, tz = ent.pos.z + dir.z*d;
  // 落点必须在可行走区域
  let tries = 0;
  while(!inAnyOpen(tx,tz) && tries++ < 20){
    d -= 1.2;
    if(d <= 0) return false;
    tx = ent.pos.x + dir.x*d; tz = ent.pos.z + dir.z*d;
  }
  if(d<.4)return false;
  teleportFX(ent.pos.clone());
  ent.pos.copy(groundAt(tx,tz,ent.pos.y+.35));
  ent.vel.set(0,0,0);
  teleportFX(ent.pos.clone());
  sfx.teleport(G.player? ent.pos.distanceTo(G.player.pos):0);
  return true;
}

// ---------- 火墙 ----------
function fireWall(ent){
  const dir = dirFromYawPitch(ent.yaw, 0);
  for(let i=1;i<=5;i++){
    const p = groundAt(ent.pos.x + dir.x*i*2.4,ent.pos.z + dir.z*i*2.4,ent.pos.y+.3);
    if(!inAnyOpen(p.x,p.z)) break;
    spawnZone('molly', p, 1.7, 6.5, 32, ent);
  }
  sfx.molly(0);
}

// ---------- 震慑（Breach） ----------
export function coneDaze(ent, range, dot, dur){
  const look = dirFromYawPitch(ent.yaw, 0);
  for(const e of G.ents){
    if(!e.alive || e.team === ent.team) continue;
    if(isDebuffImmune(e,G.now)) continue;
    const to = V3(e.pos.x-ent.pos.x, 0, e.pos.z-ent.pos.z);
    const d = to.length();
    if(d > range) continue;
    to.normalize();
    if(d > 3 && look.dot(to) < dot) continue;  // 锥形，穿墙
    e.dazeUntil = Math.max(e.dazeUntil||0, G.now + dur);
    e.slowUntil = Math.max(e.slowUntil||0, G.now + dur*.6);
    if(!e.isPlayer && e.ai){ e.ai.burstLeft = 0; }
  }
  sfx.stun(0);
}

// ---------- 爆炸（Raze/KAY/O） ----------
export function boomAt(pos, r, dmgNear, dmgFar, owner, name){
  explosionFX(pos);
  sfx.nade(G.player ? pos.distanceTo(G.player.pos) : 0);
  G.hooks.noise?.(pos, owner);   // 爆炸声情报：对方队伍据此判断动向（佯攻可拉动防守）
  for(const e of G.ents){
    if(!e.alive || (owner && e.team === owner.team)) continue;
    const d = dist2d(e.pos, pos);
    if(d>r || Math.abs(e.pos.y-pos.y)>3.2) continue;
    const delta=eyePos(e).sub(pos), len=delta.length();
    if(rayWalls(pos,delta.normalize(),len)<len-.02) continue;
    const dmg = dmgFar + (dmgNear - dmgFar) * clamp(1 - d/r, 0, 1);
    applyDamage(e, Math.round(dmg), owner, name, 'b');
  }
}

// Raze彩弹集束雷：主爆后分裂出子雷弹跳散开二次起爆
export function clusterBoom(pos, owner){
  boomAt(pos.clone(), 3.8, 65, 28, owner, '彩弹集束雷');
  const n = 5;
  for(let i=0;i<n;i++){
    const a = i/n*Math.PI*2 + rand(-.35,.35);
    G.projectiles.push({
      type:'clusterlet', owner,
      pos: V3(pos.x, Math.max(pos.y, .25) + .45, pos.z),
      vel: V3(Math.cos(a)*rand(3.5,6), rand(4.5,6.5), Math.sin(a)*rand(3.5,6)),
      born: G.now,
    });
  }
}

// ---------- 压制（KAY/O）：禁用技能 ----------
export function popSuppress(point, r, dur, owner){
  suppressFX(point);
  targetRing(dropPosition(point), r, 900, 0xb478ff);
  sfx.suppress(G.player ? point.distanceTo(G.player.pos) : 0);
  for(const e of G.ents){
    if(!e.alive || (owner && e.team === owner.team)) continue;
    if(isDebuffImmune(e,G.now)) continue;
    if(dist2d(e.pos, point) > r) continue;
    e.suppressedUntil = Math.max(e.suppressedUntil||0, G.now + dur);
    if(e.isPlayer) G.hooks.hudMsg?.('你被压制了——技能暂时无法使用！');
  }
}

// ---------- 部署物运行（哨戒炮 / 绊网） ----------
export function updateDeployables(dt){
  const ph = G.match?.phase;
  for(const ent of G.ents){
    tickAgentState(ent,G.now,dt);
    if(ent.alive && ent.ab.e.n<ent.ab.e.def.max && ent.abCd.e>0 && G.now>=ent.abCd.e){
      ent.ab.e.n++;
      const a=ent.abilityState;
      delete a.rendezvous;
      delete a.harborCove;
      delete a[ent.agent+'Anchor'];
      ent.abCd.e=ent.ab.e.n<ent.ab.e.def.max && ent.ab.e.def.cd ? G.now+ent.ab.e.def.cd : 0;
    }
    if(!ent.alive || (ph!=='live' && ph!=='planted')) continue;
    if(ent.channel==='downed' && ent.hp<=0) killEnt(ent,null,'NULL/cmd','b');
    if(ent.abilityState.forceDeath){
      delete ent.abilityState.forceDeath;
      applyDamage(ent,999,null,'Not Dead Yet','b');
    }
  }
  // 哨戒炮塔
  for(let i=G.turrets.length-1;i>=0;i--){
    const t = G.turrets[i];
    if(t.hp <= 0 || G.now > t.until){
      if(t.hp <= 0) explosionFX(t.pos);
      removeMesh(t.mesh); G.turrets.splice(i,1); continue;
    }
    if(t.lamp) t.lamp.scale.setScalar(.9 + Math.sin(G.now*6 + 1)*.45);
    if(ph!=='live' && ph!=='planted') continue;
    const te = V3(t.pos.x, t.pos.y+.75, t.pos.z);
    let best=null, bd=26;
    for(const e of G.ents){
      if(!e.alive || e.team===t.team) continue;
      const d = dist2d(e.pos, t.pos);
      if(d < bd && !losBlocked(te, eyePos(e))){ bd = d; best = e; }
    }
    if(best){
      const ty = yawTo(t.pos, best.pos);
      t.yaw += angDiff(t.yaw, ty) * Math.min(1, dt*7);
      if(t.mesh) t.mesh.rotation.y = t.yaw;
      if(G.now >= t.nextFire && Math.abs(angDiff(t.yaw, ty)) < .25){
        t.nextFire = G.now + .55;
        tracer(te, eyePos(best), 0xffd070);
        sfx.shot('smg', G.player ? te.distanceTo(G.player.pos) : 0);
        if(Math.random() < .78) applyDamage(best, 7, t.owner, '哨戒炮', 'b');
      }
    }
  }
  // 部署装置（纳米蜂群/警报机器人/兴奋信标/全域封锁/绊网）
  const pulse = .55 + Math.sin(G.now*6)*.45;
  for(let i=G.traps.length-1;i>=0;i--){
    const tr = G.traps[i];
    if(tr.utility?.active===false || G.now >= tr.until){ removeMesh(tr.mesh); G.traps.splice(i,1); continue; }
    // 醒目度：警灯闪烁 + 增益/充能环动画
    if(tr.lamp){
      tr.lamp.scale.setScalar(.8 + pulse*.5);
      if(tr.lamp.material) tr.lamp.material.opacity = 1;
    }
    if(tr.ring){
      const t = (G.now*.9) % 1;
      tr.ring.scale.setScalar(.4 + t*(tr.type==='lockdown'?3.2:1.6));
      tr.ring.material.opacity = .6*(1-t);
    }
    if(ph!=='live' && ph!=='planted') continue;

    if(tr.type==='beacon'){
      // 兴奋信标：范围内友军持续获得射速/移速增益
      for(const e of G.ents){
        if(!e.alive || e.team !== tr.team) continue;
        if(sameFloor(e.pos,tr.pos) && dist2d(e.pos, tr.pos) < tr.r) e.stimUntil = Math.max(e.stimUntil||0, G.now + .6);
      }
      continue;
    }
    if(tr.type==='lockdown'){
      // 全域封锁：充能完毕后大范围禁锢敌人
      if(tr.armAt && G.now >= tr.armAt){
        sfx.beamFire(G.player ? tr.pos.distanceTo(G.player.pos) : 0);
        for(const e of G.ents){
          if(!e.alive || e.team === tr.team) continue;
          if(dist2d(e.pos, tr.pos) < tr.r){
            e.slowUntil = Math.max(e.slowUntil||0, G.now + 7);
            e.suppressedUntil = Math.max(e.suppressedUntil||0, G.now + 7);
            e.revealedUntil = Math.max(e.revealedUntil||0, G.now + 4);
            if(e.isPlayer) G.hooks.hudMsg?.('你被全域封锁禁锢了！');
          }
        }
        if(tr.utility)removeUtility(G.utilities,tr.utility,'triggered');
        removeMesh(tr.mesh); G.traps.splice(i,1);
      }
      continue;
    }
    // 触发式装置：nano（蜂群爆发）/ alarm（警报震慑）/ wire（旧绊网）
    for(const e of G.ents){
      if(!e.alive || e.team === tr.team) continue;
      const trigR = tr.r ?? 2.1;
      if(dist2d(e.pos, tr.pos) < trigR && Math.abs(e.pos.y - tr.pos.y) < 1.8){
        if(tr.type==='nano'){
          spawnZone('molly', tr.pos.clone(), 3, 4, 40, tr.owner);
          sfx.molly(G.player ? tr.pos.distanceTo(G.player.pos) : 0);
        } else {
          e.dazeUntil = Math.max(e.dazeUntil||0, G.now + 2.2);
          e.slowUntil = Math.max(e.slowUntil||0, G.now + 2.6);
          e.revealedUntil = Math.max(e.revealedUntil||0, G.now + 4);
          sfx.revealed();
        }
        for(const b of G.ents){
          if(b.team!==tr.team || !b.alive || b.isPlayer || !b.ai) continue;
          if(dist2d(b.pos, tr.pos) < 40){ b.ai.lastSeenPos.copy(e.pos); b.ai.lastSeenAt = G.now; }
        }
        if(tr.utility)removeUtility(G.utilities,tr.utility,'triggered');
        removeMesh(tr.mesh); G.traps.splice(i,1);
        break;
      }
    }
  }
}

// ============ 主动使用（玩家/AI 自身向技能） ============
export function canRecast(ent,type){
  const a=ent.abilityState;
  switch(type){
    case 'razeBlastPack': return !!a.blastPack;
    case 'toxicSmoke': case 'toxicWall': case 'cypherCage': return !!a[type];
    case 'chamberRendezvous': return !!a.rendezvous?.active;
    case 'harborCove': return !!a.harborCove && !a.harborCove.shielded && G.now<a.harborCove.smoke.until;
    case 'vetoCrosscut': case 'waylayRefract': case 'yoruGatecrash':
      return G.now<a[ent.agent+'Anchor']?.until;
    default: return false;
  }
}

function gateAbility(ent, key){
  const deadClove = !ent.alive && ent.agent==='clove';
  if((!ent.alive && !deadClove) || ent.channel) return null;
  const ph = G.match?.phase;
  if(ph !== 'live' && ph !== 'planted') return null;
  if(G.now < (ent.suppressedUntil||0)){
    if(ent.isPlayer){ sfx.deny(); G.hooks.hudMsg?.('技能被压制中！'); }
    return null;
  }
  const slot = ent.ab[key];
  if(!slot) return null;
  const def = slot.def;
  if(deadClove && key!=='x' && !canClovePostDeathCast(ent,def.type,G.now)) return null;
  const agent = AGENTS[ent.agent];
  if(key==='x'){
    if(ent.ult < agent.ultCost && !(def.type==='chamberTourDeForce' && ent.weapons.tour?.ammo>0)) { if(ent.isPlayer) sfx.deny(); return null; }
  } else {
    const recast = canRecast(ent,def.type);
    if(slot.n <= 0 && !recast) { if(ent.isPlayer) sfx.deny(); return null; }
  }
  return { slot, def };
}

function finishAbility(ent, key, slot, used){
  if(used)castFX(ent,slot.def,AGENTS[ent.agent].color);
  if(key==='x'){
    if(used) ent.ult = 0;
    return used;
  }
  if(slot.def.type==='chamberHeadhunter') return used;
  if(!used)return false;
  if(slot.def.type==='skyeRegrowth' && ent.resources.regrowth>0)return true;
  if(key==='e' && slot.def.cd && !ent.abCd.e && slot.def.type!=='gekkoDizzy'){
    ent.abCd.e=G.now+slot.def.cd;
  }
  return commitAbility(slot,true);
}

function schedule(delay, callback, tag){
  return scheduleAbilityEvent(G.abilityEvents, G.now + delay, callback, tag);
}

function leaveGlobule(ent,unit,key){
  if(key==='x' && ent.abilityState.thrashReclaimed)return;
  const pos=dropPosition(unit.pos);
  const ring=targetRing(pos,.56,20000,0x92ed64,ent);
  ent.resources.globules[unit.scoutType]={pos,until:G.now+20,key,ring};
}

function spawnControlledScout(ent, scoutType, duration, speed=7){
  const dir = dirFromYawPitch(ent.yaw, ent.pitch*.25);
  const unit = { type:'controlledScout', scoutType, owner:ent, team:ent.team,
    pos:eyePos(ent).clone().addScaledVector(dir,.9), vel:dir.clone().multiplyScalar(speed),
    born:G.now, until:G.now+duration, nextPing:G.now+.5 };
  G.projectiles.push(unit);
  if(ent.isPlayer) beginControl(G, ent, unit, unit.until);
  return unit;
}

export function useAbility(ent, key){
  const g = gateAbility(ent, key);
  if(!g) return false;
  return finishAbility(ent, key, g.slot, performAbility(ent, key, g.slot, g.def, {}));
}

// 投掷参数表（速度/上抛）——供投掷轨迹预览使用
export const THROW_PARAMS = {
  vectorFlash:[22,3], smokeProj:[21,3], flash:[26,3], molly:[24,4], slowProj:[20,3.5], shock:[28,3], recon:[34,2.5],
  nade:[24,3.5], bignade:[22,4], fragNade:[24,3.5], acidPool:[22,3], suppressNade:[22,3],
  hotHands:[22,3.5], nanoSwarm:[21,3], skyeGuidingLight:[24,3], neonRelayBolt:[24,3],
  deadlockGravNet:[21,3], cloveMeddle:[22,3], gekkoMosh:[20,3], tejoDelivery:[22,3],
  vetoChokehold:[20,3], vyseRazorvine:[20,3], waylaySaturate:[22,3], yoruBlindside:[24,3],
};

// ===== 装备式施法（复刻无畏契约：按技能键持在手上，左键释放/右键低抛或取消） =====
const EQUIP_THROW = new Set(Object.keys(THROW_PARAMS));
export const AIM_RANGE = {
  vectorGravity:26, miksPulse:22, cypherTrapwire:9, chamberTrademark:10, vyseShear:10, vyseArcRose:18, vetoInterceptor:9,
  fadeSeize:22, deadlockSensor:10, deadlockBarrier:4, alarmBot:8, toxicSmoke:40,
};
const EQUIP_AIM = new Set(['wall','firewall','quake','paranoia','wallFlash','stunWave','shadowStep','turret','toxicWall','stimBeacon','boomBot',...Object.keys(AIM_RANGE)]);

export function startCast(ent, key){
  if(G.castMode){
    const same = G.castMode.key === key;
    cancelCast();
    if(same) return false;
  }
  const g = gateAbility(ent, key);
  if(!g) return false;
  const t = g.def.type;
  if(ent.isPlayer && !canRecast(ent,t) && (EQUIP_THROW.has(t) || EQUIP_AIM.has(t))){
    G.castMode = { ent, key, def: g.def, slot: g.slot, kind: EQUIP_THROW.has(t)?'throw':'aim', until: G.now + 10 };
    sfx.equip();
    G.hooks.hudMsg?.(EQUIP_THROW.has(t)
      ? `已手持「${g.def.name}」— 左键 投掷 · 右键 低抛 · 再按 ${key.toUpperCase()} 收回`
      : t==='miksPulse' ? '左键震荡 · 右键治疗' : `瞄准「${g.def.name}」— 左键 释放 · 右键 收回`);
    G.hooks.rebuildViewModel?.();
    return true;
  }
  return finishAbility(ent, key, g.slot, performAbility(ent, key, g.slot, g.def, {}));
}

export function confirmCast(alt=false){
  const cm = G.castMode;
  if(!cm) return false;
  G.castMode = null;
  const { ent, key, def, slot } = cm;
  if(!gateAbility(ent,key)){ G.hooks.rebuildViewModel?.(); return false; }
  const used = finishAbility(ent, key, slot, performAbility(ent, key, slot, def, { alt }));
  G.hooks.rebuildViewModel?.();
  G.hooks.refreshBuy?.();
  return used;
}

export function cancelCast(){
  if(!G.castMode) return;
  G.castMode = null;
  sfx.equip();
  G.hooks.rebuildViewModel?.();
}

export function steerControlledUnit(owner, dt){
  const cm = G.controlMode;
  if(!cm || cm.owner!==owner) return false;
  const unit = cm.unit;
  if(!owner.alive || G.now>=cm.until || !G.projectiles.includes(unit)){
    endControl(G); return false;
  }
  const forward = dirFromYawPitch(owner.yaw, owner.pitch*.6);
  let speed = 0;
  if(G.keys['KeyW']) speed += 8;
  if(G.keys['KeyS']) speed -= 5;
  if(unit.scoutType!=='camera')unit.vel.lerp(forward.multiplyScalar(speed||3), Math.min(1,dt*5));
  if(G.mouse.lmb && G.now>=(unit.nextDart||0)){
    G.mouse.lmb=false; unit.nextDart=G.now+1;
    const victim=G.ents.filter(e=>e.alive&&e.team!==owner.team&&dist2d(e.pos,unit.pos)<5).sort((a,b)=>dist2d(a.pos,unit.pos)-dist2d(b.pos,unit.pos))[0];
    if(unit.scoutType==='trailblazer'&&victim){victim.dazeUntil=G.now+3;victim.slowUntil=G.now+3;unit.until=G.now;}
    else if(unit.scoutType==='thrash'&&victim){victim.suppressedUntil=G.now+6;victim.slowUntil=G.now+6;unit.until=G.now;}
    else if(unit.scoutType==='prowler'&&victim){victim.flashUntil=G.now+2.5;victim.abilityState.terrorTrailUntil=G.now+6;unit.until=G.now;}
    else revealArea(dropPosition(unit.pos), 10, 3, owner.team);
  }
  if(G.mouse.rmb){ G.mouse.rmb=false; unit.until=G.now; endControl(G); }
  G.camera.position.copy(unit.pos);
  G.camera.rotation.set(owner.pitch, owner.yaw, 0, 'YXZ');
  return true;
}

// 实际执行技能效果（opts.alt = 低抛变体）
function reviveBody(ent){
  ent.vel.set(0,0,0);
  ent.slot=ent.weapons.primary?'primary':'secondary';
  ent.scopeToggle=false;ent.ads=false;
  resetBody(ent);
  G.corpses=G.corpses.filter(c=>c.ent!==ent);
  if(ent.isPlayer)G.hooks.rebuildViewModel?.();
}

export function performAbility(ent, key, slot, def, opts={}){
  let used = true;
  switch(def.type){
    case 'vectorFlash':
      throwProj(ent,'flash',opts.alt?7:22,opts.alt?2.2:3);sfx.ability();break;
    case 'vectorLeap': {
      const forward=dirFromYawPitch(ent.yaw,0);
      ent.vel.copy(forward).multiplyScalar(11);
      ent.vel.y=7.6;ent.grounded=false;ent.dashUntil=G.now+.25;
      sfx.dash();break;
    }
    case 'vectorGravity': case 'vectorLift': {
      const lift=def.type==='vectorLift', radius=lift?7:4.5;
      const pos=aimPoint(ent,lift?36:26);
      targetRing(pos,radius,lift?650:250,0x25e6bc,ent);
      schedule(lift?.65:.25,()=>{
        gravityFX(pos,radius,lift);
        for(const enemy of G.ents){
          if(!enemy.alive || enemy.team===ent.team || isDebuffImmune(enemy,G.now))continue;
          if(!sameFloor(enemy.pos,pos) || dist2d(enemy.pos,pos)>radius || losBlocked(pos.clone().setY(pos.y+1),eyePos(enemy)))continue;
          if(lift){
            enemy.abilityState.lift={until:G.now+2,height:enemy.pos.y+1.85};
            enemy.slowUntil=G.now+2;
          }else enemy.abilityState.tether={pos,until:G.now+1.6,pull:true};
        }
        sfx.stun(G.player?G.player.pos.distanceTo(pos):0);
      },def.type);
      break;
    }
    case 'jettTailwind': {
      if(!ent.abilityState.jettDash || ent.abilityState.jettDash.until<G.now){
        primeJettDash(ent, G.now);
        used = false;
        if(ent.isPlayer) G.hooks.hudMsg?.('再次按 E 冲刺');
        break;
      }
      if(!consumeJettDash(ent, G.now)){ used=false; break; }
      const dir = dirFromYawPitch(ent.yaw, 0);
      const mv = V3(ent.vel.x,0,ent.vel.z);
      const dash = mv.lengthSq()>4 ? mv.normalize() : dir;
      ent.vel.x = dash.x*18; ent.vel.z = dash.z*18; ent.dashUntil=G.now+.28;
      sfx.dash();
      break;
    }
    case 'updraft':
      ent.vel.y = 11; ent.grounded = false; sfx.dash(); break;
    case 'smokeProj':
      throwProj(ent, 'smoke', opts.alt?7:21, opts.alt?2.2:3); sfx.ability(); break;
    case 'smokeSky': {
      if(ent.isPlayer && ent.agent==='brimstone'){
        // Brimstone（原版炼狱式）：打开战术地图，点击地图选点投放，投放时才消耗
        G.hooks.openSmokeMap?.(ent, key);
        used = false;
        break;
      }
      if(ent.isPlayer && ent.agent==='omen'){
        // Omen（原版幽影式）：进入下烟模式（指针可穿墙瞄点，左键确认时才消耗）
        G.smokeMode = { agent: ent, key, cd: def.cd||20, until: G.now + 12 };
        G.hooks.hudMsg?.('下烟模式：瞄准落点（可越过墙体）· 左键投放 · 其他键取消');
        used = false;
        break;
      }
      // bot / 非玩家：直接瞄点投放
      const p = aimPoint(ent, 60);
      targetRing(p, 4.5, 1200, 0xff4655, ent);
      schedule(1.1, ()=>{ if(G.match?.phase==='live'||G.match?.phase==='planted') spawnSmoke(p, 4.5, 19,AGENTS[ent.agent].color); }, 'smoke');

      sfx.ability();
      break;
    }
    case 'molly':
      throwProj(ent, 'molly', opts.alt?7:24, opts.alt?2.2:4); sfx.ability(); break;
    case 'orbital': {
      const p = aimPoint(ent, 80);
      castOrbital(ent, p);
      break;
    }
    case 'wall': {
      const dir = dirFromYawPitch(ent.yaw, 0);
      const p = groundAt(ent.pos.x + dir.x*4,ent.pos.z + dir.z*4,ent.pos.y+.3);
      spawnWall(p, ent.yaw, 30);
      break;
    }
    case 'slowProj':
      throwProj(ent, 'slow', opts.alt?7:20, opts.alt?2.2:3.5); sfx.ability(); break;
    case 'heal': {
      let target = ent;
      const dir = dirFromYawPitch(ent.yaw, ent.pitch);
      const o = eyePos(ent);
      const hit = traceRay(o, dir, 14, ent);
      if(hit.ent && hit.ent.team === ent.team) target = hit.ent;
      if(target.hp >= 100){ used = false; if(ent.isPlayer) sfx.deny(); break; }
      target.healQueue = Math.min(target.healQueue + 60, 100 - target.hp + 5);
      sfx.heal();
      break;
    }
    case 'rez': {
      let best = null, bd = 9;
      for(const c of G.corpses){
        if(c.ent.team !== ent.team || c.ent.alive || c.ent === ent) continue;
        if(!sameFloor(c.pos,ent.pos) || losBlocked(eyePos(ent),c.pos.clone().setY(c.pos.y+.35)))continue;
        const d = c.pos.distanceTo(ent.pos);
        if(d < bd){ bd = d; best = c; }
      }
      if(!best){ used = false; if(ent.isPlayer) sfx.deny(); break; }
      const t = best.ent;
      t.alive = true; t.hp = 100; t.armor = 0;
      t.pos.copy(best.pos);
      reviveBody(t);
      sfx.heal();
      G.hooks.hudMsg?.(`${ent.name} 复活了 ${t.name}`);
      break;
    }
    case 'knifeUlt':
      ent.knifeUlt = 5;
      ent.ultWeapon = {
        id:'ultblade',
        def:{ name:'锋刃', cat:'ult', mag:999, res:0, fi:.33, rl:0, alt:false, pellets:1,
          dmg:{0:{h:150,b:50,l:50}},
          spread:{base:.2,mv:.2,bloom:0}, recoil:{perShot:0,cap:0,wander:0,decay:30},
          ads:{}, vm:{x:.14,y:-.2,z:-.28,sc:.035,rot:[0.6,0,0]} },
        ammo:999, reserve:0, nextFire:0, reloadEnd:0, shots:0, lastShot:0,
      };
      sfx.ultReady();
      break;
    // ---- 新技能 ----
    case 'flash':
      throwProj(ent, 'flash', opts.alt?8:26, opts.alt?2:3); sfx.ability(); break;
    case 'firewall':
      fireWall(ent); break;
    case 'phoenixRunItBack':
      activateReturnAnchor(ent, G.now+10);
      sfx.ultReady();
      if(ent.isPlayer) G.hooks.hudMsg?.('死亡或超时后回到起点');
      break;
    case 'paranoia':
      coneFlash(ent); break;
    case 'shadowStep':
      if(!shadowStep(ent, 9, false)){ used=false; break; }
      break;
    case 'shadowUlt':
      if(ent.isPlayer){
        // 从影而袭（原版幽影大招）：打开战术地图点击传送
        G.hooks.openSmokeMap?.(ent, key, 'tp');
        used = false;
        break;
      }
      if(!shadowStep(ent, 40, true)){ used=false; if(ent.isPlayer) sfx.deny(); break; }
      break;
    case 'recon':
      throwProj(ent, 'recon', opts.alt?9:34, opts.alt?2:2.5); sfx.ability(); break;
    case 'shock':
      throwProj(ent, 'shock', opts.alt?8:28, opts.alt?2.2:3); sfx.ability(); break;
    case 'hunterUlt':
      ent.arrowUlt = 3;
      sfx.ultReady();
      break;
    case 'sovaDrone': {
      spawnControlledScout(ent,'sova',8,7);
      sfx.reveal();
      break;
    }
    // ---- Raze ----
    case 'bignade':
      throwProj(ent, 'bignade', opts.alt?7:22, opts.alt?2.4:4); sfx.ability(); break;
    case 'razeBlastPack': {
      const planted = ent.abilityState.blastPack;
      if(planted){
        delete ent.abilityState.blastPack;
        boomAt(planted.pos, 4, 50, 15, ent, 'Blast Pack');
        const push = V3(ent.pos.x-planted.pos.x, 1.2, ent.pos.z-planted.pos.z).normalize();
        ent.vel.addScaledVector(push, 9); ent.grounded=false;
        used=false;
      } else {
        const dir = dirFromYawPitch(ent.yaw, ent.pitch);
        ent.abilityState.blastPack = { pos:eyePos(ent).clone().addScaledVector(dir,2).setY(Math.max(.1, ent.pos.y+.2)), until:G.now+5 };
        targetRing(dropPosition(ent.abilityState.blastPack.pos), 2, 500, 0xff9a3d, ent);
        const pack=ent.abilityState.blastPack;
        schedule(5, ()=>{ if(ent.abilityState.blastPack===pack){ boomAt(ent.abilityState.blastPack.pos,4,50,15,ent,'Blast Pack'); delete ent.abilityState.blastPack; } }, 'blast-pack');
      }
      break;
    }
    case 'rocketUlt':
      ent.rocketUlt = 1;
      sfx.ultReady();
      break;
    // ---- Killjoy/Cypher ----
    case 'turret': {
      const dir = dirFromYawPitch(ent.yaw, 0);
      const p = V3(ent.pos.x + dir.x*1.4, ent.pos.y, ent.pos.z + dir.z*1.4);
      if(!inAnyOpen(p.x, p.z)){ p.set(ent.pos.x, ent.pos.y, ent.pos.z); }
      spawnTurret(p, ent.yaw, ent);
      break;
    }
    case 'quake': {
      const dir = dirFromYawPitch(ent.yaw, 0);
      const p = groundAt(ent.pos.x + dir.x*7.5,ent.pos.z + dir.z*7.5,ent.pos.y+.3);
      targetRing(p, 3.2, 650, 0xffa040);
      schedule(.65, ()=>{
        const phn = G.match?.phase;
        if(phn!=='live' && phn!=='planted') return;
        explosionFX(V3(p.x,p.y+.5,p.z));
        sfx.nade(G.player ? p.distanceTo(G.player.pos) : 0);
        for(const e of G.ents){
          if(!e.alive || e.team===ent.team) continue;
          if(dist2d(e.pos, p) < 3.4 && sameFloor(e.pos,p)) applyDamage(e, 60, ent, '震荡爆破', 'b');
        }
      }, 'aftershock');
      sfx.ability();
      break;
    }
    case 'wallFlash':
      coneFlash(ent, 1.5); break;
    case 'stunWave':
      coneDaze(ent, 18, .72, 2.4);
      break;
    case 'bigStun':
      coneDaze(ent, 26, .55, 3.2);
      sfx.ultReady();
      break;
    // ---- Viper ----
    case 'toxicSmoke': {
      const deployed = ent.abilityState.toxicSmoke;
      if(!deployed?.active && ent.resources.fuel<10){used=false;break;}
      if(deployed){
        deployed.active = !deployed.active; setViperEmitter(ent,'cloud',deployed.active); used=false;
        if(deployed.active){ deployed.smoke=spawnSmoke(deployed.pos,3.8,90,0x73ee64); deployed.zone=spawnZone('toxic',deployed.pos,3.4,90,8,ent); }
        else { if(deployed.smoke) deployed.smoke.until=G.now; if(deployed.zone) deployed.zone.until=G.now; }
      } else {
        const p = opts.point || aimPoint(ent, 40);
        ent.abilityState.toxicSmoke = { pos:p, active:true, smoke:spawnSmoke(p,3.8,90,0x73ee64), zone:spawnZone('toxic',p,3.4,90,8,ent) };
        setViperEmitter(ent,'cloud',true);
      }
      break;
    }
    case 'acidPool':
      throwProj(ent, 'acid', opts.alt?7:22, opts.alt?2.2:3); sfx.ability(); break;
    case 'toxicWall': {
      const deployed = ent.abilityState.toxicWall;
      if(!deployed?.active && ent.resources.fuel<10){used=false;break;}
      if(deployed){
        deployed.active=!deployed.active; setViperEmitter(ent,'screen',deployed.active); used=false;
        if(deployed.active) deployed.smokes=deployed.points.map(p=>spawnSmoke(p,2.4,90,0x73ee64));
        else for(const smoke of deployed.smokes||[]) smoke.until=G.now;
      } else {
        const dir = dirFromYawPitch(ent.yaw, 0), points=[];
        for(let i=0;i<10;i++) points.push(groundAt(ent.pos.x+dir.x*(4+i*3),ent.pos.z+dir.z*(4+i*3),ent.pos.y+.3));
        ent.abilityState.toxicWall={ points, active:true, smokes:points.map(p=>spawnSmoke(p,2.4,90,0x73ee64)) };
        setViperEmitter(ent,'screen',true);
      }
      break;
    }
    case 'toxicDome': {
      const p = aimPoint(ent, 45);
      spawnSmoke(p, 9, 26,0x73ee64);
      spawnZone('toxic', p, 8.5, 26, 6, ent);
      sfx.ultReady();
      break;
    }
    // ---- KAY/O ----
    case 'suppressNade':
      throwProj(ent, 'suppress', opts.alt?7:22, opts.alt?2.2:3); sfx.ability(); break;
    case 'nanoSwarm':
      throwProj(ent, 'nanoproj', opts.alt?7:21, opts.alt?2.2:3); sfx.ability(); break;
    case 'fragNade':
      throwProj(ent, 'frag', opts.alt?7:24, opts.alt?2.2:3.5); sfx.ability(); break;
    case 'kayoNullCmd': {
      popSuppress(V3(ent.pos.x,ent.pos.y+1,ent.pos.z),18,4,ent);
      ent.abilityState.nullCmdUntil=G.now+12;
      ent.stimUntil=G.now+12;
      sfx.ultReady();
      break;
    }
    // ---- Reyna ----
    case 'hotHands':
      throwProj(ent, 'hot', opts.alt?7:22, opts.alt?2.2:3.5); sfx.ability(); break;
    case 'stimBeacon': {
      const dir = dirFromYawPitch(ent.yaw, 0);
      const p = V3(ent.pos.x + dir.x*1.2, ent.pos.y, ent.pos.z + dir.z*1.2);
      spawnDevice('beacon', p, ent, { until: G.now + 10, r: 5.5 });
      sfx.ability();
      break;
    }
    case 'boomBot': {
      const dir = dirFromYawPitch(ent.yaw, 0);
      G.projectiles.push({ type:'boombot', owner:ent,
        pos:V3(ent.pos.x + dir.x*.8, ent.pos.y+.32, ent.pos.z + dir.z*.8),
        vel: dir.clone().multiplyScalar(6.5), born:G.now });
      sfx.ability();
      break;
    }
    case 'alarmBot': {
      const p = aimPoint(ent, 8);
      spawnDevice('alarm', p, ent, { until: G.now + 90, r: 3.6 });
      sfx.ability();
      break;
    }
    case 'lockdown': {
      const p = V3(ent.pos.x, ent.pos.y, ent.pos.z);
      spawnDevice('lockdown', p, ent, { until: G.now + 24, armAt: G.now + 8, r: 26 });
      if(ent.isPlayer) G.hooks.hudMsg?.('全域封锁启动：8 秒后大范围禁锢');
      sfx.beamCharge(G.player ? p.distanceTo(G.player.pos) : 0);
      break;
    }
    // ---- Cypher ----
    case 'cypherTrapwire': {
      const p=aimPoint(ent,9); spawnTrap(p,ent.yaw,ent); sfx.ability(); break;
    }
    case 'cypherCage': {
      const cage=ent.abilityState.cypherCage;
      if(cage){ spawnSmoke(cage.pos,3.4,7); delete ent.abilityState.cypherCage; used=false; }
      else { const p=aimPoint(ent,20); ent.abilityState.cypherCage={pos:p}; targetRing(p,1,500,ent.team==='ally'?0x39d0c9:0xff4655,ent); }
      break;
    }
    case 'cypherSpycam': {
      const p=aimPoint(ent,16); const unit={type:'controlledScout',scoutType:'camera',owner:ent,team:ent.team,pos:V3(p.x,p.y+1.8,p.z),vel:V3(),born:G.now,until:G.now+12,nextPing:G.now+.5};
      G.projectiles.push(unit); if(ent.isPlayer)beginControl(G,ent,unit,unit.until); break;
    }
    case 'cypherNeuralTheft': {
      if(!canNeuralTheft(ent,G.corpses,G.now)){used=false;sfx.deny();break;}
      for(const e of G.ents) if(e.alive&&e.team!==ent.team) e.revealedUntil=Math.max(e.revealedUntil||0,G.now+2);
      schedule(2,()=>{for(const e of G.ents) if(e.alive&&e.team!==ent.team) e.revealedUntil=Math.max(e.revealedUntil||0,G.now+2);},'neural-theft');
      sfx.reveal(); break;
    }
    // ---- Reyna ----
    case 'reynaLeer': {
      const p=aimPoint(ent,20); flashFX(V3(p.x,p.y+1.8,p.z));
      const eye=registerUtility(G.utilities,{type:'leer',team:ent.team,ownerId:ent.id,hp:100,pos:V3(p.x,p.y+1.8,p.z),until:G.now+2,radius:18});
      for(const e of G.ents){if(!e.alive||e.team===ent.team||dist2d(e.pos,p)>18||losBlocked(eyePos(e),eye.pos))continue;e.flashUntil=Math.max(e.flashUntil||0,G.now+2);}
      break;
    }
    case 'reynaDevour':
      if(!consumeReynaSoul(ent,'devour',G.now)){used=false;sfx.deny();break;}
      ent.healQueue=Math.max(ent.healQueue||0,100); ent.armor=Math.min(50,(ent.armor||0)+25); sfx.heal(); break;
    case 'reynaDismiss':
      if(!consumeReynaSoul(ent,'dismiss',G.now)){used=false;sfx.deny();break;}
      ent.resistUntil=G.now+2; sfx.dash(); break;
    case 'reynaEmpress':
      ent.empressUntil=G.now+30; ent.stimUntil=G.now+30; sfx.ultReady(); break;
    // ---- Skye ----
    case 'skyeRegrowth':
      if(!applySkyeRegrowth(ent,G.ents.filter(e=>e.alive && e.pos.distanceTo(ent.pos)<=16 && !losBlocked(eyePos(ent),eyePos(e))),1.5)){used=false;sfx.deny();break;} sfx.heal(); break;
    case 'skyeTrailblazer': spawnControlledScout(ent,'trailblazer',6,8); sfx.ability(); break;
    case 'skyeGuidingLight': throwProj(ent,'flash',opts.alt?8:24,opts.alt?2:3); sfx.ability(); break;
    case 'skyeSeekers': {
      const foes=G.ents.filter(e=>e.alive&&e.team!==ent.team).sort((a,b)=>dist2d(a.pos,ent.pos)-dist2d(b.pos,ent.pos)).slice(0,3);
      if(!foes.length){used=false;break;} for(const foe of foes) schedule(2,()=>{if(foe.alive){foe.revealedUntil=G.now+4;foe.dazeUntil=G.now+2.2;}},'skye-seeker');
      sfx.reveal(); break;
    }
    // ---- Neon ----
    case 'neonFastLane': {
      const dir=dirFromYawPitch(ent.yaw,0),side=V3(-dir.z,0,dir.x);
      for(let i=1;i<=8;i++) for(const s of [-1,1]){const p=groundAt(ent.pos.x+dir.x*i*2.5+side.x*s*2.2,ent.pos.z+dir.z*i*2.5+side.z*s*2.2,ent.pos.y+.3);spawnSmoke(p,1.15,6,0x398bff);}
      break;
    }
    case 'neonRelayBolt': throwProj(ent,'relay',opts.alt?7:24,opts.alt?2.2:3); sfx.ability(); break;
    case 'neonHighGear':
      if(ent.abilityState.neonSprinting) ent.abilityState.neonSprinting=false;
      else if(!startNeonSprint(ent)){used=false;sfx.deny();break;} used=false; sfx.dash(); break;
    case 'neonOverdrive': ent.abilityState.overdriveUntil=G.now+20; ent.resources.energy=100; sfx.ultReady(); break;
    // ---- Harbor ----
    case 'harborStormSurge': {
      const p=aimPoint(ent,24); targetRing(p,4,900,0x3fa8a0,ent); schedule(.9,()=>{spawnZone('slow',p,4,5,0,ent);for(const e of G.ents)if(e.team!==ent.team&&e.alive&&dist2d(e.pos,p)<4)e.flashUntil=G.now+2;},'storm-surge'); break;
    }
    case 'harborHighTide': {
      const dir=dirFromYawPitch(ent.yaw,0); for(let i=1;i<=12;i++)spawnSmoke(groundAt(ent.pos.x+dir.x*i*2.2,ent.pos.z+dir.z*i*2.2,ent.pos.y+.3),1.6,12); break;
    }
    case 'harborCove': {
      const cove=ent.abilityState.harborCove;
      if(cove && G.now>=cove.smoke.until){used=false;break;}
      if(cove&&!cove.shielded){cove.shielded=true;cove.utility=registerUtility(G.utilities,{type:'cove-shield',team:ent.team,ownerId:ent.id,hp:500,pos:cove.pos,radius:3.8,until:G.now+12,blocksBullets:true});used=false;break;}
      if(cove){used=false;break;} const p=aimPoint(ent,30); ent.abilityState.harborCove={pos:p,smoke:spawnSmoke(p,3.8,15,0x3aeed9),shielded:false}; break;
    }
    case 'harborReckoning': coneDaze(ent,32,.65,3); for(const e of G.ents)if(e.team!==ent.team&&e.alive&&dist2d(e.pos,ent.pos)<32)e.flashUntil=G.now+2; break;
    // ---- Fade ----
    case 'fadeProwler': spawnControlledScout(ent,'prowler',6,8); sfx.reveal(); break;
    case 'fadeSeize': {
      const p=aimPoint(ent,22); targetRing(p,4.5,700,0x6a5acd,ent); schedule(.7,()=>{for(const e of G.ents)if(e.team!==ent.team&&e.alive&&dist2d(e.pos,p)<4.5){e.slowUntil=G.now+5;e.abilityState.tether={pos:p,until:G.now+5};e.hp=Math.min(e.hp,75);}},'fade-seize');break;
    }
    case 'fadeHaunt': {
      const p=aimPoint(ent,30); revealArea(p,16,4,ent.team); for(const e of G.ents)if(e.team!==ent.team&&e.alive&&dist2d(e.pos,p)<16)e.abilityState.terrorTrailUntil=G.now+6;break;
    }
    case 'fadeNightfall': coneDaze(ent,30,.45,4); for(const e of G.ents)if(e.team!==ent.team&&e.alive&&dist2d(e.pos,ent.pos)<30){e.revealedUntil=G.now+4;e.hp=Math.min(e.hp,75);} break;
    // ---- Deadlock ----
    case 'deadlockGravNet': throwProj(ent,'gravnet',opts.alt?7:21,opts.alt?2.2:3); sfx.ability(); break;
    case 'deadlockSensor': {const p=aimPoint(ent,10);spawnDevice('alarm',p,ent,{until:G.now+90,r:5});break;}
    case 'deadlockBarrier': {const dir=dirFromYawPitch(ent.yaw,0);const p=groundAt(ent.pos.x+dir.x*4,ent.pos.z+dir.z*4,ent.pos.y+.3);spawnWall(p,ent.yaw,30);break;}
    case 'deadlockAnnihilation': {
      const look=dirFromYawPitch(ent.yaw,0);const target=G.ents.filter(e=>e.alive&&e.team!==ent.team&&dist2d(e.pos,ent.pos)<24).sort((a,b)=>dist2d(a.pos,ent.pos)-dist2d(b.pos,ent.pos))[0];
      if(!target){used=false;break;} target.abilityState.cocoon={owner:ent,until:G.now+7};target.slowUntil=G.now+7;target.suppressedUntil=G.now+7;
      schedule(7,()=>{if(target.alive&&target.abilityState.cocoon)applyDamage(target,999,ent,'Annihilation','b');},'annihilation');break;
    }
    // ---- Chamber ----
    case 'chamberTrademark': {const p=aimPoint(ent,10);spawnDevice('alarm',p,ent,{until:G.now+90,r:4});break;}
    case 'chamberHeadhunter': {
      ent.weapons.hunter ||= {id:'headhunter',def:{name:'Headhunter',cat:'pistol',mag:8,res:0,fi:.25,rl:0,alt:false,pellets:1,dmg:{0:{h:159,b:55,l:46}},spread:{base:.25,mv:.8,bloom:1.2},recoil:{perShot:12,cap:100,wander:1.5,decay:32},ads:{fov:45,spread:.3,mv:.6,recoil:.7},vm:{x:.18,y:-.14,z:-.33,sc:.042,rot:[0,0,.05]}},ammo:Math.max(1,slot.n),reserve:0,nextFire:0,reloadEnd:0,shots:0,lastShot:0};
      ent.weapons.hunter.ammo=slot.n;
      ent.slot='hunter'; ent.scopeToggle=false;
      if(ent.isPlayer) G.hooks.rebuildViewModel?.();
      break;
    }
    case 'chamberRendezvous':
      if(ent.abilityState.rendezvous?.active){if(!useRendezvous(ent,G.now)){used=false;break;}used=false;sfx.teleport(0);}else{const p=aimPoint(ent,8);placeRendezvous(ent,p);targetRing(p,1,600,0xd8b45a,ent);}break;
    case 'chamberTourDeForce': {
      const w={id:'tourdeforce',def:{name:'Tour De Force',cat:'sniper',mag:5,res:0,fi:.9,rl:0,alt:false,pellets:1,dmg:{0:{h:255,b:150,l:120}},spread:{base:.15,mv:2.5,bloom:2},recoil:{perShot:40,cap:220,wander:3,decay:20},ads:{fov:18,spread:.05,mv:.4,recoil:.5,scope:true},vm:{x:.18,y:-.14,z:-.49,sc:.06,rot:[0,0,.02]}},ammo:5,reserve:0,nextFire:0,reloadEnd:0,shots:0,lastShot:0};
      if(ent.weapons.tour?.ammo>0) used=false;
      else ent.weapons.tour=w;
      ent.slot='tour'; ent.scopeToggle=false;
      if(ent.isPlayer) G.hooks.rebuildViewModel?.();
      sfx.ultReady();break;
    }
    // ---- Astra ----
    case 'astraGravity': case 'astraNova': case 'astraNebula': {
      let star=ent.resources.placedStars.find(s=>s.active);
      if(!star) star=placeAstraStar(ent,aimPoint(ent,45));
      if(!star||!consumeAstraStar(ent,star.id,def.type)){used=false;sfx.deny();break;}
      const p=dropPosition(star.pos);
      if(def.type==='astraGravity'){spawnZone('slow',p,5,4,0,ent);for(const e of G.ents)if(e.team!==ent.team&&e.alive&&dist2d(e.pos,p)<5)e.abilityState.tether={pos:p,until:G.now+4,pull:true};}
      else if(def.type==='astraNova')schedule(.8,()=>{for(const e of G.ents)if(e.team!==ent.team&&e.alive&&dist2d(e.pos,p)<5){e.dazeUntil=G.now+3;e.slowUntil=G.now+3;}},'nova-pulse');
      else spawnSmoke(p,4.5,14.25,0xa071ed);
      break;
    }
    case 'astraDivide': {const dir=dirFromYawPitch(ent.yaw,0),p=groundAt(ent.pos.x+dir.x*8,ent.pos.z+dir.z*8,ent.pos.y+.3);spawnWall(p,ent.yaw,21);sfx.ultReady();break;}
    // ---- Clove ----
    case 'clovePickMeUp':
      if(G.now>(ent.abilityState.pickMeUpUntil||0)){used=false;sfx.deny();break;}ent.hp=Math.min(100,ent.hp+50);ent.stimUntil=G.now+8;break;
    case 'cloveMeddle': throwProj(ent,'meddle',opts.alt?7:22,opts.alt?2.2:3);sfx.ability();break;
    case 'cloveRuse': {const p=aimPoint(ent,45);spawnSmoke(p,4.5,13.5,0xd78dff);break;}
    case 'cloveRevive':
      if(ent.alive || !ent.abilityState.cloveReviveUntil || !activateCloveRevive(ent,G.now)){used=false;break;}
      ent.abilityState.cloveProveUntil=G.now+12;
      reviveBody(ent);sfx.ultReady();break;
    // ---- Gekko ----
    case 'gekkoMosh': throwProj(ent,'gekkoMosh',opts.alt?7:20,opts.alt?2.2:3);sfx.ability();break;
    case 'gekkoWingman': {const unit=spawnControlledScout(ent,'wingman',7,7);unit.onFinish=()=>leaveGlobule(ent,unit,'q');break;}
    case 'gekkoDizzy': {const unit=spawnControlledScout(ent,'dizzy',5,5);unit.nextPing=G.now+.4;unit.onFinish=()=>leaveGlobule(ent,unit,'e');break;}
    case 'gekkoThrash': {const unit=spawnControlledScout(ent,'thrash',8,9);unit.onFinish=()=>leaveGlobule(ent,unit,'x');break;}
    // ---- Iso ----
    case 'isoContingency': {const dir=dirFromYawPitch(ent.yaw,0);for(let i=1;i<=7;i++)spawnSmoke(groundAt(ent.pos.x+dir.x*i*2.2,ent.pos.z+dir.z*i*2.2,ent.pos.y+.3),1.7,5);break;}
    case 'isoUndercut': {const look=dirFromYawPitch(ent.yaw,0);for(const e of G.ents){if(!e.alive||e.team===ent.team)continue;const to=V3(e.pos.x-ent.pos.x,0,e.pos.z-ent.pos.z),d=to.length();if(d<24&&look.dot(to.normalize())>.75&&!isDebuffImmune(e,G.now))e.abilityState.vulnerableUntil=G.now+5;}break;}
    case 'isoDoubleTap': ent.abilityState.doubleTapUntil=G.now+12;if(ent.isPlayer)G.hooks.hudMsg?.('击杀敌人可获得护盾');break;
    case 'isoKillContract': {const target=G.ents.filter(e=>e.alive&&e.team!==ent.team).sort((a,b)=>dist2d(a.pos,ent.pos)-dist2d(b.pos,ent.pos))[0];if(!target){used=false;break;}ent.abilityState.duel={target,until:G.now+15};target.abilityState.duel={target:ent,until:G.now+15};target.revealedUntil=G.now+15;sfx.ultReady();break;}
    // ---- Miks ----
    case 'miksPulse': {
      const p=aimPoint(ent,22);if(opts.alt){for(const e of G.ents)if(e.alive&&e.team===ent.team&&dist2d(e.pos,p)<5)e.hp=Math.min(100,e.hp+35);}else for(const e of G.ents)if(e.alive&&e.team!==ent.team&&dist2d(e.pos,p)<5&&!isDebuffImmune(e,G.now)){e.dazeUntil=G.now+3;e.slowUntil=G.now+3;}break;
    }
    case 'miksHarmonize': {const hit=traceRay(eyePos(ent),dirFromYawPitch(ent.yaw,ent.pitch),14,ent);harmonizePair(ent,hit.ent?.team===ent.team?hit.ent:ent,G.now);sfx.ability();break;}
    case 'miksWaveform': {if(ent.isPlayer){G.hooks.openSmokeMap?.(ent,key);used=false;}else{const p=aimPoint(ent,50);spawnSmoke(p,4.5,15,0x64eddd);}break;}
    case 'miksBassquake': {const look=dirFromYawPitch(ent.yaw,0);for(const e of G.ents){if(!e.alive||e.team===ent.team)continue;const to=V3(e.pos.x-ent.pos.x,0,e.pos.z-ent.pos.z),d=to.length();if(d<28&&look.dot(to.normalize())>.55&&!isDebuffImmune(e,G.now)){e.slowUntil=G.now+5;e.dazeUntil=G.now+2;e.vel.addScaledVector(to,8);}}break;}
    // ---- Tejo ----
    case 'tejoDrone': spawnControlledScout(ent,'tejo',8,7);break;
    case 'tejoDelivery': throwProj(ent,'tejoDelivery',opts.alt?7:22,opts.alt?2.2:3);sfx.ability();break;
    case 'tejoSalvo': {ent.abilityState.tejoTargets=[];const p=aimPoint(ent,55);selectTejoTarget(ent,p);selectTejoTarget(ent,groundAt(p.x+4,p.z,p.y));for(const t of ent.abilityState.tejoTargets)schedule(1.2,()=>boomAt(dropPosition(t),4,70,35,ent,'Guided Salvo'),'guided-salvo');break;}
    case 'tejoArmageddon': {const dir=dirFromYawPitch(ent.yaw,0);for(let i=1;i<=6;i++){const p=groundAt(ent.pos.x+dir.x*i*5,ent.pos.z+dir.z*i*5,ent.pos.y+.3);schedule(i*.45,()=>castOrbital(ent,p),'armageddon');}break;}
    // ---- Veto ----
    case 'vetoCrosscut':
      if(ent.abilityState.vetoAnchor){if(!returnToLightAnchor(ent,'veto',G.now)){used=false;break;}used=false;sfx.teleport(0);}else{const p=aimPoint(ent,14),old=ent.pos;ent.pos=p;placeReturnAnchor(ent,'veto',G.now+45);ent.pos=old;targetRing(p,1,600,0x55b77a,ent);}break;
    case 'vetoChokehold': throwProj(ent,'vetoTrap',opts.alt?7:20,opts.alt?2.2:3);sfx.ability();break;
    case 'vetoInterceptor': {const p=aimPoint(ent,9);registerUtility(G.utilities,{type:'interceptor',team:ent.team,ownerId:ent.id,hp:100,pos:p,radius:8,until:G.now+45,recallable:true});targetRing(p,8,800,0x55b77a,ent);break;}
    case 'vetoEvolution': ent.abilityState.evolutionUntil=G.now+15;ent.stimUntil=G.now+15;ent.healQueue=100;sfx.ultReady();break;
    // ---- Vyse ----
    case 'vyseRazorvine': throwProj(ent,'razorvine',opts.alt?7:20,opts.alt?2.2:3);sfx.ability();break;
    case 'vyseShear': {const p=aimPoint(ent,10);spawnTrap(p,ent.yaw,ent);break;}
    case 'vyseArcRose': {const p=aimPoint(ent,18);registerUtility(G.utilities,{type:'arc-rose',team:ent.team,ownerId:ent.id,hp:20,pos:V3(p.x,p.y+1.8,p.z),until:G.now+45});schedule(.5,()=>popFlash(V3(p.x,p.y+1.8,p.z),ent),'arc-rose');break;}
    case 'vyseSteelGarden': for(const e of G.ents)if(e.alive&&e.team!==ent.team&&dist2d(e.pos,ent.pos)<28&&!isDebuffImmune(e,G.now))e.abilityState.primaryDisabledUntil=G.now+8;break;
    // ---- Waylay ----
    case 'waylaySaturate': throwProj(ent,'saturate',opts.alt?7:22,opts.alt?2.2:3);sfx.ability();break;
    case 'waylayLightspeed': {const dir=dirFromYawPitch(ent.yaw,0),mv=V3(ent.vel.x,0,ent.vel.z);const dash=mv.lengthSq()>2?mv.normalize():dir;ent.vel.x=dash.x*20;ent.vel.z=dash.z*20;ent.dashUntil=G.now+.35;break;}
    case 'waylayRefract':
      if(ent.abilityState.waylayAnchor){if(!returnToLightAnchor(ent,'waylay',G.now)){used=false;break;}ent.resistUntil=G.now+.5;used=false;sfx.teleport(0);}else{placeReturnAnchor(ent,'waylay',G.now+12);if(ent.isPlayer)G.hooks.hudMsg?.('再次按 E 返回锚点');}break;
    case 'waylayConvergent': ent.stimUntil=G.now+10;coneDaze(ent,26,.6,3);break;
    // ---- Yoru ----
    case 'yoruFakeout': {const unit=spawnControlledScout(ent,'decoy',10,6);endControl(G);unit.vel=dirFromYawPitch(ent.yaw,0).multiplyScalar(6);break;}
    case 'yoruBlindside': throwProj(ent,'yoruFlash',opts.alt?7:24,opts.alt?2.2:3);sfx.ability();break;
    case 'yoruGatecrash':
      if(ent.abilityState.yoruAnchor){if(!returnToLightAnchor(ent,'yoru',G.now)){used=false;break;}used=false;sfx.teleport(0);}else{placeReturnAnchor(ent,'yoru',G.now+30);if(ent.isPlayer)G.hooks.hudMsg?.('再次按 E 传送');}break;
    case 'yoruDrift': ent.resistUntil=G.now+10;ent.abilityState.driftUntil=G.now+10;ent.speedMul=1.25;sfx.ultReady();break;
  }
  return used;
}

function castOrbital(ent, p){
  targetRing(p, 5.5, 2600);
  const pd = G.player ? p.distanceTo(G.player.pos) : 0;
  sfx.beamCharge(pd);
  schedule(2.5, ()=>{
    if(!G.match || G.match.phase==='end' || G.match.phase==='over') return;
    spawnZone('orbital', p, 5.5, 3.2, 260, ent);
    sfx.beamFire(pd);
  }, 'orbital');
}

// ============ AI 定点施放接口 ============
// AI 通过世界坐标目标点施放，不依赖视角。返回是否成功。
const BOT_AREA_JITTER = new Set(['nade','bignade','fragNade','quake','suppressNade','acidPool',
  'toxicDome','molly','shock','wallFlash','flash']);
export function botCast(bot, key, point, target){
  if(!bot.alive || bot.channel) return false;
  const ph = G.match?.phase;
  if(ph !== 'live' && ph !== 'planted') return false;
  if(G.now < (bot.suppressedUntil||0)) return false;
  const slot = bot.ab[key];
  // AI 投掷落点误差：随距离和难度扩散（玩家投不准，AI 也不该像素级精准）
  if(point && slot && BOT_AREA_JITTER.has(slot.def.type)){
    const D = G.match?.diff ?? .8;
    const err = (1.1 + dist2d(bot.pos, point)*.05) * Math.max(.3, 1.7 - D);
    point = V3(point.x + gauss()*err, point.y||0, point.z + gauss()*err);
  }
  if(!slot) return false;
  const def = slot.def;
  if(!gateAbility(bot,key))return false;

  let used = true;
  switch(def.type){
    case 'smokeSky': case 'smokeProj': {
      const p = dropPosition(point);
      targetRing(p, 4.2, 1200);
      schedule(1.1, ()=>{ const phn=G.match?.phase; if(phn==='live'||phn==='planted') spawnSmoke(p, 4.2, 16,AGENTS[bot.agent].color); }, 'bot-smoke');
      break;
    }
    case 'molly': case 'shock': {
      const p = dropPosition(point);
      targetRing(p, 3.6, 800);
      schedule(.8, ()=>{ const phn=G.match?.phase; if(phn==='live'||phn==='planted'){
        spawnZone('molly', p, def.type==='shock'?3.2:4, def.type==='shock'?4:7, def.type==='shock'?70:55, bot);
        sfx.molly(G.player? p.distanceTo(G.player.pos):0);
      } }, 'bot-damage-zone');
      break;
    }
    case 'slowProj':
      spawnZone('slow', dropPosition(point), 4.5, 6.5, 0, bot); break;
    case 'orbital':
      castOrbital(bot, dropPosition(point)); break;
    case 'wall': {
      const yaw = yawTo(bot.pos, point) + Math.PI/2;
      spawnWall(dropPosition(point), yaw - Math.PI/2, 30);
      break;
    }
    case 'flash': {
      const p = V3(point.x,point.y+1.6,point.z);
      schedule(.5, ()=>{ const phn=G.match?.phase; if(phn==='live'||phn==='planted') popFlash(p, bot); }, 'bot-flash');
      break;
    }
    case 'paranoia':
      bot.yaw = yawTo(bot.pos, point);
      coneFlash(bot); break;
    case 'recon':
      schedule(.8, ()=>{ const phn=G.match?.phase; if(phn==='live'||phn==='planted') revealArea(dropPosition(point), 14, 2.5, bot.team); }, 'bot-recon');
      schedule(2.4, ()=>{ const phn=G.match?.phase; if(phn==='live'||phn==='planted') revealArea(dropPosition(point), 14, 2.5, bot.team); }, 'bot-recon');
      break;
    case 'heal': {
      const t = target && target.team===bot.team ? target : bot;
      if(!t.alive || t.hp>=100)return false;
      t.healQueue = Math.min(t.healQueue + 60, 100 - t.hp + 5);
      sfx.heal();
      break;
    }
    case 'updraft': case 'shadowStep': case 'knifeUlt': case 'rez': case 'firewall':
    case 'bigStun': case 'stunWave': case 'turret': case 'stimBeacon': case 'boomBot': case 'lockdown':
      return useAbility(bot, key);
    case 'hotHands': {
      const p = dropPosition(point);
      const z = spawnZone('molly', p, 3.6, 8, 26, bot);
      z.healOwner = true;
      sfx.molly(G.player ? p.distanceTo(G.player.pos) : 0);
      break;
    }
    case 'nanoSwarm':
      spawnDevice('nano', dropPosition(point), bot, { until: G.now + 90, r: 3 }); break;
    case 'alarmBot':
      spawnDevice('alarm', dropPosition(point), bot, { until: G.now + 90, r: 3.6 }); break;
    case 'nade': case 'bignade': case 'fragNade': {
      const p = dropPosition(point);
      targetRing(p, 3, 700, 0xffa040, bot);
      const big = def.type==='bignade';
      schedule(.7, ()=>{ const phn=G.match?.phase; if(phn!=='live'&&phn!=='planted') return;
        if(big) clusterBoom(p, bot);
        else boomAt(p, 3.2, 50, 22, bot, def.name); }, 'bot-grenade');
      break;
    }
    case 'rocketUlt': {
      const o = eyePos(bot);
      const dir = V3(point.x - o.x, (point.y||0) + .5 - o.y, point.z - o.z).normalize();
      G.projectiles.push({ type:'rocket', owner:bot, pos:o.clone().addScaledVector(dir,.8),
        vel: dir.multiplyScalar(26), born:G.now });
      sfx.shot('ult', G.player ? o.distanceTo(G.player.pos) : 0);
      break;
    }
    case 'quake': {
      const p = dropPosition(point);
      targetRing(p, 3.2, 650, 0xffa040);
      schedule(.65, ()=>{
        const phn = G.match?.phase;
        if(phn!=='live' && phn!=='planted') return;
        explosionFX(V3(p.x,p.y+.5,p.z));
        sfx.nade(G.player ? p.distanceTo(G.player.pos) : 0);
        for(const e of G.ents){
          if(!e.alive || e.team===bot.team) continue;
          if(dist2d(e.pos, p) < 3.4 && sameFloor(e.pos,p)) applyDamage(e, 60, bot, '震荡爆破', 'b');
        }
      }, 'bot-aftershock');
      break;
    }
    case 'wallFlash':
      bot.yaw = yawTo(bot.pos, point);
      coneFlash(bot, 1.5); break;
    case 'acidPool':
      spawnZone('toxic', dropPosition(point), 3.6, 8, 12, bot);
      sfx.molly(G.player ? point.distanceTo(G.player.pos) : 0);
      break;
    case 'toxicDome': {
      const p = dropPosition(point);
      spawnSmoke(p, 9, 26,0x73ee64);
      spawnZone('toxic', p, 8.5, 26, 6, bot);
      break;
    }
    case 'suppressNade': {
      const p = V3(point.x,point.y+.8,point.z);
      targetRing(dropPosition(p), 5.5, 700, 0xb478ff, bot);
      schedule(.7, ()=>{ const phn=G.match?.phase; if(phn==='live'||phn==='planted') popSuppress(p, 5.5, 5, bot); }, 'bot-suppress');
      break;
    }
    case 'hunterUlt': {
      // 穿墙猎杀：对目标直接三段能量矢
      const t = target;
      if(!t || !t.alive){ used=false; break; }
      for(let i=0;i<3;i++){
        schedule(i*.6, ()=>{
          if(!t.alive || !bot.alive) return;
          const o = eyePos(bot);
          const dir = V3().subVectors(eyePos(t), o).normalize();
          tracer(o,eyePos(t),0x80c0ff);
          sfx.shot('ult', G.player? o.distanceTo(G.player.pos):0);
          if(Math.random() < .7) applyDamage(t, 90, bot, '猎杀之矢', 'b');
        }, 'hunter-fury');
      }
      break;
    }
    default:
      if(point && point!==bot.pos){
        bot.yaw=yawTo(bot.pos,point);
        const d=Math.max(.1,dist2d(bot.pos,point));
        bot.pitch=clamp(Math.atan2((point.y||0)+.6-(bot.pos.y+1.5),d),-.8,.5);
      }
      used=performAbility(bot,key,slot,def,{point});
  }
  return finishAbility(bot,key,slot,used);
}

export function buyAbility(ent, key){
  if(G.match?.phase!=='buy') return false;
  const slot = ent.ab[key];
  const def = slot.def;
  if(slot.n >= def.max || def.cost===0) return false;
  if(ent.money < def.cost) return false;
  ent.money -= def.cost;
  slot.n++;
  const r = G.match?.round || 0;
  if(slot.boughtRound !== r){ slot.boughtRound = r; slot.boughtN = 0; }
  slot.boughtN++;
  return true;
}

// 右键出售本回合购买的技能（复刻无畏契约）
export function sellAbility(ent, key){
  const m = G.match;
  if(!m || m.phase!=='buy') return false;
  const slot = ent.ab[key];
  const def = slot.def;
  if(slot.boughtRound !== m.round || !(slot.boughtN > 0) || slot.n <= 0 || def.cost <= 0) return false;
  slot.n--;
  slot.boughtN--;
  ent.money = Math.min(9000, ent.money + def.cost);
  return true;
}

// ---------- 投掷物弹跳物理：墙面/箱体反弹 + 落地衰减滚动，静止或超时后生效 ----------
const BOUNCY = new Set(['smoke','flash','molly','slow','shock','relay','gravnet','meddle','gekkoMosh','tejoDelivery','vetoTrap','razorvine','saturate','yoruFlash','nade','bignade','frag','acid','hot','nanoproj','clusterlet']);
function projBlocked(pos, r){
  const lists = [colQuery(pos.x-r-.5, pos.z-r-.5, pos.x+r+.5, pos.z+r+.5), G.dynColliders];
  for(const list of lists) for(const b of list){
    if(pos.x+r>b.min.x && pos.x-r<b.max.x &&
       pos.y+r>b.min.y && pos.y-r<b.max.y &&
       pos.z+r>b.min.z && pos.z-r<b.max.z) return true;
  }
  return false;
}
function stepBouncy(p, dt){
  const r = .12, damp = .45;
  // 分轴积分：碰撞轴反弹衰减，切向轴摩擦减速
  p.pos.x += p.vel.x*dt;
  if(projBlocked(p.pos, r)){ p.pos.x -= p.vel.x*dt; p.vel.x *= -damp; p.vel.z *= .88; }
  p.pos.z += p.vel.z*dt;
  if(projBlocked(p.pos, r)){ p.pos.z -= p.vel.z*dt; p.vel.z *= -damp; p.vel.x *= .88; }
  p.pos.y += p.vel.y*dt;
  if(p.pos.y <= r){
    p.pos.y = r;
    if(p.vel.y < -4.2){ p.vel.y *= -.32; p.vel.x *= .72; p.vel.z *= .72; }
    else return true;                                   // 轻触地面：落定生效
  } else if(projBlocked(p.pos, r)){
    p.pos.y -= p.vel.y*dt;
    if(p.vel.y < 0 && p.vel.y > -4.2) return true;      // 缓落箱顶：落定生效
    p.vel.y *= -.32;
  }
  // 滚动到几乎静止，或飞行超时 → 生效
  if(Math.hypot(p.vel.x, p.vel.z) < 1 && Math.abs(p.vel.y) < 1 && p.pos.y < 1.2) return true;
  return G.now - p.born > 3.2;
}

export function updateProjectiles(dt){
  runAbilityEvents(G.abilityEvents, G.now);
  tickUtilities(G.utilities, G.now);
  for(let i=G.projectiles.length-1;i>=0;i--){
    const p = G.projectiles[i];
    if(interceptProjectile(G.utilities, { ...p, team:p.owner?.team, interceptable:p.interceptable!==false })){
      if(G.controlMode?.unit===p)endControl(G);
      removeProjectileVisual(p); G.projectiles.splice(i,1); continue;
    }
    if(!p.mesh) attachProjectileVisual(p);
    if(p.type==='controlledScout'){
      if(G.now>=p.until || !p.owner.alive){
        if(G.controlMode?.unit===p) endControl(G);
        p.onFinish?.();
        removeProjectileVisual(p); G.projectiles.splice(i,1); continue;
      }
      const dir=p.vel.clone(); const step=dir.length()*dt;
      if(step>0){ dir.normalize(); const wall=rayWalls(p.pos,dir,step+.2); if(wall<=step+.1) p.vel.multiplyScalar(-.25); else p.pos.addScaledVector(dir,step); }
      if(G.now>=p.nextPing){ p.nextPing=G.now+.8; revealArea(dropPosition(p.pos),7,1.2,p.team); }
      updateProjectileVisual(p,dt);
      continue;
    } else if(p.type==='drone'){
      // 侦察机：无重力直线巡航，周期性扫描显形
      if(G.now >= p.nextPing){
        p.nextPing = G.now + .45;
        revealArea(dropPosition(p.pos), 9, 1.4, p.owner.team);
      }
      if(G.now - p.born > 3.6){ removeProjectileVisual(p); G.projectiles.splice(i,1); continue; }
    } else if(p.type==='boombot'){
      // 轰轰机器人：贴地滚进，靠近敌人自爆
      p.pos.y = dropPosition(p.pos).y+.32; p.vel.y = 0;
      let boom = G.now - p.born > 5;
      for(const e of G.ents){
        if(!e.alive || e.team===p.owner.team) continue;
        if(dist2d(e.pos, p.pos) < 2.4 && Math.abs(e.pos.y - p.pos.y) < 2){ boom = true; break; }
      }
      if(boom){
        boomAt(p.pos.clone(), 3.4, 70, 30, p.owner, '轰轰机器人');
        removeProjectileVisual(p); G.projectiles.splice(i,1); continue;
      }
    } else {
      p.vel.y -= (p.type==='rocket' ? 2.5 : 11)*dt;
    }
    let landed = false;
    if(BOUNCY.has(p.type)){
      landed = stepBouncy(p, dt);
    } else {
      const step = p.vel.length()*dt;
      const dir = p.vel.clone().normalize();
      const wallD = rayWalls(p.pos, dir, step + .2);
      if(wallD <= step + .1){
        p.pos.addScaledVector(dir, Math.max(0, wallD - .1));
        landed = true;
      } else {
        p.pos.addScaledVector(dir, step);
      }
      if(p.pos.y <= .15){ p.pos.y = .15; landed = true; }
    }
    // 闪光弹空中起爆
    if(p.type==='flash' && !landed && G.now - p.born > .55) landed = true;
    // 集束子雷：短引信起爆
    if(p.type==='clusterlet' && !landed && G.now - p.born > 1.05) landed = true;
    // 火箭弹直接命中检测
    if(p.type==='rocket' && !landed){
      for(const e of G.ents){
        if(e===p.owner || !e.alive) continue;
        if(p.pos.distanceTo(V3(e.pos.x, e.pos.y+1, e.pos.z)) < .9){ landed = true; break; }
      }
      if(G.now - p.born > 4) landed = true;
    }
    if(landed){
      switch(p.type){
        case 'smoke': spawnSmoke(dropPosition(p.pos), 3.4, 5.5); break;
        case 'molly':
          spawnZone('molly', dropPosition(p.pos), 4, 7, 55, p.owner);
          sfx.molly(G.player ? p.pos.distanceTo(G.player.pos) : 0);
          break;
        case 'slow': spawnZone('slow', dropPosition(p.pos), 4.5, 6.5, 0, p.owner); break;
        case 'flash': popFlash(p.pos.clone().setY(Math.max(1.4,p.pos.y)), p.owner); break;
        case 'shock':
          spawnZone('molly', dropPosition(p.pos), 3.2, 4, 70, p.owner);
          sfx.molly(G.player ? p.pos.distanceTo(G.player.pos) : 0);
          break;
        case 'relay':
          for(const e of G.ents) if(e.alive&&e.team!==p.owner.team&&sameFloor(e.pos,p.pos)&&dist2d(e.pos,p.pos)<4){e.dazeUntil=G.now+3;e.slowUntil=G.now+3;}
          sfx.stun(G.player?p.pos.distanceTo(G.player.pos):0);
          break;
        case 'gravnet':
          spawnZone('slow',dropPosition(p.pos),4.5,6,0,p.owner);
          for(const e of G.ents) if(e.alive&&e.team!==p.owner.team&&sameFloor(e.pos,p.pos)&&dist2d(e.pos,p.pos)<4.5)e.abilityState.gravnetUntil=G.now+6;
          break;
        case 'meddle':
          for(const e of G.ents)if(e.alive&&e.team!==p.owner.team&&sameFloor(e.pos,p.pos)&&dist2d(e.pos,p.pos)<6&&!isDebuffImmune(e,G.now)){const lost=Math.min(e.hp-1,60);e.hp-=lost;e.abilityState.decay=(e.abilityState.decay||0)+lost;e.abilityState.decayUntil=G.now+5;}
          break;
        case 'gekkoMosh': spawnZone('molly',dropPosition(p.pos),5,4,45,p.owner);break;
        case 'tejoDelivery': boomAt(p.pos.clone(),4,70,25,p.owner,'Special Delivery');break;
        case 'vetoTrap':
          registerUtility(G.utilities,{type:'chokehold',team:p.owner.team,ownerId:p.owner.id,hp:50,pos:dropPosition(p.pos),radius:4,until:G.now+30});
          spawnZone('slow',dropPosition(p.pos),4,8,0,p.owner);break;
        case 'razorvine': spawnZone('slow',dropPosition(p.pos),4.5,8,18,p.owner);break;
        case 'saturate':
          spawnZone('slow',dropPosition(p.pos),4.5,5,0,p.owner);for(const e of G.ents)if(e.alive&&e.team!==p.owner.team&&sameFloor(e.pos,p.pos)&&dist2d(e.pos,p.pos)<4.5)e.dazeUntil=G.now+2;break;
        case 'yoruFlash': popFlash(p.pos.clone().setY(Math.max(1.4,p.pos.y)),p.owner);break;
        case 'recon': {
          const pt = dropPosition(p.pos);
          revealArea(pt, 14, 2.5, p.owner.team);
          schedule(1.6, ()=>{ const phn=G.match?.phase; if(phn==='live'||phn==='planted') revealArea(pt, 14, 2.5, p.owner.team); }, 'recon');
          break;
        }
        case 'nade': boomAt(p.pos.clone(), 3.2, 50, 22, p.owner, '爆破雷'); break;
        case 'bignade': clusterBoom(p.pos, p.owner); break;
        case 'clusterlet': boomAt(p.pos.clone(), 2.8, 50, 20, p.owner, '彩弹集束雷'); break;
        case 'frag': boomAt(p.pos.clone(), 3.4, 55, 25, p.owner, '破片雷'); break;
        case 'rocket': boomAt(p.pos.clone(), 5.2, 150, 60, p.owner, '毁灭者火箭'); break;
        case 'acid':
          spawnZone('toxic', dropPosition(p.pos), 3.6, 8, 12, p.owner);
          sfx.molly(G.player ? p.pos.distanceTo(G.player.pos) : 0);
          break;
        case 'suppress': popSuppress(p.pos.clone().setY(Math.max(.8,p.pos.y)), 5.5, 5, p.owner); break;
        case 'hot': {
          const z = spawnZone('molly', dropPosition(p.pos), 3.6, 8, 26, p.owner);
          z.healOwner = true;
          sfx.molly(G.player ? p.pos.distanceTo(G.player.pos) : 0);
          break;
        }
        case 'nanoproj': {
          spawnDevice('nano', dropPosition(p.pos), p.owner, { until: G.now + 90, r: 3 });
          break;
        }
        case 'drone': break;
        case 'boombot': boomAt(p.pos.clone(), 3.4, 70, 30, p.owner, '轰轰机器人'); break;
      }
      removeProjectileVisual(p);
      G.projectiles.splice(i,1);
    } else {
      updateProjectileVisual(p, dt);
    }
  }
}

export function tickHealAndZones(dt){
  for(const e of G.ents){
    if(!e.alive || e.channel==='downed') continue;
    if(e.healQueue > 0){
      if(e.hp<100)healingFX(e);
      const amt = Math.min(e.healQueue, 15*dt);
      e.healQueue -= amt;
      e.hp = Math.min(100, e.hp + amt);
      if(e.hp >= 100) e.healQueue = 0;
    }
    let slowed = false;
    for(const z of G.zones){
      const dx = e.pos.x - z.pos.x, dz = e.pos.z - z.pos.z;
      if(G.now>=z.until || dx*dx+dz*dz>z.r*z.r || (z.type!=='orbital' && !sameFloor(e.pos,z.pos))) continue;
      if(z.type==='slow') slowed = true;
      if(z.dps > 0){
        if(z.owner && z.owner.team === e.team){
          // 火热双手：Phoenix站在自己的火圈里持续回血
          if(z.healOwner && z.owner === e && e.hp<100){healingFX(e);e.hp=Math.min(100,e.hp+13*dt);}
          continue;
        }
        e._zoneDmg = (e._zoneDmg||0) + z.dps*dt;
        if(e._zoneDmg >= 5){
          const d = Math.floor(e._zoneDmg);
          e._zoneDmg -= d;
          applyDamage(e, d, z.owner!==e?z.owner:null, z.type==='orbital'?'轨道打击':'燃烧弹', 'b');
        }
      }
    }
    if(slowed) e.slowUntil = G.now + .3;
  }
}
