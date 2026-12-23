import { gsap } from 'gsap';
import { CHAPTERS, type ChapterState, type Timeline } from './state';

const TRANSITION_DURATION = 1.3;

// Only the scene values belong on the shared WebGL state. Animate the
// atmosphere on the root, using the same limits for jumps and motion changes.
const chapterTargets = (index: number, reducedMotion: boolean) => {
  const { glowOpacity, glowScale, grainOpacity, hue, ...scene } =
    CHAPTERS[index];
  if (reducedMotion) {
    scene.warp = Math.min(scene.warp, 0.07);
    scene.headWarp = Math.min(scene.headWarp, 0.006);
    scene.chaos = Math.min(scene.chaos, 0.08);
    scene.shake = 0;
    scene.rotationRate = Math.min(scene.rotationRate, 0.16);
    scene.hueCycleRate = 0;
    scene.glitchStrength = 0;
    scene.glitchRate = 0;
    scene.sludge = Math.min(scene.sludge, 0.18);
    scene.fieldMotion = 0;
    scene.cameraDrift = 0;
    scene.lightSweep = 0;
    scene.idlePitch = Math.min(scene.idlePitch, 0.012);
    scene.idleYaw = Math.min(scene.idleYaw, 0.025);
    scene.idleRoll = Math.min(scene.idleRoll, 0.008);
  }
  return {
    scene,
    atmosphere: {
      '--glow-opacity': reducedMotion
        ? Math.min(glowOpacity, 0.38)
        : glowOpacity,
      '--glow-scale': reducedMotion ? 1 : glowScale,
      '--grain-opacity': grainOpacity,
      '--backdrop-hue': hue,
    },
  };
};

type TransitionHooks = {
  onStart: (index: number) => void;
  onComplete: () => void;
};

