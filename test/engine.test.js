import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';

const get = (s, p, type, n = 0) => s.players[p].buildings.filter(b => b.type === type)[n];

/** A fixed layout, mirrored for player 1. Jumps straight to the battle. */
function battle(empires) {
  const s = E.newGame(empires);
  const put = (p, type, n, x, y) => get(s, p, type, n) && E.placeBuilding(s, get(s, p, type, n).id, x, y, 0);
  put(0, 'castle', 0, 0, 0); put(0, 'catapult', 0, 0, 3); put(0, 'barracks', 0, 7, 0);
  put(0, 'barracks', 1, 7, 4); put(0, 'pet', 0, 4, 2);
  E.finishBuilding(s);
  put(1, 'castle', 0, 14, 0); put(1, 'catapult', 0, 14, 3); put(1, 'barracks', 0, 8, 2);
  put(1, 'barracks', 1, 8, 4); put(1, 'pet', 0, 11, 2);
  E.finishBuilding(s);
  s.phase = 'battle';
  return s;
}
const skip = s => { // Harmless turn: shoot at a corner that is always empty.
  E.shoot(s, get(s, s.current, 'catapult').id, s.current === 0 ? 9 : 6, 0);
};

test('catapult has four distinct L shapes', () => {
  const all = [0, 1, 2, 3].map(r => E.shape('catapult', r).map(String).sort().join(' '));
  assert.equal(new Set(all).size, 4);
  for (const r of [0, 1, 2, 3])
    for (const [x, y] of E.shape('catapult', r)) assert.ok(x >= 0 && x < 2 && y >= 0 && y < 2);
});

test('buildings cannot touch, even diagonally, or leave their half', () => {
  const s = E.newGame();
  E.placeBuilding(s, get(s, 0, 'castle').id, 2, 1);
  const b = get(s, 0, 'barracks');
  assert.ok(!E.canPlace(s, b, 2, 1));
  assert.ok(!E.canPlace(s, b, 4, 3));
  assert.ok(!E.canPlace(s, b, 4, 1));
  assert.ok(E.canPlace(s, b, 5, 3));
  assert.ok(!E.canPlace(s, b, 8, 3));
  assert.ok(!E.canPlace(s, get(s, 0, 'pet'), 6, 4));
});

test('drones reveal one cell or one whole building', () => {
  const s = battle();
  s.phase = 'explore';
  E.sendDrone(s, 15, 1);
  assert.ok(get(s, 1, 'castle').revealed);
  assert.deepEqual(s.marks, {});
  assert.equal(s.current, 1);
  E.sendDrone(s, 6, 2);
  assert.deepEqual(s.marks, { '6,2': 'empty' });
  assert.ok(!E.canDrone(s, 14, 0), 'already revealed');
  for (const [x, y] of [[9, 0], [6, 0], [9, 1], [6, 1]]) E.sendDrone(s, x, y);
  assert.equal(s.phase, 'battle');
  assert.equal(s.current, 0);
});

test('shots reveal their victim but not the shooter, and mark misses', () => {
  const s = battle();
  E.shoot(s, get(s, 0, 'catapult').id, 14, 3);
  assert.equal(get(s, 1, 'catapult').hp, 2);
  assert.ok(get(s, 1, 'catapult').revealed);
  assert.ok(!get(s, 0, 'catapult').revealed);
  E.shoot(s, get(s, 1, 'catapult').id, 6, 2);
  assert.equal(s.marks['6,2'], 'miss');
});

test('soldiers advance after their owner\'s turn and are revealed when crossing', () => {
  const s = battle();
  E.deploy(s, get(s, 0, 'barracks', 0).id);
  assert.equal(s.soldiers[0].x, 8);
  assert.ok(s.soldiers[0].revealed);
  assert.ok(!get(s, 0, 'barracks', 0).revealed);
  skip(s);
  assert.equal(s.soldiers[0].x, 8, 'does not move on the opponent\'s turn');
  skip(s);
  assert.equal(s.soldiers[0].x, 9);
});

test('soldiers are hidden from the shared board at home', () => {
  const s = battle();
  Object.assign(get(s, 0, 'barracks', 0), { x: 5 });
  E.deploy(s, get(s, 0, 'barracks', 0).id);
  assert.equal(s.soldiers[0].x, 6);
  assert.equal(E.sharedView(s).soldiers.length, 0);
  assert.equal(E.privateView(s, 0).soldiers.length, 1);
  assert.equal(E.privateView(s, 1).soldiers.length, 0);
});

