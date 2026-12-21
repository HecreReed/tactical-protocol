import {floorPlan,previewFloors} from './floorPlan.js';
import {resetTraining,trainAs,trainWeapon} from './training.js';
import {standings} from './matchStats.js';
import {canClovePostDeathCast} from './agentMechanics.js';
import { commandSource, orders } from './radio.js';
import { G, saveSettings } from './state.js';
import { reloadSeconds,WEAPONS, AGENTS, SKINS, DIFFICULTIES, L_ARMOR_COST, H_ARMOR_COST } from './config.js';
import { MAPS, levelAt,bridgeAt,tacticalPoint, inAnyOpen, snapToNav, WORLD } from './map.js';
import { playerView } from "./player.js";
import { yawTo, fmtTime, clamp, dist2d, V3 } from './utils.js';
import { curWeapon, eyePos, losBlocked } from './combat.js';
import { DEFUSE_SECONDS, PLANT_SECONDS } from './objective.js';
import { scheduleAbilityEvent } from './abilityCore.js';
import { supplyWeapon,weaponRefund, armorRefund, tryBuyWeapon, tryBuyArmor, trySellWeapon, trySellArmor, sideOf } from './game.js';
import { confirmTargets,buyAbility, sellAbility, canRecast } from './abilities.js';
import { removeMesh,spawnSmoke, targetRing } from './effects.js';
import { abilityIcon } from './icons.js';
import { sfx, setVolume } from './audio.js';

const $ = id => document.getElementById(id);
let els = {};
let mmStatic = null;
const mapSpan=()=>G.map.data.levels?96:(G.map.data.span??WORLD);
function drawFloor(g,level,size){
  g.fillStyle='#0c141c';g.fillRect(0,0,size,size);
  g.save();g.translate(size/2,size/2);g.scale(size/mapSpan(),size/mapSpan());
  floorPlan(g,G.map.data,level);g.restore();
}
let visCache = { t: 0, list: [] };

export function initHUD(){
  els = {
    hud: $('hud'), scoreAlly: $('scoreAlly'), scoreEnemy: $('scoreEnemy'),
    clock: $('clock'), roundLabel: $('roundLabel'), sideTag: $('sideTag'),
    dotsAlly: $('dotsAlly'), dotsEnemy: $('dotsEnemy'),
    hpNum: $('hpNum'), armorNum: $('armorNum'), hpBox: $('hpBox'), ammoBox: $('ammoBox'),
    hpBar: $('hpBar').firstElementChild, armorBar: $('armorBar').firstElementChild,
    money: $('moneyBox'), ultPts: $('ultPts'),
    ammoNum: $('ammoNum'), weapName: $('weapName'),
    slot1: $('slot1'), slot2: $('slot2'), slot3: $('slot3'),
    abilityBox: $('abilityBox'), killfeed: $('killfeed'),
    banner: $('banner'), bannerBig: $('bannerBig'), bannerSub: $('bannerSub'),
    interactTip: $('interactTip'), progWrap: $('progWrap'), progLabel: $('progLabel'), progBar: $('progBar').firstElementChild,
    vignette: $('vignette'), hitmarker: $('hitmarker'), scope: $('scope'),
    spikeTag: $('spikeTag'), minimap: $('minimap'), teamBar: $('teamBar'),
    buyMenu: $('buyMenu'), buyMoney: $('buyMoney'), buyWeapons: $('buyWeapons'), buyRight: $('buyRight'),
    scoreboard: $('scoreboard'), sbBody: $('sbBody'), sbScore: $('sbScore'),
    agentSelect: $('agentSelect'), agentCards: $('agentCards'),
    mapCards: $('mapCards'), diffBtns: $('diffBtns'),
    lockHint: $('lockHint'), endScreen: $('endScreen'), endTitle: $('endTitle'), endSub: $('endSub'),
    helpTip: $('helpTip'),
    crosshair: $('crosshair'),
    flashOverlay: $('flashOverlay'),
    settingsMenu: $('settingsMenu'),
    smokeMap: $('smokeMap'), smokeMapCanvas: $('smokeMapCanvas'), smokeMapInfo: $('smokeMapInfo'),
    combatReport: $('combatReport'), smokeFog: $('smokeFog'),
    stepMaps: $('stepMaps'), stepAgents: $('stepAgents'), selectSub: $('selectSub'),
  };

  G.hooks.killfeed = killfeed;
  G.hooks.hitmarker = hitmarker;
  G.hooks.damaged = damaged;
  G.hooks.banner = banner;
  G.hooks.hudMsg = hudMsg;
  G.hooks.interactTip = interactTip;
  G.hooks.showBoard = showBoard;
  G.hooks.closeBuy = ()=>{
    if(!G.buyOpen) return;
    setBuyOpen(false);
    G.hooks.pause();
  };
  G.hooks.refreshBuy = ()=>{if(G.buyOpen)buildBuyMenu();};
  G.hooks.matchOver = matchOver;
  G.hooks.openSmokeMap = openSmokeMap;

  $('floorSwitch').onclick=e=>{
    if(e.target.dataset.level!=null){sMap.level=Number(e.target.dataset.level);drawSmokeMap();}
  };
  els.smokeMapCanvas.addEventListener('click', smokeMapClick);
  els.smokeMap.addEventListener('contextmenu', e=>{ e.preventDefault(); closeSmokeMap(); });

  $('buyClose').onclick = ()=> setBuyOpen(false,true);
  $('buyReady').onclick = ready;
  $('rangeExit').onclick=()=>G.hooks.resetMatch('map');
  for(const [id,mode] of [['restartMatch','restart'],['changeAgent','agent'],['leaveMatch','map']]){
    $(id).onclick=()=>{
      if(G.match?.training && mode==='agent'){
        G.hooks.resume(false);
        setBuyOpen(true);
        return;
      }
      if(confirm('结束当前比赛并'+$(id).textContent+'？'))G.hooks.resetMatch(mode);
    };
  }
  $('newMatch').onclick=()=>G.hooks.resetMatch('map');
  $('gearBtn').onclick = ()=> openSettings();
  $('lockSettings').onclick = (e)=>{ e.stopPropagation(); openSettings(); };
  $('settingsClose').onclick = ()=> closeSettings();
  window.addEventListener('keydown', e=>{
    if(!els.settingsMenu.classList.contains('hidden')){
      if(e.code==='Escape') closeSettings();
      if(e.code==='KeyP') e.preventDefault();
      return;
    }
    if(!G.match || G.match.phase==='over' || G.paused || e.repeat || e.defaultPrevented) return;
    if(sMap.open){
      if(smokeMapKey(e.code)) e.preventDefault();
      return;
    }
    if(e.code==='Escape' && G.radioOpen){e.preventDefault();G.hooks.radio(false);return;}
    if(e.code==='Escape' && G.buyOpen) setBuyOpen(false,true);
    else if(e.code==='Escape' && !G.locked) G.hooks.pause();
    if(G.match.training){
      if(e.code==='KeyB'){e.preventDefault();setBuyOpen(!G.buyOpen,true);}
      if(e.code==='KeyH'){e.preventDefault();resetTraining();if(G.buyOpen)buildBuyMenu();}
      if(e.code==='Enter' && G.buyOpen){e.preventDefault();setBuyOpen(false,true);}
      return;
    }
    if(G.match.phase!=='buy') return;
    if(e.code==='KeyB' && G.player) setBuyOpen(!G.buyOpen,true);
    if(e.code==='Enter' && !(G.buyOpen && e.target===$('buyClose'))){
      e.preventDefault();
      ready();
    }
  });
  G.hooks.radio=open=>{
    G.radioOpen=open;
    $('radio').classList.toggle('hidden',!open);
    if(!open)return;
    $('commandList').replaceChildren();
    const labels=orders();
    for(const i of [1,2,3,4,5,6,7,8,9,0]){
      if(!labels[i])continue;
      const item=document.createElement('div'),key=document.createElement('kbd');
      key.textContent=i;
      item.append(key,labels[i]);
      $('commandList').append(item);
    }
  };
  buildSettings();
  prerenderMinimap();
}

function updateOverlays(p){
  if(G.now>=hmT)els.hitmarker.style.opacity=0;
  const strength=clamp((vigT-G.now)*3,0,.92);
  els.vignette.style.opacity=strength;
  const arc=$('hitDirection');
  arc.style.opacity=damageOrigin && p ? strength:0;
  if(strength && p && damageOrigin)arc.style.transform='rotate('+(p.yaw-yawTo(p.pos,damageOrigin))+'rad)';
  for(const item of [...els.killfeed.children]){
    const left=item.dataset.expires-G.now;
    if(left<=0)item.remove();else item.style.opacity=Math.min(1,left*2);
  }
  const flash = clamp(((p?.flashUntil||0)-G.now)/1.2,0,1);
  const daze = clamp((p?.dazeUntil||0)-G.now,0,1);
  els.flashOverlay.style.background=G.settings.darkFlash?'#14202c':'#fff';
  els.flashOverlay.style.opacity = p?.alive ? Math.max(.96*flash*flash,.38*daze) : 0;
  if(G.now>=bannerUntil) els.banner.classList.add('hidden');
  if(G.now>=messageUntil) els.helpTip.classList.add('hidden');
}

