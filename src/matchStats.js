export function startStats(match,entities){
  match.history??=[];
  match.firstKill=false;
  match.lastStanding={};
  for(const ent of entities)ent.stats??={damage:0,hits:0,heads:0,first:0,clutch:0};
}

export function recordDamage(killer,target,amount,part){
  if(!killer?.stats || killer.team===target.team || amount<=0)return;
  killer.stats.damage+=amount;
  if(!part)return;
  killer.stats.hits++;
  if(part==='h')killer.stats.heads++;
}

export function recordDeath(match,entities,victim,killer){
  if(!match?.lastStanding)return;
  if(!match.firstKill && killer?.stats && killer.team!==victim.team){
    match.firstKill=true;
    killer.stats.first++;
  }
  const team=victim.team;
  const alive=entities.filter(e=>e.team===team && e.alive && e.channel!=='downed');
  if(alive.length===1 && entities.some(e=>e.team!==team && e.alive)){
    match.lastStanding[team]=alive[0];
  }
}

export function finishStats(match,entities,team,reason){
  if(!match.history)return;
  const last=match.lastStanding[team];
  if(last?.alive && entities.every(e=>e===last || e.team!==team || !e.alive))last.stats.clutch++;
  match.history.push({team,reason});
}

export function standings(entities,rounds){
  const rows=entities.map(e=>{
    const {damage,hits,heads,first,clutch}=e.stats;
    return {e,adr:Math.round(damage/Math.max(1,rounds)),hs:hits?Math.round(heads*100/hits):0,first,clutch};
  });
  return rows.sort((a,b)=>b.e.stats.damage-a.e.stats.damage || b.e.kills-a.e.kills || a.e.deaths-b.e.deaths);
}
