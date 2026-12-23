import { expect, test, type Page } from '@playwright/test';

const shopURL = 'https://waxattic.com/';
const shop = (page: Page) =>
  page.getByRole('link', { name: 'shop now', exact: true });

const next = (page: Page) => page.getByRole('button', { name: 'Next chapter' });
const previous = (page: Page) =>
  page.getByRole('button', { name: 'Previous chapter' });

test.beforeEach(async ({ page }) => {
  await page.route('https://waxattic.com/**', (route) =>
    route.fulfill({ body: 'Shop' }),
  );
});

test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([]);
});

async function expectChapter(page: Page, index: number) {
  await expect(page.locator('main')).toHaveAttribute(
    'data-chapter',
    String(index),
  );
  const current = page.locator('.progress__mark[aria-current="step"]');
  await expect(current).toHaveAttribute('data-target', String(index));
  await expect(current).toHaveAttribute('aria-controls', `chapter-${index}`);
  // Accessibility follows the destination immediately, but both scenes remain
  // visible during the transition, which can run slowly on a software GPU.
  await expect(page.locator('.chapter.is-active')).toHaveCount(1, {
    timeout: 30_000,
  });
  await expect(page.locator('.chapter.is-active')).toHaveAttribute(
    'data-index',
    String(index),
  );
  await expect(page.locator('.chapter:not([inert])')).toHaveAttribute(
    'data-index',
    String(index),
  );
  await expect(page.locator('.progress')).toHaveJSProperty(
    'inert',
    index === 0,
  );
  await expect(previous(page)).toHaveCount(index === 0 ? 0 : 1);
  await expect(next(page)).toHaveCount(index === 3 ? 0 : 1);
  await expect(shop(page)).toHaveAttribute('href', shopURL);
  await expect(shop(page)).toBeInViewport({ ratio: 1 });
}

async function start(page: Page) {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('main')).toContainClass('is-introduced');
  await expect(page.locator('#loadingOverlay')).toBeHidden();
  await expectChapter(page, 0);
}

test('WebGL loads and the shop stays available through every chapter', async ({
  page,
}) => {
  await start(page);
  await expect(page.locator('main')).not.toContainClass('is-fallback');
  await expect(page.locator('#scene')).toBeVisible();

  for (const index of [1, 2, 3]) {
    await page.keyboard.press('ArrowDown');
    await expectChapter(page, index);
  }

  await page.getByRole('button', { name: 'One-of-one' }).click();
  await expectChapter(page, 1);
  await page.getByRole('button', { name: 'Introduction' }).click();
  await expectChapter(page, 0);
});

test('low quality runs background animations only for the visible chapters', async ({
  page,
}) => {
  // Start at medium so adaptive quality can only move toward low.
  await page.setViewportSize({ width: 680, height: 520 });
  await start(page);
  // Exercise the CSS policy independently of the device's measured frame rate.
  await page.locator('main').evaluate((root) => {
    root.dataset.quality = 'low';
  });
  const intro = page.locator('.bio-smear').first();
  const tunnel = page.locator('.signal-tunnel').first();
  await expect(intro).toHaveCSS('animation-play-state', 'running');
  await expect(tunnel).toHaveCSS('animation-play-state', 'paused');
  await page.keyboard.press('ArrowDown');
  await expectChapter(page, 1);
  await expect(intro).toHaveCSS('animation-play-state', 'paused');
  await expect(tunnel).toHaveCSS('animation-play-state', 'running');
});

test('a motion preference change during wheel navigation settles on one chapter', async ({
  page,
}) => {
  await start(page);
  await page.mouse.move(480, 300);
  await page.mouse.wheel(0, 180);
  await expect(page.locator('main')).toHaveAttribute('data-chapter', '1');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expectChapter(page, 1);
  await expect(page.locator('.chapter[aria-hidden="false"]')).toHaveCount(1);
  await page.keyboard.press('Home');
  await expectChapter(page, 0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await shop(page).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(shopURL);
});

test('dragging across the tape burns it without following the shop link', async ({
  page,
}) => {
  await start(page);
  const link = shop(page);
  const { x, y } = await link.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { x: rect.left, y: rect.top + rect.height / 2 };
  });
  await page.mouse.move(x - 40, y);
  await page.mouse.down();
  await page.mouse.move(x + 35, y);
  await expect(link).toContainClass('is-burn-hit');
  await page.mouse.up();
  await expect(link).not.toContainClass('is-burn-hit');
  await expect(page).toHaveURL('/');

  await link.hover();
  await expect(link.locator('.shop-link__slime')).toHaveCSS('opacity', '1');
  await link.click();
  await expect(page).toHaveURL(shopURL);
});