// ---------- controller tactical targeting map ----------
const sMap = { open:false, ent:null, key:null };
function openSmokeMap(ent, key, mode='smoke'){
  if(sMap.open) return;
  G.hooks.releaseInput?.();
  sMap.points=[];
  const levels=G.map.data.levels;
  sMap.level=levels?levels.indexOf(levelAt(ent.pos.y)):ent.pos.y>=2?1:0;
  const labels=levels?.map(l=>l.label)??(G.map.data.campus?['L0 湖岸','L1 彩虹桥']:['L0 地道','L1 天桥']);
  $('floorSwitch').replaceChildren(...labels.map((label,i)=>{
    const btn=document.createElement('button');
    btn.dataset.level=i;btn.textContent=label;return btn;
  }));
  $('floorSwitch').classList.toggle('hidden',!G.map.data.bridges?.length);
  sMap.open = true; sMap.ent = ent; sMap.key = key; sMap.mode = mode;
  els.smokeMap.querySelector('h2').textContent=({tp:'传送落点',orbital:'轨道打击',tejoSalvo:'双点轰击',cloveRuse:'远程布烟'})[mode]||'战术布烟';
  els.smokeMap.classList.remove('hidden');
  G.menuOpen = true;
  document.exitPointerLock?.();
  drawSmokeMap();
}
function closeSmokeMap(relock=true){
  if(!sMap.open) return;
  sMap.open = false;
  els.smokeMap.classList.add('hidden');
  G.menuOpen = false;
  if(relock) G.hooks.requestLock?.();
  else if(G.player && !G.locked) G.hooks.pause?.();
}
function mapCasterReady(){
  const p=sMap.ent;
  return p && !p.channel && (p.alive||canClovePostDeathCast(p,sMap.mode,G.now)) && G.now>=p.suppressedUntil;
}
function smokeMapKey(code){
  if(!sMap.open) return false;
  if(code==='Enter' && sMap.mode==='tejoSalvo' && sMap.points.length){
    if(mapCasterReady())confirmTargets(sMap.ent,sMap.key,sMap.points);
    closeSmokeMap();return true;
  }
  if(['KeyE','Escape','KeyC','KeyQ','KeyX','Digit1','Digit2','Digit3'].includes(code)){
    closeSmokeMap();
    return true;
  }
  return false;
}
function drawCover(g,s,x,y,k){
  if(s.axis){
    const u=s.r*k*s.axis.x,v=s.r*k*s.axis.z;
    g.save();g.strokeStyle='#74e5fa';g.lineWidth=2;
    g.beginPath();g.moveTo(x-u,y-v);g.lineTo(x+u,y+v);g.stroke();g.restore();
  }else{g.beginPath();g.arc(x,y,s.r*k,0,7);g.fill();}
}
function drawSmokeMap(){
  const c = els.smokeMapCanvas, g = c.getContext('2d');
  const k = 460/mapSpan(), off = mapSpan()/2;
  g.clearRect(0,0,460,460);
  const level=G.map.data.levels?.[sMap.level];
  if(level)drawFloor(g,level,460);
  else g.drawImage(mmStatic,0,0);
  for(const button of $('floorSwitch').children)button.setAttribute('aria-pressed',+button.dataset.level===sMap.level);
  g.fillStyle=sMap.level?'#ffbd594f':'#42e4ed42';
  if(!level)for(const [l,t,r,b] of G.map.data.bridges||[])g.fillRect((l+off)*k,(t+off)*k,(r-l)*k,(b-t)*k);
  const visible=pos=>{
    if(level)return levelAt(pos.y)===level;
    const deck=bridgeAt(pos.x,pos.z);
    return !deck || Number(pos.y>=deck[4]-.25)===sMap.level;
  };
  // 已存在的烟雾
  g.fillStyle = 'rgba(220,226,234,.45)';
  for(const s of G.smokes)if(visible(s.ground||s.pos))drawCover(g,s,(s.pos.x+off)*k,(s.pos.z+off)*k,k);
  const p = sMap.ent;
  if(p){
    // 队友位置
    g.fillStyle = '#39d0c9';
    for(const e of G.ents){
      if(!e.alive || e.team!==p.team || e===p || !visible(e.pos)) continue;
      g.beginPath(); g.arc((e.pos.x+off)*k,(e.pos.z+off)*k, 4, 0, 7); g.fill();
    }
    // 自己（带朝向）
    g.save();
    if(!visible(p.pos))g.globalAlpha=.23;
    g.translate((p.pos.x+off)*k,(p.pos.z+off)*k);
    g.rotate(-p.yaw);
    g.fillStyle = '#fff';
    g.beginPath(); g.moveTo(0,-9); g.lineTo(6,7); g.lineTo(-6,7); g.closePath(); g.fill();
    g.restore();
  }
  if(sMap.mode==='tejoSalvo'){
    for(const pt of sMap.points){
      if(!visible(pt))continue;
      g.strokeStyle='#ffab6d';g.lineWidth=2;g.beginPath();g.arc((pt.x+off)*k,(pt.z+off)*k,4*k,0,7);g.stroke();
    }
    els.smokeMapInfo.textContent=sMap.points.length?'点击第二处发射 · Enter 单点发射 · Esc 取消':'点击第一处落点 · Esc 取消';
  }else if(sMap.mode==='orbital'){
    els.smokeMapInfo.textContent='左键确认打击位置 · Esc 取消';
  }else if(sMap.mode==='tp'){
    els.smokeMapInfo.textContent = '点击地图任意位置传送 · X / 右键 / Esc 取消';
  } else {
    const n = p ? p.ab[sMap.key].n : 0;
    els.smokeMapInfo.textContent = `剩余烟幕 ×${n} · 左键点击地图投放 · E / 右键 / Esc 收起`;
  }
}
function smokeMapClick(e){
  if(!sMap.open) return;
  const ent = sMap.ent;
  const ph = G.match?.phase;
  if(!mapCasterReady() || (ph!=='live' && ph!=='planted')){ closeSmokeMap(false); return; }
  const slot = ent.ab[sMap.key];
  if(sMap.key!=='x' && slot.n <= 0){ closeSmokeMap(); return; }
  const rect = els.smokeMapCanvas.getBoundingClientRect();
  const k = 460/mapSpan(), off = mapSpan()/2;
  const wx = (e.clientX - rect.left) * (460/rect.width) / k - off;
  const wz = (e.clientY - rect.top) * (460/rect.height) / k - off;
  if(!inAnyOpen(wx, wz)){ sfx.deny(); return; }
  const pick=tacticalPoint(wx,wz,sMap.level);
  if(!pick){sfx.deny();els.smokeMapInfo.textContent='此处无落脚点，请改选本层地面';return;}
  if(sMap.mode==='tp'){
    // 从影而袭：地图传送
    const from = ent.pos.clone();
    const dest=snapToNav(pick.clone());
    if(Math.abs(dest.y-pick.y)>.65){sfx.deny();return;}
    ent.pos.set(dest.x, dest.y, dest.z);
    ent.vel.set(0,0,0);
    ent.ult = 0;
    targetRing(from, 1.6, 900, 0x8a6fd8);
    targetRing(dest, 1.6, 900, 0x8a6fd8);
    sfx.teleport(dest);
    G.hooks.hudMsg?.('暗影降临！');
    closeSmokeMap();
    return;
  }
  if(sMap.mode!=='smoke'){
    sMap.points.push(pick);
    if(sMap.mode==='tejoSalvo' && sMap.points.length===1){drawSmokeMap();return;}
    confirmTargets(ent,sMap.key,sMap.points);
    closeSmokeMap();return;
  }
  slot.n--;
  if(slot.def.cd && !ent.abCd.e)ent.abCd.e=G.now+slot.def.cd;
  const pt = pick;
  targetRing(pt, 4.5, 1200);
  scheduleAbilityEvent(G.abilityEvents,G.now+1.1,()=>spawnSmoke(pt,4.5,ent.agent==='brimstone'?19.25:ent.agent==='clove'?13.5:15,AGENTS[ent.agent].color),'smoke');
  sfx.ability(ent.pos);
  drawSmokeMap();
  if(slot.n <= 0) closeSmokeMap();
}

