// Game rules. Pure logic: no DOM, no Three.js.
//
// Coordinates are global: x is 0..15 (left half 0..7 belongs to player 0), y is 0..4.
// Actions mutate the state and return a list of events. Each event carries a snapshot of
// the state right after it, so that the UI can animate (and later replay) it.

export const COLS = 16;
export const ROWS = 5;
export const HALF = 8;
export const DRONES = 3;
/** The game ends after this many turns (counting both players) without any building being hit. */
export const QUIET_LIMIT = 40;

export const HP = { castle: 5, catapult: 3, barracks: 2, pet: 2 };
const ROSTER = ['castle', 'catapult', 'barracks', 'barracks', 'pet'];

export const EMPIRES = {
  prickly: { pet: 'hedgehog' }, // The Pet kills soldiers that attack it.
  shadow: { pet: 'crow' }, // The Pet can move any building, not just the ones in its column.
  mole: { pet: 'mole' }, // The Pet reveals everything in its rows during the battle.
  drakon: { pet: 'dragon' }, // Catapult shots hit a 3x3 area.
  // Snails. Every building can move itself, and the soldiers leave slime behind.
  patient: { pet: null, roster: ['castle', 'barracks', 'barracks'], hp: { castle: 8, barracks: 4 } },
};

const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];

export const other = p => 1 - p;
export const homeOf = x => (x < HALF ? 0 : 1);
export const marchDir = p => (p === 0 ? 1 : -1);
export const key = (x, y) => `${x},${y}`;
const inBoard = (x, y) => x >= 0 && x < COLS && y >= 0 && y < ROWS;

/** Position of the L's corner cell within its 2x2 bounding box. */
export function catapultCorner(rot) {
  const a = DIRS[rot], b = DIRS[(rot + 1) % 4];
  return [a[0] + b[0] < 0 ? 1 : 0, a[1] + b[1] < 0 ? 1 : 0];
}

/** Cell offsets relative to the top-left of the bounding box. */
export function shape(type, rot = 0) {
  if (type === 'castle') return [[0, 0], [1, 0], [0, 1], [1, 1]];
  if (type === 'pet') return [[0, 0], [0, 1]];
  if (type === 'barracks') return [[0, 0]];
  const [cx, cy] = catapultCorner(rot);
  return [[cx, cy], ...[DIRS[rot], DIRS[(rot + 1) % 4]].map(([dx, dy]) => [cx + dx, cy + dy])];
}

export function cellsOf(b) {
  return shape(b.type, b.rot).map(([dx, dy]) => [b.x + dx, b.y + dy]);
}

export function newGame(empires = ['prickly', 'shadow']) {
  let id = 1;
  const roster = owner => {
    const empire = empires[owner], { roster = ROSTER, hp = HP } = EMPIRES[empire];
    return roster.map(type => ({
      id: id++, type, owner, empire, x: null, y: null, rot: 0,
      hp: hp[type], maxHp: hp[type], alive: true, revealed: false,
    }));
  };
  return {
    phase: 'build',
    current: 0,
    winner: null, // 0, 1 or 'draw'
    reason: null, // 'castle' or 'stalemate'
    players: [0, 1].map(p => ({ empire: empires[p], buildings: roster(p), drones: DRONES })),
    soldiers: [],
    marks: {}, // Shared knowledge about cells: 'empty', 'miss' or 'rubble'.
    slime: {}, // Cells with snail slime: { owner, revealed }.
    nextId: 100,
    quiet: 0, // Turns since a building was last hit.
  };
}

const clone = s => structuredClone(s);
export const placed = b => b.alive && b.x !== null;
export const allBuildings = s => [...s.players[0].buildings, ...s.players[1].buildings];
export const findBuilding = (s, id) => allBuildings(s).find(b => b.id === id);
export function buildingAt(s, x, y) {
  return allBuildings(s).find(b => placed(b) && cellsOf(b).some(([cx, cy]) => cx === x && cy === y));
}
const soldiersAt = (s, x, y, owner) =>
  s.soldiers.filter(u => u.x === x && u.y === y && u.owner === owner);

/** Would building `b` be legal at this position? It is ignored at its present position. */
export function canPlace(s, b, x, y, rot = b.rot) {
  const cells = cellsOf({ ...b, x, y, rot });
  if (!cells.every(([cx, cy]) => inBoard(cx, cy) && homeOf(cx) === b.owner)) return false;
  if (cells.some(([cx, cy]) => soldiersAt(s, cx, cy, other(b.owner)).length)) return false;
  if (cells.some(([cx, cy]) => s.slime[key(cx, cy)]?.owner === other(b.owner))) return false;
  return s.players[b.owner].buildings.every(o =>
    o.id === b.id || !placed(o) ||
    cellsOf(o).every(([ox, oy]) =>
      cells.every(([cx, cy]) => Math.max(Math.abs(ox - cx), Math.abs(oy - cy)) > 1)));
}

