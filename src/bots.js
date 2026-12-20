import {canAssist,reviveTick} from './rescue.js';
import { G } from './state.js';
import { V3, rayAABB, dist2d, yawTo, pitchTo, angDiff, clamp, rand, pick, gauss, deg, dirFromYawPitch } from './utils.js';
import { canDamage,overdriveActive,fireOverdrive,curWeapon, moveSpeed, moveEntity, fireShot, meleeAttack, eyePos, losBlocked, updateBodyPose, rayWalls } from './combat.js';
import { sameFloor, findPath, inSite, nearestWp, pathClear, snapToNav, navDistance, atNavGoal } from './map.js';
import { useAbility, botCast } from './abilities.js';
import { removeDrop } from './effects.js';
import { sfx } from './audio.js';
import { AGENTS, reloadSeconds } from './config.js';
import {
  assignTeamRole, updateContactMemory, scoreTarget, isReloadSafe,
  tradeSpacing, shouldGroupForRetake, scoreCover, reserveApproachLane,
  chooseUtilityIntent,
} from './botTactics.js';

const THINK_DT = .12;

export function initBotAI(ent, i){
  ent.ai = {
    nextThink: rand(0, THINK_DT),
    path: [], pathI: 0, goal: null,
    hold: null, holdLook: null,
    target: null, reactAt: 0, acqT: 0, lastSeenAt: -9, lastSeenPos: V3(),
    burstLeft: 0, burstPause: 0,
    strafeDir: 1, strafeT: 0,
    repathT: 0, stuckT: 0, lastPos: V3(), sideUntil: 0, sideDir: 1, backUntil: 0, detourT: 0, giveUp: 0,
    role: i, planStartAt: 0, stageAt: 0, assaultRole: null,
    flags: {}, abGate: 0,
    aimHead: false, rotated: false,
    routeSeed: i + 1, routeAttempt: 0,
    teamRole: null, lane: null, contactMemory: null, pendingContact: null,
    disengageUntil: 0, coverGoal: null, pathPending: null,
    state: 'wait',
  };
}

export function resetBotRound(ent){
  const a = ent.ai; if(!a) return;
  a.path = []; a.pathI = 0; a.goal = null; a.hold = null; a.holdLook = null;
  a.helping=null;a.helpRepath=0;
  a.target = null; a.lastSeenAt = -9; a.burstLeft = 0; a.acqT = 0;
  a.flags = {}; a.abGate = 0; a.rotated = false;
  a.stuckT = 0; a.sideUntil = 0; a.state = 'wait'; a.stageAt = 0;
  a.fellBack = false; a.fallbackUntil = 0;
  a.repositioned = false; a.introtGate = 0;
  a.lootDrop = null;
  a.lurkJoinT = 0; a.flank=false; a.orderPos=null; a.retakeStart=a.retakeHold=null; a.repathT=0;
  a.routeAttempt = 0;
  a.teamRole = assignTeamRole(a.role, sideOf(ent));
  a.lane = null; a.contactMemory = null; a.pendingContact = null;
  a.disengageUntil = 0; a.coverGoal = null;
  a.pathPending = null;
  a.assaultRole = null; a.escape = null;
  a.lastPos.copy(ent.pos); a.lastGoalDist = undefined;
  a.backUntil = a.detourT = a.recoveryAt = a.wdKick = 0;
  a.planStartAt = G.now + rand(.1, .9);
  a.anchor = ent.pos.clone();
  a.wander = null; a.wanderT = 0; a.wanderYaw = ent.yaw;
}

const sideOf = ent => ent.team === 'ally' ? G.match.allySide : (G.match.allySide==='atk'?'def':'atk');
const D = ()=> G.match.diff; // 0.55 - 1.25

function tacticalPos(raw, fallbackY=0){
  if(Array.isArray(raw)) return snapToNav(V3(raw[0], raw[2] ?? fallbackY, raw[1]));
  if(raw?.p) return snapToNav(V3(raw.p[0], raw.y ?? raw.p[2] ?? fallbackY, raw.p[1]));
  return snapToNav(V3(raw.x, raw.y ?? fallbackY, raw.z));
}
function waypointFeet(wp){ return V3(wp.x, Math.max(0,wp.y-1.1), wp.z); }
function waypointDistance(pos, wp){ return navDistance(pos, waypointFeet(wp)); }

function estimatedContact(bot, memory=bot.ai.contactMemory){
  if(!memory) return null;
  const key = (bot.id+1)*17 + (memory.sourceId ?? 3)*31 + Math.floor(memory.observedAt*4);
  const angle = (key % 360) * Math.PI/180;
  const radius = memory.uncertainty * (.25 + ((key*13)%50)/100);
  return V3(memory.pos.x+Math.cos(angle)*radius, memory.pos.y, memory.pos.z+Math.sin(angle)*radius);
}

function nearbyCoverDistance(bot){
  const feet = V3(bot.pos.x,bot.pos.y+.8,bot.pos.z);
  let best = Infinity;
  for(let i=0;i<8;i++){
    const angle = i*Math.PI/4;
    best = Math.min(best, rayWalls(feet,V3(Math.cos(angle),0,Math.sin(angle)),6));
  }
  return best;
}

function allyCovering(bot, threat=null){
  return G.ents.some(e=>e!==bot && e.alive && e.team===bot.team && e.ai &&
    navDistance(e.pos,bot.pos)<10 && (!threat || e.ai.target===threat));
}

function chooseCoverGoal(bot, threatPos){
  if(!threatPos) return null;
  let best = null, bestScore = -Infinity;
  for(const wp of G.map.wps){
    const feet = waypointFeet(wp);
    const distance = navDistance(bot.pos,feet);
    if(distance<2 || distance>12 || Math.abs(feet.y-bot.pos.y)>.8) continue;
    const protectedFromThreat = losBlocked(V3(feet.x,feet.y+1.45,feet.z),V3(threatPos.x,threatPos.y+1.45,threatPos.z));
    const crowding = G.ents.filter(e=>e!==bot && e.alive && e.team===bot.team && navDistance(e.pos,feet)<1.8).length;
    const score = scoreCover({distance,threatExposure:protectedFromThreat?0:1,teammateCrowding:crowding,
      protectsFromThreat:protectedFromThreat,heightDelta:feet.y-bot.pos.y});
    if(score>bestScore){ bestScore=score; best=feet; }
  }
  return best;
}

// ---------- 武器维护（像人一样管理弹药） ----------
function totalRangedAmmo(bot){
  let t = 0;
  for(const k of ['primary','secondary']){
    const w = bot.weapons[k];
    if(w) t += w.ammo + w.reserve;
  }
  return t;
}
function weaponUpkeep(bot){
  // 换弹完成结算（无论是否在战斗中）
  for(const k of ['primary','secondary']){
    const w = bot.weapons[k];
    if(w && w.reloadEnd && G.now >= w.reloadEnd){
      const need = w.def.mag - w.ammo, take = Math.min(need, w.reserve);
      w.ammo += take; w.reserve -= take; w.reloadEnd = 0;
    }
  }
  const a = bot.ai;
  const disabled=G.now<bot.abilityState.primaryDisabledUntil;
  if(disabled && bot.slot==='primary')bot.slot='secondary';
  if(a.target || overdriveActive(bot) || (['tour','hunter'].includes(bot.slot) && curWeapon(bot).ammo>0)) return;
  // 空闲时机装填：脱战 1.6s 且弹匣不满
  const w = curWeapon(bot);
  const memoryThreat = estimatedContact(bot);
  const reloadSafe = isReloadSafe({ammo:w.ammo,mag:w.def.mag,visibleEnemies:0,
    recentDamageAge:G.now-bot.lastDamaged,coverDistance:nearbyCoverDistance(bot),
    allyCovering:allyCovering(bot),distanceToThreat:memoryThreat?navDistance(bot.pos,memoryThreat):Infinity});
  if(w.def.cat!=='melee' && !w.reloadEnd && w.reserve>0 && w.ammo < w.def.mag*.55 &&
     G.now - bot.lastShotAt > 1.6 && reloadSafe){
    w.reloadEnd = G.now + reloadSeconds(w);
  }
  // 有弹药的更强武器优先：切回主武器 / 副武器
  const pri = bot.weapons.primary, sec = bot.weapons.secondary;
  if(!disabled && bot.slot!=='primary' && pri && (pri.ammo>0 || pri.reserve>0)) bot.slot = 'primary';
  else if(bot.slot==='knife' && sec && (sec.ammo>0 || sec.reserve>0)) bot.slot = 'secondary';
}

// ---------- 感知 ----------
export function findTarget(bot){
  if(G.now < (bot.flashUntil||0) || G.now < bot.ai.disengageUntil) return null;
  const duel=bot.abilityState.duel;
  if(duel?.until>G.now && duel.target.alive){
    return canDamage(duel.target,bot) && !losBlocked(eyePos(bot),eyePos(duel.target))?duel.target:null;
  }
  const eye = eyePos(bot);
  let best = null, bestScore = -Infinity;
  for(const e of G.ents){
    if(e.team===bot.team || !canDamage(e,bot))continue;
    const d = dist2d(bot.pos, e.pos);
    if(d > 55) continue;
    const ty = yawTo(bot.pos, e.pos);
    const fov = d < 4 ? Math.PI : deg(60 + 60*D());
    if(Math.abs(angDiff(bot.yaw, ty)) > fov/1.4) continue;
    const te = eyePos(e);
    if(losBlocked(eye, te)) continue;
    const hspd = Math.hypot(e.vel.x, e.vel.z);
    if(hspd < 2.5 && d > 28 + 12*D() && Math.random() < .5 - .2*D()) continue;
    const coverage = G.ents.filter(m=>m!==bot && m.alive && m.team===bot.team && m.ai?.target===e).length;
    const score = scoreTarget({visible:true,distance:d,health:e.hp,vertical:e.pos.y-bot.pos.y,
      angularExposure:1-Math.min(1,Math.abs(angDiff(bot.yaw,ty))/fov),spikeAction:e.channel,
      recentlyDamagedBot:bot.lastDamaged>G.now-2 && e.lastShotAt>G.now-1.5,teammateCoverage:coverage});
    if(score > bestScore){ bestScore = score; best = e; }
  }
  return best;
}

