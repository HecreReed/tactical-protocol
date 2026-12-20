import { gadget } from './models.js';
import { animate,cloud,curtain,field,column,shards } from './abilityVisuals.js';
import * as THREE from 'three';
import { G } from './state.js';
import { V3 } from './utils.js';
import { sfx } from './audio.js';
import { bridgeAt,colQuery, dropPosition } from './map.js';
import { registerUtility } from './abilityRuntime.js';

const pools = { tracers:[], flashes:[] };
let scene;

export function initFX(s){ scene=s; pools.tracers.length=pools.flashes.length=0; }

function getTracer(){
  let t = pools.tracers.find(t=>!t.active);
  if(!t){
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6),3));
    const mat = new THREE.LineBasicMaterial({color:0xffe9a0, transparent:true, opacity:.95, blending:THREE.AdditiveBlending, depthWrite:false});
    t = {line:new THREE.Line(geo,mat), active:false, life:0};
    scene.add(t.line);
    pools.tracers.push(t);
  }
  return t;
}
export function tracer(from,to,color=0xffe9a0){
  const t = getTracer();
  const p = t.line.geometry.attributes.position.array;
  p[0]=from.x;p[1]=from.y;p[2]=from.z;p[3]=to.x;p[4]=to.y;p[5]=to.z;
  t.line.geometry.attributes.position.needsUpdate = true;
  t.line.frustumCulled=false;
  t.line.material.color.setHex(color);
  t.line.material.opacity = .95;
  t.line.visible = true; t.active = true; t.life = .07;
}

function getFlash(color, size){
  let f = pools.flashes.find(f=>!f.active);
  if(!f){
    f = {mesh:new THREE.Mesh(new THREE.SphereGeometry(1,6,4),
      new THREE.MeshBasicMaterial({transparent:true})), active:false, life:0, max:0};
    scene.add(f.mesh);
    pools.flashes.push(f);
  }
  f.mesh.material.color.setHex(color);
  f.mesh.scale.setScalar(size);
  f.mesh.visible = true; f.active = true;
  return f;
}
export function impactFX(p){ const f=getFlash(0xe0e0d8,.09); f.mesh.position.copy(p); f.life=f.max=.1; }
export function bloodFX(p){ const f=getFlash(0xc02030,.16); f.mesh.position.copy(p); f.life=f.max=.16; }
export function muzzleFX(p){ const f=getFlash(0xffd070,.12); f.mesh.position.copy(p); f.life=f.max=.055; f.grow=2.5; }
function ripple(pos,radius,color,duration,kind,follow=null){
  if(!scene)return;
  const mesh=shards(color,radius,kind);
  mesh.position.copy(pos);scene.add(mesh);
  G.transientFX.push({mesh,type:kind,born:G.now,until:G.now+duration,follow});
}

export function castFX(ent,def,color){
  const intent=def.intent;
  if(intent==='escape')ripple(ent.pos,.73,color,.52,'lift');
  if(intent==='ultimate')ripple(ent.pos,1.66,color,.82,'lift',ent);
  if(intent==='info')targetRing(ent.pos,1.25,500,color,ent);
  if(intent==='heal')healingFX(ent);
  if(intent==='entry'||intent==='weapon')ripple(ent.pos,.62,color,.47,'pull',ent);
}

export function healingFX(ent){
  if(G.transientFX.some(f=>f.follow===ent&&f.type==='heal'))return;
  ripple(ent.pos,.53,0x50ffc2,.86,'heal',ent);
}
export function gravityFX(pos,r,lift){
  ripple(pos,r,0x36ffcd,lift?2:1.6,lift?'lift':'pull');
  targetRing(pos,r,lift?2000:1600,0x25e6bc);
}
export function teleportFX(p){
  ripple(p,1.16,0xb888ff,.64,'lift');
  targetRing(p,1.14,610,0x9672ff);
}
export function flashFX(p){
  ripple(p,2.2,0xffe79d,.39,'burst');
  const f=getFlash(0xfff8c7,.26);f.mesh.position.copy(p);f.life=f.max=.22;f.grow=3;
}

