import {advanceGround} from './groundUtility.js';
import { LAUNCH,isBolt,makeProjectile,stepFlight } from './flight.js';
import { damping, FollowView, selectTarget } from './viewMotion.js';
import {commandSource} from './radio.js';
import {viewEquipment} from './models.js';
import * as THREE from 'three';
import { G, sens } from './state.js';
import { V3, clamp, dirFromYawPitch, gauss, deg, lerp } from './utils.js';
import { SKINS, AGENTS, reloadSeconds } from './config.js';
import { curWeapon, moveSpeed, moveEntity, fireShot, meleeAttack, eyeH, eyePos, traceRay, applyDamage, rayWalls } from './combat.js';
import { useAbility, startCast, confirmCast, cancelCast, steerControlledUnit, castHint, aimPoint, smokePoint, AIM_RANGE, SCOUT_EQUIP } from './abilities.js';
import { groundAt } from "./map.js";
import { tracer, spawnSmoke, removeMesh } from './effects.js';
import { sfx } from './audio.js';
import { useNeonSlide } from './agentMechanics.js';

const P = {
  recoilPitch: 0, recoilYaw: 0, bloom: 0,
  vmKick: 0, bobT: 0,
  equipUntil: 0,
  lastMelee: 0,
  spectateIdx: 0,
};
export const playerView = P;

let vmGroup = null, vmGun = null;

let cursor = null;
// 半自动开枪后会清除 lmb，物理按键仍需等到 mouseup。
let primaryHeld=false;
export function releaseInput(keepLook=false){
  cursor = null;
  primaryHeld=false;
  if(G.smokeMode)G.smokeMode.primary=false;
  if(G.castMode){delete G.castMode.chargeFrom;G.castMode.primary=G.castMode.secondary=false;G.castMode.charge=0;}
  G.keys = {};
  G.hooks.radio?.(false);
  if(!keepLook) G.freeLook = false;
  G.pickupPressed = false;
  G.mouse.lmb = G.mouse.rmb = false;
  G.hooks.showBoard?.(false);
  if(G.player){
    G.player.scopeToggle = false;
    curWeapon(G.player).burst=0;
    if(G.player.channel) G.hooks.stopChannel?.(G.player);
  }
}

