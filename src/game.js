import {startTraining,updateTraining} from './training.js';
import {startStats,finishStats} from './matchStats.js';
import {canAssist,reviveTick} from './rescue.js';
import { issueOrder } from './radio.js';
import * as THREE from 'three';
import { G } from './state.js';
import { V3, dist2d, rand, pick, clamp } from './utils.js';
import { ECONOMY, AGENT_LIST, AGENTS, WIDE, L_ARMOR_COST, L_ARMOR_HP, H_ARMOR_COST, H_ARMOR_HP } from './config.js';
import { recallUtility } from './abilityRuntime.js';
import { reclaimGekkoGlobule } from './agentMechanics.js';
import { eyePos, losBlocked, rayWalls, makeEnt, makeWeapon, buildBody, resetBody } from './combat.js';
import { initAbilities, roundRefill } from './abilities.js';
import { initBotAI, resetBotRound } from './bots.js';
import { advanceAction, stopAction, PLANT_SECONDS, DEFUSE_SECONDS } from './objective.js';
import { sameFloor,inSite, atNavGoal, dropPosition } from './map.js';
import { removeMesh, clearRoundFX, explosionFX, addMesh, addBarriers, removeBarriers, removeDrop, spawnDrop } from './effects.js';
import { buildViewModel, switchSlot } from './player.js';
import { sfx } from './audio.js';

let spikeMesh = null, nextBeep = 0;

function shuffle(a){ for(let i=a.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }

export function startMatch(agentKey, observer=false,training=false){
  G.observer = observer;
  const m = G.match = {
    training,
    target: G.settings.quick ? 5 : 13,
    round: 0, phase: 'buy', tPhase: 0,
    score: { ally: 0, enemy: 0 },
    loss: { ally: 0, enemy: 0 },
    allySide: pick(['atk','def']),
    diff: G.settings.diff,
    spike: { state:'none', carrier:null, pos:V3(), site:null, explodeAt:0, prog:0, defProg:0, actor:null },
    plan: { site: 'A', t: 0 },
    liveStart: 0, planSwitchedAt: 0,
    executeT: 0, execSite: null,
    contact: { ally:{pos:V3(),t:-99}, enemy:{pos:V3(),t:-99} },
    rotateCall: null,
    winner: null,
  };

  if(observer){
    // 观战模式：没有玩家，5v5 全 AI
    G.player = null;
    const allyAgents = shuffle([...AGENT_LIST]).slice(0,5);
    allyAgents.forEach((ag,i)=>{
      const b = makeEnt({ name:AGENTS[ag].displayName, team:'ally', agent:ag });
      initAbilities(b); initBotAI(b, i);
      buildBody(b);
      G.ents.push(b);
    });
  } else {
    // 每队 5 名特工不重复；机器人直接以特工为名
    const player = makeEnt({ name:'你', team:'ally', agent:agentKey, isPlayer:true });
    G.player = player;
    G.ents.push(player);
    initAbilities(player);

    const allyAgents = shuffle(AGENT_LIST.filter(a=>a!==agentKey)).slice(0,training?1:4);
    allyAgents.forEach((ag,i)=>{
      const b = makeEnt({ name:AGENTS[ag].displayName, team:'ally', agent:ag });
      initAbilities(b); initBotAI(b, i);
      buildBody(b);
      G.ents.push(b);
    });
  }

  const enemyAgents = shuffle([...AGENT_LIST]).slice(0,5);
  enemyAgents.forEach((ag,i)=>{
    const b = makeEnt({ name:AGENTS[ag].displayName, team:'enemy', agent:ag });
    initAbilities(b); initBotAI(b, i);
    buildBody(b);
    G.ents.push(b);
  });

  buildSpikeMesh();
  hookUp();
  if(training){
    G.report=null;
    startTraining();
  }else startRound();
}

function buildSpikeMesh(){
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(.22,.3,.42,6),
    new THREE.MeshStandardMaterial({color:0x3a4650, roughness:.5}));
  body.position.y = .21;
  const core = new THREE.Mesh(new THREE.SphereGeometry(.1,8,6),
    new THREE.MeshBasicMaterial({color:0xff4655}));
  core.position.y = .45;
  g.add(body, core);
  g.visible = false;
  spikeMesh = g;
  spikeMesh.core = core;
  addMesh(g);
}

