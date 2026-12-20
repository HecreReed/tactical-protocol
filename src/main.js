import * as THREE from 'three';
import { G } from './state.js';
import { levelAt,buildMap, clearTextureCache } from './map.js';
import { clearRoundFX, initFX, updateFX, pulseBarriers } from './effects.js';
import { initAudio } from './audio.js';
import { initHUD, showAgentSelect, updateHUD, renderMinimapStatic, showLockHint, setBuyOpen } from './hud.js';
import { playerView, releaseInput, initPlayerInput, updatePlayer, buildViewModel, updateObserver } from './player.js';
import { updateBots } from './bots.js';
import { startMatch, updateGame } from './game.js';
import { updateProjectiles, tickHealAndZones, updateDeployables } from './abilities.js';
import { warmUpFX } from './effects.js';

let started = false;
let sun = null;

function initThree(){
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference:'high-performance' });
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;   // 阴影半频更新（性能优化，视觉几乎无差）
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  document.getElementById('app').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fb8c8);

  const camera = new THREE.PerspectiveCamera(G.settings.fov, innerWidth/innerHeight, .08, 400);
  camera.position.set(0, 1.6, 32);
  scene.add(camera);

  G.renderer = renderer;
  G.scene = scene;
  G.camera = camera;

  window.addEventListener('resize', ()=>{
    camera.aspect = innerWidth/innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    if(G.paused && G.match)renderer.render(scene,camera);
  });

  G.hooks.applyGraphics = applyGraphics;
  G.hooks.rebuildViewModel = buildViewModel;
}

function buildLights(md){
  // 环境光：清冷阴影 + 暖色地面反射，营造 Valorant 式高对比
  const night=md.id==='chongqing'||md.id==='zx';
  const hemi = new THREE.HemisphereLight(md.sky.hemi[0],night?md.sky.hemi[1]:0xaf9d92,night?1.25:1.55);
  G.scene.add(hemi);

  // 主光源：强方向光，锐利阴影
  sun = new THREE.DirectionalLight(md.sky.sun,night?1.45:2.2);
  sun.position.set(md.sky.sunPos[0], md.sky.sunPos[1], md.sky.sunPos[2]);
  sun.castShadow = true;
  sun.shadow.camera.left = -100; sun.shadow.camera.right = 100;
  sun.shadow.camera.top = 100; sun.shadow.camera.bottom = -100;
  sun.shadow.camera.near = 10; sun.shadow.camera.far = 380;
  sun.shadow.bias = -0.00045;
  sun.shadow.normalBias = 0.02;
  G.scene.add(sun);
  G.sun = sun;

  // 反向补光：勾出角色轮廓，减弱纯黑阴影
  const fill = new THREE.DirectionalLight(0xc0dfff, 0.68);
  fill.position.set(-md.sky.sunPos[0]*.7, 35, -md.sky.sunPos[2]*.7);
  G.scene.add(fill);

  // 顶部漫射：模拟天空漫反射，柔化暗部
  const skyFill = new THREE.DirectionalLight(md.sky.mid, 0.35);
  skyFill.position.set(0, 60, 0);
  G.scene.add(skyFill);

  applyGraphics();
}