let pathBudget = 2;
function setPath(bot, dest, alternate=false){
  const a = bot.ai;
  // 每帧寻路预算：防止多个 AI 同帧 A* 造成突发卡顿（下一帧自动重试）
  if(pathBudget <= 0){
    a.pathPending = dest.clone ? dest.clone() : V3(dest.x,dest.y||0,dest.z);
    a.repathT = G.now + .05;
    return false;
  }
  pathBudget--;
  a.pathPending = null;
  if(alternate) a.routeAttempt = (a.routeAttempt + 1) % 7;
  const routeSeed = a.routeSeed + a.routeAttempt * 31;
  const raw = findPath(bot.pos,dest,routeSeed,bot.team);
  a.path = raw.length ? raw : [];
  if(raw.length){
    const dc = dest.clone ? dest.clone() : V3(dest.x,0,dest.z);
    dc.y = raw[raw.length-1].y;   // 终点与路径末端同层（路点 y 语义），保证 lookahead/推进判定正确
    a.path.push(dc);
  }
  a.pathI = 0;
  a.repathT = G.now + 3.5;
  a.wdBest = Infinity;
  // 进度看门狗：最近的最好目标距离
  a.wdAt = G.now;
  return true;
}

function lookaheadTarget(bot, path, pathI){
  const maxSteps = 8, maxD = 7;
  const from = V3(bot.pos.x, bot.pos.y + 1.1, bot.pos.z);  // 转为路点 y 语义
  let best = pathI;
  for(let i = pathI + 1; i < path.length && i <= pathI + maxSteps; i++){
    const wp = path[i];
    if(waypointDistance(bot.pos, wp) > maxD) break;
    if(i>=2 && wp.y>from.y+.35){
      const prev=path[i-1], before=path[i-2];
      if((wp.x-prev.x)*(prev.x-before.x)+(wp.z-prev.z)*(prev.z-before.z)<=0)break;
    }
    if(G.zones.some(z=>z.dps>0&&z.owner?.team!==bot.team&&G.now<z.until &&
        sameFloor(bot.pos,z.pos) && dist2d(wp,z.pos)<z.r+1.2))break;
    if(pathClear(from,wp,.45))best=i;
  }
  return path[best];
}

function followPath(bot, dt, sprint=true){
  const a = bot.ai;
  if(a.pathI >= a.path.length){ bot.vel.x *= .8; bot.vel.z *= .8; return true; }
  // 如果紧贴第一个路径点则直接推进
  if(a.pathI===0 && a.path.length>0 && waypointDistance(bot.pos, a.path[0]) < .55) a.pathI++;
  // 到达最终节点附近：减速并标记到达
  if(a.pathI >= a.path.length - 1 && a.goal && atNavGoal(bot.pos, a.goal, 1.1)){
    bot.vel.x *= .35; bot.vel.z *= .35; return true;
  }
  // 推进已越过的中间节点
  const fromWp = V3(bot.pos.x, bot.pos.y + 1.1, bot.pos.z);
  while(a.pathI < a.path.length - 1){
    const cur = a.path[a.pathI], nxt = a.path[a.pathI+1];
    const dx = nxt.x - cur.x, dz = nxt.z - cur.z;
    const len2 = dx*dx + dz*dz;
    if(len2 < 1e-4){ a.pathI++; continue; }
    const t = ((bot.pos.x - cur.x)*dx + (bot.pos.z - cur.z)*dz) / len2;
    // 贴墙转弯时探测半径可能擦到台阶。到达节点就沿相邻边走，避免原地反复瞄准脚下。
    if(waypointDistance(bot.pos,cur)<.29 || t>.65 && pathClear(fromWp,nxt,.45)){ a.pathI++; }
    else break;
  }
  if(a.pathI >= a.path.length){ bot.vel.x *= .8; bot.vel.z *= .8; return true; }

  const wp = lookaheadTarget(bot, a.path, a.pathI);
  const ty = yawTo(bot.pos, wp);
  if(!a.target){
    // 进点预瞄：执行进攻接近包点时，枪口预先对准架点视线方向（像人一样预瞄角落）
    let aimY;
    if(a.state==='execute' && a.holdLook && a.goal && dist2d(bot.pos, a.goal) < 13){
      aimY = yawTo(bot.pos, a.holdLook);
    } else {
      aimY = ty;
    }
    bot.yaw += angDiff(bot.yaw, aimY) * Math.min(1, dt*8);
    bot.pitch *= (1 - dt*4);
  }
  const pace=sideOf(bot)==='atk'?G.match.strategy?.pace:bot.team==='ally'&&G.match.directive?.key===8?'slow':'default';
  if(a.state!=='rally')bot.walking=G.match.phase==='live' && (pace==='slow' && ['advance','execute','post'].includes(a.state) ||
    pace==='default' && a.state==='execute' && a.goal && dist2d(bot.pos,a.goal)<15);
  let spd = moveSpeed(bot) * (sprint?1:.55);
  // 离最终目标很近时减速
  if(a.pathI >= a.path.length-1 && a.goal){
    spd *= Math.min(1, dist2d(bot.pos, a.goal)*.35);
  }
  const dx = wp.x - bot.pos.x, dz = wp.z - bot.pos.z;
  const l = Math.hypot(dx,dz)||1;
  let mx = dx/l, mz = dz/l;

  // 后撤脱困：先反向移动一小段再侧移
  if(a.backUntil && G.now < a.backUntil){
    bot.vel.x = -mx * spd*.7; bot.vel.z = -mz * spd*.7; return false;
  }
  // 侧向脱困
  if(a.sideUntil && G.now < a.sideUntil){
    const rightX = Math.cos(bot.yaw), rightZ = -Math.sin(bot.yaw);
    const sideX = rightX * a.sideDir, sideZ = rightZ * a.sideDir;
    const sideD = rayWalls(V3(bot.pos.x, bot.pos.y+.7, bot.pos.z), V3(sideX,0,sideZ), 1.0);
    if(sideD < .6){ a.sideDir *= -1; }
    bot.vel.x = rightX * a.sideDir * spd;
    bot.vel.z = rightZ * a.sideDir * spd;
    return false;
  }

  // 前方障碍探测与绕障 / 跳跃
  const feet = V3(bot.pos.x, bot.pos.y+.7, bot.pos.z);
  const fwd = V3(mx,0,mz);
  const aheadD = rayWalls(feet, fwd, 1.5);
  if(aheadD < 1.2 && (!G.map.data?.levels || l>1.3)){
    const high = rayWalls(V3(bot.pos.x, bot.pos.y+1.35, bot.pos.z), fwd, 1.7);
    if(high > 1.5 && bot.grounded && aheadD < 1.0){
      bot.vel.y = 5.6; bot.grounded = false;
    } else if(high <= 1.5){
      const leftX = -mz, leftZ = mx;
      const rightX = mz, rightZ = -mx;
      const ld = rayWalls(feet, V3(leftX,0,leftZ), 1.4);
      const rd = rayWalls(feet, V3(rightX,0,rightZ), 1.4);
      if(ld > .8 || rd > .8){
        const sx = ld > rd ? leftX : rightX;
        const sz = ld > rd ? leftZ : rightZ;
        mx = mx*.35 + sx*.85; mz = mz*.35 + sz*.85;
        const n = Math.hypot(mx,mz); mx/=n; mz/=n;
      } else {
        mx *= .15; mz *= .15;  // 两侧全堵：极慢爬行，等待卡死检测接管
      }
    }
  }

  // 减速到目标周围时进一步减速（防止在 hold 位抖动）
  if(a.pathI >= a.path.length-1 && a.goal && dist2d(bot.pos, a.goal) < 1.8){
    spd *= Math.min(1, dist2d(bot.pos, a.goal)*.5);
  }

  bot.vel.x = mx * spd;
  bot.vel.z = mz * spd;
  bot.stepAcc += spd*dt;
  if(bot.stepAcc > 2.8 && !bot.walking && !bot.crouch){
    bot.stepAcc = 0;
    sfx.step(0,false,bot.pos);
    G.hooks.noise?.(bot.pos, bot);
  }
  return false;
}

function stuckCheck(bot, dt){
  const a = bot.ai;
  const speed = Math.hypot(bot.vel.x, bot.vel.z);
  const intent = speed > 1;
  const moved = navDistance(bot.pos, a.lastPos, 1);
  a.lastPos.copy(bot.pos);

  let progress = 0;
  if(a.goal){
    const gd = navDistance(bot.pos, a.goal);
    progress = (a.lastGoalDist||gd) - gd;
    a.lastGoalDist = gd;
  }

  if(intent && moved < speed*dt*.24 && progress < .6*dt){
    a.stuckT += dt;
    // 分级脱困
    if(a.stuckT > .4 && (!a.sideUntil || G.now > a.sideUntil + .4)){
      const rightX = Math.cos(bot.yaw), rightZ = -Math.sin(bot.yaw);
      const leftD = rayWalls(V3(bot.pos.x, bot.pos.y+.7, bot.pos.z), V3(-rightX,0,-rightZ), 1.2);
      const rightD = rayWalls(V3(bot.pos.x, bot.pos.y+.7, bot.pos.z), V3(rightX,0,rightZ), 1.2);
      a.sideDir = leftD > rightD ? -1 : 1;
      a.sideUntil = G.now + .6;
    }
    if(a.stuckT > 1.0 && G.now>a.backUntil+.5 && G.now>a.sideUntil){
      a.backUntil = G.now + .45; // 先反向退
    }
    if(a.stuckT > 1.8 && a.goal && G.now-a.detourT>1){
      a.detourT = G.now;
      setPath(bot, a.goal, true);

    }
    if(a.stuckT > 3.5 && !a.target && G.now-(a.recoveryAt||0)>2){
      a.recoveryAt=G.now;
      const w = G.map.wps[nearestWp(bot.pos)];
      const offGraph = waypointDistance(bot.pos, w) > 2.5;
      if(offGraph){
        bot.pos.x = w.x; bot.pos.z = w.z; bot.pos.y = Math.max(0, w.y - 1.1); bot.vel.set(0,0,0);
      }
      if(offGraph)a.stuckT=0;
      a.sideUntil = 0; a.backUntil = 0; a.lastGoalDist = undefined;
      if(a.goal) setPath(bot, a.goal, true);
    }
    // 放弃无望目标
    if(a.stuckT > 6.5 && !a.target){
      a.giveUp = (a.giveUp||0) + 1;
      if(a.giveUp > 2){ a.goal = null; a.state = 'wait'; a.giveUp = 0; }
      a.stuckT = 0;
    }
  } else if(progress > .04 || (!a.goal && moved > .05)){
    a.stuckT = Math.max(0, a.stuckT - dt*2.8);
    if(a.stuckT <= 0){ a.stuckT = 0; a.sideUntil = 0; a.backUntil = 0; a.giveUp = 0; }
  }
}

