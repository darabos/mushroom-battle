// Procedural mushroom models. One board cell is 1x1 units, y is up, +z is towards the camera.
// Models may define userData.tick(time) for idle animation.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { catapultCorner, marchDir } from './engine.js';

const memo = new Map();
function cached(k, make) {
  if (!memo.has(k)) memo.set(k, make());
  return memo.get(k);
}
export const mat = (color, opts = {}) =>
  cached(`m${color}${JSON.stringify(opts)}`, () =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...opts }));

export function mesh(geometry, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, typeof material === 'object' ? material : mat(material));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}
const ball = r => cached(`s${r}`, () => new THREE.SphereGeometry(r, 18, 14));
const tube = (a, b, h, n = 16) => cached(`c${a},${b},${h},${n}`, () => new THREE.CylinderGeometry(a, b, h, n));
const cone = (r, h, n = 12) => cached(`k${r},${h},${n}`, () => new THREE.ConeGeometry(r, h, n));
const box = (x, y, z) => cached(`b${x},${y},${z}`, () => new THREE.BoxGeometry(x, y, z));
const group = (...children) => { const g = new THREE.Group(); g.add(...children); return g; };

/** The two sides: red on the left, blue on the right. Empires build on these colors. */
export const SIDES = [
  { cap: 0xd93a2b, cap2: 0xf0793a, dot: 0xfff4dc, stem: 0xf6e7c8, gill: 0xe9c9a0, trim: 0xffc94d, shape: 'round', deco: 'dots', lift: 1, css: '#ff7a5c' },
  { cap: 0x4a5fd0, cap2: 0x8a55cf, dot: 0x9ff3ea, stem: 0xd9def2, gill: 0x9aa3d6, trim: 0x62e6d4, shape: 'pointy', deco: 'gems', lift: 1.75, css: '#8ea2ff' },
];
// Overrides for each empire: common ones, then the ones for the red and the blue version.
const STYLES = {
  prickly: [{ shape: 'round', deco: 'spikes', lift: 1, stem: 0xf6e7c8, dot: 0xfff0cf }, {}, { cap2: 0x4a93d8 }],
  shadow: [{ shape: 'pointy', deco: 'gems', lift: 1.75, stem: 0x625a7c, gill: 0x2d2740 },
    { cap: 0xa3203a, cap2: 0x75204f, dot: 0xffa07a }, { cap: 0x3442a8, cap2: 0x593399, dot: 0x9ff3ea }],
  mole: [{ shape: 'flat', deco: 'pebbles', lift: 0.75, stem: 0xb39470, gill: 0x7a5b3e, dot: 0xd8c3a0 },
    { cap: 0xc24a35, cap2: 0xb8693a }, { cap: 0x4273b5, cap2: 0x4f95a5 }],
  drakon: [{ shape: 'bell', deco: 'horns', lift: 1.4, stem: 0x5a4e55, gill: 0xff7a1a, dot: 0xffa62b },
    { cap: 0xdc2415, cap2: 0xf0801c }, { cap: 0x2450d8, cap2: 0x1aa0c8 }],
  patient: [{ shape: 'round', deco: 'dots', lift: 1, stem: 0xe6cfa0 },
    { cap: 0xe0503f, cap2: 0xffb08a }, { cap: 0x4f6fe0, cap2: 0xa9c4ff }],
};
export const style = (owner, empire) => cached(`style${owner}${empire}`, () =>
  ({ ...SIDES[owner], ...STYLES[empire]?.[0], ...STYLES[empire]?.[1 + owner] }));
const WOOD = 0x8a5a35, DARK = 0x33231c, DIRT = 0x6b4a30;
const shiny = color => mat(color, { emissive: color, emissiveIntensity: 0.55 });

// Cap outlines as fractions of [radius, height].
const OUTLINES = {
  round: [[0.9, 0], [1, 0.12], [0.96, 0.36], [0.8, 0.66], [0.52, 0.9], [0.25, 0.98], [0, 1]],
  pointy: [[0.92, 0], [1, 0.05], [0.8, 0.2], [0.52, 0.42], [0.28, 0.7], [0.1, 0.94], [0, 1]],
  flat: [[1, 0], [1.12, 0.2], [1.1, 0.5], [0.9, 0.78], [0.55, 0.88], [0.25, 0.95], [0, 1]],
  bell: [[0.95, 0], [1.05, 0.04], [0.82, 0.22], [0.76, 0.5], [0.6, 0.78], [0.3, 0.96], [0, 1]],
};
const UP = new THREE.Vector3(0, 1, 0);

