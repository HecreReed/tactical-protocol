import {checkPlants} from './check_plants.mjs';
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
  await pose(-21.5,4,11.5,Math.PI/2);
  await page.evaluate(async()=>{
    const {G,spawnDrop,makeWeapon}=await import('tactical-protocol');
    spawnDrop(makeWeapon('phantom'),G.player.pos.clone());
    window.advanceTime(60);
  });
  assert.match(await page.textContent('#interactTip'),/拾取/);
  await key('f');await step(100);
  assert.equal((await state()).floor,'1F');
  assert.equal((await state()).player.weapon,'phantom');
  await pose(-10,24,9,-.87,-.08);await shot('theatre');
  await pose(-14,4,7.5);
  await page.keyboard.down('w');await step(2390);await page.keyboard.up('w');await step(180);
  assert.equal((await state()).floor,'2F');
  await shot('landing');
  await pose(-3,4,7,-.42,.44);await shot('atrium');
  await pose(-5,12,8.65,-.56,.29);await shot('workshop');
  await pose(20,12,-12,Math.PI/2);await shot('gallery');
  await pose(0,24,16);await shot('runway');
  await pose(-5,0,4,.43);await shot('capsules');
  await key('e');
  assert.deepEqual(await page.locator('#floorSwitch button').allTextContents(),['B1','1F','2F','3F','4F','5F','6F']);
  const point=async(level,x,z)=>{
    await click('[data-level="'+level+'"]');
    const r=await page.locator('#smokeMapCanvas').boundingBox();
    await page.mouse.click(r.x+r.width*(.5+x/96),r.y+r.height*(.5+z/96));
  };
  await point(6,-5,0);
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
  await click('#buyClose');
  // 提前开局、快速模式和标准模式均检查三处包点和扶梯守卫。
  for(const [side,seconds] of [['def',0],['atk',0],['def',15],['atk',30]]){
    const opening=await page.evaluate(async([side,seconds])=>{
      const {G,startRound}=await import('tactical-protocol');
      const m=G.match;
      G.paused=false;m.allySide=side;m.target=seconds===15?5:13;
      startRound();
      const guards=G.ents.filter(e=>e.ai && (e.team==='ally')===(side==='def'));
      const floors=()=>guards.map(e=>e.pos.y);
      const spawn=floors();
      if(!seconds)m.tPhase=G.now;
      window.advanceTime(seconds*1000+1800,false);
      const ready=floors();
      for(const e of guards){
        if(!e.ai.hold || e.pos.distanceTo(e.ai.hold)>1.5)
          throw Error(JSON.stringify([side,seconds,e.ai.role,e.pos,e.ai.hold,e.ai.state,e.ai.goal,e.ai.target?.id,G.paused]));
      }
      const noise=G.ents.find(e=>e.team!==guards[0].team);
      const foot=noise.pos.clone().set(0,4,9);
      G.hooks.noise(foot,noise);
      window.advanceTime(400,false);
      return {spawn,ready,goals:guards.map(e=>Math.round(e.ai.goal?.y)),phase:m.phase};
    },[side,seconds]);
    const floors=side==='def'?[0,12,24,20]:[0,12,24,20,8];
    assert.deepEqual(opening,{spawn:floors,ready:floors,goals:floors,phase:'live'});
  }
  const objectives=await page.evaluate(async()=>{
    const {G}=await import('tactical-protocol');
    const m=G.match,p=G.player,result=[];
    m.allySide='atk';
    G.buyOpen=false;G.menuOpen=false;G.keys.KeyF=true;
    m.phase='live';
    Object.assign(m.spike,{state:'carried',carrier:p,actor:null,prog:0,site:null});
    p.pos.set(0,4.25,-2);
    G.hooks.interactTick(p,.1);
    if(m.spike.prog!==0)throw new Error('1F 中庭仍能下包');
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
  assert.deepEqual(objectives,[['planted','A',0],['planted','B',12],['planted','C',24]]);
  await checkPlants(page,'CBA');
  assert.deepEqual(errors,[]);
  console.log('ZX passed: split defense, skipped/15/30s buy, floor switch, pickup, escalator, targeted smoke, teleport and three plant sites.');
}finally{await browser.close();}