// ---------- 交火 ----------
function blindMove(bot,dt){
    const a=bot.ai,w=curWeapon(bot);
    a.strafeT -= dt;
    if(a.strafeT<=0){ a.strafeT=rand(.3,.6); a.strafeDir = Math.random()<.5?-1:1; }
    const px = Math.cos(bot.yaw), pz = -Math.sin(bot.yaw);
    const spd = moveSpeed(bot)*.8;
    bot.vel.x = px*a.strafeDir*spd; bot.vel.z = pz*a.strafeDir*spd;
    if(G.now<bot.abilityState.dismissUntil || overdriveActive(bot))return;
    if(G.now>=w.nextFire && !w.reloadEnd && Math.random()<dt && w.ammo>0 && w.def.cat!=='melee'){
      w.nextFire=G.now+w.def.fi;w.ammo--;fireShot(bot, dirFromYawPitch(bot.yaw+gauss()*.5, gauss()*.2), w.def, deg(6));
    }
    return;
  }

function combatUpdate(bot, dt){
  const a = bot.ai;
  a.wdAt = G.now;              // 战斗不算卡死
  bot.walking = false;
  const t = a.target;
  const w = curWeapon(bot);
  const d = dist2d(bot.pos, t.pos);

  const beam=overdriveActive(bot);
  // 拼刀：没有任何子弹时持刀直冲目标
  if(!beam && w.def.cat==='melee' && bot.knifeUlt<=0){
    const ty0 = yawTo(bot.pos, t.pos);
    bot.yaw += angDiff(bot.yaw, ty0) * Math.min(1, dt*10);
    bot.pitch += (pitchTo(eyePos(bot), eyePos(t)) - bot.pitch) * Math.min(1, dt*10);
    const spd = moveSpeed(bot);
    const dx0 = t.pos.x - bot.pos.x, dz0 = t.pos.z - bot.pos.z, l0 = Math.hypot(dx0,dz0)||1;
    // 蛇皮走位逼近
    a.strafeT -= dt;
    if(a.strafeT<=0){ a.strafeT = rand(.25,.5); a.strafeDir = Math.random()<.5?-1:1; }
    const px0 = Math.cos(bot.yaw), pz0 = -Math.sin(bot.yaw);
    bot.vel.x = (dx0/l0 + px0*a.strafeDir*.4)*spd;
    bot.vel.z = (dz0/l0 + pz0*a.strafeDir*.4)*spd;
    if(d < 2.1 && G.now >= w.nextFire){
      w.nextFire = G.now + .75;
      meleeAttack(bot, Math.random()<.3);
    }
    return;
  }

  // 目标习得：持续可见时间越长瞄得越准
  a.acqT += dt;
  const acqNorm = clamp(a.acqT / (1.0 - .45*D()), 0, 1);
  const dazed = G.now < (bot.dazeUntil||0);
  const errMul = (2.3 - 1.3*acqNorm) * (dazed ? 2.3 : 1);

  // 瞄准点 + 移动预判
  const aimP = eyePos(t);
  if(!a.aimHead) aimP.y -= t.crouch ? .35 : .48;
  // 即时命中只需补偿转向延迟，避免远距离瞄到目标身前。
  const leadK = .055 * D();
  aimP.x += clamp(t.vel.x * leadK, -1.4, 1.4);
  aimP.z += clamp(t.vel.z * leadK, -1.4, 1.4);

  const ty = yawTo(bot.pos, aimP);
  const eye = eyePos(bot);
  const tp = pitchTo(eye, aimP);
  const aimSpd = (7 + D()*8) * (dazed ? .45 : 1);
  bot.yaw += angDiff(bot.yaw, ty) * Math.min(1, dt*aimSpd);
  bot.pitch += (tp - bot.pitch) * Math.min(1, dt*aimSpd);

  // 换弹时后撤拉开
  if(!beam && w.reloadEnd){
    if(G.now >= w.reloadEnd){
      const need = w.def.mag - w.ammo, take = Math.min(need, w.reserve);
      w.ammo += take; w.reserve -= take; w.reloadEnd = 0;
    } else {
      const dx = bot.pos.x - t.pos.x, dz = bot.pos.z - t.pos.z;
      const l = Math.hypot(dx,dz)||1;
      const px = Math.cos(bot.yaw), pz = -Math.sin(bot.yaw);
      const spd = moveSpeed(bot)*.85;
      bot.vel.x = (dx/l*.8 + px*a.strafeDir*.5)*spd;
      bot.vel.z = (dz/l*.8 + pz*a.strafeDir*.5)*spd;
      return;
    }
  }

  // 移动：Valorant 风格“停住再打” + 安全横移
  const firing = a.burstLeft > 0 && G.now >= a.reactAt;
  bot.crouch = firing && d > 22 && D() > .75;
  a.strafeT -= dt;
  if(a.strafeT <= 0){
    a.strafeT = rand(.35, .7);
    const px = Math.cos(bot.yaw), pz = -Math.sin(bot.yaw);
    const feetCheck = V3(bot.pos.x, bot.pos.y+.6, bot.pos.z);
    const leftD = rayWalls(feetCheck, V3(-px,0,-pz), 1.2);
    const rightD = rayWalls(feetCheck, V3(px,0,pz), 1.2);
    const order = Math.random() < .5 ? [-1, 1, 0] : [1, -1, 0];
    a.strafeDir = 0;
    for(const dir of order){
      if(dir === 0){ a.strafeDir = 0; break; }
      const sd = dir < 0 ? leftD : rightD;
      if(sd > .75){ a.strafeDir = dir; break; }
    }
  }
  const wantStand = w.def.cat==='sniper' || d > 35 || (firing && d > 8) || (firing && D() > .55);
  if(!wantStand && !bot.channel){
    const px = Math.cos(bot.yaw), pz = -Math.sin(bot.yaw);
    const spd = moveSpeed(bot)*.7;
    bot.vel.x = px*a.strafeDir*spd;
    bot.vel.z = pz*a.strafeDir*spd;
  } else { bot.vel.x *= .25; bot.vel.z *= .25; }   // 急停开枪（配合首发精准更狠）

  if(!beam && w.def.cat!=='melee' && w.ammo<=0 && !w.reloadEnd){
    if(['hunter','tour'].includes(bot.slot) && bot.weapons.primary?.ammo && !(G.now<bot.abilityState.primaryDisabledUntil)){
      bot.slot='primary';
      return;
    }
    const sec = bot.weapons.secondary;
    const reloadSafe = isReloadSafe({ammo:1,mag:w.def.mag,visibleEnemies:1,
      recentDamageAge:G.now-bot.lastDamaged,coverDistance:nearbyCoverDistance(bot),
      allyCovering:allyCovering(bot,t),distanceToThreat:d});
    // 敌人近：快速切副武器保命，而不是站着换弹
    if(d < 22 && bot.slot==='primary' && sec && sec.ammo>0){ bot.slot='secondary'; }
    else if(w.reserve>0 && reloadSafe){ w.reloadEnd = G.now + reloadSeconds(w); }
    else if(w.reserve>0){
      const cover = chooseCoverGoal(bot,t.pos);
      if(cover){
        a.coverGoal=cover; a.goal=cover; a.state='fallback';
        a.disengageUntil=G.now+1.4; a.fallbackUntil=G.now+2.4;
        a.target=null; setPath(bot,cover,true); return;
      }
    }
    else if(bot.slot!=='secondary' && sec && (sec.ammo>0 || sec.reserve>0)){ bot.slot='secondary'; }
    else { bot.slot='knife'; }   // 全空：拔刀拼命
  }

  if(G.now < a.reactAt || (!beam && w.reloadEnd) || G.now<bot.abilityState.dismissUntil) return;
  if(beam || (G.now >= w.nextFire && w.ammo > 0)){
    if(Math.abs(angDiff(bot.yaw,ty))>Math.atan2(.6,d)+.04 || Math.abs(tp-bot.pitch)>.14)return;
    // 队友穿过枪线时停火，侧移寻找射击角度。
    const dx=aimP.x-eye.x,dz=aimP.z-eye.z;
    for(const mate of G.ents){
      if(mate===bot||!mate.alive||mate.team!==bot.team)continue;
      const u=((mate.pos.x-eye.x)*dx+(mate.pos.z-eye.z)*dz)/(dx*dx+dz*dz||1);
      if(u<=0||u>=1)continue;
      const y=eye.y+(aimP.y-eye.y)*u-mate.pos.y;
      if(y<0 || y>(mate.crouch?1.35:1.85) || Math.hypot(eye.x+dx*u-mate.pos.x,eye.z+dz*u-mate.pos.z)>.36)continue;
      a.burstLeft=0; a.burstPause=G.now+.12;
      bot.vel.x=Math.cos(bot.yaw)*a.strafeDir*2;bot.vel.z=-Math.sin(bot.yaw)*a.strafeDir*2;
      return;
    }
    if(beam){fireOverdrive(bot,dirFromYawPitch(bot.yaw,bot.pitch));return;}
    if(a.burstLeft <= 0){
      if(G.now < a.burstPause) return;
      const closeBonus = d < 12 ? 4 : 0;
      a.burstLeft = w.def.alt ? (d>24?Math.round(rand(2,4)):Math.round(rand(3, 5 + 4*D() + closeBonus))) : 1;
      a.aimHead = Math.random() < (.1 + .3*D()) && d < 24;
    }
    a.burstLeft--;
    if(a.burstLeft<=0) a.burstPause = G.now + rand(.12, .45 - .18*D());
    w.ammo--;
    if(w.id==='headhunter')bot.ab.q.n=w.ammo;
    if(bot.knifeUlt > 0) bot.knifeUlt--;
    w.nextFire = G.now + w.def.fi * rand(1,1.12) * (G.now < bot.stimUntil ? .85 : 1);
    const meMoving = Math.hypot(bot.vel.x,bot.vel.z) > 1.5;
    const errDeg = (1.0 + d*.055) * errMul * (meMoving?1.6:1) * (bot.crouch ? .85 : 1) * (2.05 - D());
    const dir = dirFromYawPitch(bot.yaw, bot.pitch);
    fireShot(bot, dir, w.def, deg(errDeg)*.5);
  }
}

// ---------- 技能算法 ----------
export function tryBotCast(bot,key,point,target,cd=5){
  const a=bot.ai;
  if(G.now<a.abGate || bot.channel || !botCast(bot,key,point||bot.pos,target))return false;
  a.abGate=G.now+cd;
  return true;
}

const pushing = a => a.state==='advance' || a.state==='execute';
// 佯攻可用的造势技能（丢向假点入口制造动静）
const FAKE_UTIL = new Set(['flash','shock','molly','nade','bignade','fragNade','acidPool','suppressNade',
  'paranoia','quake','wallFlash','slowProj','smokeProj','smokeSky','toxicSmoke','cage']);

