import { V3, clamp, deg, angDiff, lerp } from './utils.js';

export const damping = (rate, dt) => 1-Math.exp(-rate*dt);

// 跟随转角取最短弧。低幅度瞄准修正不带动观战镜头。
function turn(from, to, dt, calm, vertical=false){
  const d=angDiff(from,to);
  const threshold=calm?deg(vertical?1.4:1.9):0;
  if(Math.abs(d)<threshold)return from;
  const limit=deg(calm?(vertical?90:155):450)*dt;
  return from+clamp(d*damping(calm?6:15,dt),-limit,limit);
}

export function selectTarget(list,current,steps){
  const index=Math.max(0,list.indexOf(current));
  return list.length?list[(index+steps)%list.length]:null;
}

export class FollowView {
  target=null;
  focus=V3();
  reset(){this.target=null;}
  update(cam,t,first,dt,calm,rayWalls){
    const eye=t.pos.clone();
    eye.y+=first?(t.crouch?1.15:1.55):1.44;
    const cut=this.target!==t || this.first!==first || this.focus.distanceTo(eye)>4;
    this.first=first;
    this.target=t;
    const pitch=first?t.pitch:-.19;
    if(cut){
      this.focus.copy(eye);
      this.yaw=t.yaw;
      this.pitch=pitch;
      this.distance=3.2;
    }else{
      this.yaw=turn(this.yaw,t.yaw,dt,calm);
      this.pitch=turn(this.pitch,pitch,dt,calm,true);
      const y=lerp(this.focus.y,eye.y,damping(calm?10:24,dt));
      this.focus.lerp(eye,damping(calm?16:30,dt));
      this.focus.y=clamp(y,eye.y-.35,eye.y+.35);
      // 过墙角时不允许镜头停在墙内。
      const offset=this.focus.clone().sub(eye),d=offset.length();
      if(d>.001 && rayWalls(eye,offset.normalize(),d)<d)this.focus.copy(eye);
    }
    cam.position.copy(this.focus);
    if(!first){
      const back=V3(Math.sin(this.yaw),.30,Math.cos(this.yaw)).normalize();
      const available=clamp(rayWalls(this.focus,back,3.45)-.25,.05,3.2);
      this.distance=Math.min(available,cut?available:lerp(this.distance,available,damping(4,dt)));
      cam.position.addScaledVector(back,this.distance);
    }
    cam.rotation.set(this.pitch,this.yaw,0,'YXZ');
  }
}