function cap(r, h, side, color = side.cap, decorations = 7) {
  const outline = OUTLINES[side.shape];
  const g = new THREE.Group();
  const geo = cached(`cap${r},${h},${side.shape}`, () =>
    new THREE.LatheGeometry(outline.map(([a, b]) => new THREE.Vector2(a * r, b * h)), 28));
  g.add(mesh(geo, color));
  const gills = mesh(cached(`gill${r}`, () => new THREE.CircleGeometry(r * 0.93, 24)), side.gill, 0, 0.01, 0);
  gills.rotation.x = Math.PI / 2;
  g.add(gills);
  for (let i = 0; i < decorations * (side.deco === 'spikes' ? 2 : 1); i++) {
    const [a, b] = outline[2 + (i % 3)];
    const angle = i * 2.4 + 0.6, size = r * (0.1 + 0.035 * ((i * 7) % 3));
    const out = new THREE.Vector3(Math.cos(angle) * a * r, b * h, Math.sin(angle) * a * r);
    let d;
    if (side.deco === 'spikes') {
      d = mesh(cone(1, 4, 6), side.dot, 0, 0, 0);
      d.scale.setScalar(r * 0.065);
      d.quaternion.setFromUnitVectors(UP, out.clone().setY(b * r * 0.9).normalize());
    } else if (side.deco === 'gems') {
      d = mesh(ball(1), shiny(side.dot));
      d.scale.setScalar(size);
    } else if (side.deco === 'pebbles') {
      d = mesh(cached('pebble', () => new THREE.DodecahedronGeometry(1)), i % 2 ? side.dot : side.stem);
      d.scale.set(size * 1.2, size * 0.7, size);
      d.rotation.y = i;
    } else if (side.deco === 'horns') { // Glowing embers.
      d = mesh(ball(1), shiny(side.dot));
      d.scale.setScalar(size * 0.6);
    } else {
      d = mesh(ball(1), side.dot);
      d.scale.setScalar(size);
    }
    d.position.copy(out);
    d.castShadow = false;
    g.add(d);
  }
  if (side.deco === 'horns' && decorations) {
    for (const x of [-1, 1]) {
      const base = mesh(cone(0.17, 0.55, 8), 0xf3e3bd, x * r * 0.72, h * 0.72, 0);
      base.scale.setScalar(r * 1.5);
      base.rotation.z = -x * 0.75;
      g.add(base);
    }
  }
  return g;
}

function mushroom(side, r, stemH, capH, color, dots) {
  const c = cap(r, capH, side, color, dots);
  c.position.y = stemH;
  const g = group(mesh(tube(r * 0.42, r * 0.56, stemH + 0.04), side.stem, 0, stemH / 2, 0), c);
  g.userData.cap = c;
  return g;
}

function eye(r, x, y, z) {
  const g = group(mesh(ball(r), 0xffffff), mesh(ball(r * 0.6), 0x1a1420, 0, 0, r * 0.55),
    mesh(ball(r * 0.2), mat(0xffffff, { emissive: 0xffffff }), r * 0.2, r * 0.25, r * 1.05));
  g.position.set(x, y, z);
  return g;
}

function door(w, h, z) {
  const g = group(mesh(box(w, h, 0.05), WOOD, 0, h / 2, 0),
    mesh(tube(w / 2, w / 2, 0.05), WOOD, 0, h, 0), mesh(ball(0.022), 0xffd76a, w * 0.28, h * 0.55, 0.04));
  g.children[1].rotation.x = Math.PI / 2;
  g.position.z = z;
  return g;
}
const glow = () => mat(0xffd98a, { emissive: 0xffb545, emissiveIntensity: 0.9 });

function flag(side, h) {
  const cloth = mesh(cached('flag', () => {
    const s = new THREE.Shape([[0, 0], [0.3, 0.09], [0, 0.18]].map(p => new THREE.Vector2(...p)));
    return new THREE.ShapeGeometry(s);
  }), mat(side.trim, { side: THREE.DoubleSide }), 0, h - 0.18, 0);
  const g = group(mesh(tube(0.014, 0.014, h, 6), WOOD, 0, h / 2, 0), cloth);
  g.userData.cloth = cloth;
  return g;
}

/** What the empires put around their houses. */
function surroundings(empire, side, r) {
  const g = new THREE.Group(), n = Math.round(r * 16);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.2, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (z > r * 0.75) continue; // Do not block the door.
    if (empire === 'prickly') { // Bramble.
      const s = mesh(cone(0.035, 0.22, 5), i % 2 ? 0x5d7a3a : 0x7a5a38, x, 0.08, z);
      s.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7);
      g.add(s);
    } else if (empire === 'mole') { // Molehills.
      const s = mesh(ball(1), i % 2 ? DIRT : 0x7d583a, x, 0, z);
      s.scale.set(0.15 + (i % 3) * 0.03, 0.1 + (i % 2) * 0.05, 0.15);
      g.add(s);
    } else if (empire === 'shadow' && i % 3 === 0) { // Ghost lights.
      g.add(mesh(ball(0.045), shiny(side.dot), x * 1.05, 0.3, z * 1.05), mesh(tube(0.012, 0.012, 0.3, 5), 0x2b2538, x * 1.05, 0.15, z * 1.05));
    } else if (empire === 'drakon') { // Lava and black rock.
      const s = mesh(cached('pebble', () => new THREE.DodecahedronGeometry(1)), i % 2 ? 0x2e2629 : mat(0xff6a1a, { emissive: 0xff4a00, emissiveIntensity: 0.8 }), x, 0.02, z);
      s.scale.set(0.12, i % 2 ? 0.13 : 0.06, 0.12);
      g.add(s);
    }
  }
  return g;
}

function castle(owner, empire) {
  const side = style(owner, empire);
  const g = new THREE.Group();
  const wall = mesh(tube(0.72, 0.8, 0.4, 28), side.stem, 0, 0.2, 0);
  const keep = mushroom(side, 0.72, 0.95, 0.6 * side.lift, side.cap, 12);
  keep.children[0].scale.set(1.25, 1, 1.25);
  const banner = flag(side, 0.5);
  banner.position.y = 0.91 + 0.6 * side.lift;
  g.add(wall, keep, banner);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const c = mesh(box(0.13, 0.12, 0.13), side.stem, Math.cos(a) * 0.68, 0.45, Math.sin(a) * 0.68);
    c.rotation.y = -a;
    g.add(c);
  }
  const towers = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => {
    const t = mushroom(side, 0.27, 0.62 + (z < 0 ? 0.14 : 0), 0.24 * side.lift, side.cap2, 5);
    t.position.set(x * 0.67, 0, z * 0.67);
    const w = mesh(ball(0.05), glow(), 0, 0.42, 0.13);
    w.scale.set(0.8, 1.2, 0.5);
    t.add(w);
    t.userData.phase = i;
    return t;
  });
  g.add(...towers, door(0.3, 0.26, 0.78), surroundings(empire, side, 0.88));
  for (const x of [-0.15, 0.15]) {
    const w = mesh(ball(0.075), glow(), x, 0.72, 0.37);
    w.scale.z = 0.5;
    g.add(w);
  }
  g.userData.tick = t => {
    const s = 1 + Math.sin(t * 1.8) * 0.02;
    keep.userData.cap.scale.set(s, 2 - s, s);
    for (const q of towers) q.userData.cap.rotation.z = Math.sin(t * 1.5 + q.userData.phase) * 0.05;
    banner.userData.cloth.rotation.y = Math.sin(t * 3) * 0.4;
  };
  return g;
}