function genericBotAbilities(bot, context){
  const { inCombat, hurt, safeTime, executing, enemyChanneling, target, spike, tacticalIntent } = context;
  const aim=enemyChanneling?.pos || target?.pos || (spike?.state==='planted'?spike.pos:null) ||
    (G.now-bot.ai.lastSeenAt<3?bot.ai.lastSeenPos:null) || bot.ai.goal || bot.pos;
  for(const key of ['x','e','q','c']){
    const slot=bot.ab[key],ability=slot?.def;
    if(!ability || ['vyseArcRose','heal','rez','smokeSky','jettTailwind','reynaDevour','reynaDismiss','toxicSmoke','toxicWall','hotHands','cloveRevive'].includes(ability.type))continue;
    if(key==='x'&&bot.ult<AGENTS[bot.agent].ultCost)continue;
    if(key!=='x' && slot.n<=0)continue;
    let should=false;
    switch(ability.intent){
      case 'heal': should=hurt&&safeTime;break;
      case 'escape': should=tacticalIntent==='escape'&&hurt&&inCombat;break;
      case 'cover': should=tacticalIntent==='cover'||tacticalIntent==='deny';break;
      case 'info': should=tacticalIntent==='info'||(executing&&bot.ai.teamRole==='info');break;
      case 'setup': should=!inCombat&&(bot.ai.state==='hold'||bot.ai.state==='post'||executing);break;
      case 'weapon': should=inCombat&&!bot.weapons.primary;break;
      case 'ultimate': should=inCombat||executing||!!enemyChanneling;break;
      case 'control': case 'damage': case 'entry': should=inCombat||executing||!!enemyChanneling;break;
    }
    if(should && tryBotCast(bot,key,aim,target,key==='x'?10:5))return true;
  }
  return false;
}

export function botAbilities(bot){
  if(bot.channel || G.now<bot.ai.abGate || G.now<bot.flashUntil)return;
  const a = bot.ai, m = G.match, side = sideOf(bot);
  const t = a.target;
  const sp = m.spike;
  // 到达拆包范围且没有敌人时，先拆包，避免对脚下施放闪光。
  if(!t && side==='def' && sp.state==='planted' && atNavGoal(bot.pos,sp.pos,2.2))return;
  const inCombat = !!t;
  const hurt = bot.hp < 50;
  const safeTime = G.now - bot.lastDamaged > 4;
  // 公平感知：只有「看得见」或「离得近听得到」且已持续一会儿的下包/拆包才会被技能针对
  let enemyChanneling = null;
  {
    const chRaw = G.ents.find(e=>e.alive && e.team!==bot.team && e.channel);
    if(chRaw){
      const prog = chRaw.channel==='plant' ? sp.prog : sp.defProg;
      if(prog > .8){
        const seen = !losBlocked(eyePos(bot), eyePos(chRaw));
        const close = dist2d(bot.pos, chRaw.pos) < 20;
        if(seen || close) enemyChanneling = chRaw;
      }
    }
  }
  const executing = a.state==='execute';
  const tacticalIntent = chooseUtilityIntent({enemyChanneling:!!enemyChanneling,hurt,
    safeEscape:nearbyCoverDistance(bot)<3,retaking:side==='def'&&sp.state==='planted',
    contactConfidence:a.contactMemory?.confidence||0,executing,
    dangerousSightline:executing&&!!a.goal&&!pathClear(eyePos(bot),V3(a.goal.x,a.goal.y+1.4,a.goal.z),.1)});

  const cast=(key,point,target,cd)=>tryBotCast(bot,key,point,target,cd);
  const post=a.hold && atNavGoal(bot.pos,a.hold,3);
  const site=m.plan.site, plant=G.map.sites[site].plant;
  const entry=G.map.chokes?.[site] || plant;
  const choke=V3(entry[0],entry[2]||0,entry[1]);
  const assault=executing || (pushing(a)&&dist2d(bot.pos,choke)<26) || (side==='def' && sp.state==='planted');
  const point=enemyChanneling?.pos || t?.pos || (sp.state==='planted'?sp.pos:choke);
  const closeToSite=dist2d(bot.pos,choke)<30;
  const recent=G.now-a.lastSeenAt<2;
  const allies=G.ents.filter(e=>e.team===bot.team&&e.alive&&!e.channel&&e.pos.distanceTo(bot.pos)<14);
  const patient=allies.filter(e=>e.hp<76 && e.healQueue<=0 && (e===bot || !losBlocked(eyePos(bot),eyePos(e)))).sort((x,y)=>x.hp-y.hp)[0];
  if(inCombat && ['neon','chamber'].includes(bot.agent) && bot.ult>=AGENTS[bot.agent].ultCost && cast('x',point,t))return;
  if(bot.slot==='tour' && curWeapon(bot).ammo>0)return;
  switch(bot.agent){
    case 'sage':
      if(!inCombat && G.corpses.some(c=>c.ent.team===bot.team && !c.ent.alive && c.pos.distanceTo(bot.pos)<9) && cast('x'))return;
      if(patient && cast('e',patient.pos,patient))return;
      if(t && dist2d(t.pos,bot.pos)<22 && cast('q',t.pos))return;
      break;
    case 'omen': case 'brimstone': {
      const smokes=G.map.smokePoints?.[site];
      if(enemyChanneling && bot.agent==='brimstone' && (cast('x',point)||cast('q',point)))return;
      if((assault || (post&&recent)) && smokes?.length){
        const index=a.flags.smokeIndex||0;
        const raw=smokes[index%smokes.length], pos=V3(raw[0],raw[2]||0,raw[1]);
        if(!G.smokes.some(s=>sameFloor(s.ground||s.pos,pos) && dist2d(s.pos,pos)<3) && cast('e',pos,null,4)){a.flags.smokeIndex=index+1;return;}
      }
      if(bot.agent==='omen' && assault && closeToSite && cast('q',point))return;
      break;
    }
    case 'killjoy': case 'cypher': case 'deadlock': case 'veto': case 'vyse':
      // 弧光玫瑰会自行引爆，开局预放会闪到守点队员。
      if(bot.agent==='vyse' && t && sameFloor(bot.pos,t.pos) && dist2d(bot.pos,t.pos)<18 && cast('e',t.pos,t))return;
      if(post && !inCombat){
        const keys={killjoy:['e','q','c'],cypher:['c','e'],deadlock:['q','e'],veto:['e'],vyse:['q']};
        const approach=a.holdLook||point;
        const goal=bot.pos.clone().lerp(approach,Math.min(1,4/Math.max(1,bot.pos.distanceTo(approach))));
        bot.yaw=yawTo(bot.pos,approach);
        for(const key of keys[bot.agent])if(cast(key,goal,null,3))return;
      }
      break;
    case 'jett':
      if(bot.abilityState.jettDash){
        if(G.now-bot.abilityState.jettDash.primedAt>.18)cast('e',point);
        return;
      }
      if((hurt&&inCombat || executing&&closeToSite) && bot.ab.e.n>0){
        cast('e',point);
        if(bot.abilityState.jettDash)return;
      }
      break;
    case 'phoenix':
      if(hurt && !inCombat && safeTime && cast('q',bot.pos))return;
      if((assault||inCombat) && cast('e',point))return;
      break;
    case 'reyna':
      if(bot.resources.soulOrbs.some(o=>o.until>G.now) && cast(bot.hp<75?'q':'e',bot.pos))return;
      break;
    case 'viper': {
      const on=inCombat||assault||recent;
      for(const [key,type] of [['e','toxicWall'],['q','toxicSmoke']]){
        const item=bot.abilityState[type];
        if(item && item.active!==on && (!on || bot.resources.fuel>40)){useAbility(bot,key);return;}
        if(!item && on && bot.resources.fuel>30 && cast(key,point))return;
      }
      break;
    }
    case 'skye': if(!inCombat && patient && patient!==bot && cast('c',patient.pos,patient))return;break;
    case 'miks': if(patient && patient!==bot && cast('q',patient.pos,patient))return;break;
    case 'breach': case 'kayo': case 'sova': case 'fade': case 'tejo': case 'raze':
      if(enemyChanneling && cast(({sova:'q',tejo:'e',raze:'e'})[bot.agent]||'c',point))return;
      if(assault && closeToSite && cast('e',point))return;
      break;
    case 'neon': case 'harbor': case 'iso':
      if(executing && closeToSite && cast(bot.agent==='harbor'?'q':'c',point))return;
      break;
    case 'vector':
      if(t && cast('x',point))return;
      if((t || enemyChanneling) && cast('e',point))return;
      break;
    case 'chamber': if(inCombat && !bot.weapons.primary && bot.slot!=='hunter' && cast('q'))return;break;
    case 'clove': case 'astra':
      if(assault && closeToSite && cast('e',choke))return;
      break;
    case 'yoru': case 'waylay': case 'gekko':
      if(assault && closeToSite && cast(bot.agent==='yoru'?'q':'c',point))return;
      break;
  }
  genericBotAbilities(bot,{inCombat,hurt,safeTime,executing,enemyChanneling,target:t,spike:sp,tacticalIntent});
}

// 购买阶段：在天幕内自由走动/张望（漫步点先做视线检查，修复开局顶墙搓步）
function buyWander(bot, dt){
  const a = bot.ai;
  if(!a.anchor) a.anchor = bot.pos.clone();
  if(G.now > a.wanderT){
    a.wanderT = G.now + rand(1.5, 3.5);
    if(Math.random() < .35){
      a.wander = null;
      a.wanderYaw = bot.yaw + rand(-1.6, 1.6);
    } else {
      a.wander = null;
      for(let tries=0; tries<5; tries++){
        const c = V3(a.anchor.x + rand(-5,5), 0, a.anchor.z + rand(-3.5,3.5));
        const d = dist2d(bot.pos, c);
        if(d < .8) continue;
        const dir = V3((c.x-bot.pos.x)/d, 0, (c.z-bot.pos.z)/d);
        if(rayWalls(V3(bot.pos.x, bot.pos.y+.8, bot.pos.z), dir, d) >= d - .25){ a.wander = c; break; }
      }
      if(!a.wander) a.wanderYaw = bot.yaw + rand(-1.2, 1.2);
    }
  }
  if(a.wander){
    const d = dist2d(bot.pos, a.wander);
    const dirx = (a.wander.x-bot.pos.x)/(d||1), dirz = (a.wander.z-bot.pos.z)/(d||1);
    const probe = Math.min(d, 1.1);
    if(rayWalls(V3(bot.pos.x, bot.pos.y+.8, bot.pos.z), V3(dirx,0,dirz), probe+.1) < probe){
      a.wander = null;                  // 前方被挡：立刻放弃该点站住，不顶墙
      bot.vel.x *= .5; bot.vel.z *= .5;
    } else if(d < .6){
      a.wander = null;
      bot.vel.x *= .7; bot.vel.z *= .7;
    } else {
      const ty = yawTo(bot.pos, a.wander);
      bot.yaw += angDiff(bot.yaw, ty) * Math.min(1, dt*6);
      const spd = moveSpeed(bot) * .42;
      bot.vel.x = dirx*spd; bot.vel.z = dirz*spd;
    }
  } else {
    bot.vel.x *= .8; bot.vel.z *= .8;
    bot.yaw += angDiff(bot.yaw, a.wanderYaw) * Math.min(1, dt*3);
    bot.pitch *= (1 - dt*2);
  }
}