export const createChapterTransitions = (
  root: HTMLElement,
  chapters: HTMLElement[],
  state: ChapterState,
  { onStart, onComplete }: TransitionHooks,
) => {
  const listeners = new AbortController();
  const { signal } = listeners;
  const progressNav = root.querySelector('.progress');
  const progressMarks = Array.from(
    root.querySelectorAll<HTMLButtonElement>('.progress__mark'),
  );
  const scrollCue = root.querySelector('#scrollCue');

  const copies = chapters.map((chapter, index) =>
    chapter.querySelector(
      index === 0
        ? '.scroll-cue'
        : '.chapter__title-block, .chapter__final-copy, h2',
    ),
  );
  let activeIndex = 0;
  let transition: Timeline | undefined;
  let reducedMotion = false;

  const setAccessibilityState = (index: number) => {
    chapters.forEach((chapter, chapterIndex) => {
      const active = chapterIndex === index;
      chapter.classList.toggle('is-active', active);
      chapter.setAttribute('aria-hidden', String(!active));
      chapter.inert = !active;
    });
    progressMarks.forEach((mark, markIndex) => {
      const active = markIndex === index;
      mark.classList.toggle('is-active', active);
      if (active) mark.setAttribute('aria-current', 'step');
      else mark.removeAttribute('aria-current');
    });
    if (progressNav instanceof HTMLElement) {
      const hidden = index === 0;
      progressNav.setAttribute('aria-hidden', String(hidden));
      progressNav.inert = hidden;
    }
  };

  const clearCopy = (element: Element | null) => {
    if (element)
      gsap.set(element, {
        clearProps: 'opacity,visibility,xPercent,y,scale,clipPath',
      });
  };

  const goTo = (nextIndex: number) => {
    const next = chapters[nextIndex];
    if (signal.aborted || transition || nextIndex === activeIndex || !next)
      return;
    const previous = chapters[activeIndex];
    const previousCopy = copies[activeIndex];
    const nextCopy = copies[nextIndex];
    const duration = reducedMotion ? 0.24 : TRANSITION_DURATION;
    const { scene, atmosphere } = chapterTargets(nextIndex, reducedMotion);

    root.dataset.chapter = String(nextIndex);
    if (nextIndex > 0 && progressNav instanceof HTMLElement) {
      progressNav.inert = false;
      progressNav.setAttribute('aria-hidden', 'false');
    }
    onStart(nextIndex);
    next.classList.add('is-active');
    next.inert = false;
    next.setAttribute('aria-hidden', 'false');
    gsap.set(next, { autoAlpha: 1, yPercent: 0 });
    if (nextCopy) {
      if (nextIndex === 0)
        gsap.set(nextCopy, {
          autoAlpha: reducedMotion ? 1 : 0,
          y: reducedMotion ? 0 : 18,
          scale: reducedMotion ? 1 : 0.9,
          clipPath: reducedMotion ? 'none' : 'inset(0 100% 0 0)',
        });
      else
        gsap.set(nextCopy, {
          autoAlpha: reducedMotion ? 1 : 0,
          xPercent: reducedMotion ? 0 : -115,
          y: 0,
          scale: 1,
          clipPath: 'none',
        });
    }
    const timeline = gsap.timeline({
      defaults: {
        duration,
        ease: reducedMotion ? 'power1.out' : 'power3.inOut',
      },
      onComplete: () => {
        activeIndex = nextIndex;
        gsap.set(previous, { autoAlpha: 0, yPercent: 0 });
        clearCopy(previousCopy);
        clearCopy(nextCopy);
        setAccessibilityState(activeIndex);
        transition = undefined;
        onComplete();
      },
    });
    transition = timeline;
    if (previousCopy) {
      if (activeIndex === 0)
        timeline.to(
          previousCopy,
          {
            autoAlpha: 0,
            y: reducedMotion ? 0 : 16,
            scale: reducedMotion ? 1 : 0.86,
            clipPath: reducedMotion ? 'none' : 'inset(0 0 0 100%)',
            duration: reducedMotion ? 0.12 : 0.42,
          },
          0,
        );
      else
        timeline.to(
          previousCopy,
          {
            autoAlpha: 0,
            xPercent: reducedMotion ? 0 : -115,
            duration: reducedMotion ? 0.12 : 0.48,
            ease: reducedMotion ? 'power1.out' : 'power3.in',
          },
          0,
        );
    }
    if (nextCopy) {
      if (nextIndex === 0)
        timeline.to(
          nextCopy,
          {
            autoAlpha: 1,
            y: 0,
            scale: 1,
            clipPath: 'inset(0 0% 0 0)',
            duration: reducedMotion ? 0.12 : 0.58,
          },
          reducedMotion ? 0.12 : 0.5,
        );
      else
        timeline.to(
          nextCopy,
          {
            autoAlpha: 1,
            xPercent: 0,
            duration: reducedMotion ? 0.12 : 0.6,
            ease: reducedMotion ? 'power1.out' : 'power3.out',
          },
          reducedMotion ? 0.12 : 0.5,
        );
    }
    timeline.to(state, scene, 0);
    timeline.to(root, atmosphere, 0);
  };

  scrollCue?.addEventListener('click', () => goTo(1), { signal });
  progressMarks.forEach((mark) => {
    mark.addEventListener('click', () => goTo(Number(mark.dataset.target)), {
      signal,
    });
  });

  return {
    goTo,
    currentIndex: () => activeIndex,
    setReducedMotion: (active: boolean) => {
      reducedMotion = active;
      // Finish the pending destination before replacing its motion settings.
      // Otherwise the old tween can overwrite the new limits on the next frame.
      transition?.progress(1);
      const { scene, atmosphere } = chapterTargets(activeIndex, active);
      Object.assign(state, scene);
      // The introduction uses the stylesheet defaults until the first transition.
      if (root.style.getPropertyValue('--glow-opacity'))
        gsap.set(root, atmosphere);
    },
    destroy: () => {
      listeners.abort();
      if (!transition) return;
      transition.kill();
      transition = undefined;
      copies.forEach(clearCopy);
      gsap.set(chapters, { clearProps: 'opacity,visibility,yPercent' });
      root.dataset.chapter = String(activeIndex);
      setAccessibilityState(activeIndex);
    },
  };
};
