import type { createRenderer } from './renderer';
import type { createShopBurn } from './shop-burn';

const SPREAD_MS = 1200;
const SMOKE_MS = 1650;
const EMBER_MS = 1500;
const ASH_MS = 1250;
const BURN_MS = SPREAD_MS + SMOKE_MS + 450;
const nextWaveDelay = () => 1700 + Math.random() * 300;

// A draft can push one side of the front ahead, then ease off as it
// reaches the far corner. Keep the overall crossing time close to 1.2s.
const spread = (
  ignition: Float32Array,
  grain: Float32Array,
  width: number,
  height: number,
  cx: number,
  cy: number,
  draft: number,
) => {
  const reach = Math.hypot(Math.max(cx, width - cx), Math.max(cy, height - cy));
  const surge = draft === 0 ? 0 : (Math.random() - 0.5) * 360;
  ignition.fill(0);
  // Layer coarse and fine noise so broad tongues of fire break into embers.
  for (const size of [48, 20, 8, 3]) {
    const stride = Math.ceil(width / size) + 1;
    const noise = Float32Array.from(
      { length: stride * (Math.ceil(height / size) + 1) },
      () => Math.random() - 0.5,
    );
    for (let y = 0; y < height; y++) {
      const v = (y % size) / size;
      for (let x = 0; x < width; x++) {
        const u = (x % size) / size;
        const i = Math.floor(y / size) * stride + Math.floor(x / size);
        const top = noise[i] * (1 - u) + noise[i + 1] * u;
        const bottom = noise[i + stride] * (1 - u) + noise[i + stride + 1] * u;
        ignition[y * width + x] +=
          (top * (1 - v) + bottom * v) * Math.sqrt(size) * 24;
      }
    }
  }

  for (let i = 0; i < ignition.length; i++) {
    const dx = cx - (i % width);
    const dy = cy - Math.floor(i / width);
    const distance = Math.hypot(dx, dy) / reach;
    const bias = (dx / width - dy / height) * draft;
    ignition[i] =
      80 +
      distance * SPREAD_MS +
      distance * (1 - distance) * surge +
      Math.min(1, distance * 6) * (bias + ignition[i] + 35 * grain[i]);
  }
};

// The small canvas keeps the pixel work independent of device pixel ratio.
const createWave = (
  canvas: HTMLCanvasElement,
  origin: DOMRect,
  pink: boolean,
) => {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const scale = Math.min(0.6, 440 / Math.max(innerWidth, innerHeight));
  canvas.width = Math.max(1, Math.round(innerWidth * scale));
  canvas.height = Math.max(1, Math.round(innerHeight * scale));
  const { width, height } = canvas;
  const cx = (origin.x + origin.width / 2) * scale;
  const cy = (origin.y + origin.height / 2) * scale;
  const image = ctx.createImageData(width, height);
  const pixels = image.data;
  let ignition = new Float32Array(width * height);
  let previous = new Float32Array(ignition.length);
  const grain = new Float32Array(ignition.length);
  for (let i = 0; i < grain.length; i++) grain[i] = Math.random();
  const smoke = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  smoke.addColorStop(0, 'rgb(40 32 28 / 42%)');
  smoke.addColorStop(1, 'rgb(80 68 60 / 0%)');

  let draft = 0;
  let interval = 0;
  spread(ignition, grain, width, height, cx, cy, draft);

  const advance = (elapsed: number) => {
    interval = elapsed;
    [previous, ignition] = [ignition, previous];
    // Wrap the bias within ±240ms, moving at least 150ms between waves.
    draft += 150 + Math.random() * 180;
    if (draft > 240) draft -= 480;
    spread(ignition, grain, width, height, cx, cy, draft);
  };

  const draw = (elapsed: number) => {
    // Ahead of the new front, let the last wave cool along its own contours.
    const ageAt = (i: number) => {
      const age = elapsed - ignition[i];
      return age < 0 && interval ? elapsed + interval - previous[i] : age;
    };
    for (let i = 0; i < ignition.length; i++) {
      const age = ageAt(i);
      const p = i * 4;
      if (age < 0 || age > ASH_MS) {
        pixels[p + 3] = 0;
        continue;
      }
      const heat = Math.max(0, 1 - age / (205 + grain[i] * 185));
      const ash = (1 - age / ASH_MS) * (0.3 + grain[i] * 0.7);
      pixels[p] = 22 + 500 * heat;
      pixels[p + 1] = 9 + (pink ? 220 : 270) * heat ** 3;
      pixels[p + 2] = 16 + (pink ? 170 : 40) * heat + 95 * heat ** 6;
      pixels[p + 3] = (ash * 135 + heat * 155) * Math.min(1, age / 14);
    }
    ctx.putImageData(image, 0, 0);
    // Lift soft smoke behind the front, leaving the hot edge unobscured.
    ctx.fillStyle = smoke;
    for (let i = 0; i < ignition.length; i += 1493) {
      const age = (ageAt(i) - 100) / SMOKE_MS;
      if (age <= 0 || age >= 1) continue;
      const radius = 9 + age * 30;
      ctx.globalAlpha = Math.sin(age * Math.PI);
      ctx.setTransform(
        radius,
        0,
        0,
        radius,
        (i % width) + Math.sin(i + age * 4) * 8,
        Math.floor(i / width) - age * 55,
      );
      ctx.fillRect(-1, -1, 2, 2);
    }
    ctx.resetTransform();
    // Sparks detach from the receding edge and drift up through the soot.
    for (let i = 0; i < ignition.length; i += 271) {
      const age = ageAt(i) / EMBER_MS;
      if (age <= 0 || age >= 1) continue;
      ctx.fillStyle = grain[i] > 0.5 ? '#fff5a3' : '#ff6825';
      ctx.globalAlpha = 1 - age;
      ctx.fillRect(
        (i % width) + Math.sin(i + age * 6) * 3,
        Math.floor(i / width) - age * (18 + grain[i] * 59),
        1,
        1 + grain[i],
      );
    }
    ctx.globalAlpha = 1;
  };
  return { advance, draw };
};