// ---------- bot 间分离力（防止叠在一起互堵门） ----------
function separateBots(){
  for(const e of G.ents)if(e.ai){
    e.ai.separation??=V3();
    e.ai.separation.set(0,0,0);
  }
  for(let i=0;i<G.ents.length;i++){
    const a=G.ents[i]; if(a.isPlayer || !a.alive || !a.ai) continue;
    for(let j=i+1;j<G.ents.length;j++){
      const b=G.ents[j]; if(b.isPlayer || !b.alive || !b.ai) continue;
      const dx=a.pos.x-b.pos.x, dz=a.pos.z-b.pos.z, d=Math.hypot(dx,dz)||.01;
      if(d < .85 && sameFloor(a.pos,b.pos,.8)){
        const push = (.85-d)*1.2;
        const sx=dx/d*push,sz=dz/d*push;
        a.ai.separation.x+=sx;a.ai.separation.z+=sz;
        b.ai.separation.x-=sx;b.ai.separation.z-=sz;
      }
    }
  }
}

// 直退可能撞上墙角。短时保持有空间的退路，避免每帧转回死角。
function escapeZone(bot,zone){
  const a = bot.ai;
  if(a.escape?.zone!==zone || G.now>=a.escape.until){
    const origin = bot.pos.clone();
    origin.y += .65;
    let best = -Infinity;
    const away = Math.atan2(bot.pos.z-zone.pos.z,bot.pos.x-zone.pos.x);
    for(let i=0;i<16;i++){
      const angle = away + i*Math.PI/8;
      const dir = V3(Math.cos(angle),0,Math.sin(angle));
      const clear = Math.max(0,rayWalls(origin,dir,3.5)-.55);
      const score = clear * (1 + .75*Math.cos(angle-away));
      if(score>best){
        best = score;
        a.escape = {zone,dir,until:G.now+.35};
      }
    }
  }
  bot.walking = bot.crouch = false;
  const speed = moveSpeed(bot);
  bot.vel.x = a.escape.dir.x*speed;
  bot.vel.z = a.escape.dir.z*speed;
}

export function assistBot(bot,dt){
  const a=bot.ai,sp=G.match.spike;
  const eligible=e=>e.ai && e.alive && !e.channel && !e.ai.target && G.now>=e.flashUntil &&
    G.now-e.lastDamaged>1 && !(e===sp.carrier && inSite(e.pos)) && !e.abilityState.duel && G.now>= (e.abilityState.dismissUntil||0);
  const stop=()=>{
    if(bot.channel==='revive')G.hooks.stopChannel?.(bot);
    if(a.helping){a.helping=null;a.path=[];a.pathPending=null;a.goal=null;a.nextThink=0;}
    return false;
  };
  if(a.target || (bot.channel && bot.channel!=='revive') || G.now-bot.lastDamaged<1 ||
    (sp.state==='planted' && sideOf(bot)==='def' && sp.explodeAt-G.now<14))return stop();
  const captive=G.ents.find(e=>e.team===bot.team && e.alive && e.abilityState.cocoon?.active);
  if(captive && eligible(bot)){
    const eye=eyePos(bot),aim=captive.abilityState.cocoon.pos;
    const w=curWeapon(bot);
    if(eye.distanceTo(aim)<25 && !losBlocked(eye,aim) && w.ammo>0 && w.def.cat!=='melee' && !findTarget(bot)){
      a.state='rescue';
      bot.yaw=yawTo(eye,aim);bot.pitch=pitchTo(eye,aim);
      bot.vel.x=bot.vel.z=0;
      if(overdriveActive(bot))fireOverdrive(bot,aim.clone().sub(eye).normalize());
      else if(!w.reloadEnd && G.now>=w.nextFire){
        w.nextFire=G.now+w.def.fi;w.ammo--;
        if(w.id==='headhunter')bot.ab.q.n=w.ammo;
        fireShot(bot,aim.clone().sub(eye).normalize(),w.def,0);
      }
      a.nextThink=0;
      return true;
    }
  }
  const ally=G.ents.find(e=>e.alive && e.team===bot.team && e.channel==='downed' &&
    e.abilityState.downedUntil>G.now+3-(bot.rescue?.elapsed||0) && bot.pos.distanceTo(e.pos)<14);
  if(!ally || G.ents.some(e=>e!==bot && e.rescue?.ally===ally))return stop();
  if(!bot.channel){
    if(!eligible(bot))return stop();
    const nearest=G.ents.filter(e=>e.team===bot.team && eligible(e)).sort((u,v)=>u.pos.distanceTo(ally.pos)-v.pos.distanceTo(ally.pos))[0];
    if(nearest!==bot)return stop();
  }
  const threat=findTarget(bot);
  if(threat){a.nextThink=0;return stop();}
  if(canAssist(bot,ally) && bot.grounded){
    bot.vel.x=bot.vel.z=0;
    a.state='revive';a.helping=ally;
    if(reviveTick(bot,ally,dt))stop();
    return true;
  }
  if(bot.channel)return stop();
  if(a.helping!==ally || G.now>=a.helpRepath){
    a.helping=ally;a.goal=ally.pos.clone();a.helpRepath=G.now+.65;
    setPath(bot,a.goal);
  }
  if(a.path.length)followPath(bot,dt,true);
  else moveDirect(bot,ally.pos,dt,true);
  return true;
}

// ---------- 主循环 ----------
export function updateBots(dt){
  const m = G.match;
  if(!m || m.phase==='select' || m.phase==='over' || m.phase==='end') return;
  pathBudget = 2;
  separateBots();
  for(const bot of G.ents){
    if(!bot.isPlayer && !bot.alive && bot.agent==='clove' && bot.abilityState.cloveReviveUntil>G.now &&
        bot.abilityState.cloveReviveUntil-G.now<4 && bot.ult>=AGENTS.clove.ultCost) useAbility(bot,'x');
    if(bot.isPlayer || !bot.alive){ if(!bot.isPlayer) updateBodyPose(bot); continue; }
    if(m.phase==='end') break;
    if(bot.channel==='downed'||bot.channel==='cocoon'){
      bot.vel.x = bot.vel.z = 0;
      moveEntity(bot,dt);
      updateBodyPose(bot);
      continue;
    }
    const a = bot.ai;
    if(a.target && !canDamage(a.target,bot)){a.target=null;a.burstLeft=0;}
    if(a.pathPending && pathBudget>0) setPath(bot,a.pathPending);
    if(m.phase==='buy'){
      // 防守方开局立刻前往点位架枪（像真人一样提前就位）；进攻方在天幕内自由活动
      if(sideOf(bot)==='def' && G.map.defPostList?.length){
        if(!a.hold){
          const p=defensePost(bot);
          a.hold = tacticalPos(p);
          a.holdLook = V3(p.look[0],p.look[2] ?? 1.5,p.look[1]);
          a.goal = a.hold;
          a.state = 'post';
          setPath(bot, a.hold);
        }
        let arrived = false;
        if(a.path.length) arrived = followPath(bot, dt, true);
        else if(!atNavGoal(bot.pos, a.hold, 1.4)) moveDirect(bot, a.hold, dt, true);
        else arrived = true;
        if(arrived){
          bot.vel.x *= .6; bot.vel.z *= .6;
          if(a.holdLook){
            const ty = yawTo(bot.pos, a.holdLook);
            bot.yaw += angDiff(bot.yaw, ty) * Math.min(1, dt*4);
            bot.pitch *= (1 - dt*3);
          }
        }
        moveEntity(bot, dt);
        stuckCheck(bot, dt);
        updateBodyPose(bot);
        continue;
      }
      buyWander(bot, dt);
      moveEntity(bot, dt);
      updateBodyPose(bot);
      continue;
    }

    // 技能区躲避：优先级最高
    const dz = G.zones.find(z=>z.dps>0 && z.owner?.team!==bot.team &&
      !(z.healOwner && z.owner===bot) && dist2d(bot.pos,z.pos)<z.r+.6 && sameFloor(bot.pos,z.pos));
    if(dz || (a.escape && a.escape.until>G.now && a.escape.zone.until>G.now)){
      if(bot.channel) G.hooks.stopChannel?.(bot);
      escapeZone(bot,dz||a.escape.zone);
      moveEntity(bot, dt);
      updateBodyPose(bot);
      continue;
    }

    if(a.escape && a.goal)setPath(bot,a.goal,true);
    a.escape = null;
    if(G.now<bot.flashUntil){
      a.target=null;
      if(bot.channel==='revive')G.hooks.stopChannel?.(bot);
      // 致盲不打断已开始的安放或拆包，仍由原判定检查距离和落地状态。
      if(bot.channel==='plant')G.hooks.plantTick(bot,dt);
      else if(bot.channel==='defuse')G.hooks.defuseTick(bot,dt);
      else if(!bot.channel)blindMove(bot,dt);
      moveEntity(bot,dt);updateBodyPose(bot);continue;
    }
    if(G.now<bot.dashUntil){moveEntity(bot,dt);updateBodyPose(bot);continue;}
    weaponUpkeep(bot);
    if(assistBot(bot,dt)){
      moveEntity(bot,dt);updateBodyPose(bot);continue;
    }

    a.nextThink -= dt;
    if(a.nextThink <= 0){
      a.nextThink = THINK_DT;
      think(bot);
    }

    if(bot.channel && (a.state!==bot.channel || a.target?.alive ||
        (bot.channel==='plant' && (!inSite(bot.pos) || m.spike.carrier!==bot)) ||
        (bot.channel==='defuse' && !atNavGoal(bot.pos,m.spike.pos,2.2)))){
      G.hooks.stopChannel?.(bot);
    }
    if(G.now<bot.dashUntil){ moveEntity(bot,dt);updateBodyPose(bot);continue; }
    if(a.target && a.target.alive) combatUpdate(bot, dt);
    else {
      bot.crouch=false;
      navUpdate(bot,dt);
      if(!bot.channel && a.state!=='defuse')bot.vel.add(a.separation);
    }

    moveEntity(bot, dt);
    stuckCheck(bot, dt);
    updateBodyPose(bot);
  }

}

function defensePost(bot){
  const order=bot.team==='ally' && G.match.directive;
  const i=bot.ai.role;
  if(order?.site && (!order.scouts || order.scouts.includes(bot.id))){
    const holds=G.map.atkHolds[order.site];
    const pos=i<holds.length?holds[i].p:G.map.sites[order.site].plant;
    return {p:pos,look:G.map.chokes[order.site]};
  }
  const posts=G.map.defPostList;
  return posts[i%posts.length];
}

