// A tiny animation clock shared by both boards.
const running = new Set();
export const clock = { time: 0, scale: 1 };

export function tick(dt) {
  clock.time += dt;
  for (const t of [...running]) {
    t.elapsed += dt;
    const k = Math.min(1, t.elapsed / t.duration);
    t.step(t.ease(k));
    if (k === 1) {
      running.delete(t);
      t.resolve();
    }
  }
}

export const ease = {
  linear: k => k,
  inOut: k => k * k * (3 - 2 * k),
  out: k => 1 - (1 - k) ** 3,
  in: k => k * k,
  back: k => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2,
};

/** Calls step(0..1) over `duration` seconds. */
export function tween(duration, step, e = ease.inOut) {
  return new Promise(resolve => running.add({ duration, step, ease: e, resolve, elapsed: 0 }));
}
export const wait = seconds => tween(seconds, () => {});