export const createSceneBurn = (
  root: HTMLElement,
  renderer: Awaited<ReturnType<typeof createRenderer>> | null,
  shopBurn?: ReturnType<typeof createShopBurn>,
) => {
  const canvas = root.querySelector<HTMLCanvasElement>('#sceneBurn');
  const button = root.querySelector<HTMLButtonElement>('.burn-button');
  let frame = 0;
  let heldBy: number | string | undefined;
  let hot = false;
  const setHeat = (active: boolean) => {
    if (hot === active) return;
    hot = active;
    renderer?.setSceneBurning(active);
    if (active) shopBurn?.ignite();
    else shopBurn?.clear();
    root.classList.toggle('is-burning', active);
    root
      .querySelectorAll(
        '.chapter.is-active .burn-reactive, .stage-indicator, .edge-tape, .shop-link',
      )
      .forEach((el) => el.classList.toggle('is-burn-hit', active));
  };

  const release = (input: number | string) => {
    if (heldBy === input) heldBy = undefined;
  };

  const cancel = () => {
    if (typeof heldBy === 'number' && button?.hasPointerCapture(heldBy))
      button.releasePointerCapture(heldBy);
    heldBy = undefined;
    if (!frame) return;
    cancelAnimationFrame(frame);
    frame = 0;
    setHeat(false);
    root.classList.remove('is-scene-burn');
    if (canvas) canvas.width = 1;
  };

  const ignite = (reduced: boolean, input?: number | string) => {
    if (!button || !canvas || heldBy !== undefined) return;
    heldBy = input;
    if (typeof input === 'number') button.setPointerCapture(input);
    // Re-grabbing during cooldown can sustain this burn without stacking loops.
    if (frame) return;
    root.classList.add('is-scene-burn');
    const wave = reduced
      ? undefined
      : createWave(
          canvas,
          button.getBoundingClientRect(),
          root.dataset.chapter === '2',
        );
    let start = performance.now();
    let delay = nextWaveDelay();
    let lastDraw = -Infinity;
    const tick = (now: number) => {
      let elapsed = now - start;
      if (heldBy !== undefined && wave && elapsed >= delay) {
        wave.advance(elapsed);
        delay = nextWaveDelay();
        start = now;
        elapsed = 0;
      }
      if (heldBy === undefined && elapsed >= (reduced ? 480 : BURN_MS)) {
        cancel();
        return;
      }
      if (!reduced && now - lastDraw >= 30) {
        setHeat(elapsed >= 450 && elapsed < SPREAD_MS + 230);
        if (hot) shopBurn?.render(now);
        wave?.draw(elapsed);
        lastDraw = now;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  };

  return { button, ignite, release, cancel };
};
