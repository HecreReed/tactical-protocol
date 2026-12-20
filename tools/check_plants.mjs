// 暂停敌方行动，单独验证带包 AI 的进场、寻路和安放。
import assert from 'node:assert/strict';

export async function checkPlants(page,sites){
  await page.addInitScript(()=>{
    let seed=4311;
    Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  });
  const map=new URL(page.url()).searchParams.get('map');
  await page.reload();await page.waitForSelector('.mapCard.sel[data-map='+map+']');
  for(const site of sites){
    const result=await page.evaluate(async site=>{
      const {G,startRound}=await import('tactical-protocol');
      if(!G.match)document.querySelector('.obsBtn').click();
      G.paused=false;
      const m=G.match;
      m.allySide='atk';startRound();m.tPhase=G.now+.05;
      m.plan.site=site;m.strategy={pace:'rush',coord:'group'};
      for(const e of G.ents)if(e.team==='enemy'){
        e.abilityState.dismissUntil=G.now+90;e.ai.nextThink=G.now+90;
      }
      for(let i=0;i<40 && (m.phase==='buy'||m.phase==='live');i++)window.advanceTime(1000,false);
      G.paused=true;
      return [m.phase,m.spike.site];
    },site);
    assert.deepEqual(result,['planted',site]);
  }
}