test('the controls show contextual labels and dragging an arrow burns without advancing', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page);
  await expect(page.getByText(/drag to burn/)).toHaveCount(0);
  await next(page).hover();
  await expect(next(page).getByText('next mutation')).toHaveCSS('opacity', '1');
  const { x, y } = await next(page).evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  });
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 15, y);
  await expect(page.locator('main')).toContainClass('is-burning');
  await page.mouse.up();
  await expect(page.locator('main')).not.toContainClass('is-burning');
  await expectChapter(page, 0);
  await next(page).click();
  await expectChapter(page, 1);
  await previous(page).hover();
  await expect(previous(page).getByText('last mutation')).toHaveCSS(
    'opacity',
    '1',
  );
});

test('chapter arrows keep their positions and pass focus at the ends', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page);
  const downBox = await next(page).boundingBox();
  await next(page).focus();
  await expect(next(page).getByText('next mutation')).toHaveCSS('opacity', '1');
  await page.keyboard.press('Enter');
  await expectChapter(page, 1);
  const upBox = await previous(page).boundingBox();
  await page.keyboard.press('Space');
  await expectChapter(page, 2);
  expect(await next(page).boundingBox()).toEqual(downBox);
  await page.keyboard.press('Enter');
  await expectChapter(page, 3);
  await expect(previous(page)).toBeFocused();
  expect(await previous(page).boundingBox()).toEqual(upBox);
  await page.keyboard.press('Space');
  await expectChapter(page, 2);
  await page.keyboard.press('ArrowUp');
  await expectChapter(page, 1);
  await page.keyboard.press('Enter');
  await expectChapter(page, 0);
  await expect(next(page)).toBeFocused();
});

test.describe('touch with reduced motion', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });

  test('touch controls support motion-free arrow taps', async ({ page }) => {
    await start(page);
    await expect(page.getByText(/drag to burn/)).toHaveCount(0);
    const arrowBox = (await next(page).boundingBox())!;
    expect(arrowBox.width).toBeGreaterThanOrEqual(44);
    expect(arrowBox.height).toBeGreaterThanOrEqual(44);
    await next(page).tap();
    await expectChapter(page, 1);
    expect(
      await page
        .locator('.scene-controls')
        .evaluate((nav) => nav.getAnimations({ subtree: true }).length),
    ).toBe(0);
    await previous(page).tap();
    await expectChapter(page, 0);
    await page.keyboard.press('End');
    await expectChapter(page, 3);
    await previous(page).tap();
    await expectChapter(page, 2);
  });

  test('a swipe navigates, a hold burns, and a tap shops', async ({ page }) => {
    await page.clock.install();
    await start(page);
    const root = page.locator('main');
    await expect
      .poll(() =>
        shop(page).evaluate((el) => el.getAnimations({ subtree: true }).length),
      )
      .toBe(0);
    const session = await page.context().newCDPSession(page);
    const touch = (
      type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
      y = 0,
    ) =>
      session.send('Input.dispatchTouchEvent', {
        type,
        touchPoints:
          type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x: 185, y }],
      });

    // Software rendering can delay the first move past the hold threshold.
    await page.clock.pauseAt(new Date(Date.now() + 5000));
    await touch('touchStart', 600);
    await page.clock.fastForward(50);
    await touch('touchMove', 550);
    await page.clock.resume();
    await touch('touchMove', 440);
    await touch('touchMove', 340);
    await touch('touchEnd');
    await expectChapter(page, 1);

    await touch('touchStart', 600);
    await expect(root).toContainClass('is-burning');
    await touch('touchMove', 340);
    await touch('touchEnd');
    await expect(root).not.toContainClass('is-burning');
    await expectChapter(page, 1);
    await touch('touchStart', 600);
    await expect(root).toContainClass('is-burning');
    await touch('touchCancel');
    await expect(root).not.toContainClass('is-burning');
    await shop(page).tap();
    await expect(page).toHaveURL(shopURL);
  });
});