export function initPlayerInput(){
  G.hooks.releaseInput = releaseInput;
  G.hooks.clearView=()=>{
    vmGroup?.removeFromParent();
    if(vmGun)removeMesh(vmGun);
    vmGroup=vmGun=castRing=castArc=null;
    P.spectateIdx=P.bobT=P.lastMelee=0;
    follow.reset();obsFP=false;fallenFP=true;eyeY=null;
    G.hooks.resetAim();
  };
  G.hooks.resetAim = ()=>{
    P.recoilPitch=P.recoilYaw=P.bloom=P.vmKick=P.equipUntil=P.spectateIdx=0;
    follow.reset();eyeY=null;G.spectatingEnt=G.observerTarget=null;
  };
  const blocked = ()=> !G.match || G.match.phase==='over' || G.paused || G.buyOpen || G.menuOpen;
  // 锁定时逐事件读取原始位移，避免高速转身时重放上一帧的输入。
  document.addEventListener('pointerlockchange', ()=>{ cursor=null; });
  document.addEventListener('mouseleave', ()=>{ cursor=null; });
  window.addEventListener('mousemove', e=>{
    const p=G.player;
    if(blocked() || !p?.alive || !(G.locked || G.freeLook)){ cursor=null; return; }
    let dx=e.movementX, dy=e.movementY;
    if(!G.locked){
      const prev=cursor;
      cursor={x:e.clientX,y:e.clientY};
      if(!prev) return;
      dx=cursor.x-prev.x; dy=cursor.y-prev.y;
    }
    if(!Number.isFinite(dx+dy) || Math.abs(dx)>2048 || Math.abs(dy)>2048) return;
    const zoom=p.ads ? Math.tan(deg(G.camera.fov)/2)/Math.tan(deg(G.settings.fov)/2)*G.settings.adsMul : 1;
    const scale=sens()*zoom;
    p.yaw -= dx*scale;
    p.pitch = clamp(p.pitch-dy*scale,-1.55,1.55);
  });
  window.addEventListener('mousedown', e=>{
    if(blocked() || !(G.locked || G.freeLook)) return;
    if(!G.player?.alive){ P.spectateIdx++; return; }
    if(e.button===0)primaryHeld=true;
    if(G.smokeMode){
      if(e.button===0)G.smokeMode.primary=true;
      return;
    }
    // 狙击枪右键 = 切换开/关镜（不需要按住）
    if(e.button===2 && !G.castMode && !G.smokeMode && !G.controlMode){
      const wd = curWeapon(G.player).def;
      if(wd.ads?.scope) G.player.scopeToggle = !G.player.scopeToggle;
    }
    if(G.castMode && (e.button===0||e.button===2)){
      const cm=G.castMode;
      if(e.button===0 && isBolt(cm.def.type))cm.chargeFrom??=G.now;
      else if(e.button===0)cm.primary=true;
      else cm.secondary=true;
      return;
    }
    if(e.button===0) G.mouse.lmb = true;
    if(e.button===2) G.mouse.rmb = true;
  });
  window.addEventListener('mouseup', e=>{
    if(e.button===0) primaryHeld=G.mouse.lmb=false;
    if(e.button===2) G.mouse.rmb = false;
  });
  window.addEventListener('contextmenu', e=> e.preventDefault());
  window.addEventListener('keydown', e=>{
    if(e.defaultPrevented || blocked()) return;
    if(e.code==='Tab'){
      e.preventDefault();
      if(!e.repeat) G.hooks.showBoard?.(true);
      return;
    }
    if(G.freeLook && e.code.startsWith('Arrow')) e.preventDefault();
    if(e.repeat) return;
    if(G.observer){
      if(e.code==='Space'){ e.preventDefault(); P.spectateIdx++; }
      if(e.code==='KeyV') toggleObserverView();
      return;
    }
    const p = G.player;
    if(commandSource()){
      if(e.code==='KeyZ'){G.hooks.radio?.(!G.radioOpen);return;}
      const digit=/^(Digit|Numpad)([0-9])$/.exec(e.code);
      if(G.radioOpen && digit){
        e.preventDefault();
        if(G.hooks.order?.(+digit[2]))G.hooks.radio(false);
        return;
      }
      if(e.code==='KeyT'||/^Digit[4-7]$/.test(e.code)){
        if(G.hooks.order?.(e.code==='KeyT'?5:+digit[2]-3))G.hooks.radio?.(false);
        return;
      }
    }
    if(!p || p.channel==='downed')return;
    if(!p.alive){
      if(e.code==='Space'){e.preventDefault();P.spectateIdx++;return;}
      if(e.code==='KeyV'){toggleObserverView();return;}
      if(p.agent!=='clove' || !['KeyE','KeyX'].includes(e.code))return;
      G.hooks.radio?.(false);
    }
    if(e.code==='KeyC' && (primaryHeld || G.mouse.lmb || e.metaKey || e.isComposing))return;
    G.keys[e.code] = true;
    if(G.controlMode) return;
    if(e.code==='KeyF') G.pickupPressed = true;
    // 下烟模式中：用左键确认，其他按键取消
    if(G.smokeMode && G.smokeMode.agent === p && !G.mouse.lmb){
      if(e.code==='KeyC'||e.code==='KeyQ'||e.code==='KeyE'||e.code==='KeyX'||
         e.code==='Digit1'||e.code==='Digit2'||e.code==='Digit3'){
        cancelSmokeMode();
        return;
      }
    }
    // 装备式施法中：换武器键收回技能；技能键切换/收回
    if(G.castMode && G.castMode.ent === p){
      if(e.code==='Digit1'||e.code==='Digit2'||e.code==='Digit3'||e.code==='KeyR'){
        cancelCast();
      }
    }
    switch(e.code){
      case 'KeyG': G.hooks.drop?.(e.shiftKey); break;
      case 'KeyR': startReload(p); break;
      case 'Digit1': switchSlot(p,'primary'); break;
      case 'Digit2': switchSlot(p,'secondary'); break;
      case 'Digit3': switchSlot(p,'knife'); break;
      case 'KeyC': startCast(p,'c'); break;
      case 'KeyQ': startCast(p,'q'); break;
      case 'KeyE': startCast(p,'e'); break;
      case 'KeyX': if(G.castMode) cancelCast(); if(useAbility(p,'x')) buildViewModel(); break;
    }
    if(G.castMode || G.smokeMode || G.controlMode)G.mouse.lmb=G.mouse.rmb=false;
  });
  window.addEventListener('keyup', e=>{
    G.keys[e.code] = false;
    if(e.code==='Tab') G.hooks.showBoard?.(false);
  });
}

let skinMats = { body: null, accent: null };
function curSkin(){ return SKINS.find(s=>s.id===G.settings.skin) || SKINS[0]; }
export function playerTracerColor(){ return curSkin().tracer; }

