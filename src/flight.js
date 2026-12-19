import { G } from './state.js';
import { V3, clamp, dirFromYawPitch, rayAABB } from './utils.js';
import { colQuery } from './map.js';
import { eyePos, rayWalls } from './combat.js';

// 技能名、飞行物、初速、上抛速度。预览与实投共用。
export const LAUNCH = {
  vectorFlash:['flash',22,3],smokeProj:['smoke',23,0],flash:['flash',24,3],
  molly:['molly',24,4],slowProj:['slow',20,3.5],shock:['shock',20,1.8],recon:['recon',20,1.8],
  nade:['nade',24,3.5],bignade:['bignade',22,4],fragNade:['frag',24,3.5],
  acidPool:['acid',22,3],suppressNade:['suppress',36,.8],hotHands:['hot',22,3.5],
  nanoSwarm:['nanoproj',21,3],skyeGuidingLight:['glider',16,0],neonRelayBolt:['relay',27,0],
  deadlockGravNet:['gravnet',21,3],cloveMeddle:['meddle',22,3],gekkoMosh:['gekkoMosh',20,3],
  tejoDelivery:['tejoDelivery',22,3],vetoChokehold:['vetoTrap',20,3],
  vyseRazorvine:['razorvine',20,3],waylaySaturate:['saturate',22,3],yoruBlindside:['yoruFlash',21,1],
};
export const isBolt=type=>type==='shock'||type==='recon';
export function makeProjectile(ent,skill,opts={}){
  const [type,speed,up]=LAUNCH[skill];
  const dir=opts.direction?.clone()||dirFromYawPitch(ent.yaw,ent.pitch),pos=eyePos(ent);
  pos.addScaledVector(dir,Math.max(0,rayWalls(pos,dir,.5)-.1));
  const bolt=isBolt(type),curve=skill==='flash' && ent.agent==='phoenix';
  let v=opts.alt?7:speed,boost=opts.alt?2.2:up;
  if(bolt)v=speed+34*clamp(opts.charge??.5,0,1);
  if(curve){v=12;boost=.3;}
  const steer=type==='glider'||type==='smoke';
  if(steer){v=opts.alt?speed*.58:speed;boost=0;}
  const gravity=curve||steer||type==='relay'?0:bolt||type==='suppress'?6:11;
  const fuse=curve?.55:type==='flash'?(ent.agent==='kayo'?(opts.alt?.95:1.45):.6):
    type==='glider'?2.3:type==='smoke'?1.45:type==='meddle'?.95:3.6;
  return {type,skill,owner:ent,pos,vel:dir.multiplyScalar(v).add(V3(0,boost,0)),
    born:G.now,age:0,gravity,fuse,turn:curve?(opts.alt?-1:1)*4.5:0,steer,
    bounces:bolt?opts.bounces||0:type==='relay'||type==='yoruFlash'||(type==='tejoDelivery'&&opts.alt)?1:0};
}

// 根据目标距离估算抛射角。瞄准技能不改写持枪方向。
export function aimLaunch(bot,type,point){
  const charge=.72;
  const p=makeProjectile(bot,type,{charge});
  const delta=point.clone().sub(eyePos(bot));
  const distance=Math.hypot(delta.x,delta.z);
  if(distance<.2)return {charge};
  const speed=isBolt(type)?LAUNCH[type][1]+34*charge:LAUNCH[type][1];
  const time=Math.min(2.8,distance/speed);
  delta.y+=.32+.5*p.gravity*time*time-LAUNCH[type][2]*time;
  return {charge,direction:delta.normalize()};
}

function collision(pos,dir,length){
  const end=pos.clone().addScaledVector(dir,length);
  let dist=dir.y<0?Math.max(0,-pos.y/dir.y):Infinity, axis='y';
  const near=colQuery(Math.min(pos.x,end.x)-.1,Math.min(pos.z,end.z)-.1,Math.max(pos.x,end.x)+.1,Math.max(pos.z,end.z)+.1);
  for(const boxes of [near,G.dynColliders])for(const b of boxes){
    const hit=rayAABB(pos,dir,b,length);
    if(hit>length || hit>=dist)continue;
    dist=hit;
    let best=Infinity;
    for(const k of ['x','y','z']){
      const d=Math.abs(pos[k]+hit*dir[k]-(dir[k]<0?b.max[k]:b.min[k]));
      if(d<best){axis=k;best=d;}
    }
  }
  return dist<=length?{dist,axis}:null;
}

const upAxis=V3(0,1,0);
const bounceUntilFloor=new Set(['slow','acid','molly','hot','gekkoMosh','gravnet','nanoproj','razorvine','vetoTrap']);
export function stepFlight(p,seconds,onBounce){
  while(seconds>1e-7){
    const dt=Math.min(1/60,seconds);
    seconds-=dt;
    p.age+=dt;
    if(p.turn && p.age>.16)p.vel.applyAxisAngle(upAxis,p.turn*dt);
    if(p.steer && p.owner.alive && p.owner.isPlayer && G.keys[p.type==='glider'?'KeyE':'KeyC']){
      const v=p.vel.length();
      p.vel.lerp(dirFromYawPitch(p.owner.yaw,p.owner.pitch).multiplyScalar(v),1-Math.exp(-9*dt)).setLength(v);
    }
    p.vel.y-=p.gravity*dt;
    const length=p.vel.length()*dt,dir=p.vel.clone().normalize();
    const hit=collision(p.pos,dir,length+.12);
    if(!hit)p.pos.addScaledVector(dir,length);
    else{
      p.pos.addScaledVector(dir,Math.max(0,hit.dist-.12));
      const floor=hit.axis==='y'&&dir.y<0;
      const timed=p.type==='flash'||p.type==='yoruFlash'||p.type==='meddle';
      const ricochet=p.bounces>0;
      if(!ricochet && !timed && !(bounceUntilFloor.has(p.type)&&!floor))return true;
      if(ricochet){
        p.bounces--;
        onBounce?.(p);
        if(p.type==='yoruFlash')p.fuse=p.age+.55;
      }
      p.vel[hit.axis]*=-1;
      p.vel.multiplyScalar(ricochet?.9:.54);
      p.pos[hit.axis]-=Math.sign(dir[hit.axis])*.03;
    }
    if(p.age>=p.fuse || p.triggered)return true;
  }
  return false;
}