// ---------- 设置 ----------
function buildSettings(){
  const s = G.settings;
  for(const [id,key] of [['setGap','gap'],['setLen','len']]){
    $(id).value=s[key];
    $(id).oninput=()=>{s[key]=+$(id).value;$(id+'V').textContent=s[key]+' px';};
    $(id).oninput();
  }
  $('setInk').value=s.ink;
  $('setInk').oninput=()=>s.ink=$('setInk').value;
  for(const [id,key] of [['setDot','dot'],['setDynamic','dynamic'],['setCalm','calm'],['setDarkFlash','darkFlash']]){
    $(id).checked=s[key];
    $(id).onchange=()=>s[key]=$(id).checked;
  }
  const sens = $('setSens'), fov = $('setFov'), vol = $('setVol');
  const upd = ()=>{
    $('setSensV').textContent = (+sens.value).toFixed(2);
    $('setFovV').textContent = fov.value;
    $('setVolV').textContent = Math.round(vol.value*100)+'%';
  };
  const ads=$('setAds');
  ads.value=s.adsMul;
  ads.oninput=()=>{ s.adsMul=+ads.value; $('setAdsV').textContent=s.adsMul.toFixed(2); };
  ads.oninput();
  sens.value = s.sensMul; fov.value = s.fov; vol.value = s.volume;
  upd();
  sens.oninput = ()=>{ s.sensMul = +sens.value; upd(); };
  fov.oninput = ()=>{ s.fov = +fov.value; upd(); };
  vol.oninput = ()=>{ s.volume = +vol.value; setVolume(s.volume); upd(); };

  const mkBtns = (id, opts, get, set)=>{
    const box = $(id);
    box.innerHTML = '';
    for(const o of opts){
      const b = document.createElement('button');
      b.textContent = o.name;
      if(get()===o.v) b.classList.add('sel');
      b.onclick = ()=>{
        set(o.v);
        box.querySelectorAll('button').forEach(x=>x.classList.remove('sel'));
        b.classList.add('sel');
      };
      box.appendChild(b);
    }
  };
  mkBtns('setShadow', [{name:'关闭',v:'off'},{name:'低',v:'low'},{name:'高',v:'high'}],
    ()=>s.shadows, v=>{ s.shadows=v; G.hooks.applyGraphics?.(); });
  mkBtns('setQuality', [{name:'省电',v:'low'},{name:'高清',v:'high'}],
    ()=>s.quality, v=>{ s.quality=v; G.hooks.applyGraphics?.(); });
  mkBtns('setDiff', DIFFICULTIES.map(d=>({name:d.name, v:d.diff})),
    ()=>s.diff, v=>{ s.diff=v; if(G.match) G.match.diff=v; });

  const row = $('skinRow');
  row.innerHTML = '';
  for(const sk of SKINS){
    const d = document.createElement('div');
    d.className = 'skinItem' + (s.skin===sk.id?' sel':'');
    const c1 = '#'+sk.accent.toString(16).padStart(6,'0');
    const c2 = '#'+sk.body.toString(16).padStart(6,'0');
    d.innerHTML = `<div class="sw" style="background:linear-gradient(90deg,${c2},${c1})"></div>${sk.name}`;
    d.onclick = ()=>{
      s.skin = sk.id;
      row.querySelectorAll('.skinItem').forEach(x=>x.classList.remove('sel'));
      d.classList.add('sel');
      G.hooks.rebuildViewModel?.();
    };
    row.appendChild(d);
  }
}
export function openSettings(){
  G.hooks.releaseInput?.();
  G.menuOpen = true;
  buildSettings();
  els.settingsMenu.classList.remove('hidden');
  document.exitPointerLock?.();
}
function closeSettings(){
  G.menuOpen = false;
  els.diffBtns.querySelectorAll('.diffBtn').forEach((b,i)=>b.classList.toggle('sel',DIFFICULTIES[i].diff===G.settings.diff));
  saveSettings();
  els.settingsMenu.classList.add('hidden');
}

function weaponProfile(w){
  const pistol=w.cat==='pistol',sniper=w.cat==='sniper',heavy=w.cat==='heavy';
  const receiver=pistol?'M27 8h37v3h3v7H41l-4 12H26l5-13h-5Z':
    'M6 9h19l5-2h36v9H53l-2 4H30l-5-3-19 5ZM31 18h9l-4 11h-8Z';
  const barrel=pistol?'M62 10h11v6H62Z':sniper?'M62 10h36v4H62ZM32 0h26v5H32ZM41 5h8v4h-8Z':
    'M61 10h'+(w.cat==='smg'?17:32)+'v5H61Z';
  const mag=pistol?'':heavy?'M44 18h15v11H44Z':'M46 16h8l4 12h-8Z';
  return '<svg class="profile" aria-hidden="true" viewBox="0 0 100 32"><path fill="currentColor" d="'+receiver+barrel+mag+'"/></svg>';
}

function drawCampus(g,campus){
  g.save();
  g.fillStyle='#238498';
  for(const [l,t,r,b] of campus.ponds)g.fillRect(l,t,r-l,b-t);
  for(const {rect:[l,t,r,b],shell,partitions} of campus.halls){
    g.fillStyle='#87a3ac';g.fillRect(l,t,r-l,b-t);
    g.fillStyle='#1e303d';
    for(const walls of [shell,partitions])for(const [x,z,x2,z2] of walls)g.fillRect(x-.22,z-.22,x2-x+.44,z2-z+.44);
  }
  g.strokeStyle='#ed9569';g.lineWidth=.68;
  g.beginPath();
  for(const [x,z] of campus.loop)g.lineTo(x,z);
  g.closePath();g.stroke();
  g.fillStyle='#fff3d6';
  for(const [,x,z] of campus.stations){
    g.beginPath();g.arc(x,z,1.06,0,7);g.fill();
  }
  g.restore();
}

function markLevels(g,map){
  g.save();
  g.fillStyle='#eab45c';
  for(const {x1,z1,x2,z2} of map.stairs)g.fillRect(x1,z1,x2-x1,z2-z1);
  g.strokeStyle='#5df7eb';
  g.lineWidth=1.05;
  g.setLineDash([2,1.35]);
  for(const path of map.tunnels||[]){
    g.beginPath();
    for(const [x,z] of path)g.lineTo(x,z);
    g.stroke();
  }
  g.restore();
}

function drawMapPreview(map){
  const canvas = $('mapPreview'), ctx = canvas.getContext('2d');
  const span=map.span??WORLD, k=canvas.width/span;
  ctx.setTransform(k,0,0,k,canvas.width/2,canvas.height/2);
  ctx.clearRect(-span/2,-span/2,span,span);
  if(map.levels)previewFloors(ctx,map);
  else drawLayout(ctx,map);
  $('agentSelect').dataset.map=map.id;
  $('agentSelect').style.setProperty('--photo','url("./assets/maps/'+map.id+'.jpg")');
  $('siteList').innerHTML='包点 '+Object.keys(map.sites).map(key=>'<i>'+key+'</i>').join('');
  $('photoIndex').textContent='MAP   '+String(MAPS.indexOf(map)+1).padStart(2,'0')+' / '+String(MAPS.length).padStart(2,'0');
  $('mapName').textContent = map.name;
  $('mapDesc').textContent = map.desc;
}

function drawLayout(ctx,map){
  const rect = ([x,z,x2,z2])=>ctx.fillRect(x,z,x2-x,z2-z);
  ctx.fillStyle = '#335164';
  map.open.forEach(rect);
  if(map.campus)drawCampus(ctx,map.campus);
  ctx.fillStyle = '#60899a';
  map.platforms.forEach(rect);
  map.bridges.forEach(rect);
  ctx.fillStyle = '#101e29';
  map.innerWalls.forEach(rect);
  for(const [x,z,size] of map.crates) ctx.fillRect(x-size/2,z-size/2,size,size);
  markLevels(ctx,map);
  ctx.font = 'bold 6px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for(const [key,site] of Object.entries(map.sites)){
    const [x,z] = site.plant;
    ctx.fillStyle='#f5c56b44';
    rect(site.rect);
    ctx.fillStyle='#f5c56b';
    ctx.beginPath(); ctx.arc(x,z,5,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#142330';
    ctx.fillText(key,x,z+.3);
  }
  for(const side of ['atk','def']){
    ctx.fillStyle = side==='atk'?'#39d0c9':'#ff6975';
    for(const [x,z] of map.spawns[side]){
      ctx.beginPath(); ctx.arc(x,z,1.6,0,Math.PI*2); ctx.fill();
    }
  }
}