function assert(ok, message) {
  if (!ok) throw new Error(message);
}

// ---------------------------------------------------------------- Stage one

export function placeBuilding(s, id, x, y, rot = 0) {
  const b = findBuilding(s, id);
  assert(s.phase === 'build' && b.owner === s.current, 'Not your turn to build');
  assert(canPlace(s, b, x, y, rot), 'Illegal placement');
  Object.assign(b, { x, y, rot });
}

export function pickUpBuilding(s, id) {
  const b = findBuilding(s, id);
  assert(s.phase === 'build' && b.owner === s.current, 'Not your turn to build');
  b.x = b.y = null;
}

export function placeRandomly(s, p, random = Math.random) {
  const buildings = s.players[p].buildings;
  for (;;) {
    for (const b of buildings) b.x = b.y = null;
    const ok = buildings.every(b => {
      const spots = [];
      for (let x = p * HALF; x < (p + 1) * HALF; x++)
        for (let y = 0; y < ROWS; y++)
          for (let rot = 0; rot < (b.type === 'catapult' ? 4 : 1); rot++)
            if (canPlace(s, b, x, y, rot)) spots.push({ x, y, rot });
      if (!spots.length) return false;
      Object.assign(b, spots[Math.floor(random() * spots.length)]);
      return true;
    });
    if (ok) return;
  }
}

export function finishBuilding(s) {
  assert(s.phase === 'build', 'Not building');
  assert(s.players[s.current].buildings.every(placed), 'Place all your buildings first');
  if (s.current === 0) {
    s.current = 1;
  } else {
    s.current = 0;
    s.phase = 'explore';
  }
}

// ---------------------------------------------------------------- Stage two

export function canDrone(s, x, y) {
  return s.phase === 'explore' && inBoard(x, y) && homeOf(x) !== s.current &&
    !s.marks[key(x, y)] && !buildingAt(s, x, y)?.revealed;
}

export function sendDrone(s, x, y) {
  assert(canDrone(s, x, y), 'Illegal drone target');
  const owner = s.current;
  const b = buildingAt(s, x, y);
  if (b) reveal(s, b);
  else s.marks[key(x, y)] = 'empty';
  s.players[owner].drones--;
  s.current = other(owner);
  if (s.players.every(p => p.drones === 0)) s.phase = 'battle';
  const events = [{ type: 'drone', public: true, owner, x, y, building: b ? { ...b } : null, state: clone(s) }];
  if (s.phase === 'battle') events.push(...moleVision(s));
  return events;
}

// ---------------------------------------------------------------- Stage three

/** The cells hit when player `p` shoots at a cell. */
export function blast(s, p, x, y) {
  if (s.players[p].empire !== 'drakon') return [[x, y]];
  const cells = [];
  for (let cy = y - 1; cy <= y + 1; cy++)
    for (let cx = x - 1; cx <= x + 1; cx++) if (inBoard(cx, cy)) cells.push([cx, cy]);
  return cells;
}

export function canShoot(s, x, y) {
  if (!inBoard(x, y)) return false;
  // Shooting at your own half only makes sense when there are invaders there.
  return homeOf(x) !== s.current ||
    blast(s, s.current, x, y).some(([cx, cy]) => homeOf(cx) === s.current && soldiersAt(s, cx, cy, other(s.current)).length);
}

/** A Barracks is blocked while its doorstep is still occupied by earlier soldiers. */
export function canDeploy(s, b) {
  return b.type === 'barracks' && placed(b) && !soldiersAt(s, b.x, b.y, b.owner).length;
}

/** The buildings that `mover` can move: the Pet moves others too, snails just themselves. */
export function moveTargets(s, mover) {
  if (!placed(mover)) return [];
  const reach = b => mover.type === 'pet'
    ? mover.empire === 'shadow' || cellsOf(b).some(([x]) => x === mover.x)
    : mover.empire === 'patient' && b.id === mover.id;
  return s.players[mover.owner].buildings.filter(b => placed(b) && reach(b) && moveSpots(s, b).length);
}

export function moveSpots(s, b) {
  const spots = [];
  for (let x = b.owner * HALF; x < (b.owner + 1) * HALF; x++)
    for (let y = 0; y < ROWS; y++)
      if ((x !== b.x || y !== b.y) && canPlace(s, b, x, y)) spots.push({ x, y });
  return spots;
}

export function canUse(s, b) {
  if (s.phase !== 'battle' || b.owner !== s.current || !placed(b)) return false;
  if (b.type === 'catapult') return true;
  return canDeploy(s, b) || moveTargets(s, b).length > 0;
}