// 屏障与地形分段贴合，视线和子弹使用同一组竖直平面。
export function bindCocoon(target,owner){
  const mesh=new THREE.Mesh(new THREE.IcosahedronGeometry(.73,1),
    new THREE.MeshBasicMaterial({color:0x77dbff,wireframe:true,transparent:true,opacity:.8}));
  mesh.scale.y=1.52;
  mesh.position.copy(target.pos).y+=.98;
  scene.add(mesh);
  const node=registerUtility(G.utilities,{
    type:'cocoon',ownerId:owner.id,team:owner.team,mesh,pos:mesh.position,hitRadius:.87,hp:170,until:G.now+7,
    update(node,now){
      if(!target.alive || target.abilityState.cocoon!==node || target.channel!=='cocoon')node.until=now;
      mesh.rotation.y=now*1.4;
    },
    onDestroy(node,reason){
      removeMesh(node.mesh);
      if(target.abilityState.cocoon!==node)return;
      delete target.abilityState.cocoon;
      if(target.channel==='cocoon')target.channel=null;
      if(reason==='damage' && target.isPlayer)G.hooks.hudMsg?.('队友已击破茧体');
    },
  });
  return target.abilityState.cocoon=node;
}

// 沿整段屏障检测，窄墙和护盾两端也会阻挡推进。
function screenClear(wall,p){
  const {axis,r,h}=wall;
  const dx=Math.abs(axis.x*r), dz=Math.abs(axis.z*r);
  const boxes=colQuery(p.x-dx-.1,p.z-dz-.1,p.x+dx+.1,p.z+dz+.1);
  for(const list of [boxes,G.dynColliders])for(const b of list){
    if(b.max.y<=p.y-h+.35 || b.min.y>=p.y-h+2.1)continue;
    let lo=-r,hi=r;
    for(const k of ['x','z']){
      const a=b.min[k]-.06-p[k],z=b.max[k]+.06-p[k];
      if(Math.abs(axis[k])<1e-6){
        if(a>0||z<0){hi=lo-1;break;}
      }else{
        lo=Math.max(lo,Math.min(a/axis[k],z/axis[k]));
        hi=Math.min(hi,Math.max(a/axis[k],z/axis[k]));
      }
    }
    if(lo<=hi)return false;
  }
  return true;
}

function advanceScreen(wall,dt){
  const steps=Math.ceil(dt*wall.velocity.length()/.09);
  const next=wall.pos.clone();
  for(let i=0;i<steps;i++){
    next.addScaledVector(wall.velocity,dt/steps);
    if(!screenClear(wall,next)){wall.velocity=null;break;}
    wall.pos.copy(next);
  }
}

export function screenWall(points,duration,color,blocksBullets=false,velocity=null){
  const parts=[];
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],axis=b.clone().sub(a);axis.y=0;
    const width=axis.length();
    if(width<.05)continue;
    axis.normalize();
    const height=3.5+Math.abs(b.y-a.y);
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(width+.05,height),curtain(color));
    mesh.rotation.y=Math.atan2(-axis.z,axis.x);
    mesh.position.lerpVectors(a,b,.5).y=Math.min(a.y,b.y)+height*.5-.04;
    scene.add(mesh);
    const wall={mesh,pos:mesh.position,axis,r:width*.5,h:height*.5,born:G.now,until:G.now+duration,blocksBullets,velocity};
    if(velocity){
      wall.pos.addScaledVector(velocity,-.5);
      if(!screenClear(wall,wall.pos)){removeMesh(mesh);continue;}
      advanceScreen(wall,.5);
    }
    parts.push(wall);
    G.smokes.push(wall);
  }
  return parts;
}

export function screenHit(s,origin,dir,range){
  const normalX=-s.axis.z,normalZ=s.axis.x;
  const dot=normalX*dir.x+normalZ*dir.z;
  if(Math.abs(dot)<1e-6)return Infinity;
  const dx=s.pos.x-origin.x,dz=s.pos.z-origin.z;
  const d=(normalX*dx+normalZ*dz)/dot;
  if(d<0||d>=range||Math.abs(origin.y+d*dir.y-s.pos.y)>s.h)return Infinity;
  return Math.abs((dx-dir.x*d)*s.axis.x+(dz-dir.z*d)*s.axis.z)<=s.r+.025?d:Infinity;
}

