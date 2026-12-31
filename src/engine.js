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
export const ROSTER = ['castle', 'catapult', 'barracks', 'barracks', 'pet'];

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

export function newGame() {
  let id = 1;
  const roster = owner =>
    ROSTER.map(type => ({
      id: id++, type, owner, x: null, y: null, rot: 0,
      hp: HP[type], maxHp: HP[type], alive: true, revealed: false,
    }));
  return {
    phase: 'build',
    current: 0,
    winner: null, // 0, 1 or 'draw'
    reason: null, // 'castle' or 'stalemate'
    players: [0, 1].map(p => ({ buildings: roster(p), drones: DRONES })),
    soldiers: [],
    marks: {}, // Shared knowledge about cells: 'empty', 'miss' or 'rubble'.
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
  return [{ type: 'drone', public: true, owner, x, y, building: b ? { ...b } : null, state: clone(s) }];
}

// ---------------------------------------------------------------- Stage three

export function canShoot(s, x, y) {
  if (!inBoard(x, y)) return false;
  // Shooting at your own half only makes sense when there are invaders there.
  return homeOf(x) !== s.current || soldiersAt(s, x, y, other(s.current)).length > 0;
}

/** A Barracks is blocked while its doorstep is still occupied by earlier soldiers. */
export function canDeploy(s, b) {
  return b.type === 'barracks' && placed(b) && !soldiersAt(s, b.x, b.y, b.owner).length;
}

export function petTargets(s, pet) {
  if (!placed(pet)) return [];
  return s.players[pet.owner].buildings.filter(b =>
    placed(b) && cellsOf(b).some(([x]) => x === pet.x) && moveSpots(s, b).length);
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
  if (b.type === 'barracks') return canDeploy(s, b);
  if (b.type === 'pet') return petTargets(s, b).length > 0;
  return false;
}

const hasAction = s => s.players[s.current].buildings.some(b => canUse(s, b));

export function shoot(s, id, x, y) {
  const c = findBuilding(s, id);
  assert(c.type === 'catapult' && canUse(s, c) && canShoot(s, x, y), 'Illegal shot');
  const enemy = other(s.current);
  const kills = soldiersAt(s, x, y, enemy).map(u => u.id);
  s.soldiers = s.soldiers.filter(u => !kills.includes(u.id));
  let b = buildingAt(s, x, y);
  if (b?.owner !== enemy) b = null;
  if (b) damage(s, b);
  else if (homeOf(x) === enemy) s.marks[key(x, y)] = 'miss';
  const ev = {
    type: 'shot', public: true, owner: s.current, catapult: id, catapultRevealed: c.revealed,
    x, y, kills, building: b ? { ...b } : null, state: clone(s),
  };
  return endTurn(s, [ev]);
}

export function deploy(s, id) {
  const b = findBuilding(s, id);
  assert(b.type === 'barracks' && canUse(s, b), 'Barracks cannot send soldiers');
  s.soldiers.push({ id: s.nextId++, owner: b.owner, x: b.x, y: b.y, revealed: false });
  return endTurn(s, [{ type: 'deploy', public: false, owner: b.owner, barracks: id, state: clone(s) }]);
}

export function petMove(s, petId, id, x, y) {
  const pet = findBuilding(s, petId), b = findBuilding(s, id);
  assert(pet.type === 'pet' && canUse(s, pet), 'The Pet cannot act');
  assert(petTargets(s, pet).includes(b), 'Out of reach for the Pet');
  assert((x !== b.x || y !== b.y) && canPlace(s, b, x, y), 'Illegal placement');
  const before = { ...b };
  Object.assign(b, { x, y });
  if (b.revealed) {
    // Everybody saw it leave, so everybody knows that the old place is empty.
    for (const [cx, cy] of cellsOf(before)) s.marks[key(cx, cy)] = 'empty';
    clearMarks(s, b);
  }
  return endTurn(s, [{
    type: 'pet', public: b.revealed, owner: b.owner, pet: petId, petRevealed: pet.revealed,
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

/** All soldiers of the current player take one step, the ones in front first. */
function march(s) {
  const owner = s.current, enemy = other(owner), dir = marchDir(owner);
  const steps = [];
  const mine = s.soldiers.filter(u => u.owner === owner).sort((a, b) => (b.x - a.x) * dir);
  const remove = id => { s.soldiers = s.soldiers.filter(u => u.id !== id); };
  for (const u of mine) {
    if (s.phase === 'over') break;
    const x = u.x + dir, y = u.y;
    const step = { id: u.id, owner, from: { x: u.x, y }, to: { x, y } };
    const foe = soldiersAt(s, x, y, enemy)[0];
    const b = inBoard(x, y) ? buildingAt(s, x, y) : null;
    if (!inBoard(x, y)) {
      remove(u.id);
      steps.push({ ...step, kind: 'leave', public: true });
    } else if (foe) {
      remove(u.id);
      remove(foe.id);
      steps.push({ ...step, kind: 'clash', public: true, foe: foe.id });
    } else if (b?.owner === enemy) {
      damage(s, b);
      u.revealed = true;
      steps.push({ ...step, kind: 'attack', public: true, building: { ...b } });
    } else if (!soldiersAt(s, x, y, owner).length) {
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
    if (s.phase !== 'over') events.push(...march(s));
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
  const [a, b] = s.players.map(p => p.buildings.find(c => c.type === 'castle').hp);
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
  };
}