test('blocked soldiers keep attacking and then walk on', () => {
  const s = battle();
  const target = get(s, 1, 'barracks', 1); // Right in front, 2 HP.
  E.deploy(s, get(s, 0, 'barracks', 1).id);
  assert.equal(target.hp, 1);
  assert.equal(s.soldiers[0].x, 7);
  assert.ok(!E.canDeploy(s, get(s, 0, 'barracks', 1)), 'doorstep is occupied');
  skip(s); skip(s);
  assert.ok(!target.alive);
  assert.equal(s.marks['8,4'], 'rubble');
  skip(s); skip(s);
  assert.equal(s.soldiers[0].x, 8);
});

test('soldiers destroy each other', () => {
  const s = battle();
  s.soldiers = [
    { id: 1, owner: 0, x: 9, y: 0, revealed: true }, { id: 2, owner: 1, x: 10, y: 0, revealed: false }];
  skip(s);
  assert.equal(s.soldiers.length, 0);
});

test('soldiers walk over their own buildings and off the board', () => {
  const s = battle();
  s.soldiers = [
    { id: 1, owner: 0, x: 3, y: 2, revealed: false }, { id: 2, owner: 0, x: 15, y: 2, revealed: true }];
  skip(s);
  assert.deepEqual(s.soldiers.map(u => [u.id, u.x]), [[1, 4]]);
});

test('the catapult can kill invaders at home, but cannot otherwise shoot there', () => {
  const s = battle();
  s.soldiers = [{ id: 1, owner: 1, x: 3, y: 2, revealed: true }];
  assert.ok(!E.canShoot(s, 2, 2));
  E.shoot(s, get(s, 0, 'catapult').id, 3, 2);
  assert.equal(s.soldiers.length, 0);
  assert.equal(s.marks['3,2'], undefined);
});

test('the pet moves things in its column, itself included', () => {
  const s = battle();
  const pet = get(s, 0, 'pet');
  assert.deepEqual(E.moveTargets(s, pet), [pet]);
  pet.x = 2; pet.y = 3; get(s, 0, 'catapult').x = 5; get(s, 0, 'castle').x = 1;
  const castle = get(s, 0, 'castle');
  assert.deepEqual(E.moveTargets(s, pet).map(b => b.type).sort(), ['castle', 'pet']);
  assert.throws(() => E.move(s, pet.id, castle.id, 1, 1), /Illegal/);
  const [ev] = E.move(s, pet.id, castle.id, 3, 0);
  assert.equal(castle.x, 3);
  assert.equal(ev.public, false);
  assert.deepEqual(s.marks, {});
});

test('moving a revealed building stays public', () => {
  const s = battle();
  const pet = get(s, 0, 'pet');
  pet.revealed = true;
  s.marks['3,3'] = 'miss';
  const [ev] = E.move(s, pet.id, pet.id, 3, 2 + 1);
  assert.ok(ev.public && pet.revealed);
  assert.equal(s.marks['3,3'], undefined);
  assert.equal(s.marks['4,2'], 'empty');
});

test('buildings cannot be dropped on enemy soldiers', () => {
  const s = battle();
  s.soldiers = [{ id: 1, owner: 1, x: 3, y: 2, revealed: true }];
  assert.ok(!E.canPlace(s, get(s, 0, 'pet'), 3, 2));
});

test('destroying the castle wins', () => {
  const s = battle();
  get(s, 1, 'castle').hp = 1;
  E.shoot(s, get(s, 0, 'catapult').id, 15, 0);
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 0);
});

test('stalemate is decided by castle HP', () => {
  for (const [hp, winner] of [[3, 1], [5, 'draw']]) {
    const s = battle();
    for (const b of E.allBuildings(s)) if (['catapult', 'barracks'].includes(b.type)) b.alive = false;
    get(s, 0, 'castle').hp = hp;
    const pet = get(s, 0, 'pet');
    E.move(s, pet.id, pet.id, 5, 2);
    assert.equal(s.reason, 'stalemate');
    assert.equal(s.winner, winner);
  }
});

test('a long quiet period ends the game', () => {
  const s = battle();
  E.shoot(s, get(s, 0, 'catapult').id, 15, 0);
  assert.equal(s.quiet, 0);
  for (let i = 0; i < E.QUIET_LIMIT - 1; i++) skip(s);
  assert.equal(s.phase, 'battle');
  skip(s);
  assert.equal(s.reason, 'stalemate');
  assert.equal(s.winner, 0);
});