function cancelSmokeMode(){
  if(!G.smokeMode) return;
  if(G.smokeMode.ring) removeMesh(G.smokeMode.ring);
  G.smokeMode = null;
}

// ---------- 装备式施法瞄准指示环 ----------
let castRing = null;
function ensureCastRing(){
  if(castRing) return castRing;
  castRing = new THREE.Mesh(new THREE.RingGeometry(.8,1,28),
    new THREE.MeshBasicMaterial({color:0x39d0c9, transparent:true, opacity:.85, side:THREE.DoubleSide, depthWrite:false}));
  castRing.rotation.x = -Math.PI/2;
  castRing.visible = false;
  G.scene.add(castRing);
  return castRing;
}
const ARC_N = 74;
let castArc = null;
function ensureCastArc(){
  if(castArc) return castArc;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ARC_N*3), 3));
  castArc = new THREE.Line(geo, new THREE.LineBasicMaterial({
    color:0x39d0c9, transparent:true, opacity:.8, blending:THREE.AdditiveBlending, depthWrite:false }));
  castArc.frustumCulled = false;
  castArc.visible = false;
  G.scene.add(castArc);
  return castArc;
}
function hideCastArc(){ if(castArc) castArc.visible = false; }
function updateCastArc(p,cm){
  const arc=ensureCastArc(),flight=makeProjectile(p,cm.def.type,cm);
  const points=arc.geometry.attributes.position;
  let count=0;
  for(;count<ARC_N;){
    points.setXYZ(count++,flight.pos.x,flight.pos.y,flight.pos.z);
    if(stepFlight(flight,.05))break;
  }
  arc.geometry.setDrawRange(0,count);
  points.needsUpdate=true;
  arc.material.color.setHex(cm.def.type==='shock'?0xffb54c:0x65ffdf);
  arc.visible=true;
}
function hideCastRing(){ if(castRing) castRing.visible = false; hideCastArc(); }
function updateCastRing(p, cm){
  if(cm.kind==='throw'){
    if(castRing)castRing.visible=false;
    updateCastArc(p,cm);return;
  }
  if(cm.def.type==='heal' || (SCOUT_EQUIP[cm.def.type] && cm.def.type!=='cypherSpycam')){
    hideCastRing();return;
  }
  if(cm.def.type==='yoruGatecrash' || cm.def.type==='yoruFakeout'){
    const foot=groundAt(p.pos.x,p.pos.z,p.pos.y);
    const dir=dirFromYawPitch(p.yaw,0);
    const arc=ensureCastArc(),points=arc.geometry.attributes.position;
    let n=0;
    for(;n<41;){
      points.setXYZ(n++,foot.x,foot.y+.09,foot.z);
      if(n===41 || !advanceGround(foot,dir,1))break;
    }
    arc.geometry.setDrawRange(0,n);
    points.needsUpdate=arc.visible=true;
    arc.material.color.setHex(0x79bcff);
    const marker=ensureCastRing();
    marker.rotation.set(-Math.PI/2,0,0);marker.scale.setScalar(.53);
    marker.position.copy(foot).y+=.1;marker.visible=true;
    return;
  }
  hideCastArc();
  const ring = ensureCastRing();
  const t = cm.def.type;
  const dir = dirFromYawPitch(p.yaw, p.pitch);
  const o = eyePos(p);
  const hx = -Math.sin(p.yaw), hz = -Math.cos(p.yaw);
  let pt, r = 1.2;
  const ground = (maxD)=>aimPoint(p,maxD);
  switch(t){
    case 'vectorGravity': pt=ground(AIM_RANGE[t]);r=4.5;break;
    case 'miksPulse': pt=ground(AIM_RANGE[t]);r=5;break;
    case 'quake':      pt = V3(p.pos.x+hx*7.5, 0, p.pos.z+hz*7.5); r = 3.2; break;
    case 'deadlockBarrier': case 'wall': pt = V3(p.pos.x+hx*4, 0, p.pos.z+hz*4); r = 2.6; break;
    case 'firewall':   pt = V3(p.pos.x+hx*5, 0, p.pos.z+hz*5); r = 1.4; break;
    case 'tripwire':   pt = ground(9); break;
    case 'turret':     pt = V3(p.pos.x+hx*1.4, 0, p.pos.z+hz*1.4); r = .9; break;
    case 'cage':       pt = ground(26); r = 3.4; break;
    case 'toxicSmoke': pt = ground(40); r = 3.8; break;
    case 'toxicWall':  pt = V3(p.pos.x+hx*6, 0, p.pos.z+hz*6); r = 1.4; break;
    case 'shadowStep': { const d = Math.min(rayWalls(o, dir, 9), 9)*.9; pt = o.clone().addScaledVector(dir, d); pt.y = 0; break; }
    case 'alarmBot':   pt = ground(8); r = 1; break;
    case 'stimBeacon': pt = V3(p.pos.x+hx*1.2, 0, p.pos.z+hz*1.2); r = 5.5; break;
    case 'paranoia': case 'wallFlash': case 'stunWave':
      pt = V3(p.pos.x+hx*6, 0, p.pos.z+hz*6); r = 1.6; break;
    default: pt = ground(AIM_RANGE[t]||25); break;
  }
  const barrier=t==='wall'||t==='deadlockBarrier';
  ring.rotation.set(-Math.PI/2,0,barrier?p.yaw+cm.rotation:0,'YXZ');
  ring.scale.set(r,barrier?.32:r,1);
  if(!AIM_RANGE[t] || t==='deadlockBarrier')pt=groundAt(pt.x,pt.z,p.pos.y+.35);
  ring.position.copy(pt).y+=.1;
  ring.visible = true;
}