function barracks(owner, empire) {
  const side = style(owner, empire);
  const house = mushroom(side, 0.46, 0.4, 0.38 * side.lift, side.cap2, 7);
  house.children[0].scale.set(1.35, 1, 1.35);
  const d = door(0.19, 0.17, 0.33);
  const window_ = mesh(ball(0.05), glow(), 0.2, 0.27, 0.23);
  const spears = group(...[-0.05, 0.05].map(x => {
    const s = group(mesh(tube(0.012, 0.012, 0.5, 6), WOOD, 0, 0.25, 0), mesh(cone(0.035, 0.1, 6), side.trim, 0, 0.54, 0));
    s.rotation.z = -x * 5;
    s.position.set(x - 0.3, 0, 0.32);
    return s;
  }));
  const g = group(house, d, window_, spears, surroundings(empire, side, 0.42));
  g.userData.tick = t => {
    const s = 1 + Math.sin(t * 2.2 + 1) * 0.025;
    house.userData.cap.scale.set(s, 2 - s, s);
  };
  return g;
}

/** Modelled around its corner cell. The two other cells are at +x and +z before rotation. */
function catapult(owner, rot, empire) {
  const side = style(owner, empire);
  const g = new THREE.Group();
  g.rotation.y = -rot * Math.PI / 2;
  const deck = (x, z, w, d) => g.add(mesh(box(w, 0.1, d), WOOD, x, 0.16, z));
  deck(0.5, 0, 1.7, 0.6);
  deck(0, 0.6, 0.6, 1.5);
  for (const [x, z] of [[1.2, 0.33], [1.2, -0.33], [-0.2, -0.33], [0.33, 1.15], [-0.33, 1.15], [-0.36, 0.2]]) {
    const wheel = mesh(tube(0.15, 0.15, 0.07, 14), DARK, x, 0.15, z);
    const hub = mesh(tube(0.06, 0.06, 0.09, 10), side.trim, x, 0.15, z);
    for (const m of [wheel, hub]) {
      if (z > 1 || x === -0.36) m.rotation.z = Math.PI / 2; else m.rotation.x = Math.PI / 2;
      g.add(m);
    }
  }
  // Ammunition on one arm of the L, a mushroom crew hut on the other.
  const ammo = empire === 'drakon' ? mat(0xff6a1a, { emissive: 0xff4a00, emissiveIntensity: 0.9 })
    : mat(side.trim, { emissive: side.trim, emissiveIntensity: 0.35 });
  for (const [x, y, z] of [[0.85, 0.32, -0.13], [1.12, 0.32, -0.1], [0.98, 0.32, 0.14], [0.98, 0.5, 0]])
    g.add(mesh(ball(0.13), ammo, x, y, z));
  const hut = mushroom(side, 0.34, 0.3, 0.28 * side.lift, side.cap, 6);
  hut.position.set(0, 0.2, 1);
  g.add(hut);
  // The thrower always faces the enemy, however the base is rotated.
  const thrower = new THREE.Group();
  thrower.rotation.y = rot * Math.PI / 2 + (owner === 0 ? 0 : Math.PI);
  for (const z of [-0.2, 0.2]) {
    const post = mesh(box(0.09, 0.5, 0.07), WOOD, 0, 0.42, z);
    thrower.add(post);
  }
  const axle = mesh(tube(0.035, 0.035, 0.5, 8), DARK, 0, 0.62, 0);
  axle.rotation.x = Math.PI / 2;
  const arm = new THREE.Group();
  arm.position.y = 0.62;
  const bowl = cap(0.2, 0.16, { ...side, shape: 'round' }, side.cap2, 0);
  bowl.rotation.x = Math.PI;
  bowl.position.y = 0.78;
  const load = mesh(ball(empire === 'drakon' ? 0.17 : 0.13), ammo, 0, 0.8, 0);
  arm.add(mesh(box(0.08, 1, 0.08), side.stem, 0, 0.25, 0), mesh(box(0.2, 0.18, 0.2), DARK, 0, -0.24, 0), bowl, load);
  const REST = 1.05;
  arm.rotation.z = REST;
  thrower.add(axle, arm);
  g.add(thrower);
  g.userData.tick = t => {
    const s = 1 + Math.sin(t * 2 + 2) * 0.03;
    hut.userData.cap.scale.set(s, 2 - s, s);
  };
  /** k goes from 0 (ready) through 0.5 (released) to 1 (ready again). */
  g.userData.fire = k => {
    const swing = k < 0.3 ? -0.25 * (k / 0.3) : k < 0.5 ? -0.25 + 1.75 * ((k - 0.3) / 0.2) : 1.5 * (1 - (k - 0.5) / 0.5);
    arm.rotation.z = REST - swing;
    load.visible = k < 0.5 || k > 0.95;
  };
  return g;
}

