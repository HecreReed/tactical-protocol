import { G } from './state.js';

function availableMate(e){
  return e?.alive && e.ai && e.team===G.player.team && e.channel!=='downed';
}

// 只有参赛玩家可以下令。阵亡后以观战队友的位置为集结中心。
export function commandSource(){
  const {player:p,match:m}=G;
  if(!p || G.observer || G.paused || G.buyOpen || G.menuOpen || G.controlMode || G.smokeMode ||
     p.channel==='downed' || !['buy','live','planted'].includes(m?.phase))return null;
  if(p.alive)return p;
  return availableMate(G.observerTarget)?G.observerTarget:G.ents.find(availableMate)??null;
}

export function orders(m=G.match){
  if(!m)return [];
  const atk=m.allySide==='atk',planted=m.phase==='planted';
  const sites=Array.from('ABCD',site=>{
    if(planted)return site===m.spike.site?(atk?'守住 ':'回防 ')+site:null;
    return G.map.sites[site]?(atk?'进攻 ':'布防 ')+site:null;
  });
  return ['自由行动',...sites,G.player?.alive?'向我集结':'向观战队友集结','原地架枪',
    planted?'交叉架枪':atk?'分路夹击':'分散布防',
    planted?'静步接近':atk?'静步摸点':'静步转防',
    planted?'快速支援':atk?'快速进点':'快速支援'];
}

export function issueOrder(key){
  const source=commandSource();
  if(!source || !Number.isInteger(key))return false;
  const m=G.match,label=orders(m)[key];
  if(!label)return false;
  const planted=m.phase==='planted',atk=m.allySide==='atk';
  const site=key>=1 && key<=4?'ABCD'[key-1]:null;
  const focus=planted?m.spike.site:site || m.directive?.site || (atk?m.plan.site:null);
  const duration=key===5?9:12;
  const temp=key===5 || key===6;
  const squad=G.ents.filter(availableMate);
  m.directive=key?{key,label,site:key===7&&!atk&&!planted?null:focus,pos:source.pos.clone(),
    duration:temp?duration:null,expires:temp&&m.phase!=='buy'?G.now+duration:Infinity}:null;
  if(atk&&!planted){
    if(site)m.plan={site,t:G.now};
    m.planSwitchedAt=key&&!temp?G.now:0;
    m.fakeDone=true;
    m.strategy.pace=key===9?'rush':key===8?'slow':'default';
    m.strategy.coord=key===7?'split':'group';
    m.executeT=0;m.execSite=null;
  }
  // 拆包、安放和救援不中断，重算其余队员的路线。
  const flank=key===7&&atk&&!planted&&squad.length>1?[...squad].reverse().find(e=>e!==m.spike.carrier):null;
  for(const e of squad){
    if(e.channel)continue;
    e.walking=false;
    const a=e.ai;
    Object.assign(a,{state:'wait',path:[],pathI:0,pathPending:null,goal:null,hold:null,holdLook:null,
      planStartAt:G.now,stageAt:0,lurkJoinT:0,assaultRole:null,lane:null,rotated:false,
      retakeHold:null,orderPos:e.pos.clone(),flank:e===flank,nextThink:0,repathT:0});
    a.flags.faking=a.flags.lurk=false;
  }
  G.hooks.hudMsg?.(key===5&&!G.player.alive?'向 '+source.name+' 集结':label);
  return true;
}
