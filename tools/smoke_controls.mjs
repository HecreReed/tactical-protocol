import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader']});
try{
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  page.on('dialog',d=>d.accept());
  const state=()=>page.evaluate(()=>JSON.parse(window.render_game_to_text()));
  const choose=async name=>{
    await page.locator('[data-agent="'+name.toLowerCase()+'"]').click();
    await page.waitForSelector('#buyMenu');
    assert.equal((await state()).player.agent,name.toLowerCase());
  };
  const ready=async()=>{
    await page.keyboard.press('Enter');
    await page.waitForFunction(()=>JSON.parse(window.render_game_to_text()).mode==='live');
  };
  await page.goto(process.env.GAME_URL||'http://127.0.0.1:8080');
  await page.click('#quickModes button:last-child');
  await page.click('#toAgents');
  await choose('Chamber');
  assert.equal((await state()).target,5);
  const startingSide=(await state()).allySide;
  await ready();
  const result=await page.evaluate(async()=>{
    const {G,playerView:P,makeWeapon}=await import('tactical-protocol');
    const p=G.player,step=window.advanceTime;
    const key=code=>{
      window.dispatchEvent(new KeyboardEvent('keydown',{code}));
      window.dispatchEvent(new KeyboardEvent('keyup',{code}));
    };
    const move=movementX=>window.dispatchEvent(new MouseEvent('mousemove',{movementX}));
    G.settings.sensMul=1;G.locked=true;G.freeLook=false;
    const initial=p.yaw;
    move(40);move(-320);
    const turn=(p.yaw-initial)/.0022,after=p.yaw;
    step(250);
    const idle=p.yaw-after;
    p.yaw=initial;
    key('KeyT');step(550);
    const rally=G.ents.some(e=>e.team==='ally'&&e.ai?.state==='rally');
    key('Digit5');
    const site=G.match.allySide==='atk'?G.match.plan.site:G.match.directive.site;
    const equip=id=>{
      p.weapons.primary=makeWeapon(id);p.slot='primary';
      return p.weapons.primary;
    };
    const vandal=equip('vandal');
    G.mouse.lmb=true;step(1040);G.mouse.lmb=false;
    const spray={shots:vandal.def.mag-vandal.ammo,pitch:P.recoilPitch,bloom:P.bloom};
    step(1100);
    const rest=[P.recoilPitch,P.bloom];
    const bulldog=equip('bulldog');
    G.mouse.rmb=G.mouse.lmb=true;step(30);G.mouse.lmb=false;step(190);
    const burst=bulldog.def.mag-bulldog.ammo;
    G.mouse.rmb=false;key('Digit2');step(500);
    G.mouse.rmb=true;step(100);
    const fan=p.weapons.secondary.def.mag-p.weapons.secondary.ammo;
    G.mouse.rmb=false;p.ab.q.n=8;key('KeyQ');step(500);
    G.mouse.lmb=true;step(100);G.mouse.lmb=false;
    key('Digit2');key('KeyQ');
    const hunter=[p.slot,p.weapons.hunter?.ammo,p.ab.q.n,p.weapons.secondary.id,p.weapons.primary.id];
    G.match.round=4;G.match.phase='end';G.match.tPhase=G.now;step(100);
    const half=[G.match.round,G.match.allySide,Math.round(G.match.tPhase-G.now)];
    return {turn,idle,rally,site,spray,rest,burst,fan,hunter,half};
  });
  console.log(result);
  assert.ok(Math.abs(result.turn-280)<1e-7);
  assert.equal(result.idle,0);
  assert.ok(result.rally);
  assert.equal(result.site,'B');
  assert.ok(result.spray.shots>=9 && result.spray.pitch>100 && result.spray.bloom>1);
  assert.deepEqual(result.rest,[0,0]);
  assert.equal(result.burst,3);
  assert.equal(result.fan,3);
  assert.deepEqual(result.hunter,['hunter',7,7,'classic','bulldog']);
  assert.deepEqual(result.half,[5,startingSide==='atk'?'def':'atk',15]);

  const arsenal=await page.evaluate(async()=>{
    const {G,startRound}=await import('tactical-protocol');
    const p=G.player,step=window.advanceTime;
    const rows=[];
    for(const id of ['shorty','bandit','outlaw','warden']){
      startRound();
      p.money=9000;G.hooks.refreshBuy();
      document.querySelector('[data-w="'+id+'"]').click();
      const w=p.weapons[p.slot];
      G.match.tPhase=G.now;G.locked=true;step(520);
      if(w.id==='outlaw')p.scopeToggle=true;
      G.mouse.lmb=true;step(375);G.mouse.lmb=false;
      const spent=w.def.mag-w.ammo,zoom=p.ads;
      window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyR'}));
      const delay=+(w.reloadEnd-G.now).toFixed(2);
      step(4100);
      rows.push([w.id,p.slot,9000-p.money,spent,zoom,delay,w.ammo,w.reserve]);
    }
    return rows;
  });
  console.log(arsenal);
  assert.deepEqual(arsenal,[
    ['shorty','secondary',300,1,false,1.75,2,5],
    ['bandit','secondary',600,1,false,1.5,8,23],
    ['outlaw','primary',2400,1,true,2.3,2,9],
    ['warden','primary',2900,3,false,2.5,18,33],
  ]);
  await page.keyboard.press('p');
  await page.click('#restartMatch');
  await page.waitForSelector('#buyMenu');
  assert.equal((await state()).round,1);
  await ready();
  await page.keyboard.press('p');
  await page.click('#changeAgent');
  await choose('Clove');
  // 在浏览器未授予锁定的情况下，迟到的解锁事件不应再次暂停比赛。
  await page.evaluate(async()=>{
    const {G}=await import('tactical-protocol');
    G.hooks.requestLock=()=>{G.freeLook=true;};
  });
  await ready();
  await page.evaluate(()=>document.dispatchEvent(new Event('pointerlockchange')));
  assert.equal((await state()).paused,false);
  assert.equal((await state()).freeLook,true);
  const revive=await page.evaluate(async()=>{
    const {G,applyDamage}=await import('tactical-protocol');
    const p=G.player;
    for(const e of G.ents)if(e!==p&&e.team===p.team)e.alive=false;
    p.ult=9;
    applyDamage(p,999,null,'test','b');
    const pending=G.match.phase;
    const before={paused:G.paused,open:G.menuOpen,buy:G.buyOpen,time:G.now,
      locked:G.locked,free:G.freeLook,hp:p.hp,ult:p.ult,revive:p.abilityState.cloveReviveUntil};
    window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyX'}));
    const alive=p.alive;
    p.ult=9;
    applyDamage(p,999,null,'test','b');
    window.advanceTime(5200);
    return {before,endTime:G.now,result:[pending,alive,G.match.phase,G.match.score.enemy]};
  });
  console.log(revive,errors);
  assert.deepEqual(revive.result,['live',true,'end',1]);
  await page.keyboard.press('p');
  await page.click('#leaveMatch');
  await page.waitForSelector('#toAgents');
  assert.equal((await state()).player,null);
  assert.deepEqual(errors,[]);
  console.log('Input, weapon handling, orders, quick match, menus and revival passed.');
}finally{
  await browser.close();
}
