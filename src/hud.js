import { G, saveSettings } from './state.js?v=31';
import { WEAPONS, AGENTS, SKINS, DIFFICULTIES, L_ARMOR_COST, H_ARMOR_COST } from './config.js?v=31';
import { MAPS, inAnyOpen, snapToNav, WORLD } from './map.js?v=31';
import { fmtTime, clamp, dist2d, V3 } from './utils.js?v=31';
import { curWeapon, eyePos, losBlocked } from './combat.js?v=31';
import { DEFUSE_SECONDS, PLANT_SECONDS } from './objective.js';
import { scheduleAbilityEvent } from './abilityCore.js';
import { weaponRefund, armorRefund, tryBuyWeapon, tryBuyArmor, trySellWeapon, trySellArmor, sideOf } from './game.js?v=31';
import { buyAbility, sellAbility } from './abilities.js?v=31';
import { spawnSmoke, targetRing } from './effects.js?v=31';
import { abilityIcon } from './icons.js?v=31';
import { sfx, setVolume } from './audio.js?v=31';

const $ = id => document.getElementById(id);
let els = {};
let mmStatic = null;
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
  G.hooks.refreshBuy = buildBuyMenu;
  G.hooks.matchOver = matchOver;
  G.hooks.openSmokeMap = openSmokeMap;

  els.smokeMapCanvas.addEventListener('click', smokeMapClick);
  els.smokeMap.addEventListener('contextmenu', e=>{ e.preventDefault(); closeSmokeMap(); });

  $('buyClose').onclick = ()=> setBuyOpen(false,true);
  $('buyReady').onclick = ready;
  $('leaveMatch').onclick = ()=>{
    if(confirm('退出本场比赛并返回选图？')) location.reload();
  };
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
    if(e.code==='Escape' && G.buyOpen) setBuyOpen(false,true);
    else if(e.code==='Escape' && !G.locked) G.hooks.pause();
    if(G.match.phase!=='buy') return;
    if(e.code==='KeyB' && G.player) setBuyOpen(!G.buyOpen,true);
    if(e.code==='Enter' && !(G.buyOpen && e.target===$('buyClose'))){
      e.preventDefault();
      ready();
    }
  });
  buildSettings();
  prerenderMinimap();
}

function updateOverlays(p){
  const flash = clamp(((p?.flashUntil||0)-G.now)/1.2,0,1);
  const daze = clamp((p?.dazeUntil||0)-G.now,0,1);
  els.flashOverlay.style.opacity = p?.alive ? Math.max(.96*flash*flash,.38*daze) : 0;
  if(G.now>=bannerUntil) els.banner.classList.add('hidden');
  if(G.now>=messageUntil) els.helpTip.classList.add('hidden');
}