export function spawnSmoke(pos,r,dur,color=0x889fda){
  const mesh=new THREE.Mesh(new THREE.SphereGeometry(r,28,18),cloud(color));
  const deck=G.map?.data?.levels?pos.y+4:bridgeAt(pos.x,pos.z)?.[4];
  const low=deck!=null && pos.y<deck-.4;
  const ry=low?Math.max(.3,(deck-.35-pos.y)/2):r;
  mesh.position.copy(pos).y+=low?ry:deck!=null?ry-.2:r*.5;
  mesh.scale.y=ry/r;
  const core=new THREE.Mesh(new THREE.RingGeometry(r*.83,r*.87,56),
    new THREE.MeshBasicMaterial({color,side:THREE.DoubleSide,transparent:true,opacity:.56,depthWrite:false}));
  core.rotation.x=-Math.PI/2;
  core.position.copy(pos).y+=.045;
  scene.add(mesh,core);
  const s={pos:mesh.position.clone(),r,ry,ground:pos.clone(),until:G.now+dur,mesh,core,born:G.now,color};
  G.smokes.push(s);
  sfx.smokePop(pos);
  return s;
}

const zoneColors={molly:0xff5021,slow:0x61c9ff,orbital:0xffc036,toxic:0x59d955};
export function spawnZone(type,pos,r,dur,dps,owner){
  const color=zoneColors[type]||0xff7944;
  const mesh=new THREE.Mesh(new THREE.CircleGeometry(r,64),field(color,type));
  mesh.rotation.x=-Math.PI/2;
  mesh.position.copy(pos).y+=.055;
  const sparks=shards(color,r,type==='orbital'?'lift':'drift');
  sparks.rotation.x=Math.PI/2;
  mesh.add(sparks);
  scene.add(mesh);
  let beam=null;
  if(type==='orbital'){
    const height=G.map?.data?.levels?3.65:34;
    beam=new THREE.Mesh(new THREE.CylinderGeometry(r*.92,r,height,48,1,true),column(color));
    beam.position.copy(pos).y+=height/2;
    scene.add(beam);
  }
  const z={type,pos:pos.clone(),r,until:G.now+dur,born:G.now,dps,owner,mesh,beam,sparks,tick:0};
  G.zones.push(z);
  return z;
}

export function targetRing(pos,r,dur,color=0xff4655,owner=null){
  if(owner && G.player && owner.team!==G.player.team)return null;
  const ring=new THREE.Mesh(new THREE.CircleGeometry(r,64),field(color,'target'));
  ring.rotation.x=-Math.PI/2;
  ring.position.copy(pos).y+=.08;
  scene.add(ring);
  G.transientFX.push({mesh:ring,born:G.now,until:G.now+dur/1000,type:'target-ring'});
  return ring;
}

// ---- Killjoy/Cypher：哨戒炮塔 ----
export function spawnTurret(pos, yaw, ent){
  const g = new THREE.Group();
  const teamCol = ent.team==='ally' ? 0x3fb3ad : 0xd04555;
  const legMat = new THREE.MeshStandardMaterial({color:0x2a333c, roughness:.8});
  for(let i=0;i<3;i++){
    const leg = new THREE.Mesh(new THREE.BoxGeometry(.06,.5,.06), legMat);
    const a = i/3*Math.PI*2;
    leg.position.set(Math.cos(a)*.22,.25,Math.sin(a)*.22);
    leg.rotation.z = Math.cos(a)*.35; leg.rotation.x = -Math.sin(a)*.35;
    g.add(leg);
  }
  const head = new THREE.Mesh(new THREE.BoxGeometry(.42,.3,.42),
    new THREE.MeshStandardMaterial({color:0x9fb0ba, roughness:.6, metalness:.3}));
  head.position.y = .62;
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(.035,.035,.4),
    new THREE.MeshStandardMaterial({color:0x232b33, roughness:.5}));
  barrel.rotation.x = Math.PI/2; barrel.position.set(0,.62,-.35);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(.05,6,4),
    new THREE.MeshBasicMaterial({color:teamCol}));
  eye.position.set(0,.7,-.22);
  g.add(head, barrel, eye);
  g.position.copy(pos); g.rotation.y = yaw;
  scene.add(g);
  const t = { pos:pos.clone(), yaw, team:ent.team, owner:ent, hp:125, nextFire:0, mesh:g, lamp:eye, until:G.now+45 };
  t.utility = registerUtility(G.utilities, { type:'turret', team:ent.team, ownerId:ent.id, hp:t.hp, pos:t.pos, until:t.until, recallable:true, source:t, onDestroy:()=>{ t.hp=0; } });
  G.turrets.push(t);
  sfx.wall(pos);
  return t;
}