// ---------- 开局选择（两步式：先选图 → 再选特工） ----------
const roles={all:'全部',Duelist:'决斗',Initiator:'先锋',Controller:'控场',Sentinel:'哨卫'};
export function showAgentSelect(cb){
  const toStep = (n)=>{
    els.stepMaps.classList.toggle('hidden', n!==1);
    els.stepAgents.classList.toggle('hidden', n!==2);
    els.agentSelect.scrollTop = 0;
    if(els.selectSub) els.selectSub.textContent = n===1 ? '第 1 步 · 选择地图与难度' : '第 2 步 · 选择你的特工';
  };
  $('toAgents').onclick = ()=> toStep(2);
  $('rangeEntry').onclick=()=>{
    els.agentSelect.classList.add('hidden');
    els.hud.classList.remove('hidden');
    cb(mapSel,'yoru',false,true);
  };
  $('backMaps').onclick = ()=> toStep(1);
  toStep(1);
  // 地图
  const requested=new URLSearchParams(location.search).get('map');
  const initial=MAPS.find(m=>m.id===requested)||MAPS[0];
  let mapSel=initial.id;
  const modes=[...$('quickModes').children];
  const markMode=()=>modes.forEach((button,i)=>{
    const chosen=!!i===!!G.settings.quick;
    button.classList.toggle('sel',chosen);button.setAttribute('aria-pressed',chosen);
  });
  modes.forEach((button,i)=>button.onclick=()=>{G.settings.quick=!!i;saveSettings();markMode();});
  markMode();
  G.hooks.resetHUD=mode=>{
    sMap.open=false;
    els.hud.classList.add('hidden');
    for(const el of [els.endScreen,els.buyMenu,els.lockHint,els.scoreboard,els.smokeMap,els.scope,els.interactTip,els.progWrap])el.classList.add('hidden');
    els.killfeed.replaceChildren();
    visCache.t=-1;visCache.list=[];_mmLast=-1;tbCache=abCache=crCache='';
    bannerUntil=messageUntil=hmT=vigT=0;
    els.flashOverlay.style.opacity=els.smokeFog.style.opacity=0;
    $('observerName').classList.add('hidden');
    $('observerName').textContent='';
    if(mode==='restart')els.hud.classList.remove('hidden');
    else{
      els.agentSelect.classList.remove('hidden');
      $('roles').firstChild.click();
      toStep(mode==='agent'?2:1);
    }
  };
  $('planBtn').onclick=()=>{
    const expanded=$('planBtn').getAttribute('aria-expanded')!=='true';
    $('planBtn').setAttribute('aria-expanded',expanded);
    $('planBtn').querySelector('span').textContent=expanded?'返回实景':'放大战术图';
  };
  drawMapPreview(initial);
  els.mapCards.innerHTML = '';
  MAPS.forEach(m=>{
    const card = document.createElement('button');
    card.className = 'mapCard' + (m===initial?' sel':'');
    card.title = m.desc;
    card.dataset.map=m.id;
    card.style.setProperty('--tile','url("./assets/maps/'+m.id+'.jpg")');
    card.setAttribute('aria-pressed', m===initial);
    card.innerHTML = `<span>${Object.keys(m.sites).length+' 点'}</span><h3>${m.name}</h3>`;
    card.onclick = ()=>{
      mapSel = m.id;
      drawMapPreview(m);
      for(const item of els.mapCards.children){
        item.classList.toggle('sel',item===card);
        item.setAttribute('aria-pressed',item===card);
      }
    };
    els.mapCards.appendChild(card);
  });
  // 难度
  els.diffBtns.innerHTML = '';
  DIFFICULTIES.forEach(d=>{
    const b = document.createElement('button');
    b.className = 'diffBtn' + (G.settings.diff===d.diff?' sel':'');
    b.textContent = d.name;
    b.onclick = ()=>{
      G.settings.diff = d.diff; saveSettings();
      els.diffBtns.querySelectorAll('.diffBtn').forEach(x=>x.classList.remove('sel'));
      b.classList.add('sel');
    };
    els.diffBtns.appendChild(b);
  });
  // 特工
  for(const [role,label] of Object.entries(roles)){
    const button = document.createElement('button');
    button.textContent = label;
    button.className = role==='all' ? 'ghost sel' : 'ghost';
    button.onclick = ()=>{
      for(const b of $('roles').children) b.classList.toggle('sel',b===button);
      for(const card of els.agentCards.children) card.classList.toggle('hidden',role!=='all' && card.dataset.role!==role);
    };
    $('roles').appendChild(button);
  }
  els.agentCards.innerHTML = '';
  for(const [key,a] of Object.entries(AGENTS)){
    const card = document.createElement('div');
    card.className = 'agentCard';
    card.dataset.role = a.role;
    card.dataset.agent=key;
    card.tabIndex = 0;
    card.onkeydown = e=>{
      if(e.code==='Enter' || e.code==='Space'){ e.preventDefault(); card.click(); }
    };
    card.style.setProperty('--ac', '#'+a.color.toString(16).padStart(6,'0'));
    card.innerHTML = `<img class="portrait" src="${a.portrait}" alt="${a.displayName}"><h2>${a.displayName}</h2><div class="role">${roles[a.role]} · ${a.desc}</div>
      <ul>
        <li>${abilityIcon(a.ab.c)}<span class="k">C</span><b>${a.ab.c.name}</b></li>
        <li>${abilityIcon(a.ab.q)}<span class="k">Q</span><b>${a.ab.q.name}</b></li>
        <li>${abilityIcon(a.ab.e)}<span class="k">E</span><b>${a.ab.e.name}</b> <i>免费</i></li>
        <li>${abilityIcon(a.ab.x)}<span class="k">X</span><b>${a.ab.x.name}</b> <i>${a.ultCost}点</i></li>
      </ul>`;
    card.querySelectorAll('li').forEach((el,i)=>{
      const def=Object.values(a.ab)[i];
      el.title=def.name;
      el.querySelector('b').textContent=def.hint;
    });
    card.onclick = ()=>{
      if(G.match)return;
      card.blur();
      els.agentSelect.classList.add('hidden');
      els.hud.classList.remove('hidden');
      cb(mapSel, key, false);
    };
    els.agentCards.appendChild(card);
  }
  // 观战模式按钮（第 1 步即可观战）
  const obsBtn = document.querySelector('.obsBtn');
  obsBtn.onclick = ()=>{
    els.agentSelect.classList.add('hidden');
    els.hud.classList.remove('hidden');
    cb(mapSel, null, true);
  };
}

// ---------- buy ----------
function ready(){
  if(G.match?.phase!=='buy' || G.paused || G.menuOpen) return;
  if(G.buyOpen) setBuyOpen(false,true);
  G.match.tPhase = G.now;
}

export function setBuyOpen(open, relock=false){
  if(!G.player || G.paused || G.menuOpen || (open && !G.match?.training && G.match?.phase!=='buy')) return;
  if(!open && els.buyMenu.contains(document.activeElement)) document.activeElement.blur();
  G.buyOpen = open;
  els.buyMenu.classList.toggle('hidden', !open);
  if(open){
    supplyMate=null;
    if(G.match.training){
      if(G.castMode || G.smokeMode || G.controlMode){
        G.castMode=G.controlMode=null;
        if(G.smokeMode?.ring)removeMesh(G.smokeMode.ring);
        G.smokeMode=null;
        G.hooks.rebuildViewModel?.();
      }
    }
    G.hooks.releaseInput?.();
    document.exitPointerLock?.();
    els.buyMenu.scrollTop = 0;
    buildBuyMenu();
  } else if(relock) G.hooks.requestLock?.();
}

let supplyMate=null;
function squadShop(p){
  const strip=$('squadShop');
  strip.replaceChildren();
  for(const mate of G.ents.filter(e=>e!==p && e.team===p.team)){
    const btn=document.createElement('button');
    btn.classList.toggle('selected',mate===supplyMate);
    btn.innerHTML=`<img src="${AGENTS[mate.agent].portrait}" alt=""><span>${mate.name}<small>${mate.weapons.primary?.def.name||'无主武器'} · 甲 ${mate.armor}</small></span><strong>¥${mate.money}</strong>`;
    btn.onclick=()=>{supplyMate=supplyMate===mate?null:mate;buildBuyMenu();};
    strip.appendChild(btn);
  }
  $('supplyTip').textContent=supplyMate?`已选 ${supplyMate.name} · 左键赠送主武器，右键向队友求枪。接收方需空出主武器栏。再次点击队友取消。`:'点击队友可赠枪或求枪';
}

