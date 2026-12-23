export const SHOP_BURN_MS = 960;

// Cold char, glowing coals, and the white-hot center of the brush.
const palette = [
  [12, 7, 3],
  [38, 13, 4],
  [92, 19, 0],
  [173, 34, 0],
  [241, 56, 5],
  [255, 103, 8],
  [255, 162, 22],
  [255, 211, 71],
  [255, 247, 178],
];

export const createShopBurn = (canvas: HTMLCanvasElement | null) => {
  const context = canvas?.getContext('2d');
  if (!canvas || !context) return null;
  const { width, height } = canvas;
  const image = context.createImageData(width, height);
  const expires = new Float64Array(width * height);
  const grain = Float32Array.from(expires, () => Math.random());
  let active = false;

  const add = (x: number, y: number, pressure: number) => {
    const now = performance.now();
    const radius = height * (0.32 + pressure * 0.18);
    const cx = x * width;
    const cy = y * height;
    // Each pixel keeps its own cooling time, so overlapping strokes re-ignite.
    for (
      let col = Math.max(0, Math.floor(cx - radius));
      col < Math.min(width, cx + radius);
      col++
    ) {
      const flame = 1 + grain[col] * 0.85;
      for (let row = 0; row < height; row++) {
        const i = row * width + col;
        const dy = (row - cy) / (row < cy ? flame : 1);
        const distance = Math.hypot(col - cx, dy) / radius;
        if (distance > 0.82 + grain[i] * 0.18) continue;
        const lifetime = 1 - distance * 0.58 - grain[i] * 0.08;
        expires[i] = Math.max(expires[i], now + SHOP_BURN_MS * lifetime);
      }
    }
    active = true;
  };

  const ignite = () => {
    const now = performance.now();
    // Burn the entire tape, letting the top edge stay hot a little longer.
    for (let i = 0; i < expires.length; i++) {
      const row = Math.floor(i / width) / height;
      expires[i] = now + SHOP_BURN_MS * (1 - row * 0.2 - grain[i] * 0.24);
    }
    active = true;
  };

  const render = (now: number) => {
    if (!active) return;
    const tick = Math.floor(now / 55);
    for (let i = 0; i < expires.length; i++) {
      const heat = (expires[i] - now) / SHOP_BURN_MS;
      const offset = i * 4;
      if (heat <= 0) {
        image.data[offset + 3] = 0;
        continue;
      }
      const flicker = grain[(i + tick * width) % grain.length] - 0.5;
      const level = Math.floor((heat + flicker * 0.25 - 0.24) * 12);
      const color = palette[Math.max(0, Math.min(palette.length - 1, level))];
      image.data[offset] = color[0];
      image.data[offset + 1] = color[1];
      image.data[offset + 2] = color[2];
      image.data[offset + 3] = 255 * Math.min(1, heat * 5);
    }
    context.putImageData(image, 0, 0);
  };

  const clear = () => {
    if (!active) return;
    active = false;
    expires.fill(0);
    context.clearRect(0, 0, width, height);
  };

  return { add, ignite, render, clear };
};