// ---- Killjoy/Cypher：绊网 ----
export function spawnTrap(pos, yaw, ent){
  const g = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({color:0x2a333c, roughness:.8});
  const w = 2.2;
  const p1 = new THREE.Mesh(new THREE.CylinderGeometry(.04,.05,.9,5), postMat);
  const p2 = p1.clone();
  p1.position.set(-w/2,.45,0); p2.position.set(w/2,.45,0);
  const wire = new THREE.Mesh(new THREE.BoxGeometry(w,.02,.02),
    new THREE.MeshBasicMaterial({color:ent.team==='ally'?0x3fd0c9:0xff5060, transparent:true, opacity:.75}));
  wire.position.y = .55;
  g.add(p1,p2,wire);
  g.position.copy(pos); g.rotation.y = yaw;
  scene.add(g);
  const tr = { pos:pos.clone(), team:ent.team, owner:ent, mesh:g, until:G.now+90 };
  tr.utility = registerUtility(G.utilities, { type:'trapwire',hitRadius:.24, team:ent.team, ownerId:ent.id, hp:20, pos:tr.pos, until:tr.until, recallable:true, source:tr });
  G.traps.push(tr);
  return tr;
}

// ---- 投掷物可视化：发光弹体 + 拖尾轨迹 ----
export function deployNode(type,pos,owner,duration,hp,extra={}){
  const color=owner.team==='enemy'?0xff526c:type==='suppress'?0xb288ff:0x41ffe1;
  const mesh=gadget(type,color);
  mesh.position.copy(pos);
  mesh.scale.setScalar(type==='recon'?.76:1.5);
  scene.add(mesh);
  return registerUtility(G.utilities,{type,team:owner.team,ownerId:owner.id,hp,pos,mesh,
    until:G.now+duration,hitRadius:.28,onDestroy:()=>removeMesh(mesh),...extra});
}

const projColors = { glider:0x9cec55,relay:0x5aeaff,meddle:0xdf82ff,hot:0xff5e19,gravnet:0x80b9ff,gekkoMosh:0xabff56,razorvine:0xc8a1ff,smoke:0xbfc9d8, flash:0xffe9a0, molly:0xff7a30, slow:0x7fd0ff, shock:0x8fd3ff,
  recon:0x39d0c9, nade:0xff9a3d, bignade:0xff7a30, frag:0x9fb4ff, acid:0x59d97f, suppress:0xb478ff, rocket:0xffd070, clusterlet:0xffb060 };