/** Pets wear a scarf in the color of their side. */
function scarf(side, r, x, y, z, tilt = 0) {
  const s = mesh(cached(`scarf${r}`, () => new THREE.TorusGeometry(r, 0.05, 8, 20)), side.cap, x, y, z);
  s.rotation.x = tilt;
  return s;
}

function hedgehog(side) {
  const g = new THREE.Group();
  const body = new THREE.Group();
  const shell = mesh(ball(0.4), 0x6b4a34, 0, 0.36, -0.12);
  shell.scale.set(0.95, 0.88, 1.5);
  const face = mesh(ball(0.27), 0xe8c9a0, 0, 0.3, 0.48);
  face.scale.set(1, 0.9, 1.15);
  const nose = mesh(ball(0.06), 0x2a1a18, 0, 0.32, 0.81);
  body.add(shell, face, nose, eye(0.06, -0.12, 0.41, 0.68), eye(0.06, 0.12, 0.41, 0.68));
  for (const x of [-1, 1]) {
    body.add(mesh(ball(0.075), 0xc79a70, x * 0.2, 0.52, 0.42));
    const blush = mesh(ball(0.045), 0xf29a8e, x * 0.2, 0.28, 0.67);
    body.add(blush);
  }
  // Spines point away from the centre of the shell.
  for (let i = 0; i < 90; i++) {
    const y = 1 - (i / 90) * 1.05, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996;
    const d = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    if (d.z > 0.78) continue;
    const s = mesh(cone(0.045, 0.2, 5), i % 3 ? 0x4d3324 : 0xa07b58,
      d.x * 0.4, 0.36 + d.y * 0.37, -0.12 + d.z * 0.62);
    s.quaternion.setFromUnitVectors(UP, d.clone().add(new THREE.Vector3(0, 0.1, -0.5)).normalize());
    body.add(s);
  }
  // Little hedgehogs always carry a mushroom on their back.
  const snack = mushroom({ ...side, deco: 'dots' }, 0.17, 0.14, 0.13, undefined, 5);
  snack.position.set(0.04, 0.74, -0.2);
  snack.rotation.z = -0.2;
  body.add(snack);
  body.add(scarf(side, 0.27, 0, 0.3, 0.36));
  const feet = [[-0.2, 0.3], [0.2, 0.3], [-0.2, -0.45], [0.2, -0.45]].map(([x, z]) => mesh(ball(0.085), 0xc79a70, x, 0.06, z));
  g.add(body, ...feet);
  g.userData.tick = t => {
    body.scale.y = 1 + Math.sin(t * 2.4) * 0.025;
    face.rotation.y = Math.sin(t * 0.8) * 0.1;
    nose.position.y = 0.32 + (Math.sin(t * 0.9) > 0.6 ? Math.sin(t * 22) * 0.012 : 0);
    snack.rotation.z = -0.2 + Math.sin(t * 2.4) * 0.06;
  };
  return g;
}

function crow(side) {
  const g = new THREE.Group();
  const black = mat(0x2b2d42, { roughness: 0.5 }), sheen = mat(0x454a78, { roughness: 0.4 });
  const body = new THREE.Group();
  const torso = mesh(ball(0.34), black, 0, 0.5, -0.05);
  torso.scale.set(0.92, 0.92, 1.35);
  torso.rotation.x = -0.3;
  const head = new THREE.Group();
  head.position.set(0, 0.88, 0.32);
  const beak = mesh(cone(0.085, 0.3, 10), 0xf2a93b, 0, -0.03, 0.34);
  beak.rotation.x = Math.PI / 2;
  const hat = cap(0.18, 0.26, side, side.cap, 6);
  hat.position.set(0, 0.19, -0.1);
  hat.rotation.x = -0.4;
  head.add(mesh(ball(0.25), black), beak, hat, eye(0.08, -0.12, 0.1, 0.18), eye(0.08, 0.12, 0.1, 0.18));
  const tail = mesh(box(0.3, 0.05, 0.5), sheen, 0, 0.4, -0.62);
  tail.rotation.x = 0.25;
  const wings = [-1, 1].map(x => {
    const w = new THREE.Group();
    w.position.set(x * 0.28, 0.66, 0);
    const f = mesh(ball(0.3), sheen, x * 0.04, -0.17, -0.12);
    f.scale.set(0.28, 0.75, 1.3);
    f.rotation.x = -0.35;
    w.add(f);
    return w;
  });
  body.add(scarf(side, 0.2, 0, 0.72, 0.26, 1.1), torso, head, tail, ...wings);
  g.add(body);
  for (const x of [-0.12, 0.12]) {
    g.add(mesh(tube(0.025, 0.025, 0.26, 6), 0xf2a93b, x, 0.13, 0.05), mesh(box(0.12, 0.03, 0.2), 0xf2a93b, x, 0.02, 0.1));
  }
  g.userData.tick = t => {
    const look = Math.sin(t * 0.7);
    head.rotation.y = Math.sign(look) * Math.min(1, Math.abs(look) * 3) * 0.4; // Snappy, bird-like turns.
    head.rotation.x = Math.sin(t * 1.9) > 0.9 ? 0.25 : 0;
    const flap = g.userData.busy ? 0.7 + Math.sin(t * 26) * 0.6 : Math.max(0, Math.sin(t * 0.55) - 0.95) * 12 * Math.abs(Math.sin(t * 18));
    wings[0].rotation.z = -flap;
    wings[1].rotation.z = flap;
    body.position.y = Math.abs(Math.sin(t * 2)) * 0.02;
  };
  return g;
}