export function switchSlot(p, slot){
  if(p.knifeUlt>0 || p.channel) return;
  if(slot==='primary' && (!p.weapons.primary || G.now<p.abilityState.primaryDisabledUntil)) return;
  p.scopeToggle = false;
  if(p.slot === slot) return;
  curWeapon(p).burst=0;
  p.slot = slot;
  const w = curWeapon(p);
  w.reloadEnd = 0;
  P.equipUntil = G.now + .45;
  P.recoilPitch = P.recoilYaw = P.bloom = 0;
  sfx.equip();
  buildViewModel();
}

export function startReload(p){
  const w = curWeapon(p);
  if(w.def.cat==='melee' || w.reloadEnd > G.now) return;
  if(w.ammo >= w.def.mag || w.reserve <= 0) return;
  w.reloadEnd = G.now + reloadSeconds(w);
  sfx.reload();
}

function finishReload(w){
  const need = w.def.mag - w.ammo;
  const take = Math.min(need, w.reserve);
  w.ammo += take; w.reserve -= take;
}

// ---------------- view model ----------------
export function buildViewModel(){
  const p = G.player; if(!p) return;
  if(!vmGroup){
    vmGroup = new THREE.Group();
    G.camera.add(vmGroup);
  }
  if(vmGun)removeMesh(vmGun);
  const w = curWeapon(p);
  const g = new THREE.Group();
  const sk = curSkin();
  const dark = new THREE.MeshStandardMaterial({color:sk.body, roughness:.55, metalness:.25});
  const accent = new THREE.MeshStandardMaterial({
    color: p.knifeUlt>0 ? 0x7fd0d4 : sk.accent, roughness:.4, metalness:.35,
    emissive: sk.glow, emissiveIntensity: sk.glow ? .55 : 0,
  });
  skinMats = { body: dark, accent };
  const mode=G.castMode?.ent===p?'cast':p.rocketUlt>0?'launcher':w.def.cat==='melee'||p.knifeUlt>0?'blade':'gun';
  const t=G.castMode?.def.type;
  const hue=t==='shock'?0xffae45:t==='recon'?0x4df9ff:AGENTS[p.agent].color;
  viewEquipment(g,w,dark,accent,mode,hue,LAUNCH[t]?.[0]||SCOUT_EQUIP[t]||t);
  vmGun = g;
  vmGroup.add(g);
}

