import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const output=new URL('../output/view/',import.meta.url);
await mkdir(output,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader']});
try{
  const page=await browser.newPage({viewport:{width:1280,height:760}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto(process.env.GAME_URL||'http://127.0.0.1:8080');
  const key=k=>page.keyboard.press(k);
  const step=ms=>page.evaluate(t=>window.advanceTime(t),ms);
  const shot=name=>page.screenshot({path:new URL(name+'.png',output).pathname});
  await page.click('#toAgents');
  async function play(name){
    await page.getByRole('heading',{name,exact:true}).click();
    await page.click('#buyClose');
    await key('Enter');
    await step(2500);
  }
  const exit=()=>page.evaluate(async()=>{(await import('tactical-protocol')).G.hooks.resetMatch('agent');});
  await play('Sova');
  await key('e');await step(100);
  await page.mouse.click(640,380,{button:'right'});await step(45);
  await page.mouse.down();await step(310);
  await shot('draw');
  const draw=await page.evaluate(async()=>{
    const {G}=await import('tactical-protocol');
    return {charge:G.castMode?.charge,bounces:G.castMode?.bounces,still:G.camera.rotation.x===G.player.pitch};
  });
  assert.equal(draw.bounces,1);
  assert.ok(draw.charge>=.3 && draw.still);
  await page.mouse.up();await step(40);
  assert.equal(await page.locator('#drawMeter').isVisible(),false);
  await page.evaluate(async()=>{
    const {G,applyDamage}=await import('tactical-protocol');
    applyDamage(G.player,999,null,'test','b');window.advanceTime(80);
  });
  await key('Space');await step(60);
  await key('v');await step(70);await key('t');await step(40);
  const watch=await page.evaluate(async()=>{
    const {G}=await import('tactical-protocol');
    return !G.spectatingEnt && G.match.directive?.pos.distanceTo(G.observerTarget.pos)<2;
  });
  assert.ok(watch);
  await shot('watch');await exit();
  await play('Sage');
  await key('c');await step(240);await page.mouse.click(640,380,{button:'right'});await step(130);
  await shot('barrier');
  await page.mouse.click(640,380);await step(100);
  assert.ok(await page.evaluate(async()=>{const {G}=await import('tactical-protocol');return G.dynColliders.some(b=>b.hp>0);}));
  await exit();
  await play('Neon');
  await key('c');await step(280);await shot('lane');
  assert.deepEqual(errors,[]);
  console.log('Bow controls, camera, spectator commands, barrier preview and screens passed.');
}finally{await browser.close();}
