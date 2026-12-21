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
  await pose(-40,0,14,0,.16);await shot('bridge');
  await pose(-50,3,0,-.98,.08);await shot('deck');
  await pose(1,0,33,.75,.1);await shot('train');
  await pose(44,0,16,-.49,.17);await shot('water');
  await pose(-53,0,-29,0,.19);await shot('a');
  await pose(55,0,-25,-.13,.13);await shot('b');
  await pose(-5.3,0,6,-.72,.27);await shot('square');
  await pose(-9,0,18,Math.PI/2,.12);await shot('coffee');
  await pose(-16.5,0,3,-.43,.09);await shot('books');
  await pose(-3,0,13,0,.09);await shot('lobby');
  await pose(9,0,22,0,.1);await shot('avenue');
  await pose(9,0,-2);
  await page.keyboard.down('w');await step(1650);await page.keyboard.up('w');
  const inside=await page.evaluate(async()=>(await import('tactical-protocol')).G.player.pos.z);
  assert.ok(inside<-6 && inside>-23,'east gallery entrance '+inside);
  await pose(9,0,-13.5,-Math.PI/2,.08);await shot('gallery');
  await key('e');
  assert.deepEqual(await page.locator('#floorSwitch button').allTextContents(),['L0 湖岸','L1 彩虹桥']);
  await shot('smoke');
  const rect=await page.locator('#smokeMapCanvas').boundingBox();
  const pick=(x,z)=>page.mouse.click(rect.x+rect.width*(.5+x/176),rect.y+rect.height*(.5+z/176));
  await pick(14,-19);
  assert.match(await page.locator('#smokeMapInfo').textContent(),/无落脚点/);
  await pick(76,0);
  await pick(9,-9);
  await key('e');await step(1600);
  const smokes=await page.evaluate(async()=>{
    const {G}=await import('tactical-protocol');
    return G.smokes.map(s=>s.ground.toArray());
  });
  assert.equal(smokes.length,2);
  for(const [x,z] of [[76,0],[9,-9]])
    assert.ok(smokes.some(([a,y,b])=>y===0 && Math.hypot(a-x,b-z)<.6),'smoke at '+[x,z]);
  await pose(68,0,-2,-Math.PI/2);
  await page.keyboard.down('w');await step(2900);await page.keyboard.up('w');
  const edge=await page.evaluate(async()=>(await import('tactical-protocol')).G.player.pos.x);
  assert.ok(edge>79 && edge<80,'east side bounds '+edge);
  await shot('east');
  await key('b');await click('#rangeExit');
  await checkPlants(page,'AB');
  assert.deepEqual(errors,[]);
  console.log('Lianqiu passed: selection, range, tactical overlay and both AI plants.');
}finally{await browser.close();}