test('a player without possible actions passes automatically', () => {
  const s = battle();
  for (const b of s.players[1].buildings) if (b.type !== 'castle') b.alive = false;
  s.soldiers = [{ id: 1, owner: 1, x: 12, y: 4, revealed: true }];
  const events = E.shoot(s, get(s, 0, 'catapult').id, 9, 0);
  assert.deepEqual(events.map(e => e.type), ['shot', 'pass', 'march']);
  assert.equal(s.current, 0);
  assert.equal(s.soldiers[0].x, 11);
});

test('prickly: soldiers die when they attack the hedgehog', () => {
  const s = battle(['mole', 'prickly']);
  const pet = get(s, 1, 'pet');
  s.soldiers = [{ id: 1, owner: 0, empire: 'mole', x: 10, y: 2, revealed: true }];
  const events = E.shoot(s, get(s, 0, 'catapult').id, 9, 0);
  assert.equal(events.find(e => e.type === 'march').steps[0].kind, 'prick');
  assert.equal(s.soldiers.length, 0);
  assert.equal(pet.hp, 2);
  assert.ok(pet.revealed);
});

test('other pets are hurt by soldiers', () => {
  const s = battle(['prickly', 'shadow']);
  s.soldiers = [{ id: 1, owner: 0, empire: 'prickly', x: 10, y: 2, revealed: true }];
  skip(s);
  assert.equal(get(s, 1, 'pet').hp, 1);
  assert.equal(s.soldiers.length, 1);
});

test('shadow: the crow can move anything', () => {
  const s = battle(['shadow', 'prickly']);
  assert.ok(E.moveTargets(s, get(s, 0, 'pet')).length > 1);
  assert.ok(E.moveTargets(s, get(s, 0, 'pet')).every(b => b.owner === 0));
});

test('mole: sees its rows from the start of the battle, and as things change', () => {
  const s = battle(['mole', 'shadow']);
  s.phase = 'explore';
  for (const [x, y] of [[9, 0], [6, 1], [10, 0], [6, 2], [11, 0]]) E.sendDrone(s, x, y);
  assert.ok(!get(s, 1, 'barracks', 0).revealed, 'not during exploration');
  const events = E.sendDrone(s, 3, 0);
  assert.deepEqual(events.map(e => e.type), ['drone', 'mole']);
  assert.ok(get(s, 1, 'barracks', 0).revealed); // y=2
  assert.ok(get(s, 1, 'catapult').revealed); // y=3-4
  assert.ok(get(s, 1, 'pet').revealed);
  assert.ok(!get(s, 1, 'castle').revealed); // y=0-1
  assert.ok(!get(s, 1, 'barracks', 1).revealed); // y=4
  assert.equal(s.marks['9,3'], 'empty');
  assert.ok(!get(s, 0, 'pet').revealed);
  E.move(s, get(s, 0, 'pet').id, get(s, 0, 'pet').id, 4, 0);
  assert.ok(get(s, 1, 'castle').revealed);
});

test('mole: hidden soldiers are seen in its rows', () => {
  const s = battle(['mole', 'shadow']);
  s.soldiers = [2, 4].map(y => ({ id: y, owner: 1, empire: 'shadow', x: 13, y, revealed: false }));
  skip(s);
  assert.deepEqual(s.soldiers.map(u => u.revealed), [true, false]);
});

test('drakon: fireballs hit everything in 3x3, but each building once', () => {
  const s = battle(['drakon', 'shadow']);
  s.soldiers = [{ id: 1, owner: 1, empire: 'shadow', x: 13, y: 1, revealed: false }];
  E.shoot(s, get(s, 0, 'catapult').id, 14, 2); // Rows 1-3, columns N-P.
  assert.equal(get(s, 1, 'castle').hp, 4);
  assert.equal(get(s, 1, 'catapult').hp, 2);
  assert.equal(s.soldiers.length, 0);
  assert.deepEqual(Object.keys(s.marks).sort(), ['13,1', '13,2', '13,3', '14,2', '15,2']);
});

test('drakon: a fireball at the border spares its own half', () => {
  const s = battle(['drakon', 'shadow']);
  s.soldiers = [{ id: 1, owner: 1, empire: 'shadow', x: 7, y: 2, revealed: true }];
  E.shoot(s, get(s, 0, 'catapult').id, 8, 1);
  assert.equal(get(s, 0, 'barracks', 0).hp, 2);
  assert.equal(s.soldiers.length, 0);
  assert.equal(s.marks['7,1'], undefined);
});