function rangeMenu(p){
  const panel=$('rangeTools');
  const w=curWeapon(p);
  $('buySide').textContent='训练靶场';
  els.buyMoney.textContent='免费';
  const shots=WEAPONS.filter(d=>d.cat!=='melee');
  panel.innerHTML=`<h3>特工 · ${AGENTS[p.agent].displayName}</h3>
    <div class="kitGrid">${Object.entries(AGENTS).map(([id,a])=>`<button data-kit="${id}" aria-pressed="${id===p.agent}"><img src="${a.portrait}" alt="">${a.displayName}</button>`).join('')}</div>
    <h3>武器 · ${w.def.name}</h3>
    <div class="kitGrid guns">${shots.map(d=>`<button data-gun="${d.id}" aria-pressed="${d.id===w.id}">${weaponProfile(d)}${d.name}</button>`).join('')}</div>
    <p>技能不限次数，备用弹药自动补充。换特工保留位置，按 H 回到起点并清除装置。</p>`;
  for(const b of panel.querySelectorAll('[data-kit]'))b.onclick=()=>{trainAs(b.dataset.kit);rangeMenu(p);};
  for(const b of panel.querySelectorAll('[data-gun]'))b.onclick=()=>{trainWeapon(b.dataset.gun);rangeMenu(p);};
}

function buildBuyMenu(){
  const p = G.player; if(!p) return;
  const training=G.match.training;
  for(const el of [$('squadShop'),$('supplyTip'),$('buyReady'),els.buyMenu.querySelector('.buyCols'),$('buyTimer'),$('shopLabel')])el.classList.toggle('hidden',!!training);
  $('rangeTools').classList.toggle('hidden',!training);
  $('rangeExit').classList.toggle('hidden',!training);
  if(training){rangeMenu(p);return;}
  squadShop(p);
  els.buyMoney.textContent = `¥ ${p.money}`;
  const m = G.match;
  $('buySide').textContent=m.allySide==='atk'?'进攻方':'防守方';
  const cats = [
    ['pistol','副武器'],['smg','冲锋枪'],['shotgun','霰弹枪'],
    ['rifle','步枪'],['sniper','狙击枪'],['heavy','重机枪'],
  ];
  let html = '';
  for(const [cat,label] of cats){
    html += `<div class="bcat"><h3>${label}</h3><div class="bgrid">`;
    for(const w of WEAPONS.filter(w=>w.cat===cat)){
      const slot = w.cat==='pistol' ? 'secondary' : 'primary';
      const owned = p.weapons[slot]?.id===w.id;
      const sellable = owned && p.weapons[slot].boughtRound===m.round && w.cost>0;
      const cls = supplyMate && slot==='primary'?'':owned ? (sellable?'owned sellable':'owned') : (p.money+weaponRefund(w.id)<w.cost?'noafford':'');
      html += `<div class="bitem ${cls}" data-w="${w.id}">${weaponProfile(w)}<div class="nm">${w.name}</div><div class="pr">¥ ${w.cost}</div></div>`;
    }
    html += `</div></div>`;
  }
  els.buyWeapons.innerHTML = html+'<div id="weaponStats"></div>';
  const describe=w=>{
    const {h,b,l}=w.dmg[0];
    $('weaponStats').textContent=w.name+(w.pellets?' · 每发 '+w.pellets+' 弹丸':'')+' · 近距伤害 头 '+h+' / 身 '+b+' / 腿 '+l+' · 弹匣 '+w.mag+' · 每秒 '+(1/w.fi).toFixed(1)+' 发 · 换弹 '+w.rl+' 秒';
  };
  describe(curWeapon(p).def.cat==='melee'?WEAPONS[0]:curWeapon(p).def);
  els.buyWeapons.querySelectorAll('.bitem').forEach(el=>{
    el.onmouseenter=()=>describe(WEAPONS.find(w=>w.id===el.dataset.w));
    if(supplyMate && WEAPONS.find(w=>w.id===el.dataset.w).cat!=='pistol'){
      const transfer=request=>{
        if(supplyWeapon(supplyMate,el.dataset.w,request)){supplyMate=null;buildBuyMenu();}
        else{sfx.deny();$('supplyTip').textContent='交易失败 · 请检查付款方余额和接收方主武器栏';}
      };
      el.onclick=()=>transfer(false);
      el.oncontextmenu=e=>{e.preventDefault();transfer(true);};
      return;
    }
    el.onclick = ()=>{ if(tryBuyWeapon(el.dataset.w)) buildBuyMenu(); };
    el.oncontextmenu = (e)=>{ e.preventDefault(); if(trySellWeapon(el.dataset.w)) buildBuyMenu(); };
  });

  const a = AGENTS[p.agent];
  const refund = armorRefund();
  const armor = (id,label,hp,cost)=>{
    const owned = p.armor>=hp;
    const sellable = refund>0 && p.armor===hp;
    const cls = sellable?'owned sellable':owned?'owned':p.money+refund<cost?'noafford':'';
    const price = owned ? cost : cost-refund;
    return `<div class="bitem ${cls}" data-a="${id}"><div class="nm">${label} +${hp}</div><div class="pr">${!owned&&refund?'补差价 ':''}¥ ${price}</div></div>`;
  };
  let rhtml = `<div class="bcat"><h3>护甲</h3><div class="bgrid">
    ${armor('l','轻型护甲',25,L_ARMOR_COST)}
    ${armor('h','重型护甲',50,H_ARMOR_COST)}
  </div></div>`;
  rhtml += `<div class="bcat"><h3>技能 — ${a.displayName}</h3><div class="bgrid">`;
  for(const k of ['c','q','e']){
    const ab = p.ab[k], d = ab.def;
    if(k==='e' && !d.cost)continue;
    const full = ab.n >= d.max;
    const abSellable = ab.boughtRound===m.round && ab.boughtN>0 && ab.n>0;
    rhtml += `<div class="bitem abitem ${full?'owned':p.money<d.cost?'noafford':''} ${abSellable?'sellable':''}" data-ab="${k}">
      <div class="nm">${abilityIcon(d)}[${k.toUpperCase()}] ${d.hint} (${ab.n}/${d.max})</div><div class="pr">¥ ${d.cost}</div></div>`;
  }
  rhtml += `</div></div>
  <div class="bcat"><h3>说明</h3>
  <div style="font-size:12px;color:#8b978f;line-height:2">
  左键购买 · <b style="color:#f5c56b">右键退回本回合购买的装备或技能</b><br>
  经济：击杀 +200 · 下包全队 +300 · 胜利 +3000<br>连败补偿 1900/2400/2900 · 存活保留装备<br>本回合换购只补差价</div></div>`;
  els.buyRight.innerHTML = rhtml;
  els.buyRight.querySelectorAll('[data-a]').forEach(el=>{
    el.onclick = ()=>{ if(tryBuyArmor(el.dataset.a==='h')) buildBuyMenu(); };
    el.oncontextmenu = (e)=>{ e.preventDefault(); if(el.classList.contains('sellable') && trySellArmor()) buildBuyMenu(); };
  });
  els.buyRight.querySelectorAll('[data-ab]').forEach(el=>{
    el.onclick = ()=>{ if(buyAbility(G.player, el.dataset.ab)){ sfx.buy(); buildBuyMenu(); } else sfx.deny(); };
    el.oncontextmenu = (e)=>{ e.preventDefault(); if(sellAbility(G.player, el.dataset.ab)){ sfx.buy(); buildBuyMenu(); } else sfx.deny(); };
  });
}

// ---------- feedback ----------
function killfeed(killer, victim, weapon, hs){
  const el = document.createElement('div');
  el.className = 'kf';
  const kName = killer ? killer.name : '世界';
  const kCls = killer?.team==='ally' ? 'a' : 'a enemy';
  const vCls = victim.team==='ally' ? 'v ally' : 'v';
  el.innerHTML = `<span class="${kCls}">${kName}</span><span class="w">${weapon||''}${hs?' <span class="hs">爆头</span>':''}</span><span class="${vCls}">${victim.name}</span>`;
  els.killfeed.appendChild(el);
  el.dataset.expires=G.now+4.8;
  while(els.killfeed.children.length > 6) els.killfeed.firstChild.remove();
}

let hmT = 0;
function hitmarker(hs, kill){
  els.hitmarker.style.opacity = 1;
  els.hitmarker.classList.toggle('hs', !!hs);
  hmT=G.now+(kill?.22:.11);
}

let vigT=0, damageOrigin=null;
function damaged(killer){
  damageOrigin=killer?.pos.clone();
  vigT=G.now+.46;
}

let bannerUntil = 0;
function banner(big, sub, dur=2.5){
  els.banner.classList.remove('hidden');
  els.bannerBig.textContent = big;
  els.bannerSub.textContent = sub || '';
  bannerUntil = G.now + dur;
}

let messageUntil = 0;
function hudMsg(text){
  els.helpTip.textContent = text;
  els.helpTip.classList.remove('hidden');
  messageUntil = G.now + 3.5;
}