// ---------- controller tactical targeting map ----------
const sMap = { open:false, ent:null, key:null, placed:0 };
function openSmokeMap(ent, key, mode='smoke'){
  if(sMap.open) return;
  G.hooks.releaseInput?.();
  sMap.open = true; sMap.ent = ent; sMap.key = key; sMap.placed = 0; sMap.mode = mode;
  els.smokeMap.querySelector('h2').textContent = mode==='tp' ? '🌑 从影而袭 — 点击地图传送' : '🛰️ 空降烟幕 — 战术地图';
  els.smokeMap.classList.remove('hidden');
  G.menuOpen = true;
  document.exitPointerLock?.();
  drawSmokeMap();
}
function closeSmokeMap(relock=true){
  if(!sMap.open) return;
  const { ent, key, placed } = sMap;
  sMap.open = false;
  els.smokeMap.classList.add('hidden');
  G.menuOpen = false;
  if(placed > 0 && key==='e' && ent) ent.abCd.e = G.now + (ent.ab[key]?.def.cd || 20);
  if(relock) G.hooks.requestLock?.();
  else if(G.player && !G.locked) G.hooks.pause?.();
}
function smokeMapKey(code){
  if(!sMap.open) return false;
  if(['KeyE','Escape','KeyC','KeyQ','KeyX','Digit1','Digit2','Digit3'].includes(code)){
    closeSmokeMap();
    return true;
  }
  return false;
}
function drawSmokeMap(){
  const c = els.smokeMapCanvas, g = c.getContext('2d');
  const k = 460/WORLD, off = WORLD/2;
  g.clearRect(0,0,460,460);
  g.drawImage(mmStatic, 0,0,230,230, 0,0,460,460);
  // 已存在的烟雾
  g.fillStyle = 'rgba(220,226,234,.45)';
  for(const s of G.smokes){ g.beginPath(); g.arc((s.pos.x+off)*k,(s.pos.z+off)*k, s.r*k, 0, 7); g.fill(); }
  const p = sMap.ent;
  if(p){
    // 队友位置
    g.fillStyle = '#39d0c9';
    for(const e of G.ents){
      if(!e.alive || e.team!==p.team || e===p) continue;
      g.beginPath(); g.arc((e.pos.x+off)*k,(e.pos.z+off)*k, 4, 0, 7); g.fill();
    }
    // 自己（带朝向）
    g.save();
    g.translate((p.pos.x+off)*k,(p.pos.z+off)*k);
    g.rotate(-p.yaw);
    g.fillStyle = '#fff';
    g.beginPath(); g.moveTo(0,-9); g.lineTo(6,7); g.lineTo(-6,7); g.closePath(); g.fill();
    g.restore();
  }
  if(sMap.mode==='tp'){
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
  if(!ent?.alive || (ph!=='live' && ph!=='planted')){ closeSmokeMap(false); return; }
  const slot = ent.ab[sMap.key];
  if(sMap.mode!=='tp' && slot.n <= 0){ closeSmokeMap(); return; }
  const rect = els.smokeMapCanvas.getBoundingClientRect();
  const k = 460/WORLD, off = WORLD/2;
  const wx = (e.clientX - rect.left) * (460/rect.width) / k - off;
  const wz = (e.clientY - rect.top) * (460/rect.height) / k - off;
  if(!inAnyOpen(wx, wz)){ sfx.deny(); return; }
  if(sMap.mode==='tp'){
    // 从影而袭：地图传送
    const from = ent.pos.clone();
    const dest = snapToNav(V3(wx, 0, wz));
    ent.pos.set(dest.x, dest.y, dest.z);
    ent.vel.set(0,0,0);
    ent.ult = 0;
    targetRing(V3(from.x,0,from.z), 1.6, 900, 0x8a6fd8);
    targetRing(V3(dest.x,0,dest.z), 1.6, 900, 0x8a6fd8);
    sfx.teleport(0);
    G.hooks.hudMsg?.('暗影降临！');
    closeSmokeMap();
    return;
  }
  slot.n--;
  sMap.placed++;
  const pt = V3(wx, 0, wz);
  targetRing(pt, 4.5, 1200);
  scheduleAbilityEvent(G.abilityEvents,G.now+1.1,()=>spawnSmoke(pt,4.5,19),'smoke');
  sfx.ability();
  drawSmokeMap();
  if(slot.n <= 0) closeSmokeMap();
}

// ---------- 设置 ----------
function buildSettings(){
  const s = G.settings;
  const sens = $('setSens'), fov = $('setFov'), vol = $('setVol');
  const upd = ()=>{
    $('setSensV').textContent = (+sens.value).toFixed(2);
    $('setFovV').textContent = fov.value;
    $('setVolV').textContent = Math.round(vol.value*100)+'%';
  };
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

function drawMapPreview(map){
  const canvas = $('mapPreview'), ctx = canvas.getContext('2d');
  const k = canvas.width/WORLD;
  ctx.setTransform(k,0,0,k,canvas.width/2,canvas.height/2);
  ctx.clearRect(-WORLD/2,-WORLD/2,WORLD,WORLD);
  const rect = ([x,z,x2,z2])=>ctx.fillRect(x,z,x2-x,z2-z);
  ctx.fillStyle = '#335164';
  map.open.forEach(rect);
  ctx.fillStyle = '#60899a';
  map.platforms.forEach(rect);
  map.bridges.forEach(rect);
  ctx.fillStyle = '#101e29';
  map.innerWalls.forEach(rect);
  for(const [x,z,size] of map.crates) ctx.fillRect(x-size/2,z-size/2,size,size);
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
  $('mapName').textContent = map.name;
  $('mapDesc').textContent = map.desc;
}

// ---------- 开局选择（两步式：先选图 → 再选特工） ----------
export function showAgentSelect(cb){
  const toStep = (n)=>{
    els.stepMaps.classList.toggle('hidden', n!==1);
    els.stepAgents.classList.toggle('hidden', n!==2);
    els.agentSelect.scrollTop = 0;
    if(els.selectSub) els.selectSub.textContent = n===1 ? '第 1 步 · 选择地图与难度' : '第 2 步 · 选择你的特工';
  };
  $('toAgents').onclick = ()=> toStep(2);
  $('backMaps').onclick = ()=> toStep(1);
  toStep(1);
  // 地图
  let mapSel = MAPS[0].id;
  drawMapPreview(MAPS[0]);
  els.mapCards.innerHTML = '';
  MAPS.forEach((m,i)=>{
    const card = document.createElement('button');
    card.className = 'mapCard' + (i===0?' sel':'');
    card.title = m.desc;
    card.setAttribute('aria-pressed', i===0);
    card.innerHTML = `<span>${String(i+1).padStart(2,'0')}</span><h3>${m.name}</h3>`;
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
  const roles = {all:'全部',Duelist:'决斗',Initiator:'先锋',Controller:'控场',Sentinel:'哨卫'};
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
    card.tabIndex = 0;
    card.onkeydown = e=>{
      if(e.code==='Enter' || e.code==='Space'){ e.preventDefault(); card.click(); }
    };
    card.style.setProperty('--ac', '#'+a.color.toString(16).padStart(6,'0'));
    card.innerHTML = `<img class="portrait" src="${a.portrait}" alt="${a.name}"><h2>${a.name}</h2><div class="role">${a.role} · ${a.desc}</div>
      <ul>
        <li>${abilityIcon(a.ab.c)}<span class="k">C</span><b>${a.ab.c.name}</b></li>
        <li>${abilityIcon(a.ab.q)}<span class="k">Q</span><b>${a.ab.q.name}</b></li>
        <li>${abilityIcon(a.ab.e)}<span class="k">E</span><b>${a.ab.e.name}</b> <i>免费</i></li>
        <li>${abilityIcon(a.ab.x)}<span class="k">X</span><b>${a.ab.x.name}</b> <i>${a.ultCost}点</i></li>
      </ul>`;
    card.onclick = ()=>{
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
  if(!G.player || G.paused || G.menuOpen || (open && G.match?.phase!=='buy')) return;
  if(!open && els.buyMenu.contains(document.activeElement)) document.activeElement.blur();
  G.buyOpen = open;
  els.buyMenu.classList.toggle('hidden', !open);
  if(open){
    G.hooks.releaseInput?.();
    document.exitPointerLock?.();
    els.buyMenu.scrollTop = 0;
    buildBuyMenu();
  } else if(relock) G.hooks.requestLock?.();
}

function buildBuyMenu(){
  const p = G.player; if(!p) return;
  els.buyMoney.textContent = `¥ ${p.money}`;
  const m = G.match;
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
      const cls = owned ? (sellable?'owned sellable':'owned') : (p.money+weaponRefund(w.id)<w.cost?'noafford':'');
      html += `<div class="bitem ${cls}" data-w="${w.id}"><div class="nm">${w.name}</div><div class="pr">¥ ${w.cost}</div></div>`;
    }
    html += `</div></div>`;
  }
  els.buyWeapons.innerHTML = html;
  els.buyWeapons.querySelectorAll('.bitem').forEach(el=>{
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
  rhtml += `<div class="bcat"><h3>技能 — ${a.name}</h3><div class="bgrid">`;
  for(const k of ['c','q']){
    const ab = p.ab[k], d = ab.def;
    const full = ab.n >= d.max;
    const abSellable = ab.boughtRound===m.round && ab.boughtN>0 && ab.n>0;
    rhtml += `<div class="bitem abitem ${full?'owned':p.money<d.cost?'noafford':''} ${abSellable?'sellable':''}" data-ab="${k}">
      <div class="nm">${abilityIcon(d)}[${k.toUpperCase()}] ${d.name} (${ab.n}/${d.max})</div><div class="pr">¥ ${d.cost}</div></div>`;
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
  setTimeout(()=>{ el.style.opacity = 0; el.style.transition='opacity .5s'; }, 4200);
  setTimeout(()=> el.remove(), 4800);
  while(els.killfeed.children.length > 6) els.killfeed.firstChild.remove();
}

let hmT = 0;
function hitmarker(hs, kill){
  els.hitmarker.style.opacity = 1;
  els.hitmarker.classList.toggle('hs', !!hs);
  clearTimeout(hmT);
  hmT = setTimeout(()=> els.hitmarker.style.opacity = 0, kill?220:110);
}

let vigT = 0;
function damaged(){
  els.vignette.style.opacity = .9;
  clearTimeout(vigT);
  vigT = setTimeout(()=> els.vignette.style.opacity = 0, 320);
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
    const remaining = (1-prog)*(plant?PLANT_SECONDS:DEFUSE_SECONDS);
    els.progWrap.classList.toggle('defusing',!plant);
    els.progLabel.textContent = `${plant?'安放':'拆除'} SPIKE · ${remaining.toFixed(1)} 秒`;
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
    const label = e.isPlayer ? `${a.name}（你）` : a.name;
    return `<tr class="${e.isPlayer?'me':''} ${e.alive?'':'dead'}">
      <td class="${e.team==='ally'?'tAlly':'tEnemy'}">${label}</td>
      <td>${a.role}</td><td>${e.kills}</td><td>${e.deaths}</td>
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
  if(G.player){
    els.endSub.textContent = `${m.score.ally} : ${m.score.enemy} — 你 ${G.player.kills} 杀 / ${G.player.deaths} 死`;
  } else {
    els.endSub.textContent = `${m.score.ally} : ${m.score.enemy} — 观战结束`;
  }
}

// ---------- minimap ----------
function prerenderMinimap(){
  mmStatic = document.createElement('canvas');
  mmStatic.width = mmStatic.height = 230;
}
export function renderMinimapStatic(){
  const g = mmStatic.getContext('2d');
  g.fillStyle = '#0c141c';
  g.fillRect(0,0,230,230);
  const k = 230/WORLD, off = WORLD/2;
  g.fillStyle = '#26333d';
  for(const b of G.map.walls){
    g.fillRect((b.min.x+off)*k, (b.min.z+off)*k, (b.max.x-b.min.x)*k, (b.max.z-b.min.z)*k);
  }
  // 内墙/高台/箱子
  for(const r of G.map.mmExtra||[]){
    g.fillStyle = r.type==='wall' ? '#26333d' : r.type==='plat' ? '#3a4f5c' : '#31414d';
    g.fillRect((r.x1+off)*k, (r.z1+off)*k, (r.x2-r.x1)*k, (r.z2-r.z1)*k);
  }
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
  g.drawImage(mmStatic,0,0);
  const k = 230/WORLD, off = WORLD/2;
  const P = pos => [(pos.x+off)*k, (pos.z+off)*k];
  const m = G.match;

  // visible enemies (cache 0.25s)
  if(G.now - visCache.t > .25){
    visCache.t = G.now;
    visCache.list = [];
    if(G.player?.alive){
      const pe = eyePos(G.player);
      for(const e of G.ents){
        if(e.team!=='enemy' || !e.alive) continue;
        if(G.now < (e.revealedUntil||0) || !losBlocked(pe, eyePos(e))) visCache.list.push(e);
      }
    } else if(!G.player){
      // 观战模式显示所有存活 AI
      for(const e of G.ents) if(e.alive) visCache.list.push(e);
    }
  }

  // spike
  if(m && (m.spike.state==='planted' || m.spike.state==='dropped')){
    const [x,y] = P(m.spike.pos);
    g.fillStyle = '#ff4655';
    g.beginPath(); g.arc(x,y,4,0,7); g.fill();
    g.strokeStyle = '#ff4655';
    if(m.spike.state==='planted'){ g.beginPath(); g.arc(x,y,6+Math.sin(G.now*6)*2,0,7); g.stroke(); }
  }
  // allies
  for(const e of G.ents){
    if(!e.alive) continue;
    if(e.team==='ally' && !e.isPlayer){
      const [x,y] = P(e.pos);
      g.fillStyle = '#39d0c9';
      g.beginPath(); g.arc(x,y,3,0,7); g.fill();
    }
  }
  // 玩家可见敌人 / 观战全图
  for(const e of visCache.list){
    if(!e.alive) continue;
    const [x,y] = P(e.pos);
    g.fillStyle = e.team==='ally' ? '#39d0c9' : '#ff4655';
    g.beginPath(); g.arc(x,y,3,0,7); g.fill();
  }
  // 非观战模式仍按常规显示队友
  if(G.player){
    for(const e of G.ents){
      if(!e.alive || e.team!=='ally' || e.isPlayer) continue;
      const [x,y] = P(e.pos);
      g.fillStyle = '#39d0c9';
      g.beginPath(); g.arc(x,y,3,0,7); g.fill();
    }
  }
  // player wedge
  const p = G.player;
  if(p){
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
    const em = AGENTS[agent]?.emoji || '';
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

export function updateHUD(){
  const m = G.match, p = G.player;
  if(!m) return;

  updateOverlays(p);
  // 站在烟雾里：全屏烟雾遮罩（修复烟内能看到外面的 bug）
  if(els.smokeFog){
    let inSmoke = false;
    if(p && p.alive){
      const ex = p.pos.x, ey = p.pos.y + (p.crouch?1.15:1.55), ez = p.pos.z;
      for(const s of G.smokes){
        const dx = ex-s.pos.x, dy = ey-s.pos.y, dz = ez-s.pos.z;
        if(dx*dx+dy*dy+dz*dz < (s.r*.92)*(s.r*.92)){ inSmoke = true; break; }
      }
    }
    els.smokeFog.style.opacity = inSmoke ? .97 : 0;
  }

  // 战斗报告：购买阶段显示上回合数据（无畏契约式）
  renderCombatReport(m.phase === 'buy' && !!p);

  // Close the tactical targeter on death or round end.
  if(sMap.open){
    const ph = m.phase;
    if(!sMap.ent?.alive || (ph!=='live' && ph!=='planted')) closeSmokeMap(false);
    else drawSmokeMap();
  }

  els.scoreAlly.textContent = m.score.ally;
  els.scoreEnemy.textContent = m.score.enemy;
  els.roundLabel.textContent = `回合 ${m.round}`;
  els.sideTag.textContent = m.allySide==='atk' ? '进攻方' : '防守方';

  let t = m.tPhase - G.now;
  if(m.phase==='buy') els.clock.textContent = `购买 ${fmtTime(t)}`;
  else if(m.phase==='planted') els.clock.textContent = fmtTime(m.spike.explodeAt - G.now);
  else if(m.phase==='end') els.clock.textContent = '—';
  else els.clock.textContent = fmtTime(t);
  els.clock.classList.toggle('danger', m.phase==='planted' || (m.phase==='live' && t<20));
  if(G.buyOpen) $('buyTimer').textContent = fmtTime(t);
  const sp = m.spike;
  let objective = '';
  if(m.phase==='planted') objective = `${sp.site} 点 · SPIKE 已安放`;
  else if(m.phase==='buy' || m.phase==='live'){
    if(sp.state==='dropped') objective = 'SPIKE 已掉落';
    else if(m.allySide==='atk' || G.observer){
      objective = `${sp.carrier===p?'你':sp.carrier.name} 携带 SPIKE · ${m.plan.site} 点`;
    }
  }
  els.spikeTag.textContent = objective;
  els.spikeTag.classList.toggle('hidden', !objective);
  els.spikeTag.classList.toggle('carried', sp.state==='carried');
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
    $('observerName').classList.remove('hidden');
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
  els.money.textContent = `¥ ${p.money}`;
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
    const onCd = k==='e' && G.now < p.abCd.e;
    const cdTxt = suppressed ? '⊘' : (onCd ? Math.ceil(p.abCd.e - G.now) : '');
    parts.push({k, def:ab.def, name:ab.def.name, n:ab.n, empty: ab.n<=0||onCd||suppressed, cdTxt});
  }
  const ultReady = p.ult >= aDef.ultCost;
  const sig = parts.map(x=>`${x.k}${x.n}${x.empty}${x.cdTxt}`).join()+`x${p.ult}${ultReady}${suppressed}`;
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
  const sig = rows.map(r=>`${r.e.name}${r.e.alive}${Math.ceil(r.e.hp)}${r.enemy}`).join();
  if(sig===tbCache) return;
  tbCache = sig;
  els.teamBar.innerHTML = rows.map(({e,enemy})=>
    `<div class="tm ${e.alive?'':'dead'} ${enemy?'foe':''}"><img src="${AGENTS[e.agent].portrait}" alt=""><span>${e.name}</span>
     <span class="hpbar"><i style="width:${e.alive?Math.ceil(e.hp):0}%"></i></span>
     <span class="hp">${e.alive?Math.ceil(e.hp):'☠'}</span></div>`).join('');
}

export function showLockHint(show){
  els.lockHint.classList.toggle('hidden', !show);
  if(show) $('pauseInfo').textContent = `${G.map.name} · 回合 ${G.match.round} · ${fmtTime(G.match.tPhase-G.now)}`;
}