function think(bot){
  const a = bot.ai;
  const m = G.match;

  a.contactMemory = updateContactMemory(a.contactMemory,null,G.now,D());
  if(a.pendingContact){
    a.contactMemory = updateContactMemory(a.contactMemory,a.pendingContact,G.now,D());
    a.pendingContact = null;
  }
  if(a.contactMemory){
    const estimate = estimatedContact(bot,a.contactMemory);
    a.lastSeenPos.copy(estimate);
    a.lastSeenAt = a.contactMemory.observedAt;
  }

  const t = findTarget(bot);
  if(t && t !== a.target){
    a.target = t;
    a.contactMemory = updateContactMemory(a.contactMemory,
      {kind:'sight',pos:t.pos,sourceId:t.id},G.now,D());
    a.lastSeenPos.copy(t.pos); a.lastSeenAt=G.now;
    a.acqT = 0;
    const reactMul = 1.85 - D();
    a.reactAt = G.now + rand(.14, .38) * reactMul;
  } else if(t){
    a.lastSeenPos.copy(t.pos);a.lastSeenAt=G.now;
    a.contactMemory=updateContactMemory(a.contactMemory,{kind:'sight',pos:t.pos,sourceId:t.id},G.now,D());
  } else if(a.target){
    if(!a.target.alive){ a.target = null; a.acqT = 0; }
    else {
      const eye = eyePos(bot), te = eyePos(a.target);
      if(losBlocked(eye, te) || dist2d(bot.pos,a.target.pos) > 60){
        // 丢失视野后只追踪最后一次可见位置。
        a.target = null; a.acqT = 0;
        // 携弹者不追猎（专注进点下包），其他人追击
        if(G.match.spike?.carrier !== bot) a.state = 'hunt';
      }
    }
  }
  if(!a.target){
    for(const e of G.ents){
      if(!e.alive || e.team===bot.team || G.now >= (e.revealedUntil||0)) continue;
      if(dist2d(bot.pos,e.pos) < 40){
        a.contactMemory=updateContactMemory(a.contactMemory,{kind:'sight',pos:e.pos,sourceId:e.id},G.now,D());
        a.lastSeenPos.copy(e.pos); a.lastSeenAt = G.now; break;
      }
    }
  }

  botAbilities(bot);
  if(a.target) return;
  if(m.spike.actor===bot && bot.channel==='plant'){
    a.state='plant';a.goal=bot.pos.clone();
    return;
  }

  // 弹药耗尽：优先去捡战场掉落的武器（角色死亡会掉枪）
  if(totalRangedAmmo(bot) <= 0 && G.drops.length){
    let best = null, bd = 50;
    for(const d of G.drops){
      if(d.w.ammo + d.w.reserve <= 0) continue;
      const dist = dist2d(bot.pos, d.pos);
      if(dist < bd){ bd = dist; best = d; }
    }
    if(best){
      a.state = 'loot';
      a.lootDrop = best;
      a.goal = best.pos.clone();
      if(needRepath(bot, a.goal)) setPath(bot, a.goal);
      return;
    }
  }
  if(a.state==='loot'){
    // 目标掉落物没了/捡到了 → 回到正常思考
    if(!a.lootDrop || !G.drops.includes(a.lootDrop) || totalRangedAmmo(bot) > 0){ a.state='wait'; a.lootDrop=null; }
    else return;   // 继续赶路捡枪
  }

  if(sideOf(bot)==='atk')thinkAttack(bot);
  else thinkDefend(bot);
}

function formationGoal(center,role,radius){
  const angle=role*Math.PI/2;
  const goal=tacticalPos(V3(center.x+radius*Math.cos(angle),center.y,center.z+radius*Math.sin(angle)));
  if(pathClear(center.clone().setY(center.y+1.1),goal.clone().setY(goal.y+1.1)))return goal;
  return waypointFeet(G.map.wps[nearestWp(goal)]);
}

// 取包、安放和拆包由各自的执行者负责，其余人按指令站位。
function followOrder(bot,priority=false){
  const a=bot.ai,m=G.match,sp=m.spike;
  const cmd=bot.team==='ally' && m.directive;
  const pushing=cmd?.scouts?.includes(bot.id);
  if(!cmd || priority || bot.channel || (m.phase!=='planted' && !pushing && cmd.key!==5 && cmd.key!==6)){
    if(a.state==='rally'){
      a.state='wait';a.holdLook=a.goal=null;a.path=[];a.pathPending=null;bot.walking=false;
    }
    return false;
  }
  if(a.state!=='rally'){
    a.holdLook=null;
    if(pushing){
      const forward=tacticalPos(G.map.stages[cmd.site]);
      a.goal=cmd.scouts[0]===bot.id?forward:formationGoal(forward,1,3.2);
      a.holdLook=G.map.spawns.atk[0].pos;
      a.hold=null;
    }else if(cmd.key===5)a.goal=formationGoal(cmd.pos,a.role,2.6);
    else if(cmd.key===6)a.goal=a.orderPos?.clone()||bot.pos.clone();
    else {
      const post=cmd.key===7 && G.map.atkHolds[sp.site][a.role];
      a.goal=post?tacticalPos(post):formationGoal(sp.pos,a.role,cmd.key===9?2.5:4);
      a.holdLook=tacticalPos(post?post.look:G.map.chokes[sp.site]);
    }
    a.state='rally';a.repathT=0;
  }
  if(!atNavGoal(bot.pos,a.goal,1.4) && needRepath(bot,a.goal))setPath(bot,a.goal);
  return true;
}