const sideOf = ent => ent.team === 'ally' ? G.match.allySide : (G.match.allySide==='atk'?'def':'atk');
export { sideOf };

export function startRound(){
  G.hooks.releaseInput?.(true);
  const m = G.match;
  // 战斗报告快照：上回合数据供购买阶段显示
  if(G.report && (Object.keys(G.report.dealt).length || Object.keys(G.report.taken).length)){
    G.lastReport = G.report;
  } else if(m.round > 0 && G.report){
    G.lastReport = null;
  }
  G.report = { dealt:{}, taken:{} };
  m.round++;
  startStats(m,G.ents);
  m.phase = 'buy';
  m.tPhase = G.now + (m.target===5 ? 15:30);
  m.rotateCall = null;
  m.revivePending=false; m.directive=null;
  m.plan = { site: pick(G.map.siteKeys), t: G.now };
  m.strategy = { pace: pick(['rush','default','slow']), coord: pick(['split','group']) };
  // 战术假打（无畏契约式）：先去假点造势拉动防守，再全队转真点执行
  const fakeable = G.map.siteKeys.filter(k=>k!==m.plan.site);
  m.strategy.fake = fakeable.length && m.strategy.pace!=='rush' && Math.random() < .38 ? pick(fakeable) : null;
  m.fakeDone = false; m.fakeEndT = 0;
  m.planSwitchedAt = 0;
  m.executeT = 0; m.execSite = null;
  m.contact.ally.t = -99; m.contact.enemy.t = -99;
  clearRoundFX();
  addBarriers();

  // spike reset
  m.spike = { state:'none', carrier:null, pos:V3(), site:null, explodeAt:0, prog:0, defProg:0, actor:null, claimer:null };
  spikeMesh.visible = false;

  const atkSpawns = [...G.map.spawns.atk];
  const defSpawns = [...G.map.spawns.def];

  for(const e of G.ents){
    const side = sideOf(e);
    const spawns = side==='atk' ? atkSpawns : defSpawns;
    // 中路出生点朝向出口，避免玩家开局紧贴侧墙。
    const index = e.isPlayer ? spawns.findIndex(s=>s.pos.x===0) : 0;
    const sp = spawns.splice(Math.max(0,index),1)[0];
    e.pos.copy(sp.pos); e.vel.set(0,0,0);
    e.yaw = sp.yaw; e.pitch = 0;
    e.grounded = true; e.ads = false; e._zoneDmg = 0; e.speedMul = 1;
    e.roundKills=0;
    e.crouch = false; e.channel = null; e.rescue=null; e.scopeToggle = false;
    e.slowUntil = 0; e.stimUntil = 0; e.healQueue = 0; e.dashUntil = 0;
    if(!e.alive){
      // died last round: lose weapons
      e.weapons.primary = null;
      e.weapons.secondary = makeWeapon('classic');
      e.armor = 0; e.armorMax = 0;
    }
    e.alive = true; e.hp = 100;
    // refill ammo
    for(const k of ['primary','secondary']){
      const w = e.weapons[k];
      if(w){ w.ammo = w.def.mag; w.reserve = w.def.res; w.reloadEnd = 0; w.nextFire = 0; w.burst=0; w.shots=0; }
    }
    e.slot = e.weapons.primary ? 'primary' : 'secondary';
    roundRefill(e);
    if(!e.isPlayer){ resetBotRound(e); resetBody(e); }
  }

  // give spike to a random attacker (prefer player)
  const attackers = G.ents.filter(e=>sideOf(e)==='atk');
  const playerAtk = attackers.find(e=>e.isPlayer);
  const carrier = playerAtk && Math.random()<.6 ? playerAtk : pick(attackers);
  m.spike.state = 'carried';
  m.spike.carrier = carrier;

  // bots buy
  for(const e of G.ents) if(!e.isPlayer) botBuy(e);

  if(G.player){ G.hooks.resetAim?.(); buildViewModel(); }
  sfx.roundStart();
  G.hooks.banner?.(`回合 ${m.round}`, m.allySide==='atk'?'进攻方 — 安放 Spike':'防守方 — 守住点位', 2.2);
  G.hooks.refreshBuy?.();
  if(G.player) G.hooks.hudMsg?.('B 购买 · Enter 提前开局 · P 暂停');
}