function interactTip(tip, channel, prog){
  els.interactTip.classList.toggle('hidden', !tip || !!channel);
  if(tip && !channel) els.interactTip.textContent = tip;
  els.progWrap.classList.toggle('hidden', !channel);
  if(channel){
    const plant = channel==='plant';
    const remaining = (1-prog)*(channel==='revive'?3:plant?PLANT_SECONDS:DEFUSE_SECONDS);
    els.progWrap.classList.toggle('defusing',!plant);
    els.progLabel.textContent = (channel==='revive'?'扶起队友':plant?'安放 SPIKE':'拆除 SPIKE')+' · '+remaining.toFixed(1)+' 秒';
    els.progBar.style.width = `${clamp(prog,0,1)*100}%`;
  }
}

function showBoard(show){
  if(!G.match) return;
  els.scoreboard.classList.toggle('hidden', !show);
  if(!show) return;
  const m = G.match;
  els.sbScore.textContent = `${m.score.ally} : ${m.score.enemy}`;
  const rows = [...G.ents].sort((a,b)=> (a.team===b.team ? b.kills-a.kills : a.team==='ally'?-1:1));
  els.sbBody.innerHTML = rows.map(e=>{
    const w = e.weapons.primary?.def.name || e.weapons.secondary?.def.name || '';
    const a = AGENTS[e.agent];
    const label = e.isPlayer ? `${a.displayName}（你）` : a.displayName;
    return `<tr class="${e.isPlayer?'me':''} ${e.alive?'':'dead'}">
      <td class="${e.team==='ally'?'tAlly':'tEnemy'}">${label}</td>
      <td>${roles[a.role]}</td><td>${e.kills}</td><td>${e.deaths}</td>
      <td>¥${e.money}</td><td>${w}</td></tr>`;
  }).join('');
}

function matchOver(winner){
  els.endScreen.classList.remove('hidden');
  document.exitPointerLock?.();
  const won = winner==='ally';
  els.endTitle.textContent = won ? '胜 利' : '失 败';
  els.endTitle.className = `big ${won?'win':'lose'}`;
  const m = G.match;
  const rows=standings(G.ents,m.history.length);
  const line=m.history.map(({team,reason},i)=>`<span class="${team}" title="${reason}">${i+1}</span>`).join('');
  const table=rows.map(({e,adr,hs,first,clutch},i)=>`<tr class="${e.team}${e.isPlayer?' self':''}">
    <td>${i===0?'<b>MVP</b> ':''}${AGENTS[e.agent].displayName}${e.isPlayer?' · 你':''}</td>
    <td>${e.kills}/${e.deaths}</td><td>${adr}</td><td>${hs}%</td><td>${first}</td><td>${clutch}</td></tr>`).join('');
  $('endStats').innerHTML=`<div id="roundLine">${line}</div><table><thead><tr><th>特工</th><th>K/D</th><th>ADR</th><th>HS%</th><th>首杀</th><th>残局胜</th></tr></thead><tbody>${table}</tbody></table>
    <small>青色为己方，红色为对方。MVP 按总伤害评定，同伤害看击杀和阵亡。</small>`;
  if(G.player){
    els.endSub.textContent = `${m.score.ally} : ${m.score.enemy} — 你 ${G.player.kills} 杀 / ${G.player.deaths} 死`;
  } else {
    els.endSub.textContent = `${m.score.ally} : ${m.score.enemy} — 观战结束`;
  }
}

// ---------- minimap ----------
function prerenderMinimap(){
  mmStatic = document.createElement('canvas');
  mmStatic.width = mmStatic.height = 460;
}
export function renderMinimapStatic(){
  _mmLast=-Infinity;
  if(G.map.data.levels)return;
  const g = mmStatic.getContext('2d');
  g.setTransform(2,0,0,2,0,0);
  g.fillStyle = '#0c141c';
  g.fillRect(0,0,230,230);
  const k = 230/mapSpan(), off = mapSpan()/2;
  g.fillStyle = '#26333d';
  for(const b of G.map.walls){
    g.fillRect((b.min.x+off)*k, (b.min.z+off)*k, (b.max.x-b.min.x)*k, (b.max.z-b.min.z)*k);
  }
  if(G.map.data.campus){
    g.save();g.translate(off*k,off*k);g.scale(k,k);
    drawCampus(g,G.map.data.campus);g.restore();
  }
  // 内墙/高台/箱子
  for(const r of G.map.mmExtra||[]){
    g.fillStyle = r.type==='wall' ? '#26333d' : r.type==='plat' ? '#3a4f5c' : '#31414d';
    g.fillRect((r.x1+off)*k, (r.z1+off)*k, (r.x2-r.x1)*k, (r.z2-r.z1)*k);
  }
  g.save();g.translate(off*k,off*k);g.scale(k,k);
  markLevels(g,G.map.data);
  g.restore();
  g.fillStyle = 'rgba(127,208,212,.15)';
  for(const key of Object.keys(G.map.sites)){
    const s = G.map.sites[key];
    g.fillRect((s.min.x+off)*k,(s.min.z+off)*k,(s.max.x-s.min.x)*k,(s.max.z-s.min.z)*k);
    g.fillStyle = 'rgba(127,208,212,.6)';
    g.font = '700 16px Arial';
    g.fillText(key, (s.plant[0]+off)*k-5, (s.plant[1]+off)*k+6);
    g.fillStyle = 'rgba(127,208,212,.15)';
  }
}

let _mmLast = 0;
function drawMinimap(){
  if(G.now - _mmLast < .066) return;   // 小地图 15fps 节流
  _mmLast = G.now;
  const c = els.minimap, g = c.getContext('2d');
  g.clearRect(0,0,230,230);
  const reference=G.player?.alive?G.player:G.observerTarget||G.spectatingEnt;
  const level=G.map.data.levels && levelAt(reference?.pos.y??4);
  if(level)drawFloor(g,level,230);
  else g.drawImage(mmStatic,0,0,230,230);
  const k = 230/mapSpan(), off = mapSpan()/2;
  const P = pos => [(pos.x+off)*k, (pos.z+off)*k];
  const m = G.match;

  if(G.now-visCache.t>.16){
    visCache.t=G.now;
    const allies=G.ents.filter(e=>e.team==='ally'&&e.alive&&G.now>=e.flashUntil);
    visCache.list=G.ents.filter(e=>e.alive&&e.team==='enemy'&&(!G.player || G.now<e.revealedUntil ||
      allies.some(a=>{
        const dx=e.pos.x-a.pos.x,dz=e.pos.z-a.pos.z;
        return (-dx*Math.sin(a.yaw)-dz*Math.cos(a.yaw))>.45*Math.hypot(dx,dz) && !losBlocked(eyePos(a),eyePos(e));
      })));
  }
  for(const s of G.smokes){
    if(level && levelAt((s.ground||s.pos).y)!==level)continue;
    const [x,y]=P(s.pos);
    g.fillStyle='#d3e3f074';drawCover(g,s,x,y,k);
  }
  // spike
  if(m && (m.spike.state==='planted' || m.spike.state==='dropped')){
    const [x,y] = P(m.spike.pos);
    g.fillStyle = '#ff4655';
    g.beginPath(); g.arc(x,y,4,0,7); g.fill();
    if(level){
      g.font='bold 11px monospace';g.fillStyle='#ff8083';
      g.fillText(levelAt(m.spike.pos.y).label,x+6,y-3);
    }
    g.strokeStyle = '#ff4655';
    if(m.spike.state==='planted'){ g.beginPath(); g.arc(x,y,6+Math.sin(G.now*6)*2,0,7); g.stroke(); }
  }
  if(reference && G.map.data.tunnels?.length){
    const {x,y,z}=reference.pos;
    const below=G.map.data.bridges.some(([l,t,r,b,h])=>x>=l && x<=r && z>=t && z<=b && y<h-1.8);
    g.fillStyle='#0d2037ef';g.fillRect(4,207,74,19);
    g.font='bold 12px sans-serif';g.fillStyle=below?'#5df7eb':'#ffcf77';
    g.fillText(below?'地道  L0':y>2.6?'高架  L1':'地面  L0',11,221);
  }
  for(const e of G.ents){
    if(!e.alive || (e.team==='enemy' && !visCache.list.includes(e)))continue;
    const [x,y]=P(e.pos);
    g.fillStyle=e.team==='ally'?'#39d0c9':'#ff4655';
    if(!e.isPlayer){
      if(level && levelAt(e.pos.y)!==level)g.globalAlpha=.45;
      g.beginPath();g.arc(x,y,3,0,7);g.fill();g.globalAlpha=1;
    }
    if(reference && Math.abs(e.pos.y-reference.pos.y)>1){
      if(level && (G.observer || e.team==='ally') && levelAt(e.pos.y)!==level){
        g.font='bold 10px monospace';g.strokeStyle='#081523';g.lineWidth=2;
        const label=levelAt(e.pos.y).label;
        const textX=e.pos.y>reference.pos.y?x+4:x-17;
        g.strokeText(label,textX,y-3);g.fillText(label,textX,y-3);
      }else{
        g.font='9px sans-serif';g.fillText(e.pos.y>reference.pos.y?'▲':'▼',x+3,y-2);
      }
    }
    if(m.spike.carrier===e){
      g.strokeStyle='#ffd575';g.lineWidth=1.5;g.strokeRect(x-5,y-5,10,10);
    }
  }
  for(const node of G.utilities.items){
    if(node.ownerId!==G.player?.id || !['yoruGatecrash','yoruFakeout','decoy','rendezvous','waylayAnchor','vetoAnchor'].includes(node.type))continue;
    const [x,y]=P(node.pos);
    g.fillStyle='#87caff';g.strokeStyle='#091a37';g.lineWidth=2;
    g.font='bold 12px monospace';
    const label=['yoruGatecrash','rendezvous','waylayAnchor'].includes(node.type)?'E':'C';
    g.strokeText(label,x+3,y-3);g.fillText(label,x+3,y-3);
    g.beginPath();g.arc(x,y,2.5,0,7);g.fill();
  }
  // player wedge
  const p=G.player?.alive?G.player:!G.observer&&G.observerTarget;
  if(p?.alive){
    const [x,y] = P(p.pos);
    g.save();
    g.translate(x,y);
    g.rotate(-p.yaw);
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(0,-6); g.lineTo(4,4); g.lineTo(-4,4); g.closePath();
    g.fill();
    g.restore();
  }
}

