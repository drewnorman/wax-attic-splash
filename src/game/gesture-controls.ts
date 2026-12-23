import { gsap } from 'gsap';
import { Observer } from 'gsap/Observer';
import type { createBurnLayer } from './canvas-effects';
import type { createRenderer } from './renderer';
import { createSceneBurn } from './scene-burn';
import { SHOP_BURN_MS } from './shop-burn';
import type { Point, TouchOrigin } from './state';

gsap.registerPlugin(Observer);

const MOMENTUM_COOLDOWN = 180;
const TOUCH_DIRECTION_THRESHOLD = 12;
const TOUCH_HOLD_DURATION = 440;
const CONTROL_DRAG_THRESHOLD = 4;

type Gesture = TouchOrigin & {
  phase: 'hold' | 'drag' | 'burn';
  fromControl: boolean;
};

type GestureOptions = {
  renderer: Awaited<ReturnType<typeof createRenderer>> | null;
  burnController: ReturnType<typeof createBurnLayer>;
  isReducedMotion: () => boolean;
  currentIndex: () => number;
  chapterCount: number;
  goTo: (index: number) => void;
};

export const createGestureControls = (
  root: HTMLElement,
  {
    renderer,
    burnController,
    isReducedMotion,
    currentIndex,
    chapterCount,
    goTo,
  }: GestureOptions,
) => {
  const listeners = new AbortController();
  const { signal } = listeners;
  const sceneBurn = createSceneBurn(root, renderer, burnController.shopBurn);
  let gesture: Gesture | null = null;
  let touchHoldTimer: number | undefined;
  let suppressControlClick = false;
  let suspended = false;
  let lastTouchStartedAt = 0;
  let lastBurnPoint: Point | null = null;
  let cooldownTimer: number | undefined;
  let pointerFrame = 0;
  let latestPointer: PointerEvent | null = null;
  const burnReactive = Array.from(
    root.querySelectorAll<HTMLElement>('.burn-reactive'),
  );
  const burnReleaseTimers = new Map<HTMLElement, number>();
  const observerOptions = {
    target: root,
    tolerance: 24,
    dragMinimum: 16,
    lockAxis: true,
    preventDefault: true,
    allowClicks: true,
    ignore: '.observer-ignore',
  } satisfies Observer.ObserverVars;
  const observers = [
    Observer.create({
      ...observerOptions,
      type: 'wheel',
      onDown: () => goTo(currentIndex() + 1),
      onUp: () => goTo(currentIndex() - 1),
    }),
    Observer.create({
      ...observerOptions,
      type: 'touch',
      onUp: () => goTo(currentIndex() + 1),
      onDown: () => goTo(currentIndex() - 1),
    }),
  ];

  const pauseObservers = () => {
    window.clearTimeout(cooldownTimer);
    observers.forEach((observer) => observer.disable());
  };
  const resumeObservers = () => {
    window.clearTimeout(cooldownTimer);
    if (suspended || gesture?.phase === 'burn') return;
    cooldownTimer = window.setTimeout(() => {
      observers.forEach((observer) => observer.enable());
    }, MOMENTUM_COOLDOWN);
  };

  const clearBurnHits = () => {
    burnController.shopBurn?.clear();
    burnReleaseTimers.forEach((timer) => window.clearTimeout(timer));
    burnReleaseTimers.clear();
    burnReactive.forEach((element) => element.classList.remove('is-burn-hit'));
  };
  const isInteractiveTarget = (target: EventTarget | null) =>
    target instanceof Element &&
    Boolean(target.closest('a, button, input, select, textarea'));
  const isBurnableControlTarget = (target: EventTarget | null) =>
    target instanceof Element &&
    Boolean(target.closest('.stage-progress, .chapter-arrow'));
  const burnAt = (clientX: number, clientY: number, pressure = 0.7) => {
    if (
      lastBurnPoint &&
      Math.hypot(clientX - lastBurnPoint.x, clientY - lastBurnPoint.y) < 4
    )
      return;
    const reducedMotion = isReducedMotion();
    lastBurnPoint = { x: clientX, y: clientY };
    burnController.add(clientX, clientY, pressure || 0.7);
    renderer?.setBurnPoint(clientX, clientY);
    burnReactive.forEach((element) => {
      if (
        !element.closest(
          '.is-active, .foreground-motifs, .progress, .stage-progress, .shop-link',
        )
      )
        return;
      const rect = element.getBoundingClientRect();
      if (
        clientX < rect.left ||
        clientX > rect.right ||
        clientY < rect.top ||
        clientY > rect.bottom
      )
        return;
      const isShop = element.dataset.burnTarget === 'shop';
      if (isShop && !reducedMotion)
        burnController.shopBurn?.add(
          (clientX - rect.left) / rect.width,
          (clientY - rect.top) / rect.height,
          pressure,
        );
      element.classList.add('is-burn-hit');
      const existing = burnReleaseTimers.get(element);
      if (existing) window.clearTimeout(existing);
      burnReleaseTimers.set(
        element,
        window.setTimeout(
          () => {
            element.classList.remove('is-burn-hit');
            if (isShop) burnController.shopBurn?.clear();
            burnReleaseTimers.delete(element);
          },
          isShop && !reducedMotion ? SHOP_BURN_MS : 620,
        ),
      );
    });
  };

  const startBurn = (event: PointerEvent) => {
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    sceneBurn.cancel();
    gesture.phase = 'burn';
    if (event.pointerType === 'touch') pauseObservers();
    root.setPointerCapture(event.pointerId);
    renderer?.setPointer(event.clientX, event.clientY, isReducedMotion());
    renderer?.setSlowMotion(true);
    renderer?.setBurning(true, event.pressure || 0.7);
    root.classList.add('is-inspecting', 'is-burning');
    burnAt(gesture.x, gesture.y, event.pressure);
    burnAt(event.clientX, event.clientY, event.pressure);
  };

  const onPointerDown = (event: PointerEvent) => {
    if (gesture || event.button !== 0) return;
    suppressControlClick = false;
    const fromControl = isBurnableControlTarget(event.target);
    if (isInteractiveTarget(event.target) && !fromControl) return;
    const touch = event.pointerType === 'touch';
    gesture = {
      x: event.clientX,
      y: event.clientY,
      pointerId: event.pointerId,
      phase: touch ? 'hold' : 'drag',
      fromControl,
    };
    if (touch) {
      event.preventDefault();
      lastTouchStartedAt = performance.now();
      touchHoldTimer = window.setTimeout(
        () => startBurn(event),
        TOUCH_HOLD_DURATION,
      );
    } else if (!fromControl) {
      startBurn(event);
    }
  };
  const applyPointerMove = () => {
    pointerFrame = 0;
    const event = latestPointer;
    if (!event) return;
    root.style.setProperty('--cursor-x', `${event.clientX}px`);
    root.style.setProperty('--cursor-y', `${event.clientY}px`);
    root.classList.toggle(
      'is-cursor-interactive',
      isInteractiveTarget(event.target),
    );
    const burning =
      gesture?.phase === 'burn' && gesture.pointerId === event.pointerId;
    if (event.pointerType !== 'touch') root.classList.add('is-cursor-visible');
    else if (!burning) return;
    renderer?.setPointer(event.clientX, event.clientY, isReducedMotion());
    if (burning) burnAt(event.clientX, event.clientY, event.pressure);
  };
  const onPointerMove = (event: PointerEvent) => {
    if (gesture && gesture.pointerId !== event.pointerId) return;
    // Decide the gesture before the hold timer or pointerup can outrun a slow frame.
    if (gesture && gesture.phase !== 'burn') {
      const distance = Math.hypot(
        event.clientX - gesture.x,
        event.clientY - gesture.y,
      );
      if (gesture.phase === 'hold' && distance >= TOUCH_DIRECTION_THRESHOLD) {
        window.clearTimeout(touchHoldTimer);
        gesture = null;
      } else if (
        gesture.phase === 'drag' &&
        distance >= CONTROL_DRAG_THRESHOLD
      ) {
        startBurn(event);
      }
    }
    if (event.pointerType === 'touch' && gesture?.phase === 'burn')
      event.preventDefault();
    latestPointer = event;
    if (!pointerFrame)
      pointerFrame = window.requestAnimationFrame(applyPointerMove);
  };

  const releaseGesture = () => {
    window.clearTimeout(touchHoldTimer);
    const previous = gesture;
    gesture = null;
    if (previous?.phase !== 'burn') return;
    if (root.hasPointerCapture(previous.pointerId))
      root.releasePointerCapture(previous.pointerId);
    lastBurnPoint = null;
    renderer?.setSlowMotion(false);
    renderer?.setBurning(false);
    root.classList.remove('is-inspecting', 'is-burning');
    suppressControlClick = previous.fromControl;
    resumeObservers();
  };
  const onPointerEnd = (event: PointerEvent) => {
    if (gesture?.pointerId === event.pointerId) releaseGesture();
  };
  const onPointerLeave = (event: PointerEvent) => {
    if (gesture && gesture.pointerId !== event.pointerId) return;
    window.cancelAnimationFrame(pointerFrame);
    pointerFrame = 0;
    latestPointer = null;
    root.classList.remove('is-cursor-visible');
    if (gesture?.phase !== 'burn') {
      releaseGesture();
      renderer?.resetPointer();
    }
  };
  const onPointerEnter = (event: PointerEvent) => {
    if (event.pointerType !== 'touch') root.classList.add('is-cursor-visible');
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.defaultPrevented
    )
      return;
    // Keep Space native on buttons while allowing chapter shortcuts after Tab.
    if (
      isInteractiveTarget(event.target) &&
      (event.key === ' ' ||
        (!isBurnableControlTarget(event.target) &&
          event.target !== sceneBurn.button))
    )
      return;
    if (['ArrowDown', 'PageDown', ' '].includes(event.key)) {
      event.preventDefault();
      goTo(currentIndex() + 1);
    } else if (['ArrowUp', 'PageUp'].includes(event.key)) {
      event.preventDefault();
      goTo(currentIndex() - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      goTo(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      goTo(chapterCount - 1);
    }
  };
  const preventNativeDrag = (event: Event) => event.preventDefault();
  const preventTouchCallout = (event: Event) => {
    if (
      gesture?.phase === 'hold' ||
      gesture?.phase === 'burn' ||
      performance.now() - lastTouchStartedAt < 1000
    )
      event.preventDefault();
  };

  // A drag that started on a navigation control must not also activate it.
  root.addEventListener(
    'click',
    (event) => {
      if (
        suppressControlClick &&
        event.detail &&
        isBurnableControlTarget(event.target)
      ) {
        suppressControlClick = false;
        event.preventDefault();
        event.stopPropagation();
      }
    },
    { capture: true, signal },
  );
  const ignite = (input?: number | string) => {
    if (suspended || gesture || !root.classList.contains('is-introduced'))
      return;
    // A cooling drag must not clear the new wave's heat halfway through.
    if (!root.classList.contains('is-scene-burn')) clearBurnHits();
    sceneBurn.ignite(isReducedMotion(), input);
  };
  const flame = sceneBurn.button;
  flame?.addEventListener(
    'pointerdown',
    (event) => {
      if (event.isPrimary && event.button === 0) ignite(event.pointerId);
    },
    { signal },
  );
  const releaseFlame = (event: PointerEvent) =>
    sceneBurn.release(event.pointerId);
  flame?.addEventListener('pointerup', releaseFlame, { signal });
  flame?.addEventListener('pointercancel', releaseFlame, { signal });
  flame?.addEventListener('lostpointercapture', releaseFlame, { signal });
  flame?.addEventListener('contextmenu', preventNativeDrag, { signal });
  flame?.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== ' ' && event.key !== 'Enter') return;
      event.preventDefault();
      if (!event.repeat) ignite(event.key);
    },
    { signal },
  );
  flame?.addEventListener('keyup', (event) => sceneBurn.release(event.key), {
    signal,
  });
  flame?.addEventListener(
    'blur',
    () => {
      sceneBurn.release(' ');
      sceneBurn.release('Enter');
    },
    { signal },
  );
  // Assistive technology can activate the button without a preceding press.
  flame?.addEventListener(
    'click',
    (event) => {
      if (event.detail === 0) ignite();
    },
    { signal },
  );
  window.addEventListener('blur', sceneBurn.cancel, { signal });
  window.addEventListener('keydown', onKeyDown, { signal });
  window.addEventListener('blur', releaseGesture, { signal });
  root.addEventListener('pointermove', onPointerMove, { signal });
  root.addEventListener('pointerdown', onPointerDown, { signal });
  root.addEventListener('pointerup', onPointerEnd, { signal });
  root.addEventListener('pointercancel', onPointerEnd, { signal });
  root.addEventListener(
    'lostpointercapture',
    (event) => {
      // Touch targets may lose implicit capture when a burn moves capture to the root.
      if (event.target === root) onPointerEnd(event);
    },
    { signal },
  );
  root.addEventListener('pointerleave', onPointerLeave, { signal });
  root.addEventListener('pointerenter', onPointerEnter, { signal });
  root.addEventListener('selectstart', preventNativeDrag, { signal });
  root.addEventListener('dragstart', preventNativeDrag, { signal });
  root.addEventListener('contextmenu', preventTouchCallout, { signal });

  return {
    cancelSceneBurn: sceneBurn.cancel,
    suspend: () => {
      sceneBurn.cancel();
      suspended = true;
      pauseObservers();
      clearBurnHits();
    },
    resume: () => {
      suspended = false;
      resumeObservers();
    },
    destroy: () => {
      sceneBurn.cancel();
      suspended = true;
      listeners.abort();
      releaseGesture();
      window.clearTimeout(cooldownTimer);
      window.cancelAnimationFrame(pointerFrame);
      observers.forEach((observer) => observer.kill());
      clearBurnHits();
    },
  };
};
