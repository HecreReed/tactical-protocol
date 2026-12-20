import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';

const out=new URL('../output/zx/',import.meta.url);
await mkdir(out,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader']});
try{
  const page=await browser.newPage({viewport:{width:1360,height:850}});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  page.setDefaultTimeout(18000);
  const state=()=>page.evaluate(()=>JSON.parse(window.render_game_to_text()));
  const step=ms=>page.evaluate(t=>window.advanceTime(t),ms);
  const key=k=>page.keyboard.press(k);
  const shot=name=>page.screenshot({path:new URL(name+'.png',out).pathname});
  const click=selector=>page.click(selector);
  const pose=async(x,y,z,yaw=0,pitch=0)=>{
    await page.evaluate(async([x,y,z,yaw,pitch])=>{
      const {G}=await import('tactical-protocol');
      G.player.pos.set(x,y,z);G.player.vel.set(0,0,0);
      Object.assign(G.player,{yaw,pitch});
      window.advanceTime(200);
    },[x,y,z,yaw,pitch]);
  };
  const url=new URL(process.env.GAME_URL||'http://127.0.0.1:8080');
  url.searchParams.set('map','zx');
  await page.goto(url.href);
  await page.waitForSelector('.mapCard.sel[data-map=zx]');
  await page.waitForFunction(()=>document.fonts.status==='loaded');
  await shot('setup');
  await click('#planBtn');await shot('plans');await click('#planBtn');
  await click('#rangeEntry');
  await click('[data-kit=brimstone]');
  await click('#buyClose');await step(210);
  assert.equal((await state()).floor,'1F');
  await pose(0,4,41,0,.28);await shot('street');
  await pose(-21.5,4,11.5,-Math.PI/2);
  await key('f');await step(100);
  assert.equal((await state()).floor,'6F');
  await pose(-10,24,9,-.87,-.08);await shot('theatre');
  await step(1400);await pose(21.5,24,-11.5);await key('f');await step(100);
  assert.equal((await state()).floor,'1F');
  await pose(-14,4,7.5);
  await page.keyboard.down('w');await step(2390);await page.keyboard.up('w');await step(180);
  assert.equal((await state()).floor,'2F');
  await shot('landing');
  await pose(-3,4,7,-.42,.44);await shot('atrium');
  await pose(-5,12,8.65,-.56,.29);await shot('workshop');
  await pose(-5,0,4,.43);await shot('capsules');
  await key('e');
  assert.deepEqual(await page.locator('#floorSwitch button').allTextContents(),['B1','1F','2F','3F','4F','5F','6F']);
  const point=async(level,x,z)=>{
    await click('[data-level="'+level+'"]');
    const r=await page.locator('#smokeMapCanvas').boundingBox();
    await page.mouse.click(r.x+r.width*(.5+x/96),r.y+r.height*(.5+z/96));
  };
  await point(6,0,0);
  assert.match(await page.textContent('#smokeMapInfo'),/落脚点/);
  await point(0,-11,-11);await point(3,-11,-11);await shot('smoke');await key('e');
  await step(1500);
  const layers=await page.evaluate(async()=>{
    const {G}=await import('tactical-protocol');
    return G.smokes.map(s=>[s.ground.y,+s.ry.toFixed(3)]);
  });
  assert.deepEqual(layers,[[0,1.825],[12,1.825]]);
  await key('b');await click('[data-kit=omen]');await click('#buyClose');
  await step(150);await key('x');await point(6,11,-12);await step(200);
  assert.equal((await state()).floor,'6F');
  await key('b');await click('#rangeExit');
  await click('[data-map=zx]');await click('#toAgents');await click('[data-agent=brimstone]');
  await step(100);
  const objectives=await page.evaluate(async()=>{
    const {G}=await import('tactical-protocol');
    const m=G.match,p=G.player,result=[];
    m.allySide='atk';
    G.buyOpen=false;G.menuOpen=false;G.keys.KeyF=true;
    for(const site of Object.values(G.map.sites)){
      const [x,z,y]=site.plant;
      m.phase='live';
      Object.assign(m.spike,{state:'carried',carrier:p,actor:null,prog:0,site:null});
      p.channel=null;p.pos.set(x,y+4,z);
      G.hooks.interactTick(p,.1);
      if(m.spike.prog!==0)throw new Error('跨层下包');
      p.pos.set(x,y,z);
      for(let i=0;i<300 && m.phase==='live';i++)G.hooks.interactTick(p,1/60);
      result.push([m.spike.state,m.spike.site,m.spike.pos.y]);
    }
    G.keys.KeyF=false;
    return result;
  });
  assert.deepEqual(objectives,[['planted','A',4.25],['planted','B',12],['planted','C',24],['planted','D',0]]);
  // 禁用防守方交火，单独验证带包 AI 能通过折返梯与直梯到达每个指定楼层。
  await page.addInitScript(()=>{
    let seed=4311;
    Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  });
  await page.reload();await page.waitForSelector('.mapCard.sel[data-map=zx]');
  for(const site of 'CBDA'){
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
  assert.deepEqual(errors,[]);
  console.log('ZX passed: floor switch, lifts, escalator, targeted smoke, teleport and four plant sites.');
}finally{await browser.close();}