const hasAction = s => s.players[s.current].buildings.some(b => canUse(s, b));

export function shoot(s, id, x, y) {
  const c = findBuilding(s, id);
  assert(c.type === 'catapult' && canUse(s, c) && canShoot(s, x, y), 'Illegal shot');
  const enemy = other(s.current), cells = blast(s, s.current, x, y);
  const kills = cells.flatMap(([cx, cy]) => soldiersAt(s, cx, cy, enemy)).map(u => u.id);
  s.soldiers = s.soldiers.filter(u => !kills.includes(u.id));
  // A building is only hurt once, even if it is hit on multiple cells.
  const hit = new Set(cells.map(([cx, cy]) => buildingAt(s, cx, cy)).filter(b => b?.owner === enemy));
  for (const [cx, cy] of cells)
    if (homeOf(cx) === enemy && !buildingAt(s, cx, cy)) s.marks[key(cx, cy)] = 'miss';
  for (const b of hit) damage(s, b);
  const ev = {
    type: 'shot', public: true, owner: s.current, empire: c.empire, catapult: id, catapultRevealed: c.revealed,
    x, y, cells, kills, buildings: [...hit].map(b => ({ ...b })), state: clone(s),
  };
  return endTurn(s, [ev]);
}

export function deploy(s, id) {
  const b = findBuilding(s, id);
  assert(canUse(s, b) && canDeploy(s, b), 'Barracks cannot send soldiers');
  s.soldiers.push({ id: s.nextId++, owner: b.owner, empire: b.empire, x: b.x, y: b.y, revealed: false });
  return endTurn(s, [{ type: 'deploy', public: false, owner: b.owner, barracks: id, state: clone(s) }]);
}

/** The Pet (or a snail) moves a building. */
export function move(s, moverId, id, x, y) {
  const mover = findBuilding(s, moverId), b = findBuilding(s, id);
  assert(canUse(s, mover), 'This building cannot act');
  assert(moveTargets(s, mover).includes(b), 'Out of reach');
  assert((x !== b.x || y !== b.y) && canPlace(s, b, x, y), 'Illegal placement');
  const before = { ...b };
  Object.assign(b, { x, y });
  if (b.revealed) {
    // Everybody saw it leave, so everybody knows that the old place is empty.
    for (const [cx, cy] of cellsOf(before)) s.marks[key(cx, cy)] = 'empty';
    clearMarks(s, b);
  }
  return endTurn(s, [{
    type: 'move', public: b.revealed, owner: b.owner, mover: moverId, moverRevealed: mover.revealed,
    building: { ...b }, from: { x: before.x, y: before.y }, state: clone(s),
  }]);
}

function clearMarks(s, b) {
  for (const [x, y] of cellsOf(b)) delete s.marks[key(x, y)];
}

function reveal(s, b) {
  b.revealed = true;
  clearMarks(s, b);
}

function damage(s, b) {
  reveal(s, b);
  b.hp--;
  s.quiet = -1; // Becomes 0 at the end of this turn.
  if (b.hp > 0) return;
  for (const [x, y] of cellsOf(b)) s.marks[key(x, y)] = 'rubble';
  b.alive = false;
  if (b.type === 'castle') {
    s.phase = 'over';
    s.winner = other(b.owner);
    s.reason = 'castle';
  }
}

/** Moles reveal every enemy thing in their rows. This applies continuously during the battle. */
function moleVision(s) {
  const events = [];
  for (const p of [0, 1]) {
    const mole = s.players[p].buildings.find(b => b.type === 'pet' && b.empire === 'mole' && placed(b));
    if (!mole) continue;
    const enemy = other(p), rows = cellsOf(mole).map(c => c[1]), found = [], cells = [];
    for (const u of s.soldiers)
      if (u.owner === enemy && rows.includes(u.y) && !u.revealed) { u.revealed = true; cells.push([u.x, u.y]); }
    for (const y of rows) {
      for (let x = enemy * HALF; x < (enemy + 1) * HALF; x++) {
        const k = key(x, y), b = buildingAt(s, x, y), slime = s.slime[k];
        if (slime && !slime.revealed) { slime.revealed = true; cells.push([x, y]); }
        if (b && !b.revealed) { reveal(s, b); found.push(b); cells.push([x, y]); }
        if (!b && !s.marks[k]) { s.marks[k] = 'empty'; cells.push([x, y]); }
      }
    }
    if (cells.length) {
      events.push({ type: 'mole', public: true, owner: p, mole: mole.id, moleRevealed: mole.revealed,
        cells, buildings: found.map(b => ({ ...b })), state: clone(s) });
    }
  }
  return events;
}