function applyGraphics(){
  const s = G.settings;
  if(sun){
    sun.castShadow = s.shadows !== 'off';
    const size = s.shadows === 'high' ? 1536 : (s.shadows==='low'?1024:0);
    if(size && sun.shadow.mapSize.x !== size){
      sun.shadow.mapSize.set(size, size);
      if(sun.shadow.map){ sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
  }
  for(const obj of G.scene.children) if(obj.userData.detail) obj.visible=s.quality!=='low';
  G.renderer.setPixelRatio(s.quality==='high' ? Math.min(devicePixelRatio,1.75) : 1);
  G.renderer.toneMappingExposure = s.quality==='high' ? 1.15 : 1.05;
  if(G.camera && !G.player?.ads){
    G.camera.fov = s.fov;
    G.camera.updateProjectionMatrix();
  }
}

function initPointerLock(){
  const el = G.renderer.domElement;
  function pause(){
    if(!started || G.paused || G.match.phase==='over') return;
    releaseInput();
    G.paused = true;
    document.exitPointerLock?.();
    showLockHint(true);
  }
  function allowFreeLook(){
    if(!started || G.observer || G.locked || G.freeLook || G.paused || G.buyOpen || G.menuOpen) return;
    G.freeLook = true;
    G.hooks.hudMsg?.('未锁定鼠标 · 可用方向键转向 · Esc 暂停');
  }
  async function request(){
    if(!started || G.buyOpen || G.menuOpen || G.observer || G.locked || G.paused || G.match.phase==='over') return;
    try {
      await el.requestPointerLock({unadjustedMovement:true});
    } catch {
      try { await el.requestPointerLock(); }
      catch { allowFreeLook(); }
    }
  }
  function resume(lock=true){
    if(!G.paused) return;
    G.paused = false;
    last = performance.now();
    showLockHint(false);
    if(lock)request();
  }
  G.hooks.resume=resume;
  G.hooks.requestLock = request;
  G.hooks.pause = pause;
  el.addEventListener('click', ()=>{ if(!G.freeLook) request(); });
  document.addEventListener('pointerlockerror', allowFreeLook);
  document.querySelector('#lockHint .enterBtn').addEventListener('click', resume);
  document.addEventListener('pointerlockchange', ()=>{
    const wasLocked=G.locked;
    G.locked = document.pointerLockElement === el;
    if(G.locked) G.freeLook = false;
    if(wasLocked && !G.locked && !G.buyOpen && !G.menuOpen) pause();
    if(G.locked && (!started || G.observer || G.paused || G.buyOpen || G.menuOpen)) document.exitPointerLock?.();
  });
  window.addEventListener('keydown', e=>{
    if(!e.defaultPrevented && !e.repeat && e.code==='KeyP'){
      if(G.paused) resume(); else pause();
    }
  });
  window.addEventListener('blur', pause);
  document.addEventListener('visibilitychange', ()=>{ if(document.hidden) pause(); });
}

let last = performance.now(), frameNo = 0;
function stepFrame(dt){
  if(!started || G.paused || G.match.phase==='over') return;
  G.dt=dt;
  G.now+=dt;
  if((++frameNo&1)===0)G.renderer.shadowMap.needsUpdate=true;
  updateGame(dt);
  if(G.player)updatePlayer(dt);else if(G.observer)updateObserver(dt);
  if(!G.match.training)updateBots(dt);
  if(G.match.phase==='live' || G.match.phase==='planted'){
    updateProjectiles(dt);
    updateDeployables(dt);
    tickHealAndZones(dt);
  }
  G.scene.userData.transit?.(G.now);
  updateFX(dt);pulseBarriers();updateHUD();
}

function loop(){
  requestAnimationFrame(loop);
  const nowMs = performance.now();
  const dt = Math.min((nowMs-last)/1000,.25);
  last = nowMs;
  if(!started || G.paused || G.match.phase==='over') return;
  // 低帧率时分步推进，让移动、拆包和倒计时使用同一时钟。
  const steps = Math.ceil(dt/.04);
  for(let i=0;i<steps;i++) stepFrame(dt/steps);
  G.renderer.render(G.scene, G.camera);
}

window.advanceTime = (ms,render=true) => {
  if(!Number.isFinite(ms) || ms<=0 || G.paused) return;
  const steps=Math.ceil(ms*60/1000);
  for(let i=0;i<steps;i++) stepFrame(ms/1000/steps);
  if(render)G.renderer?.render(G.scene,G.camera);
  last = performance.now();
};

window.render_game_to_text = () => {
  const player=G.player;
  const spike=G.match?.spike;
  const spikePos=spike?.carrier?.pos || spike?.pos;
  const payload={
    coordinateSystem:'x east-west, y up, z north-south; positions are world meters',
    mode:G.match?.training?'training':G.match?.phase||'agent-select',map:G.map?.id||null,
    floor:G.map?.data.levels && player?levelAt(player.pos.y).label:null,
    allySide:G.match?.allySide||null,radio:G.radioOpen,order:G.match?.directive?.label||null,
    paused:G.paused,buyOpen:G.buyOpen,menuOpen:G.menuOpen,locked:G.locked,freeLook:G.freeLook,
    remaining:G.match?.training?null:Math.max(0,+((G.match?.tPhase||0)-G.now).toFixed(2)),
    observer:G.observerTarget?{id:G.observerTarget.id,firstPerson:!!G.spectatingEnt}:null,
    target:G.match?.target,score:G.match?.score||null,round:G.match?.round||0,time:G.now,
    spike:spike?{state:spike.state,site:spike.site,
      carrier:spike.carrier?.id||null,actor:spike.actor?.id||null,
      plant:spike.prog,defuse:spike.defProg,
      x:+spikePos.x.toFixed(1),y:+spikePos.y.toFixed(1),z:+spikePos.z.toFixed(1),
      timeLeft:G.match.phase==='planted'?Math.max(0,+(spike.explodeAt-G.now).toFixed(1)):0}:null,
    player:player?{id:player.id,yaw:player.yaw,pitch:player.pitch,recoil:playerView.recoilPitch,bloom:playerView.bloom,channel:player.channel,money:player.money,slot:player.slot,
      weapon:player.weapons[player.slot]?.id,ammo:player.weapons[player.slot]?.ammo,
      reserve:player.weapons[player.slot]?.reserve,agent:player.agent,alive:player.alive,hp:Math.round(player.hp),armor:player.armor,
      position:{x:+player.pos.x.toFixed(2),y:+player.pos.y.toFixed(2),z:+player.pos.z.toFixed(2)},
      velocity:{x:+player.vel.x.toFixed(2),y:+player.vel.y.toFixed(2),z:+player.vel.z.toFixed(2)},
      abilities:Object.fromEntries(Object.entries(player.ab).map(([key,value])=>[key,{name:value.def.name,charges:value.n,cooldown:key==='e'?Math.max(0,+(player.abCd.e-G.now).toFixed(2)):0}])),
      resources:{...player.resources,globules:player.resources.globules && Object.keys(player.resources.globules)}}:null,
    controlMode:G.controlMode?{type:G.controlMode.unit?.scoutType||G.controlMode.unit?.type,until:G.controlMode.until}:null,
    entities:G.ents.filter(e=>e.alive).map(e=>({id:e.id,team:e.team,agent:e.agent,hp:Math.round(e.hp),
      x:+e.pos.x.toFixed(1),y:+e.pos.y.toFixed(1),z:+e.pos.z.toFixed(1),
      ai:e.ai?{state:e.ai.state,role:e.ai.teamRole,lane:e.ai.lane,
        goal:e.ai.goal?{x:+e.ai.goal.x.toFixed(1),y:+e.ai.goal.y.toFixed(1),z:+e.ai.goal.z.toFixed(1)}:null,
        pathIndex:e.ai.pathI,pathLength:e.ai.path.length,stuck:+(e.ai.stuckT||0).toFixed(2),
        contact:+(e.ai.contactMemory?.confidence||0).toFixed(2),targetId:e.ai.target?.id||null,
        channel:e.channel||null}:null})),
    training:G.match?.training?{kills:player.kills,damage:player.stats.damage,heads:player.stats.heads}:null,
    equipped:G.castMode?.def.type||null,
    utilities:G.utilities.items.map(u=>({id:u.id,type:u.type,team:u.team,hp:u.hp,active:u.active,
      position:u.foot||u.pos})),
  };
  return JSON.stringify(payload);
};

function boot(){
  initThree();
  initFX(G.scene);
  initHUD();
  initPlayerInput();
  initPointerLock();

  function play(mapId,agentKey,observer,training=false){
    if(started)return;
    initAudio();
    buildMap(G.scene, mapId);
    buildLights(G.map.data);
    renderMinimapStatic();
    warmUpFX();
    startMatch(agentKey, observer,training);
    last = performance.now();
    started = true;
    if(!observer) setBuyOpen(true);
    if(observer) G.hooks.hudMsg?.('空格 切换目标 · V 切换视角 · P 暂停');
  }
  showAgentSelect(play);
  G.hooks.resetMatch=mode=>{
    const args=[G.map.id,G.player?.agent,G.observer,G.match.training];
    started=false;
    releaseInput();
    document.exitPointerLock?.();
    clearRoundFX();
    G.hooks.clearView();
    G.hooks.resetHUD(mode);
    const resources=new Set();
    G.scene.traverse(obj=>{
      if(obj.isInstancedMesh)resources.add(obj);
      if(obj.geometry && !obj.isSprite)resources.add(obj.geometry);
      if(obj.material){
        resources.add(obj.material);
        if(obj.material.map)resources.add(obj.material.map);
      }
    });
    for(const obj of resources)obj.dispose();
    clearTextureCache();
    sun?.shadow.dispose(); sun=null;
    delete G.scene.userData.transit;
    G.scene.clear();G.scene.add(G.camera);initFX(G.scene);
    Object.assign(G,{ents:[],player:null,match:null,map:null,colGrid:null,colliders:[],observer:false,
      observerTarget:null,spectatingEnt:null,paused:false,buyOpen:false,menuOpen:false,locked:false,
      lastReport:null,report:null,now:0,sun:null});
    if(mode==='restart')play(...args);
  };

  loop();
}

boot();

// 浏览器回归测试与实机共用同一份状态和逻辑。
export {G,playerView};
export {makeWeapon,applyDamage} from './combat.js';
export {targetRing,spawnDrop} from './effects.js';
export {startRound} from './game.js';
