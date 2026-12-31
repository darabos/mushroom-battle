// A 3D view of a range of columns of the game board. The shared board shows all 16 columns,
// the private board shows the 8 columns of one player.
import * as THREE from 'three';
import { ROWS, HALF, cellsOf, marchDir } from './engine.js';
import {
  HEIGHT, SIDES, anchor, bake, makeBuilding, makeDrone, makeMark, makeScenery, makeSlime, makeSoldiers, makeSpore, mat, mesh,
} from './models.js';
import { clock, ease, tween, wait } from './tween.js';

const TILES = [[0x79b356, 0x6ca64d], [0x5a9f95, 0x4f9189]];
const LETTERS = 'ABCDEFGHIJKLMNOP';
export const cellName = (x, y) => `${LETTERS[x]}${y + 1}`;

// Canvases kept in main memory survive when the browser loses the GPU.
const CPU = { willReadFrequently: true };
const BACKDROP = 0x1d3b33;
const tileGeo = new THREE.BoxGeometry(0.96, 0.2, 0.96);
const ringGeo = new THREE.PlaneGeometry(0.94, 0.94);
const puffGeo = new THREE.SphereGeometry(1, 10, 8);

function label(text) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d', CPU);
  g.font = 'bold 44px "Trebuchet MS", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff6da';
  g.fillText(text, 32, 34);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.8, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  return m;
}