function mole(side) {
  const g = new THREE.Group(), body = new THREE.Group();
  const fur = mat(0x4a3d45, { roughness: 1 }), pink = 0xf2a0a0;
  const torso = mesh(ball(0.36), fur, 0, 0.32, -0.1);
  torso.scale.set(1, 0.9, 1.4);
  const head = new THREE.Group();
  head.position.set(0, 0.42, 0.36);
  const snout = mesh(ball(0.15), 0x6a5862, 0, -0.05, 0.22);
  snout.scale.z = 1.3;
  const nose = mesh(ball(0.075), pink, 0, -0.02, 0.42);
  const helmet = cap(0.27, 0.2, { ...side, shape: 'round' }, side.cap, 0);
  helmet.position.set(0, 0.1, -0.03);
  helmet.rotation.x = -0.2;
  const lamp = mesh(ball(0.075), mat(0xfff0b0, { emissive: 0xffe070, emissiveIntensity: 1.2 }), 0, 0.2, 0.22);
  head.add(mesh(ball(0.26), fur), snout, nose, helmet, lamp, eye(0.045, -0.11, 0.05, 0.215), eye(0.045, 0.11, 0.05, 0.215));
  const paws = [-1, 1].map(x => {
    const p = new THREE.Group();
    p.position.set(x * 0.34, 0.15, 0.32);
    const palm = mesh(ball(0.12), pink);
    palm.scale.set(1, 0.6, 1.1);
    p.add(palm);
    for (const c of [-1, 0, 1]) {
      const claw = mesh(cone(0.028, 0.13, 6), 0xfff2dd, c * 0.065, 0, 0.15);
      claw.rotation.x = Math.PI / 2;
      p.add(claw);
    }
    return p;
  });
  body.add(torso, head, scarf(side, 0.24, 0, 0.36, 0.24, 0.2), ...paws);
  g.add(body);
  for (let i = 0; i < 11; i++) {
    const a = i * 0.57, clod = mesh(ball(1), i % 2 ? DIRT : 0x7d583a, Math.cos(a) * 0.32, 0, -0.15 + Math.sin(a) * 0.55);
    clod.scale.set(0.15, 0.09 + (i % 3) * 0.03, 0.15);
    g.add(clod);
  }
  g.userData.tick = t => {
    const busy = g.userData.busy;
    paws.forEach((p, i) => {
      p.rotation.x = busy ? Math.sin(t * 22 + i * Math.PI) * 0.7 : Math.max(0, Math.sin(t * 1.3 + i * 0.4)) * -0.3;
    });
    head.rotation.y = Math.sin(t * 0.9) * 0.3;
    nose.scale.setScalar(1 + Math.max(0, Math.sin(t * 9)) * 0.15);
    body.scale.y = 1 + Math.sin(t * 2.1) * 0.025;
  };
  return g;
}

function dragon(side) {
  const g = new THREE.Group(), body = new THREE.Group();
  const cream = 0xffe2a8, horn = 0xf3e3bd;
  const torso = mesh(ball(0.33), side.cap, 0, 0.4, -0.08);
  torso.scale.set(0.95, 1, 1.35);
  const belly = mesh(ball(0.27), cream, 0, 0.36, 0.14);
  const head = new THREE.Group();
  head.position.set(0, 0.86, 0.3);
  const muzzle = mesh(ball(0.17), side.cap2, 0, -0.06, 0.22);
  muzzle.scale.set(1.1, 0.75, 1.1);
  head.add(mesh(ball(0.25), side.cap), muzzle, eye(0.075, -0.12, 0.1, 0.18), eye(0.075, 0.12, 0.1, 0.18));
  for (const x of [-1, 1]) {
    const h = mesh(cone(0.06, 0.28, 8), horn, x * 0.14, 0.27, -0.08);
    h.rotation.set(-0.5, 0, -x * 0.3);
    head.add(h, mesh(ball(0.025), DARK, x * 0.07, -0.02, 0.39));
  }
  const flame = mesh(cone(0.08, 0.3, 8), mat(0xffa62b, { emissive: 0xff6a00, emissiveIntensity: 1.3 }), 0, -0.09, 0.52);
  flame.rotation.x = Math.PI / 2;
  head.add(flame);
  const wingShape = cached('dragonwing', () => {
    const s = new THREE.Shape([[0, 0], [0.2, 0.42], [0.62, 0.45], [0.5, 0.2], [0.36, 0.14], [0.3, -0.04], [0.14, -0.02]].map(q => new THREE.Vector2(...q)));
    return new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false });
  });
  const wings = [-1, 1].map(x => {
    const w = new THREE.Group();
    w.position.set(x * 0.2, 0.6, -0.12);
    w.scale.x = x;
    w.add(mesh(wingShape, mat(side.cap2, { side: THREE.DoubleSide })));
    return w;
  });
  const tail = new THREE.Group();
  for (let i = 0; i < 6; i++) tail.add(mesh(ball(0.17 - i * 0.022), side.cap, Math.sin(i * 0.5) * 0.16, 0.24 - i * 0.02, -0.45 - i * 0.09));
  const tip = mesh(cone(0.1, 0.18, 4), side.trim, 0.12, 0.16, -1);
  tip.rotation.x = -Math.PI / 2;
  tail.add(tip);
  for (let i = 0; i < 5; i++) body.add(mesh(cone(0.055, 0.15, 5), side.trim, 0, 0.78 - i * 0.07 - (i > 2 ? 0.05 : 0), 0.02 - i * 0.13));
  body.add(torso, belly, head, ...wings, tail);
  g.add(body);
  for (const [x, z] of [[-0.2, 0.2], [0.2, 0.2], [-0.2, -0.3], [0.2, -0.3]]) g.add(mesh(ball(0.1), side.cap, x, 0.07, z));
  g.userData.tick = t => {
    const flap = g.userData.busy ? Math.sin(t * 20) * 0.7 : Math.sin(t * 2.2) * 0.15;
    wings[0].rotation.z = -flap;
    wings[1].rotation.z = flap;
    head.rotation.y = Math.sin(t * 0.8) * 0.25;
    const puff = Math.max(0, Math.sin(t * 0.9) - 0.8) * 5; // A little hiccup of fire now and then.
    flame.scale.setScalar(Math.max(0.001, puff * (0.8 + Math.sin(t * 30) * 0.2)));
    tail.rotation.y = Math.sin(t * 1.6) * 0.15;
    body.position.y = Math.sin(t * 2.2) * 0.015;
  };
  return g;
}

