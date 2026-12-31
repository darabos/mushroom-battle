// The user interface: turns, input, and the hot-seat hand-over.
import * as THREE from 'three';
import * as E from './engine.js';
import { Board, cellName } from './board.js';
import { SIDES } from './models.js';
import { clock, tick, wait } from './tween.js';

const $ = id => document.getElementById(id);
const COLORS = ['Red', 'Blue'];
const EMPIRES = {
  prickly: { name: 'Prickly Empire', icon: '🦔', about: 'Pet: hedgehog. Soldiers that attack it are pricked to death.' },
  shadow: { name: 'Shadow Empire', icon: '🐦‍⬛', about: 'Pet: crow. It can move any of your buildings, not just those in its column.' },
  mole: { name: 'Mole Empire', icon: '⛏️', about: 'Pet: mole. During the battle it reveals everything in its two rows.' },
  drakon: { name: 'Drakon Empire', icon: '🐉', about: 'Pet: dragon. The fireballs of the Catapult explode in a 3x3 square.' },
  patient: { name: 'Patient Empire', icon: '🐌', about: 'Tough snails that move themselves. Their soldiers leave slime that blocks the enemy. No Pet and no Catapult.' },
};
let empires = ['prickly', 'shadow']; // The last choice is offered again in the next game.
const petOf = p => E.EMPIRES[empires[p]].pet;
const iconOf = p => EMPIRES[empires[p]].icon;
const team = p => `${COLORS[p]} ${EMPIRES[empires[p]].name}`;
const NAMES = { castle: 'Castle', catapult: 'Catapult', barracks: 'Barracks' };
const nameOf = b => NAMES[b.type] ?? petOf(b.owner).replace(/^./, c => c.toUpperCase());
const GOLD = 0xffc94d, GOOD = 0xb6ff7a, BAD = 0xff4a3a, AIM = 0xfff2a8;

