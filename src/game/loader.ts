import waxTextureUrl from '../assets/media/wax-texture.webp?url';
import pressingUrl from '../assets/media/grunge-pressing.webp?url';

const TASKS = ['webgl', 'head', 'texture', 'signals'] as const;
type Task = (typeof TASKS)[number];
type TaskState = 'waiting' | 'ready' | 'fallback';
const MINIMUM_VISIBLE_MS = 900;
const LOAD_TIMEOUT_MS = 8000;
const RELEASE_MS = 360;

const delay = (milliseconds: number) =>
  new Promise<void>((resolve) => window.setTimeout(resolve, milliseconds));

const withTimeout = <Value>(
  promise: PromiseLike<Value>,
  milliseconds = LOAD_TIMEOUT_MS,
) =>
  new Promise<Value>((resolve, reject) => {
    const timer = window.setTimeout(
      () => reject(new Error('Asset load timed out.')),
      milliseconds,
    );
    void Promise.resolve(promise).then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        window.clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });

export const loadImage = (source: string) =>
  new Promise<void>((resolve, reject) => {
    const image = new Image();
    image.addEventListener('load', () => resolve(), { once: true });
    image.addEventListener(
      'error',
      () => reject(new Error(`Unable to load ${source}`)),
      {
        once: true,
      },
    );
    image.src = source;
  });

const createBootLoader = () => {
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

  const watch = async (task: Task, promise: PromiseLike<unknown>) => {
    try {
      await withTimeout(promise);
      settle(task, true);
    } catch (error) {
      console.warn(`Boot task ${task} used its fallback.`, error);
      settle(task, false);
    }
  };

  const preload = () =>
    Promise.all([
      watch('texture', loadImage(waxTextureUrl)),
      watch('signals', loadImage(pressingUrl)),
    ]);

  const finish = async () => {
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

  return { preload, settle, finish };
};

export default createBootLoader;