// ---------------- update ----------------
export function updatePlayer(dt){
  const p = G.player;
  if(!p) return;
  if(!p.alive){ hideCastRing(); eyeY=null; updateObserver(dt); return; }
  G.observerTarget=G.spectatingEnt=null;
  follow.reset();
  if(G.freeLook){
    const speed = dt * 2.3 * G.settings.sensMul;
    const axis = (a,b)=>(G.keys[a]?1:0)-(G.keys[b]?1:0);
    p.yaw += speed * axis('ArrowLeft','ArrowRight');
    p.pitch = clamp(p.pitch + speed * axis('ArrowUp','ArrowDown'), -1.55, 1.55);
  }
  if(steerControlledUnit(p,dt)){
    eyeY=null;
    if(vmGroup)vmGroup.visible=false;
    hideCastRing();return;
  }
  if(p.slot==='primary' && G.now<p.abilityState.primaryDisabledUntil) switchSlot(p,'secondary');
  const phase = G.match?.phase;
  const canMove = phase==='buy' || phase==='live' || phase==='planted' || phase==='end';

  p.crouch = !!(G.keys.ControlLeft || G.keys.ControlRight || G.now<p.abilityState.gravnetUntil);
  p.walking = !!(G.keys.ShiftLeft || G.keys.ShiftRight);
  {
    const wd = curWeapon(p).def;
    p.ads = !G.castMode && wd.cat!=='melee' && wd.id!=='classic' && wd.id!=='shorty' && p.knifeUlt<=0 &&
      (wd.ads?.scope ? p.scopeToggle : G.mouse.rmb);
  }

  // movement intent
  let fx = 0, fz = 0;
  if(G.keys['KeyW']) fz -= 1;
  if(G.keys['KeyS']) fz += 1;
  if(G.keys['KeyA']) fx -= 1;
  if(G.keys['KeyD']) fx += 1;
  const spd = canMove ? moveSpeed(p) : 0;
  const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
  let wx = (-sy*-fz + cy*fx), wz = (-cy*-fz - sy*fx);
  const l = Math.hypot(wx,wz);
  if(l>0){ wx/=l; wz/=l; }
  let dashing = G.now < p.dashUntil;
  if(p.agent==='neon'&&p.abilityState.neonSprinting&&p.crouch&&l>0&&p.grounded&&useNeonSlide(p)){
    p.vel.x=wx*15;p.vel.z=wz*15;p.dashUntil=G.now+.45;dashing=true;
  }
  if(!dashing){
    // 地面：加速 60 / 松键急停 92（CS 式急停手感，配合首发精准）；空中弱操控
    const hasInput = l > 0;
    const accel = p.grounded ? (hasInput ? 60 : 92) : 11;
    p.vel.x = approach(p.vel.x, wx*spd, accel*dt);
    p.vel.z = approach(p.vel.z, wz*spd, accel*dt);
  }
  if(canMove && G.keys['Space'] && p.grounded && !p.channel && !(G.now<p.abilityState.gravnetUntil)){
    p.vel.y = 5.6; p.grounded = false;
  }
  // Jett被动：空中按住空格滑翔（缓降）
  p.glide = p.agent==='jett' && !p.grounded && !!G.keys['Space'] && canMove;
  moveEntity(p, dt);

  // footsteps
  const hspd = Math.hypot(p.vel.x, p.vel.z);
  if(p.grounded && hspd > 2){
    p.stepAcc += hspd*dt;
    const stride = p.walking||p.crouch ? 3.4 : 2.6;
    if(p.stepAcc > stride){ p.stepAcc = 0; if(!p.walking && !p.crouch) sfx.step(0); G.hooks.noise?.(p.pos, p, !p.walking&&!p.crouch); }
  }

  // weapon logic
  const w = curWeapon(p);
  if(w.reloadEnd && G.now >= w.reloadEnd){ finishReload(w); w.reloadEnd = 0; }

  // 装备式施法（拿在手上）：左键释放 / 右键低抛或收回
  if(G.castMode && G.castMode.ent === p){
    const cm = G.castMode;
    const phOk = phase==='live' || phase==='planted';
    if(!phOk || G.now > cm.until || !p.alive || G.now<p.suppressedUntil){
      cancelCast();hideCastRing();
    }else{
      const type=cm.def.type,bolt=isBolt(type),active=G.locked||G.freeLook;
      const left=active && cm.primary,right=active && cm.secondary;
      cm.primary=cm.secondary=false;
      if(cm.chargeFrom!=null)cm.charge=clamp((G.now-cm.chargeFrom)/.85,0,1);
      if(right && (bolt||type==='wall'||type==='deadlockBarrier')){
        if(bolt)cm.bounces=(cm.bounces+1)%3;
        else cm.rotation=(cm.rotation+Math.PI/4)%Math.PI;
        G.mouse.rmb=false;G.hooks.hudMsg?.(castHint(cm));
      }else if(active && (bolt?cm.chargeFrom!=null && !primaryHeld:left||right)){
        G.mouse.lmb=G.mouse.rmb=false;
        if(right && cm.kind!=='throw' && !['heal','miksPulse','yoruFakeout','yoruGatecrash'].includes(type))cancelCast();
        else{confirmCast(right);P.equipUntil=G.now+.24;}
        hideCastRing();
      }
      if(G.castMode)updateCastRing(p,cm);
    }
  } else hideCastRing();

  const canShoot = (phase==='live'||phase==='planted') && !p.channel && !(G.now<p.abilityState.dismissUntil) && G.now > P.equipUntil && !G.buyOpen && (G.locked || G.freeLook) && !G.menuOpen && !G.castMode && !G.smokeMode;
  const fan = w.id==='classic' && G.mouse.rmb && !p.knifeUlt && !p.arrowUlt && !p.rocketUlt;
  if(!canShoot || w.reloadEnd || !w.ammo) w.burst=0;
  if(canShoot && (G.mouse.lmb || fan || w.burst>0)){
    if(G.now<(p.abilityState?.overdriveUntil||0)&&(p.resources?.energy||0)>0){
      if(G.now>=w.nextFire){
        w.nextFire=G.now+.1;p.resources.energy=Math.max(0,p.resources.energy-2);
        const dir=dirFromYawPitch(p.yaw,p.pitch);
        fireShot(p,dir,{name:'Overdrive',cat:'ult',dmg:{0:{h:54,b:18,l:15}},pellets:1},deg(.08),{sndCat:'ult',color:0x58b8ff});
      }
    } else if(p.knifeUlt > 0){
      if(G.now >= w.nextFire){
        w.nextFire = G.now + .33;
        const dir = dirFromYawPitch(p.yaw, p.pitch);
        const kills=p.kills;
        fireShot(p, dir, {name:'锋刃', cat:'ult', dmg:{0:{h:150,b:50,l:50}}, pellets:1}, deg(.15), {sndCat:'ult', color:playerTracerColor()});
        if(p.kills===kills)p.knifeUlt--;
        P.vmKick = .05;
        if(p.knifeUlt<=0){ p.slot='knife'; buildViewModel(); }
      }
    } else if(p.arrowUlt > 0){
      if(G.now >= w.nextFire){
        w.nextFire = G.now + .8;
        // 穿墙能量矢：只检测实体命中
        const dir = dirFromYawPitch(p.yaw, p.pitch);
        const o = eyePos(p);
        let bestD = 200, bestEnt = null, bestPart = null;
        for(const e of G.ents){
          if(e===p || !e.alive) continue;
          const hit = traceThroughWalls(o, dir, e);
          if(hit && hit.d < bestD){ bestD = hit.d; bestEnt = e; bestPart = hit.part; }
        }
        const end = o.clone().addScaledVector(dir, bestEnt?bestD:60);
        tracer(o.clone().addScaledVector(dir,1.2), end, 0x80c0ff);
        sfx.shot('ult', 0);
        if(bestEnt){
          applyDamage(bestEnt, bestPart==='h'?180:90, p, '猎杀之矢', bestPart);
          G.hooks.hitmarker?.(bestPart==='h', false);
        }
        p.arrowUlt--;
        P.vmKick = .09;
        if(p.arrowUlt<=0) buildViewModel();
      }
    } else if(p.rocketUlt > 0){
      if(G.now >= w.nextFire){
        w.nextFire = G.now + .9;
        const dir = dirFromYawPitch(p.yaw, p.pitch);
        const o = eyePos(p);
        G.projectiles.push({ type:'rocket', owner:p, pos:o.clone().addScaledVector(dir,.8),
          vel: dir.clone().multiplyScalar(26).add(V3(0,.4,0)), born:G.now });
        sfx.shot('ult', 0);
        p.rocketUlt--;
        P.vmKick = .14;
        G.mouse.lmb = false;
        if(p.rocketUlt<=0) buildViewModel();
      }
    } else if(w.def.cat==='melee'){
      if(G.now - P.lastMelee > .45){ P.lastMelee = G.now; meleeAttack(p, false); P.vmKick = .09; }
    } else if(G.now >= w.nextFire && !w.reloadEnd){
      if(w.ammo <= 0){
        sfx.dryfire(); w.nextFire = G.now + .25;
        if(w.reserve>0) startReload(p);
      } else {
        if(w.id==='bulldog' && p.ads && !w.burst) w.burst=3;
        shootPlayer(p, w, fan);
        if(fan){ G.mouse.rmb=false; w.nextFire=G.now+.48; }
        if(w.burst>0) w.nextFire=G.now+(--w.burst ? .06 : .32);
        if(w.def.ads?.scope && !(w.id==='outlaw' && w.ammo)){ p.scopeToggle=false; p.ads=false; }
        if(!w.def.alt) G.mouse.lmb = false; // semi-auto: require re-click
      }
    }
  }
  if(G.mouse.rmb && w.def.cat==='melee' && canShoot && G.now - P.lastMelee > .8){
    P.lastMelee = G.now; meleeAttack(p, true); P.vmKick = .13; G.mouse.rmb = false;
  }

  if((p.slot==='hunter'||p.slot==='tour') && !w.ammo){
    switchSlot(p,p.weapons.primary && !(G.now<p.abilityState.primaryDisabledUntil)?'primary':'secondary');
  }
  // 只累计越过恢复延迟的时间，低帧率也保留连射间的后坐力。
  const rest = clamp(G.now - w.lastShot - .12, 0, dt);
  const decay = w.def.recoil.decay || 30;
  P.recoilPitch = approach(P.recoilPitch, 0, decay*12*rest);
  P.recoilYaw = approach(P.recoilYaw, 0, decay*5*rest);
  P.bloom = approach(P.bloom, 0, 6*rest);
  P.vmKick = approach(P.vmKick, 0, .5*dt);

  // interact (plant/defuse)
  G.hooks.interactTick?.(p, dt);
  G.pickupPressed = false;

  // 下烟模式（Omen · 原版幽影式）：瞄准指针可越过墙体投至远处地面，左键投放
  if(G.smokeMode){
    const sm = G.smokeMode;
    if(G.now>sm.until || G.now<p.suppressedUntil || !['live','planted'].includes(phase)){ cancelSmokeMode(); }
    else {
      const pt = smokePoint(p);
      if(!sm.ring){
        sm.ring = new THREE.Mesh(new THREE.RingGeometry(4.3,4.5,32),
          new THREE.MeshBasicMaterial({color:0x39d0c9, transparent:true, opacity:.85, side:THREE.DoubleSide, depthWrite:false}));
        sm.ring.rotation.x = -Math.PI/2;
        G.scene.add(sm.ring);
      }
      sm.ring.position.copy(pt).y += .06;
      if(sm.primary){
        sm.primary=false;
        spawnSmoke(pt, 4.5, 15);   // Omen烟 15s（原版）
        const ent = sm.agent;
        if(sm.key==='e' && !ent.abCd.e) ent.abCd.e=G.now+sm.cd;
        ent.ab[sm.key].n--;P.equipUntil=G.now+.24;
        G.hooks.refreshBuy?.();
        sfx.smokePop(pt.distanceTo(p.pos));
        removeMesh(sm.ring);
        G.smokeMode = null;
      }
    }
  }

  updateCamera(p, dt);
}