function botBuy(e){
  const m = G.match;
  // 经济局判断（像人一样存钱）：没好枪且钱不够全购 → 大概率 eco 憋下一局
  const goodPrimary = e.weapons.primary && e.weapons.primary.def.cost >= 2000;
  if(!goodPrimary && m.round > 1 && e.money < 2300 && Math.random() < .75){
    if(e.money >= 800 && e.armor<L_ARMOR_HP && Math.random() < .4){
      e.money -= 400; e.armor = e.armorMax = Math.max(e.armor, 25);
    }
    return;
  }
  const buy = (id)=>{
    const def = WIDE(id);
    if(e.money < def.cost) return false;
    e.money -= def.cost;
    const slot = def.cat==='pistol' ? 'secondary' : 'primary';
    e.weapons[slot] = makeWeapon(id);
    return true;
  };
  const armor = (heavy)=>{
    const cost = heavy?H_ARMOR_COST:L_ARMOR_COST;
    if(e.money>=cost && e.armor<(heavy?H_ARMOR_HP:L_ARMOR_HP)){ e.money-=cost; e.armor = e.armorMax = heavy?H_ARMOR_HP:L_ARMOR_HP; }
  };
  const hasPrimary = !!e.weapons.primary;
  if(!hasPrimary || e.weapons.primary.def.cost < 2000){
    if(e.money >= 3900){ buy(pick(['vandal','phantom','warden'])); armor(true); }
    else if(e.money >= 2400 && Math.random()<.4){ buy(e.money>=2800 && e.ai.role===3?'outlaw':'bulldog'); armor(false); }
    else if(e.money >= 2000){ buy('spectre'); armor(false); }
    else if(e.money >= 1400 && Math.random()<.5){ buy(pick(['stinger','marshal','bucky'])); armor(false); }
    else if(e.money >= 800 && G.match.round===1){ if(Math.random()<.5) buy(pick(['ghost','frenzy','shorty','bandit'])); else armor(false); }
  } else {
    if(e.armor < H_ARMOR_HP/2 && e.money >= H_ARMOR_COST) armor(true);
  }
  // 补技能弹药（保留 400 底金）
  for(const k of ['c','q','e']){
    const slot = e.ab[k], d = slot.def;
    while(d.cost>0 && slot.n < d.max && e.money - d.cost >= 400){
      e.money -= d.cost; slot.n++;
    }
  }
}

function hookUp(){
  G.hooks.onDeath = onDeath;
  G.hooks.drop = dropItem;
  G.hooks.order = issueOrder;
  G.hooks.plantTick = plantTick;
  G.hooks.defuseTick = defuseTick;
  G.hooks.pickSpike = pickSpike;
  G.hooks.interactTick = playerInteract;
  G.hooks.noise = onNoise;
  G.hooks.stopChannel = stopChannel;
}

// 枪声/脚步情报：为对方队伍记录“最近接敌位置”
export function onNoise(pos, ent, audible=true){
  if(!audible) return;
  const m = G.match;
  if(!m || !ent) return;
  const layered=G.map?.data?.levels;
  if(layered && m.phase==='buy')return;
  const other = ent.team === 'ally' ? 'enemy' : 'ally';
  let heard = false;
  for(const e of G.ents){
    if(e.team !== other || !e.alive) continue;
    if(layered && !sameFloor(e.pos,pos)){
      // 中庭能传声，楼板隔开的脚步不能给出敌人位置。
      const ear=eyePos(e),direction=V3(pos.x,pos.y+.55,pos.z).sub(ear);
      const range=direction.length();
      if(range>=45 || rayWalls(ear,direction.normalize(),range)<range-.01)continue;
    }
    if(dist2d(e.pos, pos) < 45){
      heard = true;
      if(e.ai) e.ai.pendingContact = {kind:'sound',pos:pos.clone(),sourceId:ent.id};
    }
  }
  if(heard){
    m.contact[other].pos.copy(pos);
    m.contact[other].t = G.now;
    m.contact[other].confidence = .62;
  }
}

