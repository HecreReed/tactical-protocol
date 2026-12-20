import {checkPlants} from './check_plants.mjs';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';

const out=new URL('../output/lianqiu/',import.meta.url);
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
  url.searchParams.set('map','lianqiu');
  await page.goto(url.href);
  await page.waitForSelector('.mapCard.sel[data-map=lianqiu]');
  await page.waitForFunction(()=>document.fonts.status==='loaded');
  await shot('setup');
  await click('#planBtn');await shot('plans');await click('#planBtn');
  await click('#rangeEntry');
  await click('[data-kit=brimstone]');
  await click('#buyClose');await step(210);

  assert.equal((await state()).map,'lianqiu');
  await shot('spawn');
  await pose(-24,0,14,0,.16);await shot('bridge');
  await pose(-34,3,0,-.98,.08);await shot('deck');
  await pose(1,0,23,.75,.1);await shot('train');
  await pose(28,0,13,-.49,.17);await shot('water');
  await pose(-37,0,-19,0,.19);await shot('a');
  await pose(39,0,-15,-.13,.13);await shot('b');
  await key('e');
  assert.deepEqual(await page.locator('#floorSwitch button').allTextContents(),['L0 湖岸','L1 彩虹桥']);
  await shot('smoke');await key('e');
  await key('b');await click('#rangeExit');
  await checkPlants(page,'AB');
  assert.deepEqual(errors,[]);
  console.log('Lianqiu passed: selection, range, tactical overlay and both AI plants.');
}finally{await browser.close();}