test('patient: no pet or catapult, more HP, and everything moves itself', () => {
  const s = battle(['patient', 'shadow']);
  assert.deepEqual(s.players[0].buildings.map(b => [b.type, b.hp]), [['castle', 8], ['barracks', 4], ['barracks', 4]]);
  assert.ok(s.players[0].buildings.every(b => E.canUse(s, b)));
  const castle = get(s, 0, 'castle');
  assert.throws(() => E.move(s, castle.id, get(s, 0, 'barracks').id, 3, 3), /reach/);
  E.move(s, castle.id, castle.id, 3, 2);
  assert.deepEqual([castle.x, castle.y], [3, 2]);
  assert.ok(!E.canUse(s, get(s, 1, 'castle')), 'mushroom castles cannot move');
});

test('patient: slime stops enemy soldiers and buildings, but not friends', () => {
  const s = battle(['patient', 'shadow']);
  s.soldiers = [{ id: 1, owner: 0, empire: 'patient', x: 9, y: 0, revealed: true }];
  const castle = get(s, 0, 'castle');
  E.move(s, castle.id, castle.id, 0, 1);
  assert.deepEqual(s.slime, { '9,0': { owner: 0, revealed: true } });
  assert.ok(!E.canPlace(s, { ...get(s, 1, 'pet') }, 9, 0));
  s.soldiers = [
    { id: 2, owner: 1, empire: 'shadow', x: 10, y: 0, revealed: false },
    { id: 3, owner: 0, empire: 'patient', x: 8, y: 0, revealed: true }];
  skip(s);
  assert.equal(s.soldiers[0].x, 10);
  s.soldiers.shift();
  E.move(s, castle.id, castle.id, 0, 0);
  assert.equal(s.soldiers[0].x, 9);
});

test('patient: slime at home is a secret until somebody steps in it', () => {
  const s = battle(['shadow', 'patient']);
  s.slime['10,0'] = { owner: 1, revealed: false };
  assert.deepEqual(E.sharedView(s).slime, {});
  assert.deepEqual(Object.keys(E.privateView(s, 1).slime), ['10,0']);
  s.soldiers = [{ id: 1, owner: 0, empire: 'shadow', x: 9, y: 0, revealed: true }];
  const events = E.shoot(s, get(s, 0, 'catapult').id, 9, 1);
  assert.equal(events.at(-1).steps[0].kind, 'stuck');
  assert.deepEqual(Object.keys(E.sharedView(s).slime), ['10,0']);
});

test('random games finish and keep the rules', () => {
  let seed = 1;
  const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  const pick = a => a[Math.floor(rnd() * a.length)];
  let finished = 0;
  const names = Object.keys(E.EMPIRES);
  for (let g = 0; g < 200; g++) { // Eight games for each pair of empires.
    const s = E.newGame([names[g % 5], names[Math.floor(g / 5) % 5]]);
    for (const p of [0, 1]) { E.placeRandomly(s, p, rnd); E.finishBuilding(s); }
    const cells = [];
    for (let x = 0; x < 16; x++) for (let y = 0; y < 5; y++) cells.push([x, y]);
    while (s.phase === 'explore') E.sendDrone(s, ...pick(cells.filter(c => E.canDrone(s, ...c))));
    for (let t = 0; t < 2000 && s.phase === 'battle'; t++) {
      const b = pick(s.players[s.current].buildings.filter(q => E.canUse(s, q)));
      if (b.type === 'catapult') E.shoot(s, b.id, ...pick(cells.filter(c => E.canShoot(s, ...c))));
      else if (E.canDeploy(s, b) && (b.empire !== 'patient' || rnd() < 0.5)) E.deploy(s, b.id);
      else if (!E.moveTargets(s, b).length) E.deploy(s, b.id);
      else {
        const m = pick(E.moveTargets(s, b)), spot = pick(E.moveSpots(s, m));
        E.move(s, b.id, m.id, spot.x, spot.y);
      }
      for (const q of E.allBuildings(s)) if (E.placed(q)) {
        for (const o of s.players[q.owner].buildings) if (o !== q && E.placed(o))
          for (const [a, c] of E.cellsOf(q)) for (const [d, e] of E.cellsOf(o))
            assert.ok(Math.max(Math.abs(a - d), Math.abs(c - e)) > 1);
      }
      const spots = s.soldiers.map(u => `${u.x},${u.y}`);
      assert.equal(new Set(spots).size, spots.length, 'no stacked soldiers');
    }
    if (s.phase === 'over') finished++;
  }
  assert.equal(finished, 200);
});
