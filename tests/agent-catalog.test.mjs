import test from 'node:test';
import assert from 'node:assert/strict';
import { stat } from 'node:fs/promises';
import { AGENTS, AGENT_LIST } from '../src/config.js';

const EXPECTED_NAMES = [
  'Astra', 'Breach', 'Brimstone', 'Chamber', 'Clove', 'Cypher', 'Deadlock',
  'Fade', 'Gekko', 'Harbor', 'Iso', 'Jett', 'KAY/O', 'Killjoy', 'Miks',
  'Neon', 'Omen', 'Phoenix', 'Raze', 'Reyna', 'Sage', 'Skye', 'Sova',
  'Tejo', 'Vector', 'Veto', 'Viper', 'Vyse', 'Waylay', 'Yoru',
];

test('catalog contains the playable roster', () => {
  assert.equal(AGENT_LIST.length, 30);
  assert.equal(new Set(AGENT_LIST.map(id=>AGENTS[id].displayName)).size,30);
  for(const id of AGENT_LIST)assert.match(AGENTS[id].displayName,/^(?:\p{Script=Han}+|K\/O)$/u,id);
  assert.equal(AGENTS.vector.displayName,'遐思');
  assert.equal(AGENTS.phoenix.displayName,'不死鸟');
  assert.deepEqual(AGENT_LIST.map(id => AGENTS[id].name).sort(), EXPECTED_NAMES);
});

test('every agent exposes four distinct ability slots', () => {
  const implementationIds = new Set();
  for(const id of AGENT_LIST){
    const agent = AGENTS[id];
    assert.deepEqual(Object.keys(agent.ab), ['c', 'q', 'e', 'x'], id);
    assert.match(agent.portrait, /^\.\/assets\/agents\/[a-z0-9-]+\/portrait\.(?:webp|svg)$/);
    for(const [key, ability] of Object.entries(agent.ab)){
      assert.match(ability.hint,/\p{Script=Han}/u);
      assert.ok(ability.impl, `${id}.${key} has an implementation id`);
      assert.equal(implementationIds.has(ability.impl), false, ability.impl);
      implementationIds.add(ability.impl);
      assert.match(ability.icon, /^\.\/assets\/agents\/[a-z0-9-]+\/[cqex]\.(?:png|svg)$/);
    }
  }
  assert.equal(implementationIds.size, 120);
});

test('all catalog media is stored locally and nonempty', async () => {
  for(const agent of Object.values(AGENTS)){
    const media = [agent.portrait, ...Object.values(agent.ab).map(a => a.icon)];
    for(const relative of media){
      const info = await stat(new URL(`../${relative.replace('./','')}`, import.meta.url));
      assert.ok(info.size > 100, relative);
    }
  }
});
