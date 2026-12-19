import { G } from './state.js';

export function orders(m=G.match){
  if(!m)return [];
  const atk=m.allySide==='atk';
  return [ '自由行动',...Array.from('ABCD',site=>G.map.sites[site]?(atk?'进攻 ':'布防 ')+site:null),
    '向我集结','原地架枪',atk?'分路夹击':'分散布防',atk?'静步摸点':'静步转防',atk?'快速进点':'快速支援' ];
}

export function issueOrder(key){
  const {match:m,player:p}=G;
  if(!m || !p?.alive || !['buy','live'].includes(m.phase) || !orders(m)[key])return false;
  const label=orders(m)[key], atk=m.allySide==='atk';
  const site=G.map.siteKeys[key-1];
  const previous=m.directive;
  const focus=site || previous?.site || (atk?m.plan.site:null);
  const duration=key===5?9:12;
  const temp=key===5 || key===6;
  const squad=G.ents.filter(e=>e.ai && e.team===p.team && e.alive);
  m.directive=key?{key,label,site:key===7&&!atk?null:focus,pos:p.pos.clone(),
    duration:temp?duration:null,expires:temp&&m.phase==='live'?G.now+duration:Infinity}:null;
  if(atk){
    if(site)m.plan={site,t:G.now};
    m.planSwitchedAt=key&&!temp?G.now:0;
    m.fakeDone=true;
    m.strategy.pace=key===9?'rush':key===8?'slow':'default';
    m.strategy.coord=key===7?'split':'group';
    m.executeT=0;m.execSite=null;
  }
  // 拆包、安放和救援不中断，重算其余队员的路线。
  const flank=key===7&&atk&&squad.length>1?[...squad].reverse().find(e=>e!==m.spike.carrier):null;
  for(const e of squad){
    if(e.channel)continue;
    const a=e.ai;
    Object.assign(a,{state:'wait',path:[],pathI:0,pathPending:null,goal:null,hold:null,holdLook:null,
      planStartAt:G.now,stageAt:0,lurkJoinT:0,assaultRole:null,lane:null,rotated:false,
      orderPos:e.pos.clone(),flank:e===flank,nextThink:0,repathT:0});
    a.flags.faking=a.flags.lurk=false;
  }
  G.hooks.hudMsg?.(label);
  return true;
}