function onDeath(victim, killer){
  const m = G.match;
  if(victim.isPlayer){
    G.hooks.releaseInput?.(true);
    G.hooks.interactTip?.(null);
    G.controlMode = null;
    G.castMode = null;
    if(G.smokeMode?.ring) removeMesh(G.smokeMode.ring);
    G.smokeMode = null;
  }
  if(m.training)return;
  // drop spike
  if(m.spike.state==='carried' && m.spike.carrier===victim){
    m.spike.state = 'dropped';
    m.spike.pos.copy(dropPosition(victim.pos));
    m.spike.carrier = null;
    m.spike.claimer = null;
    spikeMesh.visible = true;
    spikeMesh.position.copy(m.spike.pos);
    if(victim.isPlayer) G.hooks.hudMsg?.('你掉落了 Spike！');
  }
  // 补枪联动：附近队友获知击杀者位置
  if(killer && killer !== victim){
    for(const e of G.ents){
      if(e.team !== victim.team || !e.alive || e.isPlayer || !e.ai) continue;
      if(G.map.data?.levels && !sameFloor(e.pos,victim.pos))continue;
      if(dist2d(e.pos, victim.pos) < 28){
        e.ai.pendingContact = {kind:'sound',pos:victim.pos.clone(),sourceId:killer.id};
        if(['push','advance','stage','post','hold'].includes(e.ai.state) && dist2d(e.pos,victim.pos)<18) e.ai.state = 'hunt';
      }
    }
  }
  // defender death broadcast for rotates
  if(sideOf(victim)==='def'){
    m.rotateCall = { pos: victim.pos.clone(), until: G.now + 6, strength:1 };
  }
  if(canRevive(victim)){
    m.revivePending=true;
    if(victim.isPlayer)G.hooks.hudMsg?.('5 秒内按 X 复活');
  }
  if(m.phase==='live' || m.phase==='planted') checkElimination();
}

function canRevive(e){
  return !e.alive && e.agent==='clove' && e.ult>=AGENTS.clove.ultCost && G.now<e.abilityState.cloveReviveUntil;
}
function checkElimination(){
  const m = G.match;
  const atkAlive = G.ents.filter(e=>(e.alive || canRevive(e)) && sideOf(e)==='atk').length;
  const defAlive = G.ents.filter(e=>(e.alive || canRevive(e)) && sideOf(e)==='def').length;
  if(m.phase==='planted'){
    if(defAlive===0) endRound('atk', '歼灭防守方');
    // attackers dead: round continues (defenders must defuse)
  } else {
    if(atkAlive===0) endRound('def', '歼灭进攻方');
    else if(defAlive===0) endRound('atk', '歼灭防守方');
  }
}

// ---------- spike ----------
function withinPickupRange(ent,pos,range){
  if(atNavGoal(ent.pos,pos,range))return true;
  return ent.agent==='vector' && atNavGoal(ent.pos,pos,4.5) &&
    !losBlocked(eyePos(ent),pos.clone().setY(pos.y+.25));
}

function pickSpike(ent){
  const m = G.match;
  if((ent.isPlayer && G.now<m.spike.ignoreUntil) || m.phase!=='live' || m.spike.state!=='dropped' || !ent.alive || ent.channel ||
    sideOf(ent)!=='atk' || !withinPickupRange(ent,m.spike.pos,1.4)) return;
  m.spike.state = 'carried';
  m.spike.carrier = ent;
  spikeMesh.visible = false;
  if(ent.isPlayer) G.hooks.hudMsg?.('你拾取了 Spike');
}

function tickAction(ent, action, dt){
  const sp = G.match.spike;
  const key = action==='plant' ? 'prog' : 'defProg';
  const before = sp[key];
  const done = advanceAction(sp,ent,action,dt);
  if(Math.floor(sp[key]*4) > Math.floor(before*4)) sfx.plantTick(action==='plant'?ent.pos:sp.pos);
  return done;
}

function plantTick(ent, dt){
  const m = G.match;
  if(m.phase!=='live' || m.spike.carrier!==ent || !inSite(ent.pos)) return stopChannel(ent);
  if(tickAction(ent,'plant',dt)) plantSpike(ent);
}

function plantSpike(ent){
  const m = G.match;
  m.spike.state = 'planted';
  m.spike.site = inSite(ent.pos) || m.plan.site;
  m.spike.pos.copy(ent.pos);
  m.spike.carrier = null;
  m.spike.explodeAt = G.now + 45;
  m.spike.defProg = 0; m.spike.actor = null;
  m.phase = 'planted';
  if(m.directive)G.hooks.hudMsg?.((m.allySide==='atk'?'守住 ':'回防 ')+m.spike.site+' 点');
  m.directive=null;
  if(G.radioOpen)G.hooks.radio?.(true);
  for(const e of G.ents)if(e.ai){e.ai.hold=null;e.ai.repathT=0;}
  m.tPhase = m.spike.explodeAt;
  spikeMesh.visible = true;
  spikeMesh.position.copy(ent.pos);
  ent.ult = Math.min(9, ent.ult+1);
  // plant bonus
  for(const e of G.ents) if(sideOf(e)==='atk') e.money = Math.min(ECONOMY.max, e.money + ECONOMY.plant);
  sfx.planted(m.spike.pos);
  G.hooks.banner?.('SPIKE 已安放', '45 秒后引爆', 2.5);
  nextBeep = G.now + .5;
  checkElimination();
}

