import pressingUrl from '../assets/media/grunge-pressing.webp?url';
import lagUrl from '../assets/media/grunge-lag.webp?url';
import darknessUrl from '../assets/media/grunge-darkness.webp?url';
import atticUrl from '../assets/media/grunge-attic.webp?url';

export type ChapterAssetState = 'idle' | 'loading' | 'ready' | 'fallback';

const BACKGROUNDS = [pressingUrl, lagUrl, darknessUrl, atticUrl] as const;
const VIDEO_CHAPTER = 2;

const loadImage = (source: string) =>
  new Promise<void>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve();
    image.onerror = () => reject(new Error(`Unable to load ${source}`));
    image.src = source;
  });

export const createChapterAssetLoader = (root: HTMLElement) => {
  const states: ChapterAssetState[] = BACKGROUNDS.map(() => 'idle');
  const pending = new Map<number, Promise<void>>();
  const videos = root.querySelectorAll<HTMLVideoElement>('.ambient-video');
  let destroyed = false;
  let activeChapter = 0;

  const syncVideoPlayback = () => {
    // play() waits for data and starts loading even if the browser skipped preload.
    videos.forEach((video) => {
      if (activeChapter === VIDEO_CHAPTER && !document.hidden && video.src)
        void video.play().catch(() => {});
      else video.pause();
    });
  };

  const preloadVideos = () => {
    videos.forEach((video) => {
      const source = video.dataset.src;
      if (!source) return;
      video.autoplay = false;
      video.preload = 'auto';
      video.src = source;
      video.load();
    });
  };

  const preloadChapter = (index: number) => {
    const existing = pending.get(index);
    if (existing) return existing;
    states[index] = 'loading';
    // Optional video may stall or fail without delaying the chapter background.
    if (index === VIDEO_CHAPTER) preloadVideos();
    const promise = loadImage(BACKGROUNDS[index])
      .then(() => {
        if (destroyed) return;
        states[index] = 'ready';
        root.classList.add(`assets-chapter-${index}`);
      })
      .catch((error: unknown) => {
        if (destroyed) return;
        states[index] = 'fallback';
        console.warn(`Chapter ${index} assets used their fallback.`, error);
      });
    pending.set(index, promise);
    return promise;
  };

  return {
    preloadCritical: () => preloadChapter(0),
    preloadChapter,
    setActiveChapter: (index: number) => {
      activeChapter = index;
      void preloadChapter(index);
      syncVideoPlayback();
    },
    syncVideoPlayback,
    getState: (index: number) => states[index] ?? 'fallback',
    destroy: () => {
      destroyed = true;
      videos.forEach((video) => video.pause());
    },
  };
};