// ---------- 进攻：策略驱动·分工协作 ----------
function thinkAttack(bot){
  const a = bot.ai, m = G.match, sp = m.spike;
  const site = m.plan.site;
  const sd = G.map.sites[site];
  const plantPos = tacticalPos(sd.plant);
  const stagePt = G.map.stages?.[site];
  const stagePos = stagePt ? tacticalPos(stagePt) : plantPos;
  const stg = m.strategy || { pace:'default', coord:'group' };

  // 稳定分工与路线预约：entry/trader 同路补枪，info 走中路，lurker 走侧翼。
  if(!a.assaultRole){
    a.assaultRole = a.flank?'lurker':a.teamRole || assignTeamRole(a.role,'atk');
    const reservations = new Map();
    for(const mate of G.ents){
      if(mate===bot || !mate.alive || mate.team!==bot.team || !mate.ai?.lane) continue;
      reservations.set(mate.ai.lane,(reservations.get(mate.ai.lane)||0)+1);
    }
    a.lane = reserveApproachLane({role:a.assaultRole,index:a.role,lanes:['main','mid','flank'],reservations});
    a.routeSeed = 1 + a.role + (a.lane==='mid'?17:a.lane==='flank'?37:0);
    // 延迟出发时间
    const baseDelay = stg.pace==='rush'?.5: stg.pace==='slow'?2.5:1.2;
    const directed=bot.team==='ally' && m.directive;
    a.planStartAt = G.now + a.role * .15 + (directed?0:baseDelay*gauss());
  }

  if(sp.state==='dropped'){
    if(!sp.claimer?.alive || sp.claimer.channel==='downed'){
      sp.claimer=G.ents.filter(e=>e.alive && e.team===bot.team && e.ai && e.channel!=='downed')
        .sort((a,b)=>navDistance(a.pos,sp.pos)-navDistance(b.pos,sp.pos))[0];
    }
    if(sp.claimer === bot){ a.state='fetch'; a.goal = sp.pos; if(needRepath(bot, sp.pos)) setPath(bot, sp.pos); return; }
  }
  if(followOrder(bot,sp.carrier===bot && (inSite(bot.pos) || m.tPhase-G.now<20)))return;
  if(sp.state==='planted'){
    if(!a.hold){
      const holds = G.map.atkHolds[sp.site] || [];
      const h = holds[a.role % holds.length];
      a.hold = tacticalPos(h); a.holdLook = V3(h.look[0],h.look[2] ?? 1.5,h.look[1]);
    }
    a.state='hold'; a.goal = a.hold;
    if(needRepath(bot, a.hold)) setPath(bot, a.hold);
    return;
  }

  if(G.now < a.planStartAt){ return; }

  // 残血且刚受伤：暂时后撤拉开，找队友/等回血，再重新进攻（更像人）
  if(bot.hp < 32 && G.now - bot.lastDamaged < 2.5 && !a.fellBack &&
     a.state!=='fallback' && a.state!=='plant' && sp.carrier!==bot && sp.state!=='planted'){
    a.fellBack = true;
    a.state = 'fallback';
    a.fallbackUntil = G.now + rand(3.5, 5.5);
    let dest = chooseCoverGoal(bot,estimatedContact(bot)), bd = Infinity;
    if(!dest) for(const e of G.ents){
      if(e===bot || !e.alive || e.team!==bot.team) continue;
      const d = dist2d(e.pos, bot.pos);
      if(d > 6 && d < bd){ bd = d; dest = e.pos.clone(); }
    }
    if(!dest) dest = V3(bot.pos.x*.5, 0, clamp(bot.pos.z + 16, -36, 36));
    a.goal = dest;
    setPath(bot, dest);
    return;
  }

  // 转点重置
  if(m.planSwitchedAt && a.planSite !== site && a.state!=='hunt'){
    a.state = 'wait'; a.hold = null;
  }
  a.planSite = site;

  // 分工路线
  const isLurker = stg.coord==='split' && a.assaultRole==='lurker' && sp.carrier!==bot &&
    G.map.siteKeys.length>1 && G.ents.some(e=>e!==bot&&e.ai&&e.alive&&e.team===bot.team);
  if(!isLurker && a.flags.lurk){a.flags.lurk=false;a.state='wait';}
  const isScout  = a.assaultRole==='info' && !isLurker;

  switch(a.state){
    case 'wait': {
      a.state = 'advance';
      let dest = stagePos;
      const faking = stg.fake && !m.fakeDone && !isLurker && sp.carrier!==bot;
      if(isLurker){
        const other=G.map.siteKeys.filter(k=>k!==site).sort((x,y)=>
          dist2d(tacticalPos(G.map.stages[x]),stagePos)-dist2d(tacticalPos(G.map.stages[y]),stagePos))[0];
        const os = G.map.stages?.[other];
        if(os) dest = tacticalPos(os);
        a.flags.lurk = true;
      } else if(faking){
        // 战术假打：先去假点造势（脚步+技能声拉动防守转位）
        const fs = G.map.stages?.[stg.fake];
        if(fs) dest = tacticalPos(fs);
        a.flags.faking = true;
      } else if(isScout){
        const sign = a.role%2 ? -1 : 1;
        dest = tacticalPos(V3(stagePos.x+sign*4,stagePos.y,stagePos.z+sign*2));
      }
      a.goal = dest.clone();
      setPath(bot, a.goal);
      break;
    }
    case 'advance': {
      if(a.flags.faking && m.fakeDone){ a.flags.faking = false; a.state = 'wait'; break; }   // 佯攻结束：转真点
      if(atNavGoal(bot.pos, a.goal, 4)){
        a.state = 'stage'; a.stageAt = G.now;
      } else if(needRepath(bot, a.goal)) setPath(bot, a.goal);
      break;
    }
    case 'stage': {
      // 佯攻进行中
      if(stg.fake && !m.fakeDone){
        if(a.flags.faking){
          if(!m.fakeEndT) m.fakeEndT = G.now + rand(3.5, 6);
          // 在假点丢一手技能造势
          if(!a.flags.fakeUtil && bot.ab.q.n>0 && FAKE_UTIL.has(bot.ab.q.def.type) && G.now>=a.abGate){
            const ch = G.map.chokes?.[stg.fake];
            a.flags.fakeUtil=tryBotCast(bot,'q',ch ? tacticalPos(ch) : a.goal,null,2);
          }
          if(G.now > m.fakeEndT || G.now - m.liveStart > 16) m.fakeDone = true;
        } else {
          a.stageAt = G.now;   // 真点先到者（携弹者等）按兵不动，等佯攻结束再集结计时
        }
        break;
      }
      if(a.flags.faking){ a.flags.faking = false; a.state = 'wait'; break; }   // 佯攻结束：回真点重新集结
      if(!a.flags.lurk){
        const mates = G.ents.filter(e=>e.alive && sideOf(e)==='atk' && !e.isPlayer && !e.ai?.flags.lurk);
        const near = mates.filter(e=>dist2d(e.pos, stagePos) < 13).length;
        const need = Math.max(1, Math.ceil(mates.length * (stg.coord==='group'?.6:.3)));
        if(!m.executeT && (stg.pace==='rush' || (near >= need && (stg.pace!=='slow'||G.now-a.stageAt>=2)) || G.now - a.stageAt > (stg.pace==='rush'?3:stg.pace==='slow'?9:5))){
          m.executeT = G.now; m.execSite = site;
        }
      }
      if(m.executeT && (m.execSite===site || a.flags.lurk)){
        // 绕后手延迟切入：主队开打后 2.5-5.5 秒从背后包抄，打防守转点时间差
        if(a.flags.lurk){
          if(!a.lurkJoinT) a.lurkJoinT = m.executeT + rand(2.5, 5.5);
          if(G.now < a.lurkJoinT) break;
        }
        a.state = 'execute';
        const holds = G.map.atkHolds[site] || [];
        const h = holds[a.role % holds.length];
        a.hold = tacticalPos(h); a.holdLook = V3(h.look[0],h.look[2] ?? 1.5,h.look[1]);
        a.goal = (sp.carrier===bot ? plantPos.clone() : a.hold.clone());
        setPath(bot, a.goal);
      }
      break;
    }
    case 'execute': {
      if(a.assaultRole==='trader' && sp.carrier!==bot && G.now-m.executeT<9){
        const entry=G.ents.find(e=>e.alive && e.team===bot.team && e.ai?.assaultRole==='entry');
        if(entry && navDistance(bot.pos,entry.pos)>9 && tradeSpacing(navDistance(bot.pos,entry.pos))<.6){
          a.goal=entry.pos.clone();
          if(needRepath(bot,a.goal)) setPath(bot,a.goal);
          break;
        }
      }
      const dest=sp.carrier===bot?plantPos:a.hold;
      if(dest && a.goal!==dest && !atNavGoal(a.goal,dest,.5)){a.goal=dest;setPath(bot,dest);}
      if(sp.carrier===bot && inSite(bot.pos)===site && atNavGoal(bot.pos, plantPos, 4)){
        a.state = 'plant';
      } else if(atNavGoal(bot.pos, a.goal, 3)){
        a.state='hold'; setPath(bot, a.goal);
      } else if(needRepath(bot, a.goal)) setPath(bot, a.goal);
      break;
    }
    case 'plant': {
      if(!(sp.state==='carried' && sp.carrier===bot)){ a.state='wait'; break; }
      a.goal = plantPos;
      if(!atNavGoal(bot.pos, plantPos, 3.5) && needRepath(bot, plantPos)) setPath(bot, plantPos);
      break;
    }
    case 'hunt': {
      if(dist2d(bot.pos, a.lastSeenPos) > 42){ a.state='wait'; break; }   // 太远不追
      a.goal = a.lastSeenPos.clone();
      if(needRepath(bot, a.goal)) setPath(bot, a.goal);
      if(atNavGoal(bot.pos, a.goal, 3) || G.now - a.lastSeenAt > 6) a.state='wait';
      break;
    }
    case 'fallback': {
      if(G.now > a.fallbackUntil || bot.hp > 55){ a.state='wait'; break; }
      if(needRepath(bot, a.goal)) setPath(bot, a.goal);
      break;
    }
    case 'hold': break;
    default: a.state = 'wait';
  }

  if(sp.state==='carried' && sp.carrier===bot && m.executeT && a.state!=='plant' && inSite(bot.pos)===site){
    a.state = 'plant';
    a.goal = plantPos.clone();
  }
  // 携弹者兜底：卡在非进攻状态（hold/hunt/fallback/loot/wait 超时）时强制去下包
  if(sp.state==='carried' && sp.carrier===bot &&
     (m.executeT || G.now - m.liveStart > 30) &&
     !['plant','execute','advance','stage','fetch'].includes(a.state)){
    a.state = 'execute';
    a.goal = plantPos.clone();
    setPath(bot, a.goal);
  }
}

// 多层地图一次阵亡只调一人补位。优先机动队员，其次是距离最近的空闲守卫。
function respondToCall(bot,call){
  if(call.responder==null){
    const free=G.ents.filter(e=>e.ai && e.alive && sideOf(e)==='def' &&
      !e.channel && !e.ai.target && !e.ai.rotated && e.ai.state!=='rally');
    const cost=e=>navDistance(e.pos,call.pos)+(e.ai.teamRole==='rotator'?0:20);
    call.responder=free.sort((a,b)=>cost(a)-cost(b))[0]?.id;
  }
  return call.responder===bot.id;
}

function thinkDefend(bot){
  const a = bot.ai, m = G.match, sp = m.spike;

  if(a.state==='fallback'){
    if(a.coverGoal && G.now<(a.fallbackUntil||0)){
      a.goal=a.coverGoal;
      if(needRepath(bot,a.goal))setPath(bot,a.goal);
      return;
    }
    a.state='post';a.coverGoal=null;a.hold=null;
  }

  if(sp.state==='planted'){
    const defenders = G.ents.filter(e=>e.alive && sideOf(e)==='def' && !e.isPlayer && e.channel!=='downed');
    const nearby = defenders.filter(e=>e!==bot && navDistance(e.pos,bot.pos)<12).length;
    const timeLeft = Math.max(0,sp.explodeAt-G.now);
    const defuser = sp.actor || defenders.reduce((best,e)=>navDistance(e.pos,sp.pos)<navDistance(best.pos,sp.pos)?e:best,defenders[0]);
    if(followOrder(bot,bot===defuser || timeLeft<=8))return;
    a.retakeStart??=G.now;
    const travel=navDistance(bot.pos,sp.pos)/Math.max(2,moveSpeed(bot));
    const directed=bot.team==='ally' && m.directive;
    if(!directed && !sp.actor && G.now-a.retakeStart<2.5 && timeLeft>travel+12 && !shouldGroupForRetake({aliveDefenders:defenders.length,nearbyDefenders:nearby,spikeTimeLeft:timeLeft})){
      let mate=null,md=Infinity;
      for(const e of defenders){ if(e===bot)continue; const d=navDistance(bot.pos,e.pos); if(d<md){md=d;mate=e;} }
      if(mate){ a.state='regroup'; a.goal=mate.pos.clone(); if(needRepath(bot,a.goal))setPath(bot,a.goal); return; }
    }
    // 只有在安全（无可见敌、近期未受伤）时才拆包
    const safe = !a.target && G.now - bot.lastDamaged > 1.5;
    if(defuser===bot && atNavGoal(bot.pos,sp.pos,2.2) && safe){
      a.state='defuse'; bot.vel.x=0; bot.vel.z=0;
      return;
    }
    if(defuser!==bot && timeLeft>8){
      const guards=defenders.filter(e=>e!==defuser);
      const holds=G.map.atkHolds[sp.site];
      const h=holds[guards.indexOf(bot)%holds.length];
      if(!a.retakeHold)a.retakeHold=tacticalPos(h);
      a.hold=a.retakeHold;a.holdLook=tacticalPos(G.map.chokes[sp.site]);
    }else a.hold=null;
    a.state='retake'; a.goal=a.hold||sp.pos;
    if(needRepath(bot,a.goal))setPath(bot,a.goal);
    return;
  }

  if(followOrder(bot))return;
  if(bot.team==='ally' && m.directive?.site && !m.directive.scouts){
    if(!a.hold){const post=defensePost(bot);a.hold=tacticalPos(post);a.holdLook=tacticalPos(post.look);}
    a.state='post';a.goal=a.hold;
    if(needRepath(bot,a.goal))setPath(bot,a.goal);
    return;
  }
  if(a.state==='hunt'){
    if(G.map.data?.levels && !sameFloor(bot.pos,a.lastSeenPos)){
      a.state='post';a.hold=null;
    }else if(dist2d(bot.pos, a.lastSeenPos) > 38){ a.state='post'; }
    else {
      a.goal = a.lastSeenPos.clone();
      if(needRepath(bot, a.goal)) setPath(bot, a.goal);
      if(atNavGoal(bot.pos, a.goal, 3) || G.now - a.lastSeenAt > 5){ a.state='post'; a.hold=null; }
      return;
    }
  }

  const rotationRole = a.teamRole==='rotator' || a.teamRole==='support' || a.teamRole==='info';
  const memoryConfidence = a.contactMemory?.confidence || 0;
  const defendersAlive = G.ents.filter(e=>e.alive&&sideOf(e)==='def').length;
  const call=m.rotateCall;
  if(call && G.now<call.until && !a.rotated && (G.map.data?.levels
      ? respondToCall(bot,call)
      : rotationRole || memoryConfidence>.74 || (call.strength>=1&&defendersAlive<=3))){
    a.rotated = true;
    a.hold = m.rotateCall.pos.clone();
    a.holdLook = null;
    a.state='post';
    setPath(bot, a.hold);
  }

  // 驻点被打残：换到另一个防守位重新架枪（像人一样避免死守被清的点）
  if(a.hold && !a.target && bot.hp < 60 && G.now - bot.lastDamaged < 2 && !a.repositioned){
    a.repositioned = true;
    const posts = G.map.defPostList;
    if(posts.length > 1){
      const localSite=G.map.data?.levels && G.map.siteKeys.find(key=>
        sameFloor(bot.pos,{y:G.map.sites[key].plant[2]}));
      const p=localSite?G.map.atkHolds[localSite][1]:posts[(a.role+1)%posts.length];
      a.hold = tacticalPos(p);
      a.holdLook = V3(p.look[0],p.look[2] ?? 1.5,p.look[1]);
      a.state='post'; a.goal = a.hold;
      setPath(bot, a.hold);
    }
  }

  // 听声转位：己方情报点离驻点很远时，按难度概率移动过去支援
  const c = a.contactMemory;
  const contactEstimate = estimatedContact(bot,c);
  if(c && contactEstimate && c.confidence>.42 && G.now-c.observedAt<4 && a.hold &&
     (!G.map.data?.levels || sameFloor(contactEstimate,a.hold)) &&
     navDistance(contactEstimate,a.hold)>22 && G.now>(a.introtGate||0) && rotationRole){
    a.introtGate = G.now + 12;
    a.hold = tacticalPos(contactEstimate);
    a.holdLook = null;
    a.state='post'; a.goal = a.hold;
    setPath(bot, a.hold);
  }

  if(!a.hold){
    const p=defensePost(bot);
    a.hold = tacticalPos(p);
    a.holdLook = V3(p.look[0],p.look[2] ?? 1.5,p.look[1]);
    a.state='post';
    setPath(bot, a.hold);
  }
  a.goal = a.hold;
}

