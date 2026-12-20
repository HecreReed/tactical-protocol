import {G} from './state.js';
import {dirFromYawPitch} from './utils.js';
import {colQuery,groundAt,inAnyOpen} from './map.js';
import {AGENTS} from './config.js';
import {gadget,operator,equipOperator,poseOperator} from './models.js';
import {curWeapon} from './combat.js';
import {addMesh,removeMesh,teleportFX} from './effects.js';
import {registerUtility,removeUtility} from './abilityRuntime.js';
import {sfx} from './audio.js';

const radius=.38;
function landing(x,y,z){
  if(!inAnyOpen(x,z))return null;
  const foot=groundAt(x,z,y+.35);
  const nearby=colQuery(x-radius,z-radius,x+radius,z+radius);
  for(const list of [nearby,G.dynColliders])for(const b of list){
    if(b.max.y<=foot.y+.35 || b.min.y>=foot.y+1.75)continue;
    if(x>b.min.x-radius && x<b.max.x+radius && z>b.min.z-radius && z<b.max.z+radius)return null;
  }
  return foot;
}

// 预览和实投共用步长。台阶可爬，墙、箱子和低顶会截断路线。
export function advanceGround(foot,dir,metres){
  while(metres>1e-6){
    const d=Math.min(.18,metres);
    const next=landing(foot.x+dir.x*d,foot.y,foot.z+dir.z*d);
    if(!next)return false;
    foot.copy(next);
    metres-=d;
  }
  return true;
}

function device(owner,type,foot,dir,speed,seconds,mesh,onEnd){
  const decoy=type==='decoy',height=decoy?1.03:.25;
  const velocity=dir.clone().multiplyScalar(speed);
  const pose={id:owner.id,vel:velocity,pitch:0,lastShotAt:-10};
  let last=G.now,stepAt=last,remaining=40;
  mesh.position.copy(foot);mesh.rotation.y=Math.atan2(-dir.x,-dir.z);
  addMesh(mesh);
  return registerUtility(G.utilities,{
    type,ownerId:owner.id,team:owner.team,mesh,foot,dir,
    pos:foot.clone().setY(foot.y+height),hitRadius:decoy?.47:.28,
    hp:decoy?1:60,until:G.now+seconds,
    update(node,now){
      if(!owner.alive || now>=node.until){node.until=now;return;}
      const dt=now-last;last=now;
      if(velocity.lengthSq()>0){
        const distance=Math.min(remaining,speed*dt);
        remaining-=distance;
        if(!advanceGround(foot,dir,distance)||remaining<=0)velocity.set(0,0,0);
        node.pos.copy(foot).y+=height;
        mesh.position.copy(foot);
      }
      if(decoy){
        poseOperator(mesh.userData,pose,now,dt);
        if(now>=stepAt && velocity.lengthSq()){
          G.hooks.noise?.(foot,owner);
          sfx.step(0,false,foot);
          stepAt=now+.42;
        }
      }else mesh.rotation.y+=dt*2.1;
    },
    onDestroy(node,reason){
      removeMesh(node.mesh);
      onEnd(node,reason);
    },
  });
}

function marker(owner,type,foot,dir,speed,key){
  const mesh=gadget(type,owner.team==='enemy'?0xff6979:0x7beaff);
  mesh.scale.setScalar(1.65);
  const node=device(owner,type,foot,dir,speed,30,mesh,n=>{
    if(owner.abilityState[key]===n)delete owner.abilityState[key];
  });
  owner.abilityState[key]=node;
}

export function castMirror(owner,alt,flash){
  const state=owner.abilityState,stored=state.mirror;
  const dir=stored?.dir||dirFromYawPitch(owner.yaw,0);
  const foot=stored?landing(stored.foot.x,stored.foot.y,stored.foot.z):groundAt(owner.pos.x,owner.pos.z,owner.pos.y);
  if(!foot)return false;
  if(stored){
    removeUtility(G.utilities,stored,'release');
    if(owner.isPlayer)G.hooks.hudMsg?.('假人已启动');
  }
  else if(alt){
    marker(owner,'yoruFakeout',foot,dir,0,'mirror');
    if(owner.isPlayer)G.hooks.hudMsg?.('再次按 C 放出诱饵');
    return true;
  }
  advanceGround(foot,dir,.65);
  const profile=AGENTS[owner.agent],mesh=operator(profile,owner.team);
  equipOperator(mesh.userData,curWeapon(owner),profile,owner.team);
  device(owner,'decoy',foot,dir,5.6,9,mesh,(n,reason)=>{
    if(reason==='damage')flash(n.pos.clone().setY(n.foot.y+1.46),owner,true);
  });
  return !stored;
}

export function castGate(owner,alt){
  const anchor=owner.abilityState.yoruAnchor;
  if(anchor){
    const {x,y,z}=anchor.foot;
    const dest=landing(x,y,z);
    if(!dest || Math.abs(y-dest.y)>.4){
      if(owner.isPlayer)G.hooks.hudMsg?.('锚点被挡住，无法传送');
      return false;
    }
    teleportFX(owner.pos.clone());
    owner.pos.copy(dest);owner.vel.set(0,0,0);owner.grounded=true;
    teleportFX(dest.clone());sfx.teleport(dest);
    removeUtility(G.utilities,anchor,'teleport');
    if(owner.isPlayer)G.hooks.hudMsg?.('传送完成');
    return false;
  }
  const dir=dirFromYawPitch(owner.yaw,0);
  const foot=landing(owner.pos.x,owner.pos.y,owner.pos.z);
  if(!foot)return false;
  marker(owner,'yoruGatecrash',foot,dir,alt?0:7.5,'yoruAnchor');
  if(owner.isPlayer)G.hooks.hudMsg?.('再次按 E 传送到锚点');
  return true;
}

export function markAnchor(owner,key){
  const anchor=owner.abilityState[key], chamber=key==='rendezvous';
  const mesh=gadget('yoruGatecrash',AGENTS[owner.agent].color);
  mesh.position.copy(anchor.pos);
  mesh.scale.setScalar(1.8);
  addMesh(mesh);
  anchor.node=registerUtility(G.utilities,{
    type:key,ownerId:owner.id,team:owner.team,mesh,pos:anchor.pos,until:anchor.until??Infinity,
    recallable:chamber,hp:60,hitRadius:.32,
    update(node,now){
      if(!owner.alive || owner.abilityState[key]!==anchor)node.until=now;
      mesh.rotation.y=now*.8;
    },
    onDestroy(node){
      removeMesh(node.mesh);
      if(owner.abilityState[key]!==anchor)return;
      delete owner.abilityState[key];
      if(chamber)owner.abCd.e=G.now+owner.ab.e.def.cd;
    },
  });
}