test('the text fallback keeps navigation and the shop available without WebGL', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const canvas = HTMLCanvasElement.prototype;
    // eslint-disable-next-line @typescript-eslint/unbound-method -- Reflect.apply supplies the original canvas receiver.
    canvas.getContext = new Proxy(canvas.getContext, {
      apply(target, element, args): unknown {
        return String(args[0]).startsWith('webgl')
          ? null
          : Reflect.apply(target, element, args);
      },
    });
  });
  await start(page);
  await expect(page.locator('main')).toContainClass('is-fallback');
  await next(page).click();
  await expectChapter(page, 1);
});

test('startup never schedules a GSAP tween without targets', async ({
  page,
}) => {
  const warnings: string[] = [];
  page.on('console', (message) => {
    if (/GSAP target .*not found/i.test(message.text()))
      warnings.push(message.text());
  });
  await start(page);
  expect(warnings).toEqual([]);
});

test('jumping to the finale and back loads the hand-mutated artwork and video', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page);
  await page.keyboard.press('End');
  await expectChapter(page, 3);
  await page.keyboard.press('ArrowUp');
  await expectChapter(page, 2);
  await expect(page.locator('main')).toContainClass('assets-chapter-2');
  const videos = page.locator('.ambient-video');
  await expect(videos).toHaveCount(2);
  for (const video of await videos.all()) {
    await expect(video).toHaveAttribute('src', /skull-banner.*\.mp4/);
  }
  await page.keyboard.press('Home');
  await expectChapter(page, 0);
  for (const video of await videos.all()) {
    await expect(video).toHaveJSProperty('paused', true);
  }
});

test('an unavailable video does not hide the hand-mutated background', async ({
  page,
}) => {
  await page.route('**/skull-banner*.mp4', (route) => route.abort());
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page);
  const artwork = page.waitForResponse('**/grunge-darkness*.webp');
  await page.keyboard.press('ArrowDown');
  await expectChapter(page, 1);
  expect((await artwork).ok()).toBe(true);
  await page.keyboard.press('ArrowDown');
  await expectChapter(page, 2);
  await expect
    .poll(() =>
      page
        .locator('.motif-scene--darkness')
        .evaluate(
          (scene) => getComputedStyle(scene, '::after').backgroundImage,
        ),
    )
    .toMatch(/grunge-darkness.*\.webp/);
});

test('Hand-Mutated prefetches the finale model and artwork exactly once', async ({
  page,
}) => {
  let requests = 0;
  let atticRequests = 0;
  page.on('request', (request) => {
    const url = request.url();
    if (url.includes('grunge-attic')) atticRequests += 1;
    if (url.includes('trimmed-head-v1')) requests += 1;
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page);
  await page.keyboard.press('ArrowDown');
  await expectChapter(page, 1);
  expect(requests).toBe(0);
  expect(atticRequests).toBe(0);
  const artwork = page.waitForResponse('**/grunge-attic*.webp');
  await page.keyboard.press('ArrowDown');
  await expectChapter(page, 2);
  await expect.poll(() => requests).toBe(1);
  expect((await artwork).ok()).toBe(true);
  await expect(page.locator('.attic-mold')).toHaveCSS(
    'background-image',
    /grunge-attic.*\.webp/,
  );
  expect(atticRequests).toBe(1);
  await page.keyboard.press('End');
  await expectChapter(page, 3);
  expect(requests).toBe(1);
  expect(atticRequests).toBe(1);
});

test('a stalled finale model never blocks a direct jump or a return visit', async ({
  page,
}) => {
  let requests = 0;
  await page.route('**/trimmed-head-v1*.bin', () => {
    requests += 1;
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page);
  expect(requests).toBe(0);
  for (const index of [3, 0, 3]) {
    await page.keyboard.press(index === 3 ? 'End' : 'Home');
    await expectChapter(page, index);
    await expect(page.locator('main')).not.toContainClass('is-fallback');
    expect(requests).toBe(1);
  }
});

for (const pattern of [
  '**/head-morph-v2*.bin',
  '**/wax-texture*.webp',
  '**/grunge-pressing*.webp',
]) {
  test(`startup recovers when ${pattern} stalls`, async ({ page }) => {
    let intercepted = false;
    // Leave the response pending until the app times out or the page closes.
    await page.route(pattern, () => {
      intercepted = true;
    });
    await start(page);
    expect(intercepted).toBe(true);
    await expect(page.locator('main')).not.toContainClass('is-fallback');
    await page.keyboard.press('End');
    await expectChapter(page, 3);
  });
}