function needRepath(bot, dest){
  const a = bot.ai;
  if(G.now > a.repathT) return true;
  if(a.pathI >= a.path.length) return !atNavGoal(bot.pos, dest, 2.5);
  const last = a.path[a.path.length-1];
  return navDistance(waypointFeet(last), dest) > 3;
}

// 无路点时的兜底直走：贴墙会自己绕
function moveDirect(bot, goal, dt, sprint=true){
  const a=bot.ai;
  const ty=yawTo(bot.pos, goal);
  bot.yaw += angDiff(bot.yaw, ty)*Math.min(1, dt*6);
  const spd=moveSpeed(bot)*(sprint?1:.55);
  const dx=goal.x-bot.pos.x, dz=goal.z-bot.pos.z;
  const l=Math.hypot(dx,dz)||1;
  let mx=dx/l, mz=dz/l;
  const feet=V3(bot.pos.x, bot.pos.y+.7, bot.pos.z);
  const fwd=V3(mx,0,mz);
  const aheadD=rayWalls(feet, fwd, 1.5);
  if(aheadD < 1.2){
    const leftX=-mz, leftZ=mx, rightX=mz, rightZ=-mx;
    const ld=rayWalls(feet, V3(leftX,0,leftZ), 1.4);
    const rd=rayWalls(feet, V3(rightX,0,rightZ), 1.4);
    if(ld>.8 || rd>.8){
      const sx=ld>rd?leftX:rightX, sz=ld>rd?leftZ:rightZ;
      mx=mx*.35+sx*.85; mz=mz*.35+sz*.85; const n=Math.hypot(mx,mz); mx/=n; mz/=n;
    } else {
      mx*=.25; mz*=.25;
    }
  }
  bot.vel.x=mx*spd; bot.vel.z=mz*spd;
  bot.stepAcc += spd*dt;
  if(bot.stepAcc > 2.8 && !bot.walking && !bot.crouch){ bot.stepAcc=0; sfx.step(0,false,bot.pos); G.hooks.noise?.(bot.pos, bot); }
}

// 目标通路被可破坏的技能墙堵死时，瞄准挡路的一段。购买光幕不参与。
function clearRoute(bot,dt){
  const a=bot.ai,w=curWeapon(bot);
  if(!G.dynColliders.length || bot.channel || !a.goal || !w.ammo || w.reloadEnd ||
      atNavGoal(bot.pos,a.goal,1.5) || G.now<bot.abilityState.dismissUntil)return false;
  const from=eyePos(bot);
  let wp=a.goal;
  for(let i=a.pathI;i<a.path.length;i++){
    if(dist2d(bot.pos,a.path[i])>1.6){wp=a.path[i];break;}
  }
  const heading=V3(wp.x-from.x,0,wp.z-from.z);
  const limit=Math.min(2.7,heading.length());
  heading.normalize();
  const hit=rayWalls(from,heading,limit);
  if(hit>=limit)return false;
  const wall=G.dynColliders.find(b=>Number.isFinite(b.hp)&&b.hp>0&&Math.abs(rayAABB(from,heading,b,limit)-hit)<.001);
  if(!wall)return false;
  bot.vel.x=bot.vel.z=0;
  const yaw=yawTo(bot.pos,wp);
  bot.yaw+=angDiff(bot.yaw,yaw)*Math.min(1,dt*14);
  bot.pitch*=Math.max(0,1-dt*12);
  if(G.now>=w.nextFire && Math.abs(angDiff(bot.yaw,yaw))<.1){
    if(overdriveActive(bot)){fireOverdrive(bot,heading);return true;}
    w.nextFire=G.now+w.def.fi;
    w.ammo--;
    if(w.id==='headhunter')bot.ab.q.n=w.ammo;
    fireShot(bot,heading,w.def,0);
    if(wall.hp<=0)a.repathT=0;
  }
  return true;
}

function navUpdate(bot, dt){
  const a = bot.ai, m = G.match, sp = m.spike;

  if(clearRoute(bot,dt))return;
  if(a.state==='rally'){
    bot.walking=m.directive?.key===8;
    if(atNavGoal(bot.pos,a.goal,1.4)){
      bot.vel.x=bot.vel.z=0;
      const look=a.contactMemory && G.now-a.lastSeenAt<3?a.lastSeenPos:a.holdLook;
      if(look)bot.yaw+=angDiff(bot.yaw,yawTo(bot.pos,look))*Math.min(1,dt*6);
    }
    else if(a.path.length) followPath(bot,dt,true);
    else moveDirect(bot,a.goal,dt,true);
    return;
  }
  // 进度看门狗：像真人一样绝不长时间卡死——无进展就换路，再不行瞬移到最近路点
  // 下包/拆包/持续引导中绝不触发（修复：带包 AI 在包点被看门狗反复拉扯导致下不了包）
  if(a.goal && a.path.length && a.state!=='plant' && a.state!=='defuse' && !bot.channel){
    const gd = navDistance(bot.pos, a.goal);
    if(gd > 2.4){
      if(gd < (a.wdBest ?? Infinity) - .45){ a.wdBest = gd; a.wdAt = G.now; }
      else if(G.now - (a.wdAt||G.now) > 6){
        setPath(bot, a.goal, true);
        a.wdAt = G.now;
        a.wdKick = (a.wdKick||0) + 1;
        if(a.wdKick >= 2){
          const w = G.map.wps[nearestWp(bot.pos)];
          if(waypointDistance(bot.pos, w) > 2.5){
            bot.pos.x = w.x; bot.pos.z = w.z; bot.pos.y = Math.max(0, w.y - 1.1);
            bot.vel.set(0,0,0);
          }
          a.wdKick = 0;
        }
      }
    } else { a.wdBest = gd; a.wdAt = G.now; a.wdKick = 0; }
  }

  if(a.state==='plant' && sp.state==='carried' && sp.carrier===bot && inSite(bot.pos) && atNavGoal(bot.pos, a.goal||bot.pos, 4.5)){
    bot.vel.x = 0; bot.vel.z = 0;
    G.hooks.plantTick?.(bot, dt);
    return;
  }
  if(a.state==='plant'){
    const arrived0 = a.path.length ? followPath(bot, dt, true) : false;
    if(!arrived0 && a.goal) moveDirect(bot, a.goal, dt, true);
    if(arrived0 && sp.state==='carried' && sp.carrier===bot && inSite(bot.pos)){
      bot.vel.x = 0; bot.vel.z = 0;
      G.hooks.plantTick?.(bot, dt);
    }
    return;
  }
  if(a.state==='defuse' && sp.state==='planted' && atNavGoal(bot.pos, sp.pos, 2.2)){
    bot.vel.x = 0; bot.vel.z = 0;
    G.hooks.defuseTick?.(bot, dt);
    return;
  }

  const sprint=a.state!=='post' || bot.team==='ally' && m.directive?.key===9;
  let arrived = false;
  if(a.path.length){
    arrived = followPath(bot, dt, sprint);
  } else if(a.goal){
    if(a.state==='post' && atNavGoal(bot.pos,a.goal))arrived=true;
    else moveDirect(bot, a.goal, dt, sprint);
  } else {
    arrived = true;
  }
  if(arrived && (a.hold || a.state==='stage')){
    // 架枪时优先看向最近接敌点。
    const c = a.contactMemory;
    const contactLook = estimatedContact(bot,c);
    const fresh = c && contactLook && G.now-c.observedAt<4 && c.confidence>.28 && navDistance(contactLook,bot.pos)<32;
    let look = a.holdLook;
    if(fresh) look = contactLook;
    if(look){
      const ty = yawTo(bot.pos, look);
      bot.yaw += angDiff(bot.yaw, ty)*Math.min(1,dt*5);
      bot.pitch *= (1-dt*3);
    }
    bot.vel.x *= .6; bot.vel.z *= .6;
  }
  if(arrived && a.state==='fetch' && sp.state==='dropped' && atNavGoal(bot.pos, sp.pos, 1.4)){
    G.hooks.pickSpike?.(bot);
  }
  // 捡枪：到达目标掉落物
  if(a.state==='loot' && a.lootDrop && G.drops.includes(a.lootDrop) && atNavGoal(bot.pos, a.lootDrop.pos, 1.5)){
    botPickupDrop(bot, a.lootDrop);
    a.lootDrop = null;
    a.state = 'wait';
  }
  // 顺路捡：没有主武器时路过掉落的主武器直接捡
  if(!bot.weapons.primary && G.drops.length && !a.target){
    for(const d of G.drops){
      if(d.w.def.cat==='pistol') continue;
      if(atNavGoal(bot.pos,d.pos,1.4)){ botPickupDrop(bot, d); break; }
    }
  }
}

function botPickupDrop(bot, d){
  const slot = d.w.def.cat==='pistol' ? 'secondary' : 'primary';
  bot.weapons[slot] = d.w;
  bot.slot = slot;
  removeDrop(d);
  if(G.player && dist2d(bot.pos, G.player.pos) < 30) sfx.equip();
}