/** A snail looking towards +x, with a shell of radius `r`. */
function snail(side, r) {
  const g = new THREE.Group(), shell = new THREE.Group(), skin = side.stem;
  const foot = mesh(ball(1), skin, r * 0.15, r * 0.16, 0);
  foot.scale.set(r * 1.45, r * 0.2, r * 0.5);
  const neck = mesh(ball(1), skin, r * 1.15, r * 0.45, 0);
  neck.scale.set(r * 0.32, r * 0.5, r * 0.32);
  const stalks = [-1, 1].map(z => {
    const s = group(mesh(tube(0.035, 0.05, 0.5, 8), skin, 0, 0.25, 0));
    const e = eye(0.13, 0, 0.54, 0);
    e.rotation.y = 0.7;
    s.add(e);
    s.scale.setScalar(r);
    s.position.set(r * 1.2, r * 0.8, z * r * 0.17);
    s.rotation.x = z * 0.3;
    return s;
  });
  // The shell is a spiral of shrinking balls, facing the camera.
  for (let i = 0; i < 30; i++) {
    const a = i * 0.42, d = r * 0.62 * Math.exp(-a * 0.13), size = r * 0.5 * Math.exp(-a * 0.115);
    const b = mesh(ball(1), i % 4 < 2 ? side.cap : side.cap2, Math.cos(a + 0.4) * d, Math.sin(a + 0.4) * d, i * r * 0.012);
    b.scale.set(size, size, size * 1.05);
    shell.add(b);
  }
  shell.position.set(-r * 0.12, r * 0.95, 0);
  shell.rotation.x = -0.35; // Show the spiral to the players.
  g.add(foot, neck, ...stalks, shell);
  g.userData = { shell, foot, neck, stalks };
  g.userData.wiggle = (t, busy = 0) => {
    const s = Math.sin(t * (busy ? 7 : 1.6));
    foot.scale.x = r * (1.45 + s * (busy ? 0.16 : 0.04));
    neck.position.x = r * (1.15 + s * (busy ? 0.12 : 0.02));
    stalks.forEach((q, i) => {
      q.position.x = neck.position.x + r * 0.05;
      q.rotation.z = Math.sin(t * 1.3 + i * 1.7) * 0.25 - (busy ? 0.3 : 0);
    });
    shell.rotation.z = s * (busy ? 0.07 : 0.015);
  };
  return g;
}

function snailBuilding(type, owner) {
  const side = style(owner, 'patient'), big = type === 'castle', r = big ? 0.72 : 0.34;
  const s = snail(side, r), g = group(s), { shell } = s.userData;
  s.position.x = big ? -0.1 : -0.06;
  g.rotation.y = owner === 0 ? 0 : Math.PI;
  if (owner === 1) shell.rotation.set(0.35, Math.PI, 0); // Turn the spiral back towards the camera.
  const front = owner === 0 ? 1 : -1;
  const d = door(big ? 0.26 : 0.15, big ? 0.24 : 0.14, 0);
  d.position.set(-r * 0.35, r * 0.1, front * r * 0.55);
  if (owner === 1) d.rotation.y = Math.PI;
  g.add(d);
  let banner;
  if (big) { // A little keep on the top of the shell.
    const keep = new THREE.Group();
    keep.position.set(-0.18, 1.5, 0);
    keep.add(mesh(tube(0.3, 0.34, 0.3, 20), side.stem, 0, 0, 0));
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, c = mesh(box(0.11, 0.1, 0.11), side.stem, Math.cos(a) * 0.26, 0.19, Math.sin(a) * 0.26);
      c.rotation.y = -a;
      keep.add(c);
    }
    for (const x of [-0.12, 0.12]) keep.add(mesh(ball(0.05), glow(), x, 0.02, front * 0.3));
    banner = flag(side, 0.5);
    keep.add(banner);
    g.add(keep);
  } else {
    const helmet = cap(0.12, 0.1, side, side.cap, 0);
    helmet.position.set(-0.07, 0.62, 0);
    g.add(helmet);
    for (const x of [-0.05, 0.05]) {
      const spear = group(mesh(tube(0.012, 0.012, 0.5, 6), WOOD, 0, 0.25, 0), mesh(cone(0.035, 0.1, 6), side.trim, 0, 0.54, 0));
      spear.position.set(-0.36 + x, 0, front * 0.2);
      spear.rotation.z = -x * 5;
      g.add(spear);
    }
  }
  g.userData.tick = t => {
    s.userData.wiggle(t, g.userData.busy);
    if (banner) banner.userData.cloth.rotation.y = Math.sin(t * 3) * 0.4;
  };
  return g;
}

export function makeBuilding({ type, owner, rot = 0, empire }) {
  if (empire === 'patient') return snailBuilding(type, owner);
  if (type === 'castle') return castle(owner, empire);
  if (type === 'catapult') return catapult(owner, rot, empire);
  if (type === 'barracks') return barracks(owner, empire);
  return { prickly: hedgehog, shadow: crow, mole, drakon: dragon }[empire](style(owner, empire));
}