/** All soldiers of the current player take one step, the ones in front first. */
function march(s) {
  const owner = s.current, enemy = other(owner), dir = marchDir(owner);
  const steps = [];
  const mine = s.soldiers.filter(u => u.owner === owner).sort((a, b) => (b.x - a.x) * dir);
  const remove = id => { s.soldiers = s.soldiers.filter(u => u.id !== id); };
  const leaveSlime = u => {
    if (u.empire === 'patient') s.slime[key(u.x, u.y)] = { owner, revealed: u.revealed };
  };
  for (const u of mine) {
    if (s.phase === 'over') break;
    const x = u.x + dir, y = u.y, slime = s.slime[key(x, y)];
    const step = { id: u.id, owner, empire: u.empire, from: { x: u.x, y }, to: { x, y } };
    const foe = soldiersAt(s, x, y, enemy)[0];
    const b = inBoard(x, y) ? buildingAt(s, x, y) : null;
    if (!inBoard(x, y)) {
      leaveSlime(u);
      remove(u.id);
      steps.push({ ...step, kind: 'leave', public: true });
    } else if (foe) {
      remove(u.id);
      remove(foe.id);
      steps.push({ ...step, kind: 'clash', public: true, foe: foe.id, foeEmpire: foe.empire });
    } else if (b?.owner === enemy && b.type === 'pet' && b.empire === 'prickly') {
      reveal(s, b);
      remove(u.id);
      steps.push({ ...step, kind: 'prick', public: true, building: { ...b } });
    } else if (b?.owner === enemy) {
      damage(s, b);
      u.revealed = true;
      steps.push({ ...step, kind: 'attack', public: true, building: { ...b } });
    } else if (slime?.owner === enemy) {
      if (!slime.revealed) {
        slime.revealed = u.revealed = true;
        steps.push({ ...step, kind: 'stuck', public: true });
      }
    } else if (!soldiersAt(s, x, y, owner).length) {
      leaveSlime(u);
      u.x = x;
      if (homeOf(x) === enemy) {
        u.revealed = true;
        s.marks[key(x, y)] ??= 'empty';
      }
      steps.push({ ...step, kind: 'move', public: u.revealed });
    } // Otherwise wait behind your friends.
  }
  if (!steps.length) return [];
  return [{ type: 'march', public: steps.some(t => t.public), owner, steps, state: clone(s) }];
}

function endTurn(s, events) {
  for (;;) {
    if (s.phase !== 'over') events.push(...moleVision(s));
    if (s.phase !== 'over') events.push(...march(s));
    if (s.phase !== 'over') events.push(...moleVision(s));
    s.quiet++;
    if (s.phase !== 'over') checkStalemate(s);
    if (s.phase === 'over') break;
    s.current = other(s.current);
    if (hasAction(s)) break;
    events.push({ type: 'pass', public: true, owner: s.current, state: clone(s) });
  }
  return events;
}

function checkStalemate(s) {
  const armed = allBuildings(s).some(b => b.alive && (b.type === 'catapult' || b.type === 'barracks'));
  if ((armed || s.soldiers.length) && s.quiet < QUIET_LIMIT) return;
  // Compare the remaining share of HP, because not all Castles are equally strong.
  const [a, b] = s.players.map(p => p.buildings.find(c => c.type === 'castle')).map(c => c.hp / c.maxHp);
  s.phase = 'over';
  s.reason = 'stalemate';
  s.winner = a === b ? 'draw' : a > b ? 0 : 1;
}

// ---------------------------------------------------------------- Views: who can see what

/** What is on the shared board. */
export function sharedView(s) {
  const all = s.phase === 'over';
  return {
    buildings: allBuildings(s).filter(b => placed(b) && (b.revealed || all)),
    soldiers: s.soldiers.filter(u => u.revealed || all),
    marks: s.marks,
    slime: Object.fromEntries(Object.entries(s.slime).filter(([, v]) => v.revealed || all)),
  };
}

/** What player `p` sees on the private board showing their own half. */
export function privateView(s, p) {
  const buildings = s.players[p].buildings.filter(placed);
  const taken = new Set(buildings.flatMap(cellsOf).map(([x, y]) => key(x, y)));
  return {
    buildings,
    soldiers: s.soldiers.filter(u => homeOf(u.x) === p && (u.owner === p || u.revealed)),
    marks: Object.fromEntries(Object.entries(s.marks).filter(([k]) =>
      homeOf(+k.split(',')[0]) === p && !taken.has(k))),
    slime: Object.fromEntries(Object.entries(s.slime).filter(([k, v]) =>
      homeOf(+k.split(',')[0]) === p && (v.owner === p || v.revealed))),
  };
}