import { hitSpheres } from './combat.js';
import { raySphere } from './utils.js';
function traceThroughWalls(o, dir, e){
  let best = null;
  for(const s of hitSpheres(e)){
    const d = raySphere(o, dir, s.c, s.r, 200);
    if(d < 200 && (!best || d < best.d)) best = { d, part: s.part };
  }
  return best;
}

function shootPlayer(p, w, fan){
  const rounds=fan ? Math.min(w.ammo,3) : 1;
  w.ammo-=rounds;
  if(w.id==='headhunter') p.ab.q.n=w.ammo;
  // 连发计数恢复期与射速挂钩：点射间稍作停顿即可找回首发精准
  const recover = clamp(w.def.fi * 1.9, .22, .5);
  if(G.now - w.lastShot > recover) w.shots = 0;
  w.shots++;
  w.lastShot = G.now;
  w.nextFire = G.now + w.def.fi * (G.now < p.stimUntil ? .85 : 1);

  const ads = p.ads, adsDef = w.def.ads;
  const hspd = Math.hypot(p.vel.x, p.vel.z);
  // 移动死区：急停/微调步不惩罚精度（无畏契约式急停开枪）
  const moveFactor = clamp((hspd - 1.1)/4.9, 0, 1);
  let spread = w.def.spread.base + moveFactor*w.def.spread.mv*2.6 + P.bloom;
  if(ads) spread *= adsDef.spread ?? .6;
  if(p.crouch) spread *= .75;
  if(!p.grounded) spread *= 3;
  if(G.now < p.dazeUntil) spread *= 1.8;
  // 首发精准（无畏契约式）：站稳时前几发几乎必中准星
  const firstN = w.def.cat==='sniper' ? 1 : 3;
  const onCross = w.shots <= firstN && !w.def.pellets;
  const steady = p.grounded && moveFactor < .3;
  if(onCross && steady) spread *= [.03, .14, .32][w.shots-1] ?? 1;
  const spreadRad = deg(spread);

  // 后座偏移：前几发弹道贴合准星实际显示位置（所见即所得），之后按完整后座上跳
  const vis = visualRecoil();   // 与相机视觉后座量一致
  const recScale = ads ? (adsDef.recoil ?? .7) : 1;
  const yawOff = onCross ? 0 : deg(P.recoilYaw*.01) * recScale;
  const pitchOff = onCross ? vis : deg(P.recoilPitch*.01) * recScale;

  const dir = dirFromYawPitch(p.yaw, p.pitch);
  fireShot(p, dir, fan ? {...w.def,pellets:rounds} : w.def, fan ? deg(4) : spreadRad, {yawOff, pitchOff, color: playerTracerColor()});

  // build up recoil
  const rec = w.def.recoil;
  P.recoilPitch = Math.min(rec.cap, P.recoilPitch + rec.perShot*(1 + w.shots*.06));
  P.recoilYaw += (Math.sin(w.shots*.9) + gauss()*.4) * rec.wander;
  P.bloom = Math.min(2.8, P.bloom + w.def.spread.bloom * (w.shots<=firstN ? .12 : .2));
  P.vmKick = Math.min(.12, P.vmKick + .035);
}

