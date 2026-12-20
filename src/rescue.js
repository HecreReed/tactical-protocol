import {G} from './state.js';
import {eyePos,losBlocked} from './combat.js';
import {atNavGoal} from './map.js';

export function canAssist(p,ally){
  return p!==ally && p.alive && ally.alive && ally.team===p.team && ally.channel==='downed'
    && atNavGoal(p.pos,ally.pos,2.3) && !losBlocked(eyePos(p),ally.pos.clone().setY(ally.pos.y+.3));
}

export function reviveTick(p,ally,dt){
  if(!p.grounded || !canAssist(p,ally))return false;
  p.channel='revive';
  if(p.rescue?.ally!==ally)p.rescue={ally,elapsed:0};
  p.rescue.elapsed+=dt;
  if(p.rescue.elapsed+1e-9<3)return false;
  ally.hp=100;ally.channel=null;ally.abilityState.nullCmdUntil=0;
  delete ally.abilityState.downedUntil;
  p.channel=null;p.rescue=null;
  if(p.isPlayer||ally.isPlayer)G.hooks.hudMsg?.(p.name+' 已扶起 '+ally.name);
  return true;
}