const TRAIL_N = 16;
export function attachProjectileVisual(p){
  const col = projColors[p.type] ?? (p.owner?.team==='enemy'?0xff6979:0x46ffe2);
  const g=new THREE.Group();
  const kind=p.scoutType||p.type;
  const model=gadget(kind,col);
  if(p.type==='clusterlet')model.scale.setScalar(.55);
  else if(!p.scoutType && !['boombot','recon','shock','rocket','glider'].includes(kind))model.scale.setScalar(1.5);
  g.add(model);
  g.position.copy(p.pos);
  scene.add(g);
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL_N*3), 3));
  const trail = new THREE.Line(trailGeo,
    new THREE.LineBasicMaterial({color:col, transparent:true, opacity:.6, blending:THREE.AdditiveBlending, depthWrite:false}));
  trail.frustumCulled = false;
  scene.add(trail);
  p.mesh = g; p.trail = trail; p.trailPts = [];
}
export function updateProjectileVisual(p, dt){
  if(!p.mesh) return;
  p.mesh.visible=p.trail.visible=G.controlMode?.unit!==p;
  p.mesh.position.copy(p.pos);
  if(p.vel.lengthSq()>.001){
    p.mesh.rotation.set(Math.atan2(p.vel.y,Math.hypot(p.vel.x,p.vel.z)),Math.atan2(-p.vel.x,-p.vel.z),0,'YXZ');
  }
  if(!p.scoutType && !['recon','shock','relay','suppress','rocket','boombot','glider'].includes(p.type))p.mesh.rotateZ((G.now-p.born)*4);
  if(p.type==='boombot'||p.scoutType==='camera')p.trail.visible=false;
  p.trailPts.push(p.pos.clone());
  if(p.trailPts.length > TRAIL_N) p.trailPts.shift();
  const a = p.trail.geometry.attributes.position.array;
  for(let i=0;i<TRAIL_N;i++){
    const q = p.trailPts[Math.min(i, p.trailPts.length-1)] || p.pos;
    a[i*3]=q.x; a[i*3+1]=q.y; a[i*3+2]=q.z;
  }
  p.trail.geometry.attributes.position.needsUpdate = true;
}
export function removeProjectileVisual(p){
  if(p.owner?.abilityState?.glider===p)delete p.owner.abilityState.glider;
  if(p.mesh){ removeMesh(p.mesh); p.mesh = null; }
  if(p.trail){ removeMesh(p.trail); p.trail = null; }
}

// ---- 掉落武器 ----
export function spawnDrop(weapon, pos){
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(.09,.09,.72),
    new THREE.MeshStandardMaterial({color:0x2c3640, roughness:.55, metalness:.35}));
  const mag = new THREE.Mesh(new THREE.BoxGeometry(.06,.16,.13),
    new THREE.MeshStandardMaterial({color:0x1e262e, roughness:.7}));
  mag.position.set(0,-.05,.08);
  const glow = new THREE.Mesh(new THREE.BoxGeometry(.11,.02,.2),
    new THREE.MeshBasicMaterial({color:0xf5c56b, transparent:true, opacity:.9}));
  glow.position.set(0,.06,-.15);
  g.add(body, mag, glow);
  const floor = dropPosition(pos);
  g.position.copy(floor).y += .12;
  g.rotation.y = Math.random()*Math.PI*2;
  g.rotation.z = .12;
  scene.add(g);
  const d = { w: weapon, pos: floor, mesh: g };
  G.drops.push(d);
  return d;
}
export function removeDrop(d){
  removeMesh(d.mesh);
  const i = G.drops.indexOf(d);
  if(i>=0) G.drops.splice(i,1);
}