function defuseTick(ent, dt){
  const m = G.match;
  if(m.phase!=='planted' || sideOf(ent)!=='def' || !atNavGoal(ent.pos,m.spike.pos,2.2)) return stopChannel(ent);
  if(tickAction(ent,'defuse',dt)){
    m.spike.state = 'defused';
    spikeMesh.visible = false;
    ent.ult = Math.min(9, ent.ult+1);
    sfx.defused(m.spike.pos);
    endRound('def', 'Spike 已拆除');
  }
}

export function stopChannel(ent){
  stopAction(G.match.spike,ent);
  if(ent.channel==='revive')ent.channel=null;
  ent.rescue=null;
  if(ent.isPlayer) G.hooks.interactTip?.(null);
}

function dropItem(spike){
  const m=G.match,p=G.player;
  if(!p?.alive || p.channel || m.training || m.phase!=='live')return;
  if(spike && m.spike.carrier===p){
    Object.assign(m.spike,{state:'dropped',carrier:null,claimer:null,ignoreUntil:G.now+1.5});
    m.spike.pos.copy(dropPosition(p.pos));
    spikeMesh.position.copy(m.spike.pos); spikeMesh.visible=true;
    G.hooks.hudMsg?.('已放下 Spike');return;
  }
  if(spike || !['primary','secondary'].includes(p.slot) || !p.weapons[p.slot]?.def.cost)return;
  spawnDrop(p.weapons[p.slot],p.pos);
  if(p.slot==='primary'){p.weapons.primary=null;switchSlot(p,'secondary');}
  else{p.weapons.secondary=makeWeapon('classic');buildViewModel();}
}

function assistNearby(p,holding,dt){
  const near=pos=>atNavGoal(p.pos,pos,2.3) && !losBlocked(eyePos(p),V3(pos.x,pos.y+.3,pos.z));
  const ally=G.ents.find(e=>canAssist(p,e));
  if(p.channel==='revive' && (!holding || !p.grounded || p.rescue?.ally!==ally))stopChannel(p);
  if(ally){
    if(holding && reviveTick(p,ally,dt)){
      G.hooks.interactTip?.(null);
      return true;
    }
    G.hooks.interactTip?.('按住 [F] 扶起 '+ally.name,p.channel,(p.rescue?.elapsed||0)/3);
    return true;
  }
  for(const [kind,item] of Object.entries(p.resources.globules||{})){
    if(G.now>item.until || !near(item.pos))continue;
    if(G.pickupPressed && reclaimGekkoGlobule(p,kind,G.now)){
      if(item.key==='x'){p.ult=AGENTS.gekko.ultCost;p.abilityState.thrashReclaimed=true;}
      else p.ab[item.key].n=1;
      if(item.ring)item.ring.visible=false;
    }
    G.hooks.interactTip?.('按 [F] 回收伙伴');return true;
  }
  const device=G.utilities.items.find(u=>u.active&&u.recallable&&u.ownerId===p.id&&near(u.pos));
  if(!device)return false;
  if(G.pickupPressed && recallUtility(G.utilities,device.id,p.id)){
    const key=({turret:'e',trapwire:p.agent==='vyse'?'q':'c',alarm:p.agent==='chamber'?'c':'q',interceptor:'e'})[device.type];
    if(key)p.ab[key].n=Math.min(p.ab[key].def.max,p.ab[key].n+1);
    if(key==='e')p.abCd.e=0;
    if(device.source)device.source.until=G.now;
  }
  G.hooks.interactTip?.('按 [F] 回收装置');return true;
}