const hpTextures = new Map();
function hpTexture(hp, max) {
  const k = `${hp}/${max}`;
  if (!hpTextures.has(k)) {
    const c = document.createElement('canvas');
    c.width = 300;
    c.height = 44;
    const g = c.getContext('2d', CPU);
    const w = max * 34 + 12, left = 150 - w / 2;
    g.fillStyle = 'rgba(20,24,30,0.75)';
    g.beginPath();
    g.roundRect(left, 2, w, 40, 20);
    g.fill();
    for (let i = 0; i < max; i++) {
      g.fillStyle = i < hp ? '#ff5d5d' : '#565d66';
      const x = left + 23 + i * 34;
      g.beginPath(); // A heart.
      g.moveTo(x, 35);
      g.bezierCurveTo(x - 22, 20, x - 12, 4, x, 15);
      g.bezierCurveTo(x + 12, 4, x + 22, 20, x, 35);
      g.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    hpTextures.set(k, t);
  }
  return hpTextures.get(k);
}

export class Board {
  constructor(seed) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(BACKDROP);
    this.camera = new THREE.PerspectiveCamera(28, 1, 1, 100);
    this.scene.add(new THREE.HemisphereLight(0xdff5ff, 0x4a5a35, 1.7));
    this.sun = new THREE.DirectionalLight(0xffe7bd, 2.9);
    this.sun.position.set(-6, 13, 7);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.03;
    const cam = this.sun.shadow.camera;
    cam.left = -12; cam.right = 12; cam.top = 8; cam.bottom = -8; cam.far = 40;
    this.scene.add(this.sun);
    this.seed = seed;
    this.raycaster = new THREE.Raycaster();
    this.statics = new Map(); // The ground and scenery for each column range, built only once.
    this.dynamic = new THREE.Group();
    this.overlay = new THREE.Group();
    this.scene.add(this.dynamic, this.overlay);
    this.buildings = new Map();
    this.soldiers = new Map();
    this.marks = new Map();
    this.slime = new Map();
    this.actors = new Set(); // Short-lived animated things.
    this.puffs = [];
    this.spots = [];
    this.aspect = 1;
    this.margins = { bottom: -0.97, top: 0.97 };
    this.spores = this.#makeAirSpores();
  }

  /** Sets which columns are shown. */
  setColumns(x0, count) {
    if (this.x0 === x0 && this.count === count) return;
    this.clear();
    this.x0 = x0;
    this.count = count;
    if (this.static) this.scene.remove(this.static);
    if (!this.statics.has(x0)) this.statics.set(x0, this.#makeStatic(x0, count));
    this.static = this.statics.get(x0);
    this.scene.add(this.static);
    this.fit();
  }

  #makeStatic(x0, count) {
    const out = new THREE.Group();
    const slab = mesh(new THREE.BoxGeometry(count + 0.35, 0.3, ROWS + 0.35), 0x5b3f2b, 0, -0.2, 0);
    const ground = mesh(new THREE.PlaneGeometry(90, 60), 0x2c5a40, 0, -0.3, 0);
    ground.rotation.x = -Math.PI / 2;
    out.add(slab, ground);
    for (let x = x0; x < x0 + count; x++) {
      for (let y = 0; y < ROWS; y++) {
        const p = this.world(x, y);
        const t = mesh(tileGeo, TILES[x < HALF ? 0 : 1][(x + y) % 2], p.x, -0.1, p.z);
        t.castShadow = false;
        out.add(t);
      }
      const l = label(LETTERS[x]);
      l.position.copy(this.world(x, ROWS - 1)).add(new THREE.Vector3(0, -0.02, 0.85));
      out.add(l);
    }
    for (let y = 0; y < ROWS; y++) {
      const l = label(String(y + 1));
      l.position.copy(this.world(x0, y)).add(new THREE.Vector3(-0.85, -0.02, 0));
      out.add(l);
    }
    if (count > HALF) { // The frontier.
      for (let i = 0; i < 26; i++) {
        const stone = mesh(new THREE.DodecahedronGeometry(0.07 + (i % 3) * 0.015), i % 2 ? 0xd9d4c4 : 0xb5b0a2,
          Math.sin(i * 5) * 0.03, 0.02, (i / 25 - 0.5) * (ROWS + 0.1));
        out.add(stone);
      }
    }
    const scenery = bake(makeScenery(count, ROWS, this.seed));
    scenery.position.y = -0.3;
    out.add(scenery);
    return out;
  }

  world(x, y, h = 0) {
    return new THREE.Vector3(x - (this.x0 + (this.count - 1) / 2), h, y - (ROWS - 1) / 2);
  }
  #place(b) {
    const [ax, ay] = anchor(b.type, b.rot);
    return this.world(b.x + ax, b.y + ay);
  }
  #center(b) {
    const c = cellsOf(b), n = c.length;
    return this.world(c.reduce((a, q) => a + q[0], 0) / n, c.reduce((a, q) => a + q[1], 0) / n);
  }
  has(x) { return x >= this.x0 && x < this.x0 + this.count; }

  // ------------------------------------------------------------ Camera and picking

  /** The board is fitted between `bottom` and `top`, which are in normalized device coordinates. */
  setAspect(aspect, margins = { bottom: -0.97, top: 0.97 }) {
    this.aspect = aspect;
    this.margins = margins;
    this.fit();
  }

  /** Finds the closest camera position from which everything is visible. */
  fit() {
    if (!this.count) return;
    const cam = this.camera, up = 58 * Math.PI / 180;
    cam.aspect = this.aspect;
    cam.updateProjectionMatrix();
    const w = this.count / 2 + 0.75, corners = [];
    for (const x of [-w, w]) corners.push([x, 0, ROWS / 2 + 0.7], [x, 0, -ROWS / 2 - 0.2], [x * 0.9, 2.3, -ROWS / 2 + 1]);
    const { bottom, top } = this.margins;
    let near = 4, far = 90;
    const place = (dist, z) => {
      cam.position.set(0, Math.sin(up) * dist, z + Math.cos(up) * dist);
      cam.lookAt(0, 0, z);
      cam.updateMatrixWorld();
      const p = corners.map(c => new THREE.Vector3(...c).project(cam));
      return { x: Math.max(...p.map(q => Math.abs(q.x))), lo: Math.min(...p.map(q => q.y)), hi: Math.max(...p.map(q => q.y)) };
    };
    for (let i = 0; i < 30; i++) {
      const dist = (near + far) / 2;
      let z0 = -6, z1 = 6, r;
      for (let j = 0; j < 20; j++) { // Center vertically.
        const z = (z0 + z1) / 2;
        r = place(dist, z);
        if (r.lo + r.hi > top + bottom) z1 = z; else z0 = z;
      }
      if (r.x < 0.98 && r.hi - r.lo < top - bottom) far = dist; else near = dist;
    }
  }

  /** The cell under a point given in normalized device coordinates. */
  pickCell(ndc) {
    this.raycaster.setFromCamera(ndc, this.camera);
    const p = this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    if (!p) return null;
    const x = Math.round(p.x + this.x0 + (this.count - 1) / 2), y = Math.round(p.z + (ROWS - 1) / 2);
    return this.has(x) && y >= 0 && y < ROWS ? { x, y } : null;
  }

  /** The id of the building under a point: either its model or one of its cells. */
  pickBuilding(ndc) {
    this.raycaster.setFromCamera(ndc, this.camera);
    let best = null, distance = Infinity;
    for (const [id, e] of this.buildings) {
      const hit = this.raycaster.intersectObject(e.model, true)[0];
      if (hit && hit.distance < distance) { best = id; distance = hit.distance; }
    }
    if (best !== null) return best;
    const c = this.pickCell(ndc);
    if (!c) return null;
    for (const [id, e] of this.buildings)
      if (cellsOf(e.data).some(([x, y]) => x === c.x && y === c.y)) return id;
    return null;
  }

  // ------------------------------------------------------------ Showing a state

  clear() {
    for (const [id, e] of this.buildings) this.#dropBuilding(id, e);
    this.dynamic.clear();
    this.soldiers.clear();
    this.marks.clear();
    this.slime.clear();
    this.highlight([]);
    this.setGhost(null);
  }

  /** Makes the board match a view of the game state (see engine.js). */
  sync(view, { instant = false, hp = true } = {}) {
    const wantB = new Map(view.buildings.filter(b => this.has(b.x)).map(b => [b.id, b]));
    for (const [id, e] of this.buildings) if (!wantB.has(id)) this.#dropBuilding(id, e);
    for (const b of wantB.values()) {
      const e = this.buildings.get(b.id);
      if (e && e.data.rot !== b.rot) this.#dropBuilding(b.id, e);
      this.#ensureBuilding(b, instant);
      this.#setHp(b.id, b, hp);
    }
    const wantS = new Map(view.soldiers.filter(u => this.has(u.x)).map(u => [u.id, u]));
    for (const [id, m] of this.soldiers) if (!wantS.has(id)) { this.dynamic.remove(m); this.soldiers.delete(id); }
    for (const u of wantS.values()) this.#ensureSoldier(u.id, u.owner, u.empire).position.copy(this.world(u.x, u.y));
    const slime = Object.entries(view.slime).filter(([k]) => this.has(parseInt(k)));
    for (const [k, m] of this.slime) if (!view.slime[k]) { this.dynamic.remove(m); this.slime.delete(k); }
    for (const [k, { owner }] of slime) {
      if (this.slime.has(k)) continue;
      const [x, y] = k.split(',').map(Number), m = makeSlime(owner, x, y);
      m.position.copy(this.world(x, y));
      this.dynamic.add(m);
      this.slime.set(k, m);
      if (!instant) tween(0.5, q => m.scale.set(Math.max(0.01, q), 1, Math.max(0.01, q)), ease.out);
    }
    const wantM = new Map(Object.entries(view.marks).filter(([k]) => this.has(parseInt(k))));
    for (const [k, m] of this.marks) if (wantM.get(k) !== m.userData.kind) { this.dynamic.remove(m); this.marks.delete(k); }
    for (const [k, kind] of wantM) {
      if (this.marks.has(k)) continue;
      const [x, y] = k.split(',').map(Number);
      const m = makeMark(kind, x, y);
      m.userData.kind = kind;
      m.position.copy(this.world(x, y));
      this.dynamic.add(m);
      this.marks.set(k, m);
      if (!instant) tween(0.4, q => m.scale.setScalar(Math.max(0.01, q)), ease.back);
    }
  }

  #dropBuilding(id, e) {
    this.dynamic.remove(e.root);
    e.sprite.material.dispose();
    this.buildings.delete(id);
  }

  #ensureBuilding(b, instant = false) {
    let e = this.buildings.get(b.id);
    if (!e) {
      const root = new THREE.Group(), model = makeBuilding(b);
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true }));
      sprite.scale.set(2.025, 0.3, 1);
      sprite.renderOrder = 10;
      sprite.visible = false;
      root.add(model, sprite);
      this.dynamic.add(root);
      e = { root, model, sprite, data: b };
      this.buildings.set(b.id, e);
      if (!instant) tween(0.5, k => root.scale.setScalar(Math.max(0.01, k)), ease.back);
    }
    e.data = { ...b };
    e.root.position.copy(this.#place(b));
    e.sprite.position.copy(this.#center(b).sub(e.root.position)).setY(HEIGHT[b.type] * (b.type === 'castle' ? 0.95 : 1));
    return e;
  }

  #setHp(id, b, visible = true) {
    const { sprite } = this.buildings.get(id);
    sprite.visible = visible;
    sprite.material.map = hpTexture(b.hp, b.maxHp);
    sprite.material.needsUpdate = true;
  }

  #ensureSoldier(id, owner, empire) {
    let m = this.soldiers.get(id);
    if (!m) {
      m = makeSoldiers(owner, empire);
      m.userData.owner = owner;
      this.dynamic.add(m);
      this.soldiers.set(id, m);
    }
    return m;
  }

  // ------------------------------------------------------------ Highlights and placement ghost

  /** @param cells list of {x, y, color, pulse} */
  highlight(cells) {
    while (this.spots.length < cells.length) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      this.overlay.add(m);
      this.spots.push(m);
    }
    this.spots.forEach((m, i) => {
      const c = cells[i];
      m.visible = !!c;
      if (!c) return;
      m.position.copy(this.world(c.x, c.y, 0.015));
      m.material.color.set(c.color);
      m.userData.pulse = c.pulse;
      m.userData.opacity = c.opacity ?? 0.6;
    });
  }

  setGhost(b, ok = true) {
    const k = b && `${b.type}${b.owner}${b.rot}${b.empire}`;
    if (this.ghostKey !== k) {
      if (this.ghost) this.overlay.remove(this.ghost);
      this.ghost = null;
      this.ghostKey = k;
      if (b) {
        this.ghost = new THREE.Group();
        this.ghost.add(makeBuilding(b));
        this.ghostMaterials = new Map();
        this.ghost.traverse(o => {
          if (!o.isMesh) return;
          o.castShadow = false;
          if (!this.ghostMaterials.has(o.material)) {
            const m = o.material.clone();
            m.transparent = true;
            m.opacity = 0.6;
            this.ghostMaterials.set(o.material, m);
          }
          o.material = this.ghostMaterials.get(o.material);
        });
        this.overlay.add(this.ghost);
      }
    }
    if (!b) return;
    this.ghost.position.copy(this.#place(b)).setY(0.12);
    for (const m of this.ghostMaterials.values()) m.emissive?.set(ok ? 0x000000 : 0xaa1111);
  }

  dim(id, on) {
    const e = this.buildings.get(id);
    if (e) e.root.visible = !on;
  }

  // ------------------------------------------------------------ Playing events

  /**
   * Animates an event. `view` is what this board should show afterwards.
   * `sees(isPublic, owner)` tells whether a thing is visible on this board.
   */
  async play(ev, view, sees) {
    if (ev.type === 'drone') await this.#playDrone(ev);
    else if (ev.type === 'shot') await this.#playShot(ev, sees);
    else if (ev.type === 'deploy' && sees(ev.public, ev.owner)) await this.#playDeploy(ev);
    else if (ev.type === 'move') await this.#playMove(ev, sees);
    else if (ev.type === 'mole') await this.#playMole(ev, sees);
    else if (ev.type === 'march') await Promise.all(ev.steps.map(s => this.#playStep(s, sees)));
    this.sync(view);
  }

  #actor(m, position) {
    m.position.copy(position);
    this.scene.add(m);
    this.actors.add(m);
    return m;
  }
  #dismiss(m) {
    this.scene.remove(m);
    this.actors.delete(m);
  }

  puff(p, colors, n = 14, spread = 1) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(puffGeo, mat(colors[i % colors.length]));
      m.position.copy(p);
      const a = Math.random() * 6.28, v = (0.6 + Math.random()) * spread;
      this.scene.add(m);
      this.puffs.push({
        m, v: new THREE.Vector3(Math.cos(a) * v, 1 + Math.random() * 2 * spread, Math.sin(a) * v),
        life: 0, max: 0.6 + Math.random() * 0.6, size: (0.07 + Math.random() * 0.12) * Math.sqrt(spread),
      });
    }
  }

  /** Where things come from when the source must stay a secret (or is not on this board). */
  #sideline(owner) {
    return this.world(owner === 0 ? this.x0 - 2.5 : this.x0 + this.count + 1.5, 1, 2.5);
  }

  async #playDrone(ev) {
    if (!this.has(ev.x)) return;
    const target = this.world(ev.x, ev.y, 1.9), start = this.#sideline(ev.owner);
    const drone = this.#actor(makeDrone(ev.owner), start);
    await tween(1.1, k => {
      drone.position.lerpVectors(start, target, k);
      drone.position.y += Math.sin(k * Math.PI) * 0.6;
      drone.rotation.z = -marchDir(ev.owner) * Math.sin(k * Math.PI) * 0.35;
    });
    const { beam } = drone.userData;
    beam.visible = true;
    await tween(0.7, k => beam.scale.set(1, Math.max(0.01, Math.min(1, k * 2)) * 1.7, 1));
    if (ev.building) {
      this.#ensureBuilding(ev.building);
      this.puff(this.#center(ev.building).setY(0.3), [0xffffff, SIDES[ev.owner].trim], 18, 1.2);
      await tween(0.6, k => { drone.position.y = 1.9 + Math.abs(Math.sin(k * 9)) * 0.35; }); // Excited hops.
    } else {
      await tween(0.6, k => { drone.rotation.y = Math.sin(k * 12) * 0.5; }); // Shakes its head.
    }
    beam.visible = false;
    await tween(0.7, k => drone.position.lerpVectors(target, start, k), ease.in);
    this.#dismiss(drone);
  }

  async #playShot(ev, sees) {
    const shooter = sees(ev.catapultRevealed, ev.owner) && this.buildings.get(ev.catapult);
    const start = shooter ? shooter.root.position.clone().setY(1.4) : this.#sideline(ev.owner);
    const target = this.world(ev.x, ev.y, 0.1);
    if (shooter) {
      tween(1.3, k => shooter.model.userData.fire(k), ease.linear);
      await wait(0.6);
      this.puff(start, [SIDES[ev.owner].trim], 8, 0.6);
    }
    const fire = ev.empire === 'drakon', dust = fire ? [0xff6a1a, 0xffc23d] : [SIDES[ev.owner].trim];
    const spore = this.#actor(makeSpore(ev.owner, ev.empire), start), d = start.distanceTo(target);
    let trail = 0;
    await tween(0.7 + d * 0.05, k => {
      spore.position.lerpVectors(start, target, k);
      spore.position.y += Math.sin(k * Math.PI) * (1.2 + d * 0.16);
      if (k > trail) {
        trail += 0.07;
        this.puff(spore.position, dust, 1, 0.15);
      }
    }, ease.linear);
    this.#dismiss(spore);
    const cells = ev.cells.filter(([x]) => this.has(x));
    if (!cells.length) return;
    this.puff(target, [...dust, 0xfff2c4, SIDES[ev.owner].cap2], 24, fire ? 2 : 1.3);
    if (fire) for (const [x, y] of cells) this.puff(this.world(x, y, 0.1), [...dust, 0x5a4a48], 7, 1.2);
    for (const id of ev.kills) {
      const m = this.soldiers.get(id);
      if (m) this.#fling(m);
    }
    const hit = ev.buildings.filter(b => this.has(b.x));
    if (hit.length) await Promise.all(hit.map(b => this.#hurt(b)));
    else await wait(0.7);
  }

  #fling(m) {
    const from = m.position.clone(), away = -marchDir(m.userData.owner);
    return tween(0.7, k => {
      m.position.set(from.x + away * k * 0.8, Math.sin(k * Math.PI) * 1.1, from.z);
      m.rotation.z = k * 7;
      m.scale.setScalar(Math.max(0.01, 1 - k * k));
    }, ease.linear);
  }

  /** `b` describes the building after the damage. */
  async #hurt(b) {
    const e = this.#ensureBuilding(b), home = e.root.position.clone();
    this.#setHp(b.id, b);
    await tween(0.55, k => {
      e.root.position.x = home.x + Math.sin(k * 40) * 0.09 * (1 - k);
      e.model.scale.y = 1 - Math.sin(k * Math.PI) * 0.25;
    }, ease.linear);
    if (b.alive) return;
    e.sprite.visible = false;
    const c = this.#center(b).setY(0.4), size = b.type === 'castle' ? 2.2 : 1.3;
    this.puff(c, [SIDES[b.owner].cap, SIDES[b.owner].stem, SIDES[b.owner].cap2, 0x7b6a58], b.type === 'castle' ? 70 : 30, size);
    await tween(b.type === 'castle' ? 1.4 : 0.8, k => {
      e.model.scale.set(1 + k * 0.4, Math.max(0.01, 1 - k), 1 + k * 0.4);
      e.model.rotation.z = Math.sin(k * 25) * 0.06;
      if (b.type === 'castle' && Math.random() < 0.3) this.puff(c, [SIDES[b.owner].cap, 0xffd98a], 4, 1.6);
    }, ease.in);
    e.root.visible = false;
  }

  async #playDeploy(ev) {
    const e = this.buildings.get(ev.barracks);
    if (!e) return;
    await tween(0.6, k => { // The house hops with excitement.
      e.model.position.y = Math.abs(Math.sin(k * Math.PI * 2)) * 0.22;
      e.model.scale.y = 1 + Math.sin(k * Math.PI * 4) * 0.12;
    }, ease.linear);
    e.model.position.y = 0;
    e.model.scale.y = 1;
    this.puff(e.root.position.clone().setY(0.2), [0xe8dcc0], 10, 0.7);
  }

  /** The mole listens, and dirt bursts up along its rows. */
  async #playMole(ev, sees) {
    const mole = sees(ev.moleRevealed, ev.owner) && this.buildings.get(ev.mole);
    if (mole) mole.model.userData.busy = true;
    const from = ev.owner === 0 ? 0 : 15;
    await Promise.all(ev.cells.filter(([x]) => this.has(x)).map(async ([x, y]) => {
      await wait(0.1 + Math.abs(x - from) * 0.05);
      this.puff(this.world(x, y, 0.05), [0x6b4a30, 0x8d6844], 6, 0.7);
      await wait(0.15);
    }));
    for (const b of ev.buildings) if (this.has(b.x)) this.#ensureBuilding(b);
    await wait(0.4);
    if (mole) mole.model.userData.busy = false;
  }

  async #playMove(ev, sees) {
    const self = ev.mover === ev.building.id;
    const pet = sees(ev.moverRevealed, ev.owner) && this.buildings.get(ev.mover);
    const cargo = sees(ev.public, ev.owner) && this.buildings.get(ev.building.id);
    if (!pet && !cargo) return;
    if (ev.building.empire === 'patient') { // Snails do not hop.
      const from = cargo.root.position.clone(), to = this.#place(ev.building);
      cargo.model.userData.busy = true;
      await tween(1.1 + from.distanceTo(to) * 0.3, k => cargo.root.position.lerpVectors(from, to, k));
      cargo.model.userData.busy = false;
      return;
    }
    const hop = (e, n) => tween(0.3 * n, k => { e.model.position.y = Math.abs(Math.sin(k * Math.PI * n)) * 0.3; }, ease.linear);
    const travel = async (e, from, to, height) => {
      const d = from.distanceTo(to);
      await tween(0.7 + d * 0.13, k => {
        e.root.position.lerpVectors(from, to, k);
        e.root.position.y = Math.sin(k * Math.PI) * height;
      });
      this.puff(to.clone().setY(0.1), [0xe8dcc0, 0xcdbb95], 12, 0.8);
    };
    if (pet) {
      pet.model.userData.busy = true;
      await hop(pet, 2);
    }
    if (self) {
      const e = pet || cargo, from = e.root.position.clone(), to = this.#place(ev.building);
      await travel(e, from, to, 1);
    } else {
      const to = cargo ? this.#place(ev.building) : null;
      const petHome = pet && pet.root.position.clone();
      if (pet && cargo) { // Go under it, carry it on the back, and return.
        const from = cargo.root.position.clone(), offset = this.#center(cargo.data).sub(from);
        await travel(pet, petHome, from.clone().add(offset), 0.5);
        await Promise.all([travel(cargo, from, to, 1.5), travel(pet, from.clone().add(offset), to.clone().add(offset), 0.7)]);
        await travel(pet, to.clone().add(offset), petHome, 0.5);
      } else if (cargo) {
        await travel(cargo, cargo.root.position.clone(), to, 1.5);
      } else {
        await hop(pet, 2);
      }
    }
    if (pet) pet.model.userData.busy = false;
  }

  async #playStep(step, sees) {
    if (!sees(step.public, step.owner)) return;
    const { from, to, owner } = step;
    if (!this.has(from.x) && !this.has(to.x)) return;
    const a = this.world(from.x, from.y), b = this.world(to.x, to.y), dir = marchDir(owner);
    const m = this.#ensureSoldier(step.id, owner, step.empire);
    m.position.copy(a);
    m.userData.marching = true;
    const walk = (k1, duration) => tween(duration, k => m.position.lerpVectors(a, b, k * k1), ease.linear);
    if (step.kind === 'move') {
      await walk(1, 0.9);
    } else if (step.kind === 'leave') {
      await tween(0.9, k => {
        m.position.lerpVectors(a, b, k);
        m.scale.setScalar(Math.max(0.01, 1 - k * k));
      }, ease.linear);
    } else if (step.kind === 'clash') {
      const foe = this.#ensureSoldier(step.foe, 1 - owner, step.foeEmpire);
      foe.position.copy(b);
      await walk(0.5, 0.5);
      this.puff(a.clone().lerp(b, 0.75).setY(0.4), [SIDES[0].cap, SIDES[1].cap, 0xffffff], 26, 1.1);
      await Promise.all([this.#fling(m), this.#fling(foe)]);
    } else if (step.kind === 'prick') {
      if (this.has(to.x)) this.#ensureBuilding(step.building);
      await walk(0.4, 0.4);
      const hedgehog = this.buildings.get(step.building.id);
      if (hedgehog) { // Curls up into a ball of needles.
        tween(0.6, k => hedgehog.model.scale.set(1 + Math.sin(k * Math.PI) * 0.3, 1 + Math.sin(k * Math.PI) * 0.15, 1 + Math.sin(k * Math.PI) * 0.1));
      }
      this.puff(a.clone().lerp(b, 0.6).setY(0.4), [0x4d3324, 0xa07b58, 0xffffff], 18, 1);
      await this.#fling(m);
    } else if (step.kind === 'stuck') {
      await walk(0.35, 0.4);
      const near = m.position.clone();
      this.puff(a.clone().lerp(b, 0.6).setY(0.1), [0xc8f0c0, 0xffffff], 8, 0.5);
      await tween(0.7, k => m.position.copy(near).add(new THREE.Vector3(Math.sin(k * 40) * 0.04, 0, 0)), ease.linear);
      await tween(0.25, k => m.position.lerpVectors(near, a, k));
    } else if (step.kind === 'attack') {
      await walk(0.3, 0.35);
      m.userData.marching = false;
      const near = m.position.clone();
      const poke = tween(0.7, k => {
        const s = Math.max(0, Math.sin(k * Math.PI * 4));
        m.userData.stab = s;
        m.position.x = near.x + dir * s * 0.18;
      }, ease.linear);
      if (this.has(to.x)) {
        await wait(0.2);
        this.puff(a.clone().lerp(b, 0.7).setY(0.4), [0xfff2c4, SIDES[owner].trim], 10, 0.7);
        await this.#hurt(step.building);
      }
      await poke;
      m.userData.stab = 0;
      await tween(0.25, k => m.position.lerpVectors(near, a, k));
    }
    m.userData.marching = false;
  }

  // ------------------------------------------------------------ Every frame

  #makeAirSpores() {
    const n = 90, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) p.set([(Math.random() - 0.5) * 24, Math.random() * 4, (Math.random() - 0.5) * 12], i * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const q = c.getContext('2d', CPU), grad = q.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,240,180,1)');
    grad.addColorStop(1, 'rgba(255,240,180,0)');
    q.fillStyle = grad;
    q.fillRect(0, 0, 32, 32);
    const points = new THREE.Points(g, new THREE.PointsMaterial({
      size: 0.13, map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0.7, blending: THREE.AdditiveBlending,
    }));
    this.scene.add(points);
    return points;
  }

  update(dt) {
    const t = clock.time;
    for (const [id, e] of this.buildings) e.model.userData.tick?.(t + id);
    for (const [id, m] of this.soldiers) m.userData.tick(t + id * 0.3);
    for (const m of this.actors) m.userData.tick?.(t);
    for (const m of this.spots) if (m.visible) m.material.opacity = m.userData.opacity * (m.userData.pulse ? 0.65 + 0.35 * Math.sin(t * 5) : 1);
    const p = this.spores.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      p.setY(i, (p.getY(i) + dt * 0.12) % 4);
      p.setX(i, p.getX(i) + Math.sin(t * 0.6 + i) * dt * 0.12);
    }
    p.needsUpdate = true;
    this.puffs = this.puffs.filter(q => {
      q.life += dt;
      if (q.life > q.max) { this.scene.remove(q.m); return false; }
      q.v.y -= dt * 4;
      q.m.position.addScaledVector(q.v, dt);
      q.m.position.y = Math.max(0.03, q.m.position.y);
      q.m.scale.setScalar(q.size * (1 - (q.life / q.max) ** 2));
      return true;
    });
  }
}