// ---- 通用部署装置（醒目可辨识：队伍色脉冲灯 + 独特轮廓） ----
export function spawnDevice(type, pos, ent, opts={}){
  const teamCol = ent.team==='ally' ? 0x39d0c9 : 0xff4655;
  const g = new THREE.Group();
  const lampMat = new THREE.MeshBasicMaterial({color:teamCol});
  let lamp = null, ring = null;
  if(type==='nano'){
    // 纳米蜂群：地面圆盘 + 四颗浮动蜂群粒
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(.42,.5,.12,10),
      new THREE.MeshStandardMaterial({color:0x2c3640, roughness:.6, metalness:.3}));
    disc.position.y = .06;
    g.add(disc);
    for(let i=0;i<4;i++){
      const bee = new THREE.Mesh(new THREE.SphereGeometry(.05,6,5), lampMat);
      const a = i/4*Math.PI*2;
      bee.position.set(Math.cos(a)*.3, .3, Math.sin(a)*.3);
      g.add(bee);
    }
    lamp = new THREE.Mesh(new THREE.SphereGeometry(.08,8,6), lampMat);
    lamp.position.y = .16;
    g.add(lamp);
  } else if(type==='alarm'){
    // 警报机器人：立式小机器人 + 天线警灯
    const body = new THREE.Mesh(new THREE.BoxGeometry(.34,.5,.3),
      new THREE.MeshStandardMaterial({color:0x9fb0ba, roughness:.5, metalness:.35}));
    body.position.y = .45;
    const legL = new THREE.Mesh(new THREE.BoxGeometry(.08,.2,.12), new THREE.MeshStandardMaterial({color:0x2a333c}));
    legL.position.set(-.12,.1,0);
    const legR = legL.clone(); legR.position.x = .12;
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(.02,.02,.4,5), new THREE.MeshStandardMaterial({color:0x2a333c}));
    antenna.position.y = .9;
    lamp = new THREE.Mesh(new THREE.SphereGeometry(.09,8,6), lampMat);
    lamp.position.y = 1.14;
    const eye = new THREE.Mesh(new THREE.BoxGeometry(.22,.07,.04), new THREE.MeshBasicMaterial({color:0x101820}));
    eye.position.set(0,.55,-.16);
    g.add(body, legL, legR, antenna, lamp, eye);
  } else if(type==='beacon'){
    // 兴奋信标：立柱 + 扩散增益环
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.09,.13,.85,8),
      new THREE.MeshStandardMaterial({color:0xd8b45a, roughness:.4, metalness:.4}));
    pole.position.y = .42;
    lamp = new THREE.Mesh(new THREE.SphereGeometry(.12,8,6), new THREE.MeshBasicMaterial({color:0xffe08a}));
    lamp.position.y = .95;
    ring = new THREE.Mesh(new THREE.RingGeometry(.9,1.05,28),
      new THREE.MeshBasicMaterial({color:0xffd870, transparent:true, opacity:.55, side:THREE.DoubleSide, depthWrite:false}));
    ring.rotation.x = -Math.PI/2; ring.position.y = .1;
    g.add(pole, lamp, ring);
  } else if(type==='lockdown'){
    // 全域封锁：大型装置 + 充能环
    const core = new THREE.Mesh(new THREE.CylinderGeometry(.55,.7,1.1,8),
      new THREE.MeshStandardMaterial({color:0xbfcbd8, roughness:.4, metalness:.5}));
    core.position.y = .55;
    lamp = new THREE.Mesh(new THREE.SphereGeometry(.16,10,8), lampMat);
    lamp.position.y = 1.25;
    ring = new THREE.Mesh(new THREE.RingGeometry(1.3,1.55,36),
      new THREE.MeshBasicMaterial({color:teamCol, transparent:true, opacity:.5, side:THREE.DoubleSide, depthWrite:false}));
    ring.rotation.x = -Math.PI/2; ring.position.y = .12;
    g.add(core, lamp, ring);
  }
  g.position.copy(pos);
  scene.add(g);
  const d = { type, pos:pos.clone(), team:ent.team, owner:ent, mesh:g, lamp, ring,
    until: opts.until ?? (G.now+60), armAt: opts.armAt ?? 0, r: opts.r ?? 3, tick: 0 };
  const hp = type==='lockdown' ? 200 : type==='beacon' ? 100 : 20;
  d.utility = registerUtility(G.utilities, { type,team:ent.team,ownerId:ent.id,hp,pos:d.pos,hitRadius:type==='lockdown'?.65:.32, until:d.until, radius:d.r, recallable:type==='alarm', source:d });
  G.traps.push(d);
  sfx.wall(pos);
  return d;
}

export function suppressFX(p){
  targetRing(p,5.5,560,0xb478ff);
  ripple(p,5.5,0xb478ff,.53,'burst');
}

// ---- sage wall ----
export function spawnWall(pos, yaw, dur){
  const w=1, h=2.2, t=.5;
  const c=Math.cos(yaw), s=Math.sin(yaw);
  const ex=(w*Math.abs(c)+t*Math.abs(s))/2, ez=(w*Math.abs(s)+t*Math.abs(c))/2;
  const segments=[];
  for(let i=-2;i<=2;i++){
    const x=pos.x+i*w*c, z=pos.z-i*w*s;
    // 墙段不能在角色脚下生成，避免挤入箱体与楼梯夹缝。
    if(G.ents.some(e=>e.alive && e.pos.y<pos.y+h && e.pos.y+1.75>pos.y &&
      Math.abs(x-e.pos.x)<ex+.39 && Math.abs(z-e.pos.z)<ez+.39))continue;
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w-.012,h,t),
      new THREE.MeshStandardMaterial({color:0x9fe8dc,roughness:.4,transparent:true,opacity:.92}));
    mesh.position.set(x,pos.y+h/2,z);
    mesh.rotation.y=yaw;
    const seam=new THREE.Mesh(new THREE.OctahedronGeometry(.28),
      new THREE.MeshBasicMaterial({color:0xc9fff5,transparent:true,opacity:.74}));
    seam.scale.set(.77,2.55,1.04);
    mesh.add(seam);
    mesh.castShadow=true;
    scene.add(mesh);
    const box={min:V3(x-ex,pos.y,z-ez),max:V3(x+ex,pos.y+h,z+ez),until:G.now+dur,mesh,hp:180};
    G.dynColliders.push(box);
    segments.push(box);
  }
  sfx.wall(pos);
  return segments;
}