// player interact (F)
function playerInteract(p, dt){
  const m = G.match;
  if(p.channel==='downed' || p.channel==='cocoon' || G.castMode || G.smokeMode || G.buyOpen || G.menuOpen){
    stopChannel(p);
    return;
  }
  const holding = !!G.keys['KeyF'];
  const side = sideOf(p);
  let tip = null;

  if((m.phase==='live'||m.phase==='planted') && (!p.channel||p.channel==='revive') &&
     !(side==='def'&&m.phase==='planted'&&atNavGoal(p.pos,m.spike.pos,2.2)) &&
     !(side==='atk'&&m.spike.carrier===p&&inSite(p.pos)) && assistNearby(p,holding,dt))return;
  if(p.channel==='revive')stopChannel(p);
  if(side==='atk' && m.spike.carrier===p && m.phase==='live'){
    if(inSite(p.pos)){
      tip = '按住 [F] 安放 Spike';
      if(holding){ plantTick(p, dt); if(m.phase!=='live') tip=null; }
      else if(p.channel==='plant') stopChannel(p);
    } else if(p.channel==='plant') stopChannel(p);
  } else if(side==='def' && m.phase==='planted' && atNavGoal(p.pos, m.spike.pos, 2.2)){
    const busy = m.spike.actor && m.spike.actor !== p;
    tip = busy ? '队友正在拆除 Spike' : m.spike.defProg>=DEFUSE_SECONDS/2 ? '按住 [F] 继续拆除 · 已过半' : '按住 [F] 拆除 Spike';
    if(holding && !busy){ defuseTick(p, dt); }
    else if(p.channel==='defuse') stopChannel(p);
  } else if(p.channel) stopChannel(p);

  // auto pickup dropped spike
  if(m.spike.state==='dropped') pickSpike(p);

  // 拾取掉落武器（复刻无畏契约：走近按 F 换枪）
  if(!tip && !p.channel && (m.phase==='live'||m.phase==='planted'||m.phase==='buy')){
    let nd = null, dd = Infinity;
    for(const d of G.drops){
      const dist = p.pos.distanceTo(d.pos);
      if(dist < dd && withinPickupRange(p,d.pos,1.8)){ dd = dist; nd = d; }
    }
    if(nd){
      tip = `按 [F] 拾取 ${nd.w.def.name}（${nd.w.ammo}/${nd.w.reserve}）`;
      if(G.pickupPressed){
        const slot = nd.w.def.cat==='pistol' ? 'secondary' : 'primary';
        const old = p.weapons[slot];
        if(old && old.def.cost > 0 && old.id !== 'classic') spawnDrop(old, p.pos.clone());
        p.weapons[slot] = nd.w;
        removeDrop(nd);
        if(p.slot===slot) buildViewModel();
        else switchSlot(p, slot);
        sfx.buy();
        G.hooks.hudMsg?.(`拾取了 ${nd.w.def.name}`);
      }
    }
  }

  if(m.phase==='end') tip = null;
  G.hooks.interactTip?.(tip, p.channel, p.channel==='plant' ? m.spike.prog/PLANT_SECONDS : m.spike.defProg/DEFUSE_SECONDS);
}

// ---------- round end / economy ----------
function endRound(winnerSide, reason){
  const m = G.match;
  if(m.phase==='end' || m.phase==='over') return;
  m.phase = 'end';
  m.directive=null;
  m.tPhase = G.now + 5;
  if(m.spike.actor) stopChannel(m.spike.actor);
  G.controlMode = null;
  G.hooks.interactTip?.(null);

  const winnerTeam = m.allySide===winnerSide ? 'ally' : 'enemy';
  finishStats(m,G.ents,winnerTeam,reason);
  m.score[winnerTeam]++;
  const loserTeam = winnerTeam==='ally' ? 'enemy' : 'ally';
  m.loss[winnerTeam] = 0;
  m.loss[loserTeam] = Math.min(3, m.loss[loserTeam]+1);
  const lossBonus = ECONOMY.lossBonus[m.loss[loserTeam]-1];

  for(const e of G.ents){
    const won = e.team===winnerTeam;
    e.money = Math.min(ECONOMY.max, e.money + (won ? ECONOMY.win : lossBonus));
  }

  const allyWon = winnerTeam==='ally';
  if(allyWon) sfx.roundWin(); else sfx.roundLose();
  G.hooks.banner?.(allyWon?'回合胜利':'回合失败', reason, 4);
}