function approach(v, target, amt){
  if(v < target) return Math.min(target, v+amt);
  return Math.max(target, v-amt);
}

let eyeY=null;
function visualRecoil(){return G.settings.calm?0:deg(P.recoilPitch*.01)*.5;}

function updateCamera(p, dt){
  const cam = G.camera;
  const height=p.pos.y+eyeH(p);
  const calm=G.settings.calm;
  eyeY=calm && eyeY!==null && Math.abs(height-eyeY)<.65 && p.grounded
    ?lerp(eyeY,height,damping(18,dt)):height;
  cam.position.set(p.pos.x,eyeY,p.pos.z);
  const hspd = Math.hypot(p.vel.x,p.vel.z);
  if(p.grounded && hspd>1) P.bobT += dt*hspd*1.7; 
  cam.rotation.order = 'YXZ';
  const visRecoil = visualRecoil();
  cam.rotation.y = p.yaw;                 // 不再叠加水平后座晃动，视角只随鼠标转动
  cam.rotation.x = p.pitch + visRecoil;
  cam.rotation.z = 0;

  // FOV / ADS
  const w = curWeapon(p);
  const targetFov = p.ads && w.def.ads.fov ? w.def.ads.fov : G.settings.fov;
  cam.fov = lerp(cam.fov,targetFov,damping(calm?10:16,dt));
  cam.updateProjectionMatrix();

  // view model
  if(vmGroup){
    const sk = curSkin();
    if(sk.rainbow && skinMats.accent){
      skinMats.accent.color.setHSL((G.now*.12)%1, .7, .6);
      skinMats.accent.emissive.setHSL((G.now*.12+.5)%1, .8, .3);
    }
    const vm = G.castMode?{x:.18,y:-.154,z:-.345,rot:[0,0,0]}:w.def.vm;
    const scoped = p.ads && w.def.ads.scope;
    vmGroup.visible = !scoped;
    const tx = p.ads ? 0 : vm.x;
    const ty = (p.ads ? -.12 : vm.y) + (calm?0:Math.sin(P.bobT)*.004*(p.ads?.2:1));
    const kick=P.vmKick*(calm?.38:1);
    const tz = vm.z + kick;
    vmGroup.position.lerp(V3(tx,ty,tz), Math.min(1, dt*18));
    if(vmGun){
      vmGun.rotation.x = vm.rot[0]*(p.ads?0:1) + kick*1.4;
      vmGun.rotation.z = vm.rot[2]*(p.ads?0:1);
      const rl = w.reloadEnd > G.now;
      vmGun.position.y = rl ? -0.12 - Math.sin((w.reloadEnd-G.now)*6)*.03 : 0;
      vmGun.rotation.x += rl ? .5 : 0;
    }
  }
}

const follow=new FollowView();
let obsFP=false,fallenFP=true;
export function toggleObserverView(){
  const first=G.observer?(obsFP=!obsFP):(fallenFP=!fallenFP);
  G.hooks.hudMsg?.(first?'第一人称观战 · V 切换':'第三人称观战 · V 切换');
}

export function updateObserver(dt){
  const cam=G.camera,first=G.observer?obsFP:fallenFP;
  const alive=G.ents.filter(e=>e.alive && e.channel!=='downed' && (G.observer||e.team===G.player.team));
  const t=selectTarget(alive,G.observerTarget,P.spectateIdx);
  P.spectateIdx=0;
  G.observerTarget=t;
  G.spectatingEnt=first?t:null;
  if(t){
    follow.update(cam,t,first,dt,G.settings.calm,rayWalls);
  }else if(follow.target){
    follow.reset();
  }else if(G.observer){
    cam.position.set(0,42,12);
    cam.rotation.set(-1.25,0,0,'YXZ');
  }
  cam.fov=G.settings.fov;
  cam.updateProjectionMatrix();
  if(vmGroup)vmGroup.visible=false;
}
