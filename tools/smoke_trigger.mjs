import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader']});
try{
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(process.env.GAME_URL||'http://127.0.0.1:8080',{waitUntil:'domcontentloaded',timeout:60000});
  await page.click('#toAgents');
  await page.getByRole('heading',{name:'遐思',exact:true}).click();
  await page.click('#buyClose');
  const step=t=>page.evaluate(ms=>window.advanceTime(ms,false),t);
  await page.evaluate(async()=>{
    const {G,makeWeapon}=await import('tactical-protocol');
    G.match.tPhase=G.now;G.freeLook=true;
    const p=G.player;
    for(const e of G.ents)if(e.ai)e.ai.nextThink=60;
    p.weapons.primary=makeWeapon('vandal');p.slot='primary';
    p.ab.c.n=p.ab.c.def.max;
    p.pitch=-1;
    window.advanceTime(650,false);
  });
  const state=()=>page.evaluate(async()=>{
    const {G}=await import('tactical-protocol');
    return {ammo:G.player.weapons.primary.ammo,c:G.player.ab.c.n,cast:G.castMode?.key??null};
  });
  const before=await state();
  await page.mouse.down();await step(900);
  const spraying=await state();
  assert.ok(spraying.ammo<before.ammo-4);
  assert.equal(spraying.c,before.c);
  await page.keyboard.press('c');await step(450);
  const held=await state();
  console.log({before,spraying,held});
  assert.equal(held.c,before.c);
  assert.equal(held.cast,null);
  assert.ok(held.ammo<spraying.ammo);
  await page.mouse.up();await step(150);
  await page.keyboard.press('c');await step(200);
  assert.equal((await state()).cast,'c');
  await page.mouse.click(640,380);await step(50);
  assert.equal((await state()).c,before.c-1);
  await page.mouse.down();await step(400);
  await page.keyboard.press('e');await step(120);
  assert.equal((await state()).cast,'e');
  await page.mouse.up();await step(90);
  assert.equal((await state()).cast,'e');
  await page.mouse.click(640,380);await step(70);
  assert.equal((await state()).cast,null);
  assert.deepEqual(errors,[]);
  console.log('Held fire, C guard, new cast click and release passed.');
}finally{await browser.close();}
