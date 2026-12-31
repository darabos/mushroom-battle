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

/** The two sides: red toadstools on the left, blue inkcaps on the right. */
export const SIDES = [
  { cap: 0xd93a2b, cap2: 0xf0793a, dot: 0xfff4dc, stem: 0xf6e7c8, gill: 0xe9c9a0, trim: 0xffc94d, pointy: false, css: '#ff7a5c' },
  { cap: 0x4a5fd0, cap2: 0x8a55cf, dot: 0x9ff3ea, stem: 0xd9def2, gill: 0x9aa3d6, trim: 0x62e6d4, pointy: true, css: '#8ea2ff' },
];
const WOOD = 0x8a5a35, DARK = 0x33231c;

// Cap outlines as fractions of [radius, height].
const ROUND = [[0, 0.1], [0.9, 0], [1, 0.12], [0.96, 0.36], [0.8, 0.66], [0.52, 0.9], [0.25, 0.98], [0, 1]];
const POINTY = [[0, 0.16], [0.92, 0], [1, 0.05], [0.8, 0.2], [0.52, 0.42], [0.28, 0.7], [0.1, 0.94], [0, 1]];

function cap(r, h, side, color = side.cap, dots = 7) {
  const outline = side.pointy ? POINTY : ROUND;
  const g = new THREE.Group();
  const geo = cached(`cap${r},${h},${side.pointy}`, () =>
    new THREE.LatheGeometry(outline.slice(1).map(([a, b]) => new THREE.Vector2(a * r, b * h)), 28));
  g.add(mesh(geo, color));
  const gills = mesh(cached(`gill${r}`, () => new THREE.CircleGeometry(r * 0.93, 24)), side.gill, 0, 0.01, 0);
  gills.rotation.x = Math.PI / 2;
  g.add(gills);
  const dotMat = side.pointy
    ? mat(side.dot, { emissive: side.dot, emissiveIntensity: 0.55 }) : mat(side.dot);
  for (let i = 0; i < dots; i++) {
    const [a, b] = outline[side.pointy ? 3 + (i % 3) : 3 + (i % 3)];
    const angle = i * 2.4 + 0.6, size = r * (0.1 + 0.035 * ((i * 7) % 3));
    const d = mesh(ball(1), dotMat, Math.cos(angle) * a * r * 0.98, b * h, Math.sin(angle) * a * r * 0.98);
    d.scale.setScalar(size);
    d.castShadow = false;
    g.add(d);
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

function castle(owner) {
  const side = SIDES[owner];
  const g = new THREE.Group();
  const wall = mesh(tube(0.72, 0.8, 0.4, 28), side.stem, 0, 0.2, 0);
  const keep = mushroom(side, 0.72, 0.95, side.pointy ? 1.05 : 0.6, side.cap, 12);
  keep.children[0].scale.set(1.25, 1, 1.25);
  const banner = flag(side, 0.5);
  banner.position.y = side.pointy ? 1.96 : 1.5;
  g.add(wall, keep, banner);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const c = mesh(box(0.13, 0.12, 0.13), side.stem, Math.cos(a) * 0.68, 0.45, Math.sin(a) * 0.68);
    c.rotation.y = -a;
    g.add(c);
  }
  const towers = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => {
    const t = mushroom(side, 0.27, 0.62 + (z < 0 ? 0.14 : 0), side.pointy ? 0.42 : 0.24, side.cap2, 5);
    t.position.set(x * 0.67, 0, z * 0.67);
    const w = mesh(ball(0.05), glow(), 0, 0.42, 0.13);
    w.scale.set(0.8, 1.2, 0.5);
    t.add(w);
    t.userData.phase = i;
    return t;
  });
  g.add(...towers, door(0.3, 0.26, 0.78));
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

function barracks(owner) {
  const side = SIDES[owner];
  const house = mushroom(side, 0.46, 0.4, side.pointy ? 0.75 : 0.36, side.cap2, 7);
  house.children[0].scale.set(1.35, 1, 1.35);
  const d = door(0.19, 0.17, 0.33);
  const window_ = mesh(ball(0.05), glow(), 0.2, 0.27, 0.23);
  const spears = group(...[-0.05, 0.05].map(x => {
    const s = group(mesh(tube(0.012, 0.012, 0.5, 6), WOOD, 0, 0.25, 0), mesh(cone(0.035, 0.1, 6), side.trim, 0, 0.54, 0));
    s.rotation.z = -x * 5;
    s.position.set(x - 0.3, 0, 0.32);
    return s;
  }));
  const g = group(house, d, window_, spears);
  g.userData.tick = t => {
    const s = 1 + Math.sin(t * 2.2 + 1) * 0.025;
    house.userData.cap.scale.set(s, 2 - s, s);
  };
  return g;
}

/** Modelled around its corner cell. The two other cells are at +x and +z before rotation. */
function catapult(owner, rot) {
  const side = SIDES[owner];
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
  const ammo = mat(side.trim, { emissive: side.trim, emissiveIntensity: 0.35 });
  for (const [x, y, z] of [[0.85, 0.32, -0.13], [1.12, 0.32, -0.1], [0.98, 0.32, 0.14], [0.98, 0.5, 0]])
    g.add(mesh(ball(0.13), ammo, x, y, z));
  const hut = mushroom(side, 0.34, 0.3, side.pointy ? 0.46 : 0.28, side.cap, 6);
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
  const bowl = cap(0.2, 0.16, { ...side, pointy: false }, side.cap2, 0);
  bowl.rotation.x = Math.PI;
  bowl.position.y = 0.78;
  const load = mesh(ball(0.13), ammo, 0, 0.8, 0);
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

function hedgehog() {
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
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 90; i++) {
    const y = 1 - (i / 90) * 1.05, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996;
    const d = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    if (d.z > 0.78) continue;
    const s = mesh(cone(0.045, 0.2, 5), i % 3 ? 0x4d3324 : 0xa07b58,
      d.x * 0.4, 0.36 + d.y * 0.37, -0.12 + d.z * 0.62);
    s.quaternion.setFromUnitVectors(up, d.clone().add(new THREE.Vector3(0, 0.1, -0.5)).normalize());
    body.add(s);
  }
  // Little hedgehogs always carry a mushroom on their back.
  const snack = mushroom(SIDES[0], 0.17, 0.14, 0.13, undefined, 5);
  snack.position.set(0.04, 0.74, -0.2);
  snack.rotation.z = -0.2;
  body.add(snack);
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

function crow() {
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
  const hat = cap(0.18, 0.26, SIDES[1], SIDES[1].cap2, 6);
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
  body.add(torso, head, tail, ...wings);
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

export function makeBuilding(type, owner, rot = 0) {
  if (type === 'castle') return castle(owner);
  if (type === 'catapult') return catapult(owner, rot);
  if (type === 'barracks') return barracks(owner);
  return owner === 0 ? hedgehog() : crow();
}

/** Where the origin of the model is, relative to the top-left cell of the building. */
export function anchor(type, rot = 0) {
  if (type === 'castle') return [0.5, 0.5];
  if (type === 'pet') return [0, 0.5];
  if (type === 'catapult') return catapultCorner(rot);
  return [0, 0];
}

export const HEIGHT = { castle: 2.3, catapult: 1.5, barracks: 1.05, pet: 1.3 };

export function makeSoldiers(owner) {
  const side = SIDES[owner];
  const g = new THREE.Group();
  const troop = [[0.2, -0.2], [0.02, 0.24], [-0.24, -0.02]].map(([x, z], i) => {
    const m = new THREE.Group();
    const c = cap(0.17, side.pointy ? 0.24 : 0.15, side, i ? side.cap2 : side.cap, 5);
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

export function makeSpore(owner) {
  const side = SIDES[owner];
  const m = mat(side.trim, { emissive: side.trim, emissiveIntensity: 0.5 });
  const g = group(mesh(ball(0.17), m));
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4, y = 1 - (i + 0.5) / 4, r = Math.sqrt(1 - y * y);
    g.add(mesh(ball(0.05), side.cap2, Math.cos(a) * r * 0.16, y * 0.16, Math.sin(a) * r * 0.16));
  }
  g.userData.tick = t => g.rotation.set(t * 7, t * 5, 0);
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
      m = mushroom(side, r, r * (1 + rnd()), r * (side.pointy ? 1.3 : 0.8), rnd() < 0.5 ? side.cap : side.cap2, 6);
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