export function explosionFX(pos){
  const f=getFlash(0xffaa4b,.68);
  f.mesh.position.copy(pos).y+=.4;
  f.life=f.max=.36;f.grow=7;
  ripple(f.mesh.position,7,0xffac56,.73,'burst');
  targetRing(pos,7,420,0xff8545);
}

// ---- 出生天幕屏障 ----
const barrierMeshes = [];
export function addBarriers(){
  for(const b of G.map.barriers){
    const w = b.max.x - b.min.x, d = b.max.z - b.min.z, h = b.max.y - b.min.y;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, Math.max(d,.3)),
      new THREE.MeshBasicMaterial({
        color: b.side==='atk' ? 0x39d0c9 : 0xff4655,
        transparent: true, opacity: .22, side: THREE.DoubleSide, depthWrite: false,
      }));
    mesh.position.set((b.min.x+b.max.x)/2, h/2, (b.min.z+b.max.z)/2);
    scene.add(mesh);
    const box = { min: b.min, max: b.max, until: Infinity, mesh, isBarrier: true };
    G.dynColliders.push(box);
    barrierMeshes.push(box);
  }
}
export function removeBarriers(){
  for(const b of barrierMeshes){
    removeMesh(b.mesh);
    const i = G.dynColliders.indexOf(b);
    if(i>=0) G.dynColliders.splice(i,1);
  }
  barrierMeshes.length = 0;
}
export function pulseBarriers(){
  for(const b of barrierMeshes) b.mesh.material.opacity = .16 + Math.sin(G.now*2.4)*.07;
}

export function updateFX(dt){
  for(const t of pools.tracers) if(t.active){
    t.life -= dt;
    t.line.material.opacity = Math.max(0, t.life/.07)*.95;
    if(t.life<=0){ t.active=false; t.line.visible=false; }
  }
  for(const f of pools.flashes) if(f.active){
    f.life -= dt;
    if(f.grow) f.mesh.scale.addScalar(f.grow*dt);
    f.mesh.material.opacity = Math.max(0, f.life/f.max);
    f.mesh.material.transparent = true;
    if(f.life<=0){ f.active=false; f.mesh.visible=false; f.grow=0; }
  }
  for(let i=G.transientFX.length-1;i>=0;i--){
    const fx=G.transientFX[i];
    if(G.now<fx.until && (!fx.follow||fx.follow.alive)){
      if(fx.follow)fx.mesh.position.copy(fx.follow.pos);
      if(fx.born!=null)animate(fx.mesh,G.now-fx.born,fx.until-fx.born);
      continue;
    }
    if(fx.mesh)removeMesh(fx.mesh);
    G.transientFX.splice(i,1);
  }
  // smokes
  for(let i=G.smokes.length-1;i>=0;i--){
    const s = G.smokes[i];
    const age = G.now - s.born;
    const rem=s.until-G.now;
    animate(s.mesh,age,s.until-s.born);
    if(s.velocity)advanceScreen(s,dt);
    if(s.core)s.core.material.opacity=.52*Math.min(1,Math.max(0,rem*2));
    if(rem <= 0){ if(s.mesh) removeMesh(s.mesh); if(s.core) removeMesh(s.core); G.smokes.splice(i,1); }
  }
  // zones
  for(let i=G.zones.length-1;i>=0;i--){
    const z = G.zones[i];
    for(const mesh of [z.mesh,z.sparks,z.beam])if(mesh)animate(mesh,G.now-z.born,z.until-z.born);
    if(G.now >= z.until){
      removeMesh(z.mesh); if(z.beam) removeMesh(z.beam);
      G.zones.splice(i,1);
    }
  }
  // dyn colliders (walls)
  for(let i=G.dynColliders.length-1;i>=0;i--){
    const w = G.dynColliders[i];
    const rem = w.until - G.now;
    if(rem<.6 && w.mesh) w.mesh.material.opacity = Math.max(0,rem/.6)*.92;
    if(rem<=0 || w.hp<=0){ if(w.mesh) removeMesh(w.mesh); G.dynColliders.splice(i,1); }
  }
}

