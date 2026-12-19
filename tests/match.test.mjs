import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { G } from '../src/state.js?v=31';
import { V3 } from '../src/utils.js';
import { makeEnt, applyDamage } from '../src/combat.js?v=31';
import { initAbilities, updateDeployables, buyAbility } from '../src/abilities.js?v=31';
import { initBotAI, updateBots } from '../src/bots.js?v=31';
import { tryBuyWeapon, trySellWeapon, tryBuyArmor, trySellArmor } from '../src/game.js?v=31';

function setup(agent='astra'){
  G.match={round:1,phase:'buy',allySide:'atk',score:{ally:0,enemy:0},spike:{state:'carried'}};
  G.now=1;
  G.camera=new THREE.PerspectiveCamera();
  G.colliders=[];
  G.zones=[];
  const p=makeEnt({team:'ally',agent,isPlayer:true});
  initAbilities(p);
  G.ents=[p];
  G.player=p;
  return p;
}

test('same-round trades refund once, including an armor upgrade with only the difference in cash', ()=>{
  const p=setup();
  assert.ok(tryBuyWeapon('ghost'));
  assert.equal(p.money,300);
  assert.ok(tryBuyWeapon('sheriff'));
  assert.equal(p.money,0);
  assert.ok(trySellWeapon('sheriff'));
  assert.equal(trySellWeapon('sheriff'),false);
  assert.equal(p.money,800);
  p.money=1000;
  p.armor=13;
  p.armorMax=25;
  assert.ok(tryBuyArmor(false));
  assert.ok(tryBuyArmor(true));
  assert.equal(p.money,0);
  assert.equal(p.armor,50);
  assert.ok(trySellArmor());
  assert.equal(trySellArmor(),false);
  assert.deepEqual([p.money,p.armor,p.armorMax],[1000,13,25]);
});

test('previous purchases cannot be refunded and live play cannot buy skills', ()=>{
  const p=setup();
  assert.ok(tryBuyArmor(false));
  G.match.round++;
  assert.equal(trySellArmor(),false);
  G.match.phase='live';
  p.ab.c.n=0;
  assert.equal(buyAbility(p,'c'),false);
  assert.equal(p.money,400);
});

test('downed players expire once and cannot die again after round end', ()=>{
  const p=setup('kayo');
  G.match.phase='live';
  p.abilityState.nullCmdUntil=10;
  applyDamage(p,200,null,'test','b');
  assert.equal(p.channel,'downed');
  G.now+=15;
  updateDeployables(.01);
  updateDeployables(.01);
  assert.equal(p.alive,false);
  assert.equal(p.deaths,1);
  G.match.phase='end';
  p.alive=true; p.hp=100;
  applyDamage(p,200,null,'test','b');
  assert.equal(p.hp,100);
});

test('a bot escapes a damaging zone when a wall and a crate block the direct route', ()=>{
  const bot=setup();
  bot.isPlayer=false;
  G.player=null;
  G.match.phase='live';
  initBotAI(bot,0);
  bot.ai.nextThink=20;
  G.colliders=[
    {min:V3(-2,0,-20),max:V3(10,4,-18)},
    {min:V3(.93,0,-18),max:V3(5.67,1.1,-13.33)},
  ];
  bot.pos.set(.55,0,-17.62);
  const zone={dps:20,pos:V3(-1,0,-16),r:3.5};
  G.zones=[zone];
  for(let i=0;i<120 && bot.pos.distanceTo(zone.pos)<zone.r+.6;i++){
    G.now+=1/60;
    updateBots(1/60);
  }
  assert.ok(bot.pos.distanceTo(zone.pos)>zone.r);
});
