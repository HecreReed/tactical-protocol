export const PLANT_SECONDS = 4;
export const DEFUSE_SECONDS = 7;
const HALF = DEFUSE_SECONDS / 2;

export function stopAction(spike, ent){
  if(spike.actor === ent){
    spike.prog = 0;
    spike.defProg = spike.defProg + 1e-9 >= HALF ? HALF : 0;
    spike.actor = null;
  }
  if(ent.channel==='plant' || ent.channel==='defuse') ent.channel = null;
}

// 同一时刻只有一人能操作 Spike。中断拆除只保留半程检查点。
export function advanceAction(spike, ent, action, dt){
  if(spike.actor && (!spike.actor.alive || spike.actor.channel !== action)){
    stopAction(spike, spike.actor);
  }
  if(!ent.alive || !ent.grounded || (ent.channel && ent.channel !== action)){
    stopAction(spike, ent);
    return false;
  }
  if(spike.actor && spike.actor !== ent) return false;
  spike.actor = ent;
  ent.channel = action;
  const key = action==='plant' ? 'prog' : 'defProg';
  const duration = action==='plant' ? PLANT_SECONDS : DEFUSE_SECONDS;
  spike[key] += dt;
  if(spike[key] + 1e-9 < duration) return false;
  spike[key] = duration;
  spike.actor = null;
  ent.channel = null;
  return true;
}