export function updateGame(dt){
  const m = G.match;
  if(!m || m.phase==='select' || m.phase==='over') return;

  if(m.training){updateTraining(dt);return;}
  if(m.revivePending && (m.phase==='live' || m.phase==='planted')){
    m.revivePending=G.ents.some(canRevive);
    checkElimination();
  }
  if(m.directive && G.now>=m.directive.expires)m.directive=null;
  // spike carried visual for player HUD handled by hud; beeping
  if(m.phase==='planted'){
    const remain = m.spike.explodeAt - G.now;
    if(G.now >= nextBeep){
      const fast = remain < 10;
      sfx.spikeBeep(fast,m.spike.pos);
      nextBeep = G.now + (remain<5? .18 : fast? .4 : remain<25? .7 : 1);
      spikeMesh.core.material.color.setHex(spikeMesh.core.material.color.getHex()===0xff4655?0xffd040:0xff4655);
    }
    if(remain <= 0){
      m.spike.state = 'exploded';
      explosionFX(m.spike.pos);
      sfx.explosion(m.spike.pos);
      for(const e of G.ents){
        if(e.alive && e.pos.distanceTo(m.spike.pos) < 12) { e.hp = 0; e.alive = false; e.deaths++;
          if(e.mesh){ e.mesh.rotation.x = -Math.PI/2; e.mesh.position.y=e.pos.y+.25; }
          if(e.isPlayer) G.hooks.damaged?.(null);
        }
      }
      spikeMesh.visible = false;
      endRound('atk', 'Spike 引爆');
      return;
    }
  }

  switch(m.phase){
    case 'buy':
      if(G.now >= m.tPhase){
        m.phase = 'live';
        m.tPhase = G.now + 100;
        m.liveStart = G.now;
        if(m.directive?.duration){
          m.directive.expires=G.now+m.directive.duration;
          for(const e of G.ents)if(e.team==='ally'&&e.ai)e.ai.orderPos=e.pos.clone();
        }
        removeBarriers();
        G.hooks.closeBuy?.();
        G.hooks.banner?.('行动开始','',1.5);
        sfx.barrier();
        sfx.roundStart();
      }
      break;
    case 'live':
      // 佯攻兜底：开局 20 秒后强制结束假打（佯攻组阵亡也能收队转真点）
      if(m.strategy?.fake && !m.fakeDone && G.now - m.liveStart > 16) m.fakeDone = true;
      // 进攻方久攻不下 → 全队转点
      if(!(m.directive && m.allySide==='atk') && !m.planSwitchedAt && G.now - m.liveStart > 45 && m.spike.state!=='planted'){
        const others = G.map.siteKeys.filter(k=>k!==m.plan.site);
        if(others.length > 0){
          m.plan = { site: pick(others), t: G.now };
          m.planSwitchedAt = G.now;
          m.executeT = 0; m.execSite = null;
        for(const e of G.ents){
          if(e.isPlayer || !e.alive || !e.ai) continue;
          if((e.team==='ally'?m.allySide:(m.allySide==='atk'?'def':'atk'))!=='atk') continue;
          if(e.ai.state==='hold'||e.ai.state==='push'){ e.ai.state='wait'; e.ai.hold=null; e.ai.planStartAt = G.now + rand(0,2); }
        }
        }
        if(m.allySide==='atk') G.hooks.hudMsg?.(`队伍转点 → ${m.plan.site} 点`);
      }
      if(G.now >= m.tPhase) endRound('def', '时间耗尽');
      break;
    case 'end':
      if(G.now >= m.tPhase){
        // match over?
        if(m.score.ally >= m.target || m.score.enemy >= m.target){
          m.phase = 'over';
          m.winner = m.score.ally > m.score.enemy ? 'ally' : 'enemy';
          G.hooks.matchOver?.(m.winner);
          return;
        }
        // halftime swap after round 12
        if(m.round === m.target-1){
          m.allySide = m.allySide==='atk' ? 'def' : 'atk';
          m.loss.ally = 0; m.loss.enemy = 0;
          for(const e of G.ents){
            e.money = ECONOMY.startAfterSwap;
            e.weapons.primary = null;
            e.weapons.secondary = makeWeapon('classic');
            e.armor = 0; e.armorMax = 0; e.ult = Math.min(e.ult, 4);
          }
          G.hooks.banner?.('换边', m.allySide==='atk'?'你现在是进攻方':'你现在是防守方', 3);
        }
        if(m.score.ally===m.target-1 && m.score.enemy===m.target-1){
          G.hooks.hudMsg?.('决胜局！');
        }
        startRound();
      }
      break;
  }
}