/** Where the origin of the model is, relative to the top-left cell of the building. */
export function anchor(type, rot = 0) {
  if (type === 'castle') return [0.5, 0.5];
  if (type === 'pet') return [0, 0.5];
  if (type === 'catapult') return catapultCorner(rot);
  return [0, 0];
}

export const HEIGHT = { castle: 2.3, catapult: 1.5, barracks: 1.05, pet: 1.3 };

function snailSoldiers(owner) {
  const side = style(owner, 'patient'), dir = marchDir(owner), g = new THREE.Group();
  const troop = [[0.2, -0.24], [-0.12, 0], [0.16, 0.25]].map(([x, z]) => {
    const s = snail(side, 0.16), m = group(s);
    s.rotation.y = dir === 1 ? 0 : Math.PI;
    if (dir === -1) s.userData.shell.rotation.set(0.35, Math.PI, 0);
    const spear = group(mesh(tube(0.012, 0.012, 0.45, 6), WOOD, 0, 0.22, 0), mesh(cone(0.035, 0.1, 6), side.trim, 0, 0.48, 0));
    spear.position.set(dir * 0.12, 0.05, 0.08);
    m.add(spear);
    m.position.set(x * dir, 0, z);
    g.add(m);
    return { s, spear };
  });
  g.userData.tick = t => troop.forEach(({ s, spear }, i) => {
    s.userData.wiggle(t + i, g.userData.marching);
    spear.rotation.z = -dir * (g.userData.stab ?? 0) * 1.3;
  });
  return g;
}

export function makeSoldiers(owner, empire) {
  if (empire === 'patient') return snailSoldiers(owner);
  const side = style(owner, empire);
  const g = new THREE.Group();
  const troop = [[0.2, -0.2], [0.02, 0.24], [-0.24, -0.02]].map(([x, z], i) => {
    const m = new THREE.Group();
    const c = cap(0.17, 0.15 * side.lift, side, i ? side.cap2 : side.cap, 5);
    c.position.y = 0.32;
    const feet = [-0.05, 0.05].map(fx => mesh(ball(0.045), DARK, fx, 0.04, 0));
    const spear = group(mesh(tube(0.012, 0.012, 0.55, 6), WOOD, 0, 0.27, 0), mesh(cone(0.035, 0.1, 6), side.trim, 0, 0.58, 0));
    spear.position.set(-0.13, 0.03, 0.05);
    m.add(mesh(tube(0.075, 0.095, 0.28, 12), side.stem, 0, 0.2, 0), c, ...feet, spear,
      eye(0.03, -0.035, 0.25, 0.075), eye(0.03, 0.035, 0.25, 0.075));
    m.position.set(x * marchDir(owner), 0, z);
    m.rotation.y = marchDir(owner) * 0.9; // Three-quarter view, so that the faces are visible.
    g.add(m);
    return { m, feet, spear };
  });
  g.userData.tick = t => {
    const speed = g.userData.marching ? 16 : 4, amp = g.userData.marching ? 0.1 : 0.015;
    troop.forEach(({ m, feet, spear }, i) => {
      const p = t * speed + i * 2;
      m.position.y = Math.abs(Math.sin(p)) * amp;
      m.rotation.z = Math.sin(p) * amp * 1.2;
      feet[0].position.z = Math.sin(p) * amp;
      feet[1].position.z = -Math.sin(p) * amp;
      spear.rotation.x = g.userData.stab ? g.userData.stab * 1.3 : 0;
    });
  };
  return g;
}