export function clearRoundFX(){
  for(const fx of G.transientFX) if(fx.mesh) removeMesh(fx.mesh);
  G.transientFX.length = 0;
  for(const t of pools.tracers){ t.active=false; t.life=0; t.line.visible=false; }
  for(const f of pools.flashes){ f.active=false; f.life=0; f.grow=0; f.mesh.visible=false; }
  for(const s of G.smokes){ removeMesh(s.mesh); removeMesh(s.core); }
  G.smokes.length = 0;
  for(const z of G.zones){ removeMesh(z.mesh); if(z.beam) removeMesh(z.beam); }
  G.zones.length = 0;
  for(const w of G.dynColliders) if(w.mesh) removeMesh(w.mesh);
  G.dynColliders.length = 0;
  barrierMeshes.length=0;
  for(const c of G.corpses) if(c.mesh) removeMesh(c.mesh);
  G.corpses.length = 0;
  for(const t of G.turrets) if(t.mesh) removeMesh(t.mesh);
  G.turrets.length = 0;
  for(const t of G.traps) if(t.mesh) removeMesh(t.mesh);
  G.traps.length = 0;
  for(const d of G.drops) if(d.mesh) removeMesh(d.mesh);
  G.drops.length = 0;
  for(const p of G.projectiles) removeProjectileVisual(p);
  G.projectiles.length = 0;
  G.abilityEvents.length = 0;
  G.castMode = null;
  if(G.smokeMode?.ring) removeMesh(G.smokeMode.ring);
  G.smokeMode = null;
  for(const u of G.utilities.items)if(u.mesh)removeMesh(u.mesh);
  G.utilities.items.length = 0;
  G.utilities.nextId = 1;
  G.controlMode = null;
}
// 只销毁独占资源。弹道、闪光池和静态实例由场景持有。
export function removeMesh(m){
  if(!m) return;
  m.removeFromParent();
  const resources=new Set();
  m.traverse(node=>{
    if(node.geometry) resources.add(node.geometry);
    if(node.material) for(const mat of [node.material].flat()) resources.add(mat);
  });
  for(const item of resources)item.dispose();
}
export function addMesh(m){ scene.add(m); }


// ---------- 着色器预热：把所有运行期特效在屏外生成一次并预编译，消除首次使用卡顿 ----------
export function warmUpFX(){
  try {
    const p = V3(0, -120, 0);
    spawnSmoke(p, 2, .05);
    spawnZone('molly', p, 2, .05, 0, null);
    spawnZone('slow', p, 2, .05, 0, null);
    spawnZone('toxic', p, 2, .05, 0, null);
    tracer(p, V3(1,-120,1));
    impactFX(p); bloodFX(p, V3(0,1,0)); explosionFX(p); teleportFX(p); suppressFX(p);
    targetRing(V3(0,-119,0), 2, 60);
    const dummy = { team:'ally', pos:p };
    const t = spawnTurret(p.clone(), 0, dummy); t.until = G.now + .05; t.hp = 0;
    for(const ty of ['nano','alarm','beacon','lockdown']){
      const d = spawnDevice(ty, p.clone(), dummy, { until: G.now + .05, r: 1 });
    }
    const proj = { type:'nade', pos:p.clone(), vel:V3(0,0,0) };
    attachProjectileVisual(proj); updateProjectileVisual(proj, .016);
    setTimeout(()=> removeProjectileVisual(proj), 80);
    const drop = spawnDrop({ def:{name:'x',cost:0,cat:'rifle'}, ammo:0, reserve:0, id:'warm' }, p);
    setTimeout(()=> removeDrop(drop), 80);
    G.renderer?.compile?.(G.scene, G.camera);
  } catch(err){ console.warn('warmUpFX', err); }
}