// ---------- per-frame ----------
let crCache = '';
function renderCombatReport(show){
  if(!els.combatReport) return;
  if(!show || !G.lastReport){
    els.combatReport.classList.add('hidden');
    crCache = '';
    return;
  }
  const R = G.lastReport;
  const ids = new Set([...Object.keys(R.dealt), ...Object.keys(R.taken)]);
  if(!ids.size){ els.combatReport.classList.add('hidden'); return; }
  const sig = JSON.stringify([R.dealt, R.taken]);
  if(sig === crCache && !els.combatReport.classList.contains('hidden')) return;
  crCache = sig;
  let html = '<h3>上回合战斗报告</h3>';
  for(const id of ids){
    const d = R.dealt[id], t = R.taken[id];
    const name = (d||t).name, agent = (d||t).agent;
    const em = `<img width="24" height="24" style="vertical-align:middle;object-fit:cover" alt="" src="${AGENTS[agent].portrait}">`;
    const mark = d?.killed ? '<span class="crk">✖ 击杀</span>' : (t?.killedMe ? '<span class="crd">☠ 阵亡</span>' : '');
    html += `<div class="crRow">
      <span class="crName">${em} ${name}</span>${mark}
      <span class="crNums"><b class="give">${d?d.dmg:0}</b><i>/${d?d.hits:0}发</i> · <b class="take">${t?t.dmg:0}</b><i>/${t?t.hits:0}发</i></span>
    </div>`;
  }
  html += '<div class="crLegend">给予伤害 · 承受伤害</div>';
  els.combatReport.innerHTML = html;
  els.combatReport.classList.remove('hidden');
}

function updateStatus(p){
  const a=p?.abilityState, labels=[];
  const live=['live','planted'].includes(G.match.phase);
  const clock=$('statusClock'),line=$('reloadLine');
  const count=(label,until)=>{if(until>G.now)labels.push(label+' '+(until-G.now).toFixed(1)+'s');};
  if(live && a){
    if(!p.alive){
      if(p.ult>=AGENTS[p.agent].ultCost)count('X 复活',a.cloveReviveUntil);
    }else{
      if(a.cocoon)count('被缚 · 等待队友破茧',a.cocoon.until);
      if(a.duel)count('决斗 · '+a.duel.target.name,a.duel.until);
      if(p.channel==='downed')count('等待救援',a.downedUntil);
      if(p.channel==='revive')count('扶起队友',G.now+3-p.rescue.elapsed);
      count('返场',a.runItBack?.until);
      count('击杀续命',a.cloveProveUntil);
      count('超频',a.overdriveUntil);
      count('女皇',p.empressUntil);
      count('双重契约',a.doubleTapUntil);
      count('进化',a.evolutionUntil);
      count('无敌',a.dismissUntil);
      if(a.isoShield)labels.push('护盾');
    }
  }
  clock.classList.toggle('hidden',!labels.length);
  clock.classList.toggle('urgent',!!(a?.cocoon||a?.cloveProveUntil||a?.duel||!p?.alive));
  const text=labels.join('　');
  if(clock.textContent!==text)clock.textContent=text;
  const w=p?.alive && curWeapon(p);
  const loading=live && w?.reloadEnd>G.now;
  line.classList.toggle('hidden',!loading);
  if(loading)line.firstChild.style.transform='scaleX('+clamp(1-(w.reloadEnd-G.now)/reloadSeconds(w),0,1)+')';
}