export function makeDrone(owner) {
  const side = SIDES[owner];
  const rotor = cap(0.34, 0.2, side, side.cap, 7);
  rotor.position.y = 0.16;
  const e = eye(0.12, 0, 0.02, 0.15);
  const g = group(mesh(ball(0.2), side.stem), rotor, e);
  for (const x of [-1, 1]) {
    const antenna = mesh(ball(0.05), mat(side.trim, { emissive: side.trim, emissiveIntensity: 0.8 }), x * 0.24, -0.08, 0);
    g.add(antenna);
  }
  const beam = new THREE.Mesh(cached('beam', () => new THREE.CylinderGeometry(0.08, 0.5, 1, 24, 1, true).translate(0, -0.5, 0)),
    new THREE.MeshBasicMaterial({ color: side.trim, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
  beam.position.y = -0.15;
  beam.visible = false;
  g.add(beam);
  g.userData.beam = beam;
  g.userData.tick = t => { rotor.rotation.y = t * 14; e.rotation.y = Math.sin(t * 5) * 0.4; };
  return g;
}

export function makeSpore(owner, empire) {
  const side = style(owner, empire);
  if (empire === 'drakon') {
    const g = group(mesh(ball(0.24), mat(0xffb52b, { emissive: 0xff6a00, emissiveIntensity: 1.2 })));
    for (let i = 0; i < 12; i++) {
      const y = 1 - (i + 0.5) / 6, q = Math.sqrt(1 - y * y), d = new THREE.Vector3(Math.cos(i * 2.4) * q, y, Math.sin(i * 2.4) * q);
      const f = mesh(cone(0.08, 0.24, 6), mat(0xff5a1a, { emissive: 0xff2a00, emissiveIntensity: 1 }));
      f.position.copy(d).multiplyScalar(0.27);
      f.quaternion.setFromUnitVectors(UP, d);
      g.add(f);
    }
    g.userData.tick = t => g.rotation.set(t * 9, t * 6, 0);
    return g;
  }
  const m = mat(side.trim, { emissive: side.trim, emissiveIntensity: 0.5 });
  const g = group(mesh(ball(0.17), m));
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4, y = 1 - (i + 0.5) / 4, r = Math.sqrt(1 - y * y);
    g.add(mesh(ball(0.05), side.cap2, Math.cos(a) * r * 0.16, y * 0.16, Math.sin(a) * r * 0.16));
  }
  g.userData.tick = t => g.rotation.set(t * 7, t * 5, 0);
  return g;
}

/** The slime trail of the snails. */
export function makeSlime(owner, x, y) {
  const m = mat(owner === 0 ? 0xff9fb0 : 0xa8c8ff, { transparent: true, opacity: 0.72, roughness: 0.08, metalness: 0.1 });
  const g = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const n = Math.abs(Math.sin(x * 3.1 + y * 7.7 + i * 2.3));
    const b = mesh(ball(1), m, (i / 5 - 0.5) * 0.8, 0.012, (n - 0.5) * 0.28);
    b.scale.set(0.17 + n * 0.06, 0.025, 0.2 + n * 0.12);
    b.castShadow = false;
    g.add(b);
  }
  return g;
}

/** Marker for what is known about a cell. */
export function makeMark(kind, x, y) {
  const g = new THREE.Group();
  const rnd = n => Math.abs(Math.sin(x * 12.9 + y * 78.2 + n * 37.7) * 43758.5) % 1;
  if (kind === 'empty') { // Daisies: somebody had a look, there is nothing here.
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + rnd(i) * 1.5, f = new THREE.Group();
      f.position.set(Math.cos(a) * 0.24, 0.05, Math.sin(a) * 0.24);
      for (let j = 0; j < 6; j++) {
        const p = mesh(ball(0.05), 0xffffff, Math.cos(j * 1.05) * 0.075, 0, Math.sin(j * 1.05) * 0.075);
        p.scale.y = 0.4;
        f.add(p);
      }
      f.add(mesh(ball(0.045), 0xffd23f, 0, 0.02, 0));
      g.add(f);
    }
  } else if (kind === 'miss') { // A crater with spore dust.
    const disc = mesh(tube(0.36, 0.38, 0.03, 20), 0x3a2b2a, 0, 0.015, 0);
    const rim = mesh(cached('rim', () => new THREE.TorusGeometry(0.36, 0.05, 8, 24)), 0x6b5140, 0, 0.03, 0);
    rim.rotation.x = Math.PI / 2;
    g.add(disc, rim);
    for (let i = 0; i < 5; i++) g.add(mesh(ball(0.045), 0xc9b458, (rnd(i) - 0.5) * 0.45, 0.05, (rnd(i + 9) - 0.5) * 0.45));
  } else { // Rubble.
    const side = SIDES[x < 8 ? 0 : 1];
    for (let i = 0; i < 6; i++) {
      const c = mesh(box(0.2, 0.1, 0.15), [side.stem, WOOD, side.cap][i % 3], (rnd(i) - 0.5) * 0.7, 0.05 + rnd(i + 5) * 0.05, (rnd(i + 9) - 0.5) * 0.7);
      c.rotation.set(rnd(i + 1) * 0.6, rnd(i + 2) * 6, rnd(i + 3) * 0.6);
      g.add(c);
    }
    const ash = mesh(tube(0.44, 0.44, 0.02, 20), 0x4b4038, 0, 0.01, 0);
    g.add(ash);
  }
  return g;
}

/** Forest decoration around the board. */
export function makeScenery(w, d, seed = 1) {
  let s = seed;
  const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  const g = new THREE.Group();
  const greens = [0x3f7a45, 0x2f6a44, 0x57914a];
  for (let i = 0; i < 150; i++) {
    const x = (rnd() - 0.5) * (w + 14), z = (rnd() - 0.5) * (d + 9);
    if (Math.abs(x) < w / 2 + 0.9 && Math.abs(z) < d / 2 + 0.95) continue;
    const kind = rnd();
    let m;
    if (kind < 0.35) {
      const side = x < 0 ? SIDES[0] : SIDES[1], r = 0.15 + rnd() * 0.32;
      m = mushroom(side, r, r * (1 + rnd()), r * 0.8 * side.lift, rnd() < 0.5 ? side.cap : side.cap2, 6);
      m.rotation.z = (rnd() - 0.5) * 0.3;
    } else if (kind < 0.8) {
      m = new THREE.Group();
      for (let j = 0; j < 5; j++) {
        const b = mesh(cone(0.05, 0.4, 4), greens[j % 3], (rnd() - 0.5) * 0.3, 0.15, (rnd() - 0.5) * 0.3);
        b.rotation.set((rnd() - 0.5) * 0.7, 0, (rnd() - 0.5) * 0.7);
        m.add(b);
      }
    } else {
      m = mesh(cached('rock', () => new THREE.DodecahedronGeometry(0.25)), 0x77808a, 0, 0.05, 0);
      m.scale.set(0.6 + rnd(), 0.5 + rnd() * 0.5, 0.6 + rnd());
      m.rotation.y = rnd() * 6;
    }
    m.position.x = x;
    m.position.z = z;
    g.add(m);
  }
  return g;
}

/** Merges a static group into one mesh per material. */
export function bake(g) {
  g.updateMatrixWorld(true);
  const byMaterial = new Map();
  g.traverse(o => {
    if (!o.isMesh) return;
    const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld);
    if (!byMaterial.has(o.material)) byMaterial.set(o.material, []);
    byMaterial.get(o.material).push(geo);
  });
  const out = new THREE.Group();
  for (const [material, geos] of byMaterial) out.add(mesh(mergeGeometries(geos), material));
  return out;
}
