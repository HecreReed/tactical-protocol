import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { advanceAction, stopAction } from '../src/objective.js';
import { G } from '../src/state.js?v=31';
import { atNavGoal, dropPosition } from '../src/map.js?v=31';
import { initFX, spawnDrop } from '../src/effects.js?v=31';
import { V3 } from '../src/utils.js';

const spike = ()=>({actor:null, prog:0, defProg:0});
const agent = ()=>({alive:true, grounded:true, channel:null});

test('plant needs four uninterrupted seconds on the ground', ()=>{
  const sp=spike(), p=agent();
  advanceAction(sp,p,'plant',3);
  p.grounded=false;
  assert.equal(advanceAction(sp,p,'plant',1),false);
  assert.equal(sp.actor,null);
  p.grounded=true;
  for(let i=1;i<=240;i++) assert.equal(advanceAction(sp,p,'plant',1/60),i===240);
  assert.equal(p.channel,null);
});

test('a second defender cannot accelerate or interrupt a defuse', ()=>{
  const sp=spike(), a=agent(), b=agent();
  for(let i=0;i<4;i++){
    assert.equal(advanceAction(sp,a,'defuse',1),false);
    assert.equal(advanceAction(sp,b,'defuse',1),false);
    stopAction(sp,b);
  }
  assert.equal(b.channel,null);
  assert.equal(sp.actor,a);
  assert.equal(sp.defProg,4);
  a.alive=false;
  assert.equal(advanceAction(sp,b,'defuse',3),false);
  assert.equal(sp.defProg,6.5);
  assert.equal(advanceAction(sp,b,'defuse',.5),true);
});

test('cancel preserves only the halfway checkpoint, including at 60 Hz', ()=>{
  const sp=spike(), p=agent();
  advanceAction(sp,p,'defuse',3.49);
  stopAction(sp,p);
  assert.equal(sp.defProg,0);
  for(let i=0;i<210;i++) advanceAction(sp,p,'defuse',1/60);
  stopAction(sp,p);
  assert.equal(sp.defProg,3.5);
  p.channel='downed';
  assert.equal(advanceAction(sp,p,'defuse',4),false);
  assert.equal(p.channel,'downed');
});

test('weapons and Spike land on the surface below the carrier', ()=>{
  G.colliders=[{min:V3(-1,3,-1),max:V3(1,4,1)}];
  initFX(new THREE.Scene());
  const floor=dropPosition(V3(0,2,0));
  assert.equal(floor.y,0);
  const drop=spawnDrop({},V3(0,5,0));
  assert.equal(drop.pos.y,4);
  assert.equal(drop.mesh.position.y,4.12);
  assert.equal(atNavGoal(floor,drop.pos,2.2),false);
  assert.equal(atNavGoal(V3(1,4,0),drop.pos,1.4),true);
});
