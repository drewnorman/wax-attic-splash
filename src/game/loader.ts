import type { BufferGeometry } from 'three';
import { loadMorphGeometry } from './head-geometry';
import waxTextureUrl from '../assets/media/wax-texture.webp?url';

const TASKS = ['webgl', 'morph', 'texture', 'signals'] as const;
type Task = (typeof TASKS)[number];
type TaskState = 'waiting' | 'ready' | 'fallback';
const MINIMUM_VISIBLE_MS = 900;
const LOAD_TIMEOUT_MS = 8000;
const RELEASE_MS = 360;

const delay = (milliseconds: number) =>
  new Promise<void>((resolve) => window.setTimeout(resolve, milliseconds));

export type BootAssets = {
  morph: Promise<BufferGeometry | null>;
  texture: Promise<HTMLImageElement | null>;
};

const loadWaxImage = (signal: AbortSignal) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    const cleanup = () => {
      image.onload = null;
      image.onerror = null;
      signal.removeEventListener('abort', abort);
    };
    const abort = () => {
      cleanup();
      image.removeAttribute('src');
      reject(new Error('Wax texture timed out.'));
    };
    image.onload = () => {
      cleanup();
      resolve(image);
    };
    image.onerror = () => {
      cleanup();
      reject(new Error('Unable to load wax texture.'));
    };
    signal.addEventListener('abort', abort, { once: true });
    image.src = waxTextureUrl;
  });

const createBootLoader = (critical: Promise<void>) => {
  const overlay = document.getElementById('loadingOverlay');
  const states = new Map<Task, TaskState>(
    TASKS.map((task) => [task, 'waiting']),
  );
  const startedAt = performance.now();
  let filledAt = startedAt;

  const render = () => {
    const complete = Array.from(states.values()).filter(
      (value) => value !== 'waiting',
    ).length;
    const now = performance.now();
    // Let cached assets fill in one sweep, with a shorter rise for late arrivals.
    const rise = Math.max(320, 740 - (now - startedAt));
    filledAt = now + rise;
    overlay?.style.setProperty('--progress', String(complete / TASKS.length));
    overlay?.style.setProperty('--rise', `${rise}ms`);
  };

  const settle = (task: Task, succeeded = true) => {
    if (!states.has(task) || states.get(task) !== 'waiting') return;
    states.set(task, succeeded ? 'ready' : 'fallback');
    render();
  };

  // A slow asset must not restart the clock for the next blocking request.
  const controller = new AbortController();
  const { signal } = controller;
  let timer: number;
  const deadline = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => {
      controller.abort();
      reject(new Error('Critical chapter timed out.'));
    }, LOAD_TIMEOUT_MS);
  });

  const watch = async <T>(task: Task, promise: Promise<T>) => {
    try {
      const value = await promise;
      settle(task, true);
      return value;
    } catch (error) {
      console.warn(`Boot task ${task} used its fallback.`, error);
      settle(task, false);
      return null;
    }
  };

  // Only the cube's morph target is needed before the first frame.
  const morph = watch('morph', loadMorphGeometry(signal));
  const texture = watch('texture', loadWaxImage(signal));
  const ready = Promise.all([
    texture,
    watch('signals', Promise.race([critical, deadline])),
  ]);

  const finish = async () => {
    window.clearTimeout(timer);
    // WebGL can fail to initialize before the renderer consumes the morph.
    controller.abort();
    TASKS.forEach((task) => settle(task, false));
    const reduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    const readyAt = Math.max(startedAt + MINIMUM_VISIBLE_MS, filledAt + 100);
    if (!overlay) return;
    if (!reduced) {
      await delay(Math.max(0, readyAt - performance.now()));
      overlay.style.setProperty('--release', `${RELEASE_MS}ms`);
      overlay.classList.add('is-ready');
      await delay(RELEASE_MS);
    }
    overlay.hidden = true;
  };

  return { assets: { morph, texture }, ready, settle, finish };
};

export default createBootLoader;