export function updateHUD(){
  const m = G.match, p = G.player;
  if(!m) return;

  const cm=G.castMode,draw=cm && ['recon','shock'].includes(cm.def.type);
  const meter=$('drawMeter');
  meter.classList.toggle('hidden',!draw);
  if(draw){
    const line='蓄力 '+Math.round(cm.charge*100)+'% · 反弹 '+cm.bounces+' 次';
    if(meter.firstChild.textContent!==line)meter.firstChild.textContent=line;
    meter.lastChild.value=cm.charge;
  }
  const radio=commandSource();
  if(!radio && G.radioOpen)G.hooks.radio(false);
  $('radioHint').classList.toggle('hidden',!radio || G.radioOpen);
  const cmd=m.directive;
  const orderText=cmd?cmd.label+(Number.isFinite(cmd.expires)?' · '+Math.ceil(cmd.expires-G.now)+'s':
    cmd.site&&cmd.key>6&&!cmd.scouts?' · '+cmd.site:''):'小队指令';
  if($('radioLabel').textContent!==orderText)$('radioLabel').textContent=orderText;
  updateOverlays(p);
  updateStatus(p);
  // 站在烟雾里：全屏烟雾遮罩（修复烟内能看到外面的 bug）
  if(els.smokeFog){
    let inSmoke = false;
    if(G.camera && (m.phase==='live'||m.phase==='planted')){
      const {x:ex,y:ey,z:ez}=G.camera.position;
      for(const s of G.smokes){
        if(s.axis)continue;
        const dx = ex-s.pos.x, dy = (ey-s.pos.y)*s.r/(s.ry||s.r), dz = ez-s.pos.z;
        if(dx*dx+dy*dy+dz*dz < s.r*s.r){ inSmoke = true; break; }
      }
    }
    els.smokeFog.style.opacity = inSmoke ? 1 : 0;
  }

  // 战斗报告：购买阶段显示上回合数据（无畏契约式）
  renderCombatReport(m.phase === 'buy' && !!p);

  // Close the tactical targeter on death or round end.
  if(sMap.open){
    const ph = m.phase;
    if(!mapCasterReady() || (ph!=='live' && ph!=='planted')) closeSmokeMap(false);
    else drawSmokeMap();
  }

  els.scoreAlly.textContent = m.score.ally;
  els.scoreEnemy.textContent = m.score.enemy;
  els.roundLabel.textContent = `回合 ${m.round}`;
  els.sideTag.textContent = m.allySide==='atk' ? '进攻方' : '防守方';

  let t = m.tPhase - G.now;
  if(m.training){
    els.clock.textContent='靶场';
    els.roundLabel.textContent=G.map.name;
    els.sideTag.textContent='B 装备 · H 重置';
    els.scoreAlly.textContent=p.kills;
    els.scoreEnemy.textContent=p.stats.heads;
  }else if(m.phase==='buy') els.clock.textContent = `购买 ${fmtTime(t)}`;
  else if(m.phase==='planted') els.clock.textContent = fmtTime(m.spike.explodeAt - G.now);
  else if(m.phase==='end') els.clock.textContent = '—';
  else els.clock.textContent = fmtTime(t);
  els.clock.classList.toggle('danger', m.phase==='planted' || (m.phase==='live' && t<20));
  if(G.buyOpen && !m.training) $('buyTimer').textContent = fmtTime(t);
  const sp = m.spike;
  let objective = '';
  if(m.training)objective='击杀 '+p.kills+' · 伤害 '+p.stats.damage+' · 爆头 '+p.stats.heads;
  else if(m.phase==='planted') objective = `${sp.site} 点 · SPIKE 已安放`;
  else if(m.phase==='buy' || m.phase==='live'){
    if(sp.state==='dropped') objective = 'SPIKE 已掉落';
    else if(sp.carrier && (m.allySide==='atk' || G.observer)){
      objective = `${sp.carrier===p?'你':sp.carrier.name} 携带 SPIKE · ${m.plan.site} 点`;
    }
  }
  els.spikeTag.textContent = objective;
  els.spikeTag.classList.toggle('hidden', !objective);
  els.spikeTag.classList.toggle('carried', m.training || sp.state==='carried');
  const watching=p && !p.alive && radio && G.observerTarget?.alive;
  $('observerName').classList.toggle('hidden',!watching && !(G.observer && G.observerTarget));
  $('observerName').classList.toggle('fallen',!!watching);
  if(watching){
    const label='观战 '+G.observerTarget.name+' · 空格换人 · V 视角 · Z 指挥';
    if($('observerName').textContent!==label)$('observerName').textContent=label;
  }
  if(G.observer && G.observerTarget){
    $('observerName').textContent = `${G.observerTarget.name} · ${G.spectatingEnt?'第一':'第三'}人称`;
  }

  // alive dots
  const allies = G.ents.filter(e=>e.team==='ally');
  const enemies = G.ents.filter(e=>e.team==='enemy');
  const dots = (box, list)=>{
    if(box.children.length !== list.length){
      box.innerHTML = list.map(()=> '<i></i>').join('');
    }
    list.forEach((e,i)=> box.children[i].classList.toggle('dead', !e.alive));
  };
  dots(els.dotsAlly, allies);
  dots(els.dotsEnemy, enemies);

  if(!p){
    // 观战模式：隐藏玩家专属 UI，保留雷达/队伍状态
    els.hpBox?.classList.add('hidden');
    els.ammoBox?.classList.add('hidden');
    els.money?.classList.add('hidden');
    els.ultPts?.parentElement?.classList.add('hidden');
    els.abilityBox?.classList.add('hidden');
    els.crosshair.style.display = 'none';
    els.scope.classList.add('hidden');
    drawMinimap();
    renderTeamBar();
    return;
  }
  // 正常模式确保 UI 显示
  els.hpBox?.classList.remove('hidden');
  els.ammoBox?.classList.remove('hidden');
  els.money?.classList.remove('hidden');
  els.ultPts?.parentElement?.classList.remove('hidden');
  els.abilityBox?.classList.remove('hidden');

  // hp
  els.hpNum.textContent = Math.ceil(p.hp);
  els.armorNum.textContent = Math.ceil(p.armor);
  els.hpBar.style.transform = `scaleX(${clamp(p.hp/100,0,1)})`;
  els.armorBar.style.transform = `scaleX(${clamp(p.armor/50,0,1)})`;
  els.money.textContent = m.training?'无限补给':`¥ ${p.money}`;
  const aDef = AGENTS[p.agent];
  els.ultPts.textContent = `${p.ult}/${aDef.ultCost}`;

  // ammo
  const w = curWeapon(p);
  if(p.knifeUlt>0){
    els.ammoNum.innerHTML = `${p.knifeUlt} <span>飞刃</span>`;
    els.weapName.textContent = '锋刃风暴';
  } else if(p.arrowUlt>0){
    els.ammoNum.innerHTML = `${p.arrowUlt} <span>能量矢</span>`;
    els.weapName.textContent = '猎杀之矢（穿墙）';
  } else if(p.rocketUlt>0){
    els.ammoNum.innerHTML = `${p.rocketUlt} <span>火箭弹</span>`;
    els.weapName.textContent = '毁灭者火箭';
  } else if(w.def.cat==='melee'){
    els.ammoNum.innerHTML = '—';
    els.weapName.textContent = '战术刀';
  } else {
    els.ammoNum.innerHTML = `${w.ammo} <span>/ ${w.reserve}</span>`;
    els.weapName.textContent = w.def.name.toUpperCase() + (w.reloadEnd>G.now?' 换弹中…':'');
  }
  els.slot1.classList.toggle('on', p.slot==='primary');
  els.slot2.classList.toggle('on', p.slot==='secondary');
  els.slot3.classList.toggle('on', p.slot==='knife');
  els.slot1.style.opacity = p.weapons.primary ? 1 : .35;

  // abilities
  renderAbilities(p, aDef);

  // scope
  const scoped = p.ads && w.def.ads?.scope && p.alive;
  els.scope.classList.toggle('hidden', !scoped);
  const {ink,len,gap,dot,dynamic}=G.settings;
  const movement=p.grounded?Math.max(0,Math.hypot(p.vel.x,p.vel.z)-1.1):8;
  const extra=dynamic?Math.round((movement+playerView.bloom*3.5)*(p.ads?.65:1)):0;
  els.crosshair.style.setProperty('--ink',ink);
  els.crosshair.style.setProperty('--len',len+'px');
  els.crosshair.style.setProperty('--gap',(gap+extra)+'px');
  els.crosshair.classList.toggle('dot',dot);
  const r=p.resources, state=p.abilityState;
  const gauge=({
    viper:['燃料',r.fuel,100],neon:['滑铲 '+r.slideCharges+' · 能量',r.energy,100],
    skye:['治疗',r.regrowth,100],astra:['星体',r.stars,4],
    jett:state.jettDash && ['冲刺秒数',Math.max(0,state.jettDash.until-G.now),7.5],
  })[p.agent];
  const text=gauge?gauge[0]+' '+Math.ceil(gauge[1]):'';
  const resource=$('resource');
  if(resource.dataset.value!==text){
    resource.dataset.value=text;
    resource.textContent=text;
    if(gauge){const bar=document.createElement('meter');bar.max=gauge[2];bar.value=gauge[1];resource.appendChild(bar);}
  }
  els.crosshair.style.display = scoped || !p.alive ? 'none' : 'block';

  drawMinimap();
  renderTeamBar();
}

let abCache = '';
function renderAbilities(p, aDef){
  const suppressed = G.now < (p.suppressedUntil||0);
  const parts = [];
  for(const k of ['c','q','e']){
    const ab = p.ab[k];
    const again=canRecast(p,ab.def.type);
    const onCd=k==='e' && ab.n===0 && !again && G.now<p.abCd.e;
    const cdTxt = suppressed ? '⊘' : again ? '↻' : (onCd ? Math.ceil(p.abCd.e - G.now) : '');
    parts.push({k, def:ab.def, name:ab.def.name, n:ab.n, empty: (ab.n<=0&&!again)||onCd||suppressed, cdTxt});
  }
  const ultReady = p.ult >= aDef.ultCost || p.weapons.tour?.ammo>0;
  const sig = p.agent+parts.map(x=>`${x.k}${x.n}${x.empty}${x.cdTxt}`).join()+`x${p.ult}${ultReady}${suppressed}`;
  if(sig===abCache) return;
  abCache = sig;
  els.abilityBox.innerHTML = parts.map(x=>
    `<div class="ab ${x.empty?'empty':''}" title="${x.name}">
      <span class="key">${x.k.toUpperCase()}</span><span class="ic">${abilityIcon(x.def)}</span>
      <span class="n">${x.cdTxt||x.n}</span></div>`
  ).join('') + `<div class="ab ult ${ultReady?'ready':''} ${suppressed?'empty':''}" title="${aDef.ab.x.name}">
    <span class="key">X</span><span class="ic">${abilityIcon(aDef.ab.x)}</span>
    <span class="n">${p.ult}/${aDef.ultCost}</span></div>`;
}

let tbCache = '';
function renderTeamBar(){
  // 观战模式（无玩家）显示双方全员血量；正常模式显示己方队友血量
  const rows = [];
  if(!G.player){
    for(const e of G.ents){
      rows.push({e, enemy: e.team==='enemy'});
    }
  } else {
    for(const e of G.ents) if(e.team==='ally' && !e.isPlayer) rows.push({e, enemy:false});
  }
  const sig = String(G.match.spike.carrier?.id)+rows.map(r=>`${r.e.name}${r.e.alive}${Math.ceil(r.e.hp)}${r.enemy}`).join();
  if(sig===tbCache) return;
  tbCache = sig;
  els.teamBar.innerHTML = rows.map(({e,enemy})=>
    `<div class="tm ${e.alive?'':'dead'} ${enemy?'foe':''}"><img src="${AGENTS[e.agent].portrait}" alt=""><span>${G.match.spike.carrier===e?'◆ ':''}${e.name}</span>
     <span class="hpbar"><i style="width:${e.alive?Math.ceil(e.hp):0}%"></i></span>
     <span class="hp">${e.alive?Math.ceil(e.hp):'☠'}</span></div>`).join('');
}

export function showLockHint(show){
  els.lockHint.classList.toggle('hidden', !show);
  if(show) $('pauseInfo').textContent = G.match.training?G.map.name+' · 训练靶场':`${G.map.name} · 回合 ${G.match.round} · ${fmtTime(G.match.tPhase-G.now)}`;
}
