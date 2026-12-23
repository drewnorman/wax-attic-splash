import pressingUrl from '../assets/media/grunge-pressing.webp?url';

const VIDEO_CHAPTER = 2;

const loadImage = (source: string) =>
  new Promise<void>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve();
    image.onerror = () => reject(new Error(`Unable to load ${source}`));
    image.src = source;
  });

export const createChapterAssetLoader = (root: HTMLElement) => {
  const videos = root.querySelectorAll<HTMLVideoElement>('.ambient-video');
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
      if (!source || video.hasAttribute('src')) return;
      video.autoplay = false;
      video.preload = 'auto';
      video.src = source;
      video.load();
    });
  };

  const preloadChapter = (index: number) => {
    // The motif layers stay mounted at zero opacity. Enabling their CSS image
    // starts the preload without requesting it again through a separate Image.
    if (index > 0) root.classList.add(`assets-chapter-${index}`);
    if (index === VIDEO_CHAPTER) preloadVideos();
  };

  return {
    preloadCritical: () => loadImage(pressingUrl),
    preloadChapter,
    setActiveChapter: (index: number) => {
      activeChapter = index;
      preloadChapter(index);
      syncVideoPlayback();
    },
    syncVideoPlayback,
    destroy: () => {
      videos.forEach((video) => video.pause());
    },
  };
};
