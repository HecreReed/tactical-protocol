import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {AGENTS,WEAPONS} from '../src/config.js';
import {viewEquipment,operator,poseOperator,equipOperator} from '../src/models.js';
import {removeMesh} from '../src/effects.js';

function check(mesh){
  mesh.traverse(part=>{
    if(!part.isMesh)return;
    part.geometry.computeBoundingSphere();
    assert.ok(Number.isFinite(part.geometry.boundingSphere.radius));
    assert.ok(part.geometry.boundingSphere.radius>0);
  });
}
test('every weapon, held skill and launcher has finite first-person geometry',()=>{
  for(const def of WEAPONS){
    const group=new T.Group();
    const mat=()=>new T.MeshStandardMaterial({color:0x395768});
    viewEquipment(group,{id:def.id,def},mat(),mat(),def.cat==='melee'?'blade':'gun',0x23aafa);
    check(group);
    removeMesh(group);
  }
  for(const mode of ['cast','launcher']){
    const group=new T.Group();
    viewEquipment(group,{id:'classic',def:WEAPONS[0]},new T.MeshStandardMaterial(),new T.MeshStandardMaterial(),mode,0x25e6bc);
    if(mode==='cast')assert.equal(group.getObjectByName('controller')?.children.length,2);
    check(group);
    removeMesh(group);
  }
});
test('each operator crouches and replaces the equipped mesh on a slot change',()=>{
  for(const profile of Object.values(AGENTS)){
    const body=operator(profile,'ally'),rig=body.userData;
    for(const def of [WEAPONS[0],WEAPONS.at(-1)]){
      equipOperator(rig,{id:def.id,def},profile,'ally');
      assert.equal(rig.arms.children.length,1);
      assert.equal(rig.weapon,def.id);
    }
    poseOperator(rig,{id:1,vel:new T.Vector3(2,0,0),pitch:.2,crouch:true,lastShotAt:0},1,.1);
    assert.ok(rig.torso.position.y<-.3);
    assert.ok(rig.arms.rotation.x>0);
    check(body);
    removeMesh(body);
  }
});