const renderer = new THREE.WebGLRenderer({ canvas: $('canvas'), antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const shared = new Board(7);
const own = new Board(23);
shared.setColumns(0, E.COLS);
own.setColumns(0, E.HALF);

let game;
let mode = null; // The current input mode: an object with move, click, cancel and rotate handlers.
let solo = true; // Whether the shared board fills the window.
let missed; // For each player, the opponent's moves that they have not seen yet.

// ---------------------------------------------------------------- Rendering

let width, height, split;
function layout() {
  width = innerWidth;
  height = innerHeight;
  split = solo ? height : Math.round(height * parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--top')) / 100);
  renderer.setSize(width, height, false);
  // Leave space for the dialogs below, or for the banner above.
  shared.setAspect(width / split, solo ? { bottom: -0.3, top: 0.97 } : { bottom: -0.97, top: 0.82 });
  if (!solo) own.setAspect(ownRect().w / ownRect().h);
}
/** The private board is drawn on the full width, but it has to fit between the two cards. */
function ownRect() {
  const margin = Math.min(0.23 * width, 340) + 24;
  return { x: margin, y: split, w: width - 2 * margin, h: height - split };
}
function drawBoard(board, x, y, w, h) {
  renderer.setViewport(x, height - y - h, w, h);
  renderer.setScissor(x, height - y - h, w, h);
  renderer.render(board.scene, board.camera);
}
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000) * clock.scale;
  last = now;
  tick(dt);
  shared.update(dt);
  own.update(dt);
  renderer.setScissorTest(true);
  drawBoard(shared, 0, 0, width, split);
  if (!solo) {
    const r = ownRect();
    // Extend the picture under the cards.
    own.camera.setViewOffset(r.w, r.h, -r.x, 0, width, r.h);
    drawBoard(own, 0, split, width, r.h);
    own.camera.clearViewOffset();
  }
  requestAnimationFrame(frame);
}
function setSolo(value) {
  solo = value;
  $('hud').hidden = solo;
  layout();
}
addEventListener('resize', layout);

// ---------------------------------------------------------------- Input

/** Which board is the pointer over, and where? */
function locate(e) {
  if (solo) return null;
  const r = e.clientY < split ? { x: 0, y: 0, w: width, h: split } : ownRect();
  const ndc = new THREE.Vector2((e.clientX - r.x) / r.w * 2 - 1, 1 - (e.clientY - r.y) / r.h * 2);
  return { board: e.clientY < split ? shared : own, ndc };
}
$('canvas').addEventListener('pointermove', e => {
  const at = mode && locate(e);
  $('canvas').style.cursor = at && mode.move?.(at) ? 'pointer' : 'default';
});
$('canvas').addEventListener('pointerdown', e => {
  if (e.button !== 0 || !mode) return;
  const at = locate(e);
  mode.move?.(at);
  mode?.click?.(at);
});
addEventListener('contextmenu', e => {
  if (!mode) return;
  e.preventDefault();
  (mode.rotate ?? mode.cancel)?.();
});
addEventListener('keydown', e => {
  if (e.key === 'Escape') mode?.cancel?.();
  if (e.key === 'r' || e.key === 'R') mode?.rotate?.();
});

function setMode(m) {
  mode = m;
  shared.highlight([]);
  own.highlight([]);
  own.setGhost(null);
  $('palette').replaceChildren();
  $('canvas').style.cursor = 'default';
}

function button(text, onClick, { cls = '', disabled = false } = {}) {
  const b = document.createElement('button');
  b.textContent = text;
  b.className = cls;
  b.disabled = disabled;
  b.onclick = () => { b.blur(); onClick(); };
  return b;
}
function panel(hint, ...buttons) {
  $('hint').textContent = hint;
  $('buttons').replaceChildren(...buttons);
}
const PHASES = { build: 'Building', explore: 'Exploration', battle: 'Battle', over: 'The end' };
function showPlayer(p, phase = game.phase) {
  let text = PHASES[phase];
  if (phase === 'battle' && E.QUIET_LIMIT - game.quiet <= 10) text += ` · truce in ${E.QUIET_LIMIT - game.quiet} turns`;
  $('phase').textContent = text;
  document.querySelectorAll('.side').forEach((s, i) => {
    s.textContent = team(i);
    s.classList.toggle('active', i === p);
  });
  $('who').textContent = `${iconOf(p)} ${team(p)}`;
  $('who').className = `p${p}`;
}

/** Shows a dialog and waits for one of its buttons. */
function dialog(cls, player, html, label) {
  const o = $('overlay');
  o.className = cls;
  o.dataset.player = player ?? '';
  $('dialog').innerHTML = html;
  return new Promise(resolve => {
    const b = button(label, () => resolve());
    $('dialog').append(b);
    b.focus();
  });
}
const closeDialog = () => $('overlay').classList.add('gone');

/** Hides everything until the right player sits in front of the screen. */
async function handOver(p, message) {
  setMode(null);
  panel('');
  const ready = dialog('solid', p, `<div class="big">${iconOf(p)}</div>
    <h1>${team(p)}</h1><p>${message}</p><p>No peeking, ${COLORS[1 - p]}!</p>`, `I'm ready`);
  await new Promise(r => setTimeout(r, 380)); // Swap boards only behind the closed curtain.
  own.clear();
  own.setColumns(p * E.HALF, E.HALF);
  own.setAspect(ownRect().w / ownRect().h);
  await ready;
}

// ---------------------------------------------------------------- Events

/** What everybody is allowed to know about an event. */
function describe(ev) {
  const lines = [];
  const hurt = b => lines.push(b.alive
    ? `The ${nameOf(b)} of the ${team(b.owner)} is hit! (${b.hp}/${b.maxHp})`
    : `The ${nameOf(b)} of the ${team(b.owner)} is destroyed!`);
  if (ev.type === 'drone') {
    lines.push(`Drone to ${cellName(ev.x, ev.y)}: ${ev.building ? `found the ${nameOf(ev.building)}!` : 'nothing there.'}`);
  } else if (ev.type === 'shot') {
    const what = ev.empire === 'drakon' ? 'Fireball' : 'Spores';
    if (ev.kills.length) lines.push(`${what} on ${cellName(ev.x, ev.y)}: soldiers scattered!`);
    if (ev.buildings.length) lines.push(`${what} on ${cellName(ev.x, ev.y)}!`);
    ev.buildings.forEach(hurt);
    if (!lines.length) lines.push(`${what} on ${cellName(ev.x, ev.y)}: missed.`);
  } else if (ev.type === 'deploy') {
    lines.push(empires[ev.owner] === 'patient' ? 'Something slithers in the undergrowth…' : 'Tiny boots are heard in the undergrowth…');
  } else if (ev.type === 'move') {
    const pet = petOf(ev.owner), thing = nameOf(ev.building);
    if (!pet) lines.push(ev.public ? `The snail ${thing} crept to a new place.` : 'A snail crept to a new place…');
    else if (!ev.public) lines.push(`The ${pet} moved something…`);
    else lines.push(ev.mover === ev.building.id ? `The ${pet} moved.` : `The ${pet} moved the ${thing}.`);
  } else if (ev.type === 'mole') {
    for (const b of ev.buildings) lines.push(`The mole sniffed out the ${nameOf(b)}!`);
    if (!lines.length) lines.push('The mole is listening underground…');
  } else if (ev.type === 'pass') {
    lines.push('Nothing to do: turn skipped.');
  } else if (ev.type === 'march') {
    for (const s of ev.steps) {
      if (s.kind === 'attack') { lines.push(`Soldiers attack ${cellName(s.to.x, s.to.y)}!`); hurt(s.building); }
      if (s.kind === 'prick') lines.push(`Soldiers attacked the hedgehog at ${cellName(s.to.x, s.to.y)}. Ouch! None are left.`);
      if (s.kind === 'stuck') lines.push(`Soldiers are stuck at the slime on ${cellName(s.to.x, s.to.y)}!`);
      if (s.kind === 'clash') lines.push(`Soldiers clash at ${cellName(s.to.x, s.to.y)}! Nobody is left.`);
      if (s.kind === 'leave') lines.push('Soldiers wandered off into the forest.');
      if (s.kind === 'move' && s.public && E.homeOf(s.from.x) !== E.homeOf(s.to.x)) lines.push(`Soldiers cross the border at ${cellName(s.to.x, s.to.y)}!`);
    }
  }
  return lines;
}

function log(owner, lines) {
  for (const text of lines) {
    const li = document.createElement('li'), span = document.createElement('span');
    li.style.borderColor = SIDES[owner].css;
    span.textContent = text;
    li.append(span);
    $('log').prepend(li);
  }
}

const showHp = () => ({ hp: game.phase !== 'build' });
function syncAll(state, viewer, instant = true) {
  shared.sync(E.sharedView(state), { instant, ...showHp() });
  own.sync(E.privateView(state, viewer), { instant, ...showHp() });
}

/** Plays events on both boards, as seen by `viewer`. The outcome is only told after the animation. */
async function playEvents(events, viewer, isNew = false) {
  for (const ev of events) {
    const lines = describe(ev);
    $('caption').textContent = '';
    await Promise.all([
      shared.play(ev, E.sharedView(ev.state), isPublic => isPublic),
      own.play(ev, E.privateView(ev.state, viewer), (isPublic, owner) => isPublic || owner === viewer),
    ]);
    if (isNew) log(ev.owner, lines);
    if (lines.length) {
      $('caption').textContent = lines.at(-1);
      await wait(ev.type === 'march' ? 0.9 : 1.1);
    }
  }
  $('caption').textContent = '';
}

// ---------------------------------------------------------------- Stage one: building

async function buildPhase(p) {
  await handOver(p, 'Time to build your village. Hide it well!');
  showPlayer(p);
  syncAll(game, p);
  closeDialog();
  await new Promise(done => buildMode(p, done));
}

function buildMode(p, done) {
  const buildings = game.players[p].buildings;
  let selected = buildings[0], rot = 0, hover = null;
  const refresh = () => {
    own.sync(E.privateView(game, p), showHp());
    const complete = buildings.every(E.placed);
    if (!selected) selected = buildings.find(b => !E.placed(b)) ?? null;
    $('palette').replaceChildren(...buildings.map(b => button(nameOf(b), () => {
      if (E.placed(b)) E.pickUpBuilding(game, b.id);
      selected = b;
      refresh();
    }, { cls: b === selected ? 'selected' : E.placed(b) ? 'done' : '' })));
    panel(complete ? 'Your village is complete! You can still click a building to move it.'
      : `Click your board to place the ${nameOf(selected)}. Buildings cannot touch, not even at the corners.${selected.type === 'catapult' ? ' Turn it with R or right-click.' : ''}`,
    ...(selected?.type === 'catapult' ? [button('Rotate ↻', rotate, { cls: 'quiet' })] : []),
    button('Surprise me', () => { E.placeRandomly(game, p); selected = null; refresh(); }, { cls: 'quiet' }),
    button('Done', () => { E.finishBuilding(game); setMode(null); done(); }, { disabled: !complete }));
    ghost();
  };
  const spot = () => clampSpot(p, { ...selected, rot }, hover);
  const ghost = () => {
    if (!selected || !hover) return showGhost(null);
    const at = spot();
    showGhost({ ...selected, ...at, rot }, E.canPlace(game, selected, at.x, at.y, rot));
  };
  const rotate = () => { rot = (rot + 1) % 4; ghost(); };
  setMode({
    move({ board, ndc }) {
      hover = board === own ? own.pickCell(ndc) : null;
      ghost();
      return !!hover;
    },
    click({ board, ndc }) {
      if (board !== own) return;
      if (selected && hover) {
        const at = spot(), r = selected.type === 'catapult' ? rot : 0;
        if (E.canPlace(game, selected, at.x, at.y, r)) {
          E.placeBuilding(game, selected.id, at.x, at.y, r);
          selected = null;
          return refresh();
        }
      }
      const id = own.pickBuilding(ndc);
      if (id !== null) {
        selected = E.findBuilding(game, id);
        rot = selected.rot;
        E.pickUpBuilding(game, id);
        refresh();
      }
    },
    rotate() { if (selected?.type === 'catapult') rotate(); },
  });
  refresh();
}

/** Keeps the whole building on the board when pointing near the edges. */
function clampSpot(p, b, { x, y }) {
  const cells = E.shape(b.type, b.rot);
  const w = Math.max(...cells.map(c => c[0])), h = Math.max(...cells.map(c => c[1]));
  return { x: Math.min(x, (p + 1) * E.HALF - 1 - w), y: Math.min(y, E.ROWS - 1 - h) };
}
function showGhost(b, ok) {
  own.setGhost(b, ok);
  own.highlight(b ? E.cellsOf(b).map(([x, y]) => ({ x, y, color: ok ? GOOD : BAD })) : []);
}

// ---------------------------------------------------------------- Stage two and three: turns

async function turn() {
  const p = game.current;
  const news = missed[p];
  missed[p] = null;
  await handOver(p, game.phase === 'explore' ? 'Send a drone to look for the enemy village.' : 'It is your turn in the battle.');
  showPlayer(p);
  syncAll(news?.before ?? game, p);
  panel('Watch what the enemy has done…');
  closeDialog();
  if (news) {
    await wait(0.6);
    await playEvents(news.events, p);
    syncAll(game, p);
  }
  // If the opponent has to pass, the same player continues.
  for (;;) {
    showPlayer(p);
    const phase = game.phase;
    const { before, events } = await (phase === 'explore' ? droneTurn(p) : battleTurn(p));
    setMode(null);
    panel('');
    const m = (missed[1 - p] ??= { before, events: [] });
    m.events.push(...events);
    showPlayer(p, phase);
    await playEvents(events, p, true);
    if (game.phase === 'over') return;
    if (game.current !== p) break;
  }
  await new Promise(resolve => panel('All done! Take a last look, then pass the screen to your opponent.', button('End turn', resolve)));
}

function perform(resolve, action) {
  const before = structuredClone(game);
  resolve({ before, events: action() });
}

function droneTurn(p) {
  return new Promise(resolve => {
    setMode({
      move({ board, ndc }) {
        const c = board === shared && shared.pickCell(ndc);
        const ok = c && E.canDrone(game, c.x, c.y);
        shared.highlight(c ? [{ ...c, color: ok ? AIM : BAD }] : []);
        return ok;
      },
      click({ board, ndc }) {
        const c = board === shared && shared.pickCell(ndc);
        if (c && E.canDrone(game, c.x, c.y)) perform(resolve, () => E.sendDrone(game, c.x, c.y));
      },
    });
    const n = game.players[p].drones;
    panel(`Click a cell on the enemy half of the shared board to send a drone there. You have ${n} drone${n > 1 ? 's' : ''} left.`);
  });
}

function battleTurn(p) {
  return new Promise(resolve => {
    const act = action => perform(resolve, action);
    const usable = game.players[p].buildings.filter(b => E.canUse(game, b));
    const glow = (list, color, pulse = true) =>
      list.flatMap(b => E.cellsOf(b).map(([x, y]) => ({ x, y, color, pulse })));
    const pickOwn = ({ board, ndc }, list) => board === own && list.find(b => b.id === own.pickBuilding(ndc));
    const back = () => button('Back', choose, { cls: 'quiet' });

    function choose() {
      setMode({
        move: at => {
          const b = pickOwn(at, usable);
          own.highlight([...glow(usable.filter(q => q !== b), GOLD), ...(b ? glow([b], 0xffffff, false) : [])]);
          return !!b;
        },
        click: at => {
          const b = pickOwn(at, usable);
          if (b) use(b);
        },
      });
      own.highlight(glow(usable, GOLD));
      panel('Choose one of the glowing buildings on your own board.');
    }

    function use(b) {
      if (b.type === 'catapult') aim(b);
      else if (b.type === 'pet') petPick(b);
      else if (b.empire === 'patient') snail(b);
      else send(b);
    }

    function aim(b) {
      const target = ({ board, ndc }) => {
        const c = board === shared && shared.pickCell(ndc);
        return c || null;
      };
      setMode({
        move: at => {
          const c = target(at), ok = c && E.canShoot(game, c.x, c.y);
          shared.highlight(c ? E.blast(game, p, c.x, c.y).map(([x, y]) => ({ x, y, color: ok ? AIM : BAD })) : []);
          return ok;
        },
        click: at => {
          const c = target(at);
          if (c && E.canShoot(game, c.x, c.y)) act(() => E.shoot(game, b.id, c.x, c.y));
          else if (pickOwn(at, usable) && pickOwn(at, usable) !== b) reselect(at);
        },
        cancel: choose,
      });
      own.highlight(glow([b], 0xffffff, false));
      panel(`Click a target on the enemy half of the shared board. You can also shoot at invading soldiers.${b.empire === 'drakon' ? ' The fireball hits everything in a 3x3 square.' : ''}`, back());
    }

    function showRow(b) {
      const path = [], row = [];
      for (let x = b.x + E.marchDir(p); x >= 0 && x < E.COLS && E.homeOf(x) === p; x += E.marchDir(p)) path.push({ x, y: b.y, color: AIM, pulse: true, opacity: 0.45 });
      own.highlight([...glow([b], 0xffffff, false), ...path]);
      for (let i = 0; i < E.HALF; i++) row.push({ x: (1 - p) * E.HALF + i, y: b.y, color: AIM, pulse: true, opacity: 0.35 });
      shared.highlight(row);
    }

    function send(b) {
      const go = () => act(() => E.deploy(game, b.id));
      setMode({
        move: at => !!pickOwn(at, usable),
        click: at => (pickOwn(at, usable) === b ? go() : reselect(at)),
        cancel: choose,
      });
      showRow(b);
      panel(`Send soldiers along row ${b.y + 1}? They keep marching at the end of each of your turns.`, button('March!', go), back());
    }

    function petPick(pet) {
      const targets = E.moveTargets(game, pet);
      const column = [];
      const everywhere = empires[p] === 'shadow';
      for (let y = 0; y < E.ROWS && !everywhere; y++) column.push({ x: pet.x, y, color: 0xffffff, opacity: 0.25 });
      const paint = b => own.highlight([...column, ...glow(targets.filter(q => q !== b), GOLD), ...(b ? glow([b], 0xffffff, false) : [])]);
      setMode({
        move: at => { const b = pickOwn(at, targets); paint(b); return !!b; },
        click: at => { const b = pickOwn(at, targets); if (b) carry(pet, b); else reselect(at); },
        cancel: choose,
      });
      paint(null);
      panel(`What should the ${petOf(p)} move? It can reach ${everywhere ? 'all your buildings' : 'anything in its column'}, and it can move itself.`, back());
    }

    /** Lets the player point at a new place for `b`. Clicks elsewhere go to `otherwise`. */
    function placeMode(mover, b, cancel, idle, otherwise) {
      const spot = at => {
        const c = at.board === own && own.pickCell(at.ndc);
        return c ? clampSpot(p, b, c) : null;
      };
      const fits = c => (c.x !== b.x || c.y !== b.y) && E.canPlace(game, b, c.x, c.y);
      setMode({
        move: at => {
          const c = spot(at);
          showGhost(c && { ...b, ...c }, c && fits(c));
          if (!c) idle?.();
          return !!c && fits(c);
        },
        click: at => {
          const c = spot(at);
          if (c && fits(c)) act(() => E.move(game, mover.id, b.id, c.x, c.y));
          else otherwise?.(at);
        },
        cancel,
      });
    }

    function carry(pet, b) {
      placeMode(pet, b, () => petPick(pet));
      panel(`Click the new place of the ${nameOf(b)}. Buildings cannot touch.`, button('Back', () => petPick(pet), { cls: 'quiet' }));
    }

    function snail(b) {
      const deploy = E.canDeploy(game, b);
      const idle = () => (deploy ? showRow(b) : own.highlight(glow([b], 0xffffff, false)));
      placeMode(b, b, choose, idle, at => { const q = pickOwn(at, usable); if (q && q !== b) reselect(at); });
      idle();
      panel(deploy ? `Click a new place for this snail, or send its soldiers along row ${b.y + 1}.` : `Click a new place for the ${nameOf(b)}. Buildings cannot touch.`,
        ...(deploy ? [button('March!', () => act(() => E.deploy(game, b.id)))] : []), back());
    }

    function reselect(at) {
      if (at.board !== own) return;
      choose();
      mode.click(at);
    }
    choose();
  });
}

// ---------------------------------------------------------------- The whole game

async function gameOver() {
  setMode(null);
  await wait(1);
  setSolo(true);
  shared.sync(E.sharedView(game));
  const w = game.winner, draw = w === 'draw';
  const why = game.reason === 'castle' ? `The Castle of the ${team(1 - w)} has fallen.`
    : draw ? 'Neither side can win, and both Castles are equally strong.' : 'The fighting has died down, and their Castle is in better shape.';
  await dialog('title end', null, `<h1>${draw ? 'A mushroom truce!' : `${team(w)} wins!`}</h1><p>${why}</p>`, 'Play again');
}

function showcase() {
  const demo = E.newGame(empires);
  for (const p of [0, 1]) { E.placeRandomly(demo, p); E.finishBuilding(demo); }
  demo.phase = 'over'; // Reveals everything.
  shared.clear();
  shared.sync(E.sharedView(demo), { hp: false });
}

/** Both players choose an empire, openly. The board in the background shows what they look like. */
async function chooseEmpires() {
  showcase();
  const done = dialog('title end', null, '<h2>Choose your empires</h2><div id="empires"></div>', 'Start');
  for (const p of [0, 1]) {
    const column = document.createElement('div'), row = document.createElement('div'), about = document.createElement('p');
    const title = document.createElement('h3');
    title.className = `p${p}`;
    row.className = 'row';
    const refresh = () => {
      title.textContent = team(p);
      about.textContent = EMPIRES[empires[p]].about;
      row.replaceChildren(...Object.entries(EMPIRES).map(([id, e]) => {
        const b = button(e.icon, () => { empires[p] = id; showcase(); refresh(); row.querySelector('.selected').focus(); },
          { cls: id === empires[p] ? 'selected' : '' });
        b.title = b.ariaLabel = `${COLORS[p]}: ${e.name}`;
        b.ariaPressed = id === empires[p];
        return b;
      }));
    };
    refresh();
    column.append(title, row, about);
    $('empires').append(column);
  }
  await done;
}

async function main() {
  layout();
  requestAnimationFrame(frame);
  showcase();
  await dialog('title', null, `<h1>Clash of Mushrooms</h1><p>A game of hiding, seeking and spores for two players on one screen.</p>
    <ul><li><b>Build</b> your village in secret.</li><li><b>Explore</b> the enemy half with three drones each.</li>
    <li><b>Battle!</b> Use one building per turn. The Catapult 💥 shoots anywhere, the Barracks 🍄 send out soldiers,
    and your Pet moves whatever is in its column.</li><li>Each <b>empire</b> 🦔🐦‍⬛⛏️🐉🐌 bends the rules in its own way.</li><li>Destroy the enemy <b>Castle</b> to win.</li></ul>`, 'Play');
  for (;;) {
    await chooseEmpires();
    game = E.newGame(empires);
    missed = [null, null];
    $('log').replaceChildren();
    // Raise the curtain only after the boards of the previous game are gone.
    const first = buildPhase(0);
    await new Promise(r => setTimeout(r, 360));
    shared.clear();
    setSolo(false);
    await first;
    await buildPhase(1);
    while (game.phase !== 'over') await turn();
    await gameOver();
  }
}

if (import.meta.env.DEV) {
  window.debug = { renderer, shared, own, clock, E, get game() { return game; }, get busy() { return !mode; }, ownRect, get split() { return split; } };
}
main();