export function weaponRefund(id){
  const slot = WIDE(id)?.cat==='pistol' ? 'secondary' : 'primary';
  const old = G.player?.weapons[slot];
  return old && old.boughtRound===G.match?.round ? old.def.cost : 0;
}

export function armorRefund(){
  const ap = G.player?.armorPurchase;
  return ap && ap.round===G.match?.round ? ap.spent : 0;
}

// buying API used by HUD
export function supplyWeapon(mate,id,request=false){
  const p=G.player,def=WIDE(id);
  if(!p || G.match?.phase!=='buy' || !mate?.ai || mate.team!==p.team || !G.ents.includes(mate) ||
    !def || ['melee','pistol'].includes(def.cat))return false;
  const payer=request?mate:p,receiver=request?p:mate;
  if(receiver.weapons.primary || payer.money<def.cost)return false;
  payer.money-=def.cost;
  receiver.weapons.primary=makeWeapon(id);
  if(receiver.isPlayer)switchSlot(receiver,'primary');
  else receiver.slot='primary';
  sfx.buy();
  return true;
}

export function tryBuyWeapon(id){
  const p = G.player, m = G.match;
  if(!p || m.phase!=='buy') return false;
  const def = WIDE(id);
  if(!def || def.cat==='melee') { sfx.deny(); return false; }
  const slot = def.cat==='pistol' ? 'secondary' : 'primary';
  if(p.weapons[slot]?.id === id) { sfx.deny(); return false; }
  // 同回合已购武器被替换时先全额退款（复刻无畏契约，防误购亏钱）
  const refund = weaponRefund(id);
  if(p.money + refund < def.cost) { sfx.deny(); return false; }
  p.money = Math.min(ECONOMY.max, p.money + refund) - def.cost;
  p.weapons[slot] = makeWeapon(id);
  p.weapons[slot].boughtRound = m.round;
  if(p.slot===slot) buildViewModel();
  else switchSlot(p, slot);
  sfx.buy();
  return true;
}
// 右键出售：同回合购买的武器可全额退款（复刻无畏契约）
export function trySellWeapon(id){
  const p = G.player, m = G.match;
  if(!p || m.phase!=='buy') return false;
  const def = WIDE(id);
  if(!def) return false;
  const slot = def.cat==='pistol' ? 'secondary' : 'primary';
  const w = p.weapons[slot];
  if(!w || w.id !== id || w.boughtRound !== m.round || def.cost <= 0){ sfx.deny(); return false; }
  p.money = Math.min(ECONOMY.max, p.money + def.cost);
  if(slot === 'primary'){
    p.weapons.primary = null;
    if(p.slot === 'primary') switchSlot(p, 'secondary');
  } else {
    p.weapons.secondary = makeWeapon('classic');
    if(p.slot === 'secondary') buildViewModel();
  }
  sfx.buy();
  return true;
}
export function tryBuyArmor(heavy){
  const p = G.player, m = G.match;
  if(!p || m.phase!=='buy') return false;
  const cost = heavy?H_ARMOR_COST:L_ARMOR_COST;
  const hp = heavy?H_ARMOR_HP:L_ARMOR_HP;
  const refund = armorRefund();
  if(p.money + refund < cost || p.armor >= hp) { sfx.deny(); return false; }
  if(!p.armorPurchase || p.armorPurchase.round !== m.round){
    p.armorPurchase = { round: m.round, spent: 0, prevArmor: p.armor, prevMax: p.armorMax };
  }
  p.armorPurchase.spent = cost;
  p.money += refund - cost;
  p.armor = p.armorMax = hp;
  sfx.buy();
  return true;
}
// 右键出售本回合购买的护甲（全额退款并还原原有护甲值）
export function trySellArmor(){
  const p = G.player, m = G.match;
  if(!p || m.phase!=='buy') return false;
  const ap = p.armorPurchase;
  if(!ap || ap.round !== m.round || ap.spent <= 0){ sfx.deny(); return false; }
  p.money = Math.min(ECONOMY.max, p.money + ap.spent);
  p.armor = ap.prevArmor;
  p.armorMax = ap.prevMax;
  p.armorPurchase = null;
  sfx.buy();
  return true;
}
export function spikeInfo(){ return G.match?.spike; }
