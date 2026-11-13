// The Resources page, a document: a sidebar of topics beside the one on screen, each at its own address
// (#ref-<id>). How to (the common jobs, each step's Show me), Terms (each term with a picture of it on the car, in
// view while the list scrolls), then one topic per model with its equations set as math beside what it assumes.
import { expect, test } from '@playwright/test';
import { compareDrawer, drawer, open, watchErrors } from './helpers.js';
import { TOPIC_GROUPS, TOPICS } from '../src/lib/assumptions.js';
import { FOCUS_BY_ID } from '../src/lib/focus.js';
import { HOWTO } from '../src/lib/howto.js';

const sidebar = (page) => page.getByRole('navigation', { name: 'Topics', exact: true });

test('a model is one topic with typeset equations beside its assumptions; sources open in a new tab', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'ref-shock');
  await expect(page.locator('.page .section')).toHaveCount(1); // one topic on screen, not a scroll of all of them
  const shock = page.locator('#ref-shock');
  await expect(shock.getByRole('heading', { level: 2 })).toHaveText('Spring and damper');
  await expect(shock.getByRole('heading', { name: 'Equations' })).toBeVisible();
  for (const name of ['Assumes', 'Not modeled', 'Sources']) await expect(shock.getByRole('heading', { name, exact: true })).toBeVisible();
  // an equation is math, not its LaTeX source, in KaTeX's own font
  const spring = shock.locator('.eq', { hasText: 'Air spring' });
  await expect(spring.locator('.eq__math .katex-display')).toHaveCount(4);
  await expect(spring.locator('.katex-html .mfrac').first()).toBeVisible(); // a fraction is stacked
  expect(await spring.locator('.katex .mathnormal').first().evaluate((el) => getComputedStyle(el).fontFamily)).toContain('KaTeX');
  await expect(page.locator('.katex-error')).toHaveCount(0);
  await expect(shock.getByRole('link', { name: 'Fox 830-19-301' })).toHaveAttribute('target', '_blank');
  // the design checks are a table of thresholds
  await sidebar(page).getByRole('link', { name: 'Checks', exact: true }).click();
  await expect(page.locator('#ref-checks tr', { hasText: 'Bump steer' })).toContainText('Under 0.5° of toe swing');
  // and the rules of thumb for a dirt car, in their own numbers
  await expect(page.locator('#ref-checks tr', { hasText: 'Caster, front (rule of thumb)' })).toContainText('Under 0°');
  await expect(page.locator('.katex-error')).toHaveCount(0);
  errors.check();
});

// the Settings tabs' names, by lib/howto's settings value
const TAB = { vehicle: 'Vehicle', design: 'Design', optimize: 'Optimize', sim: 'Tests', 'drive-design': 'Design', 'drive-sizing': 'Size gears', frame: 'Frame' };

test('How to: every Show me opens the place its step is about', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'ref-howto');
  const howto = page.locator('#ref-howto');
  await expect(howto.locator('.howto__guide')).toHaveCount(HOWTO.length);
  await expect(howto.locator('code', { hasText: 'docker compose up -d frame' })).toBeVisible();
  for (const g of HOWTO) {
    const shows = g.steps.map((s) => s.show).filter(Boolean);
    for (const [i, at] of shows.entries()) {
      const what = `${g.id}: Show me ${at.label}`;
      const button = howto.locator(`#howto-${g.id} .howto__show`).nth(i);
      await expect(button, what).toHaveAccessibleName(`Show me ${at.label}`);
      await button.click();
      if (at.focus) {
        const f = FOCUS_BY_ID[at.focus];
        await expect(page, what).toHaveURL(new RegExp(`#${f.section || f.page}$`));
        await expect(page.locator(`[data-focus="${at.focus}"]`), what).toHaveClass(/is-focus/);
      } else if (at.compare) await expect(compareDrawer(page), what).toBeVisible();
      else if (at.menu) await expect(page.getByRole('dialog', { name: 'Profiles' }), what).toBeVisible();
      else if (at.settings) {
        await expect(drawer(page), what).toBeVisible();
        if (at.page) {
          await expect(page, what).toHaveURL(new RegExp(`#${at.page}$`));
          await expect(drawer(page).getByRole('group', { name: 'Setup section' }).getByRole('button', { name: TAB[at.settings], exact: true }), what).toHaveAttribute('aria-pressed', 'true');
        } else await expect(drawer(page).getByRole('heading', { name: 'Whole car' }), what).toBeVisible(); // the Vehicle tab, here
      } else await expect(page, what).toHaveURL(new RegExp(`#${at.section || at.page}$`));
      // back to the guides, every drawer and menu closed
      await page.keyboard.press('Escape');
      await expect(drawer(page)).toBeHidden();
      await expect(compareDrawer(page)).toBeHidden();
      await page.evaluate(() => { location.hash = '#ref-howto'; });
      await expect(howto).toBeVisible();
    }
  }
  errors.check();
});

test('Terms: picking a term draws it on the car with its limits and this car\'s number, and links its equations', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'ref-terms');
  const terms = page.locator('#ref-terms');
  const picture = terms.locator('#term-picture');
  await expect(terms.getByRole('button', { name: 'Camber', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(picture.getByRole('heading', { name: 'Camber' })).toBeVisible();
  await terms.getByRole('button', { name: 'Caster', exact: true }).click();
  await expect(terms.getByRole('button', { name: 'Caster', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(picture.getByRole('heading', { name: 'Caster' })).toBeVisible();
  await expect(picture.locator('figcaption')).toContainText('Caster fails under 0°, warns under 2° or over 12°.');
  await expect(picture.locator('figcaption')).toContainText('6.0°');
  // the canvas has the car drawn on it, at the size of its box
  const drawn = await picture.locator('canvas').evaluate((cv) => {
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
    return { n, sharp: cv.width === Math.round(cv.clientWidth * devicePixelRatio) && cv.height === Math.round(cv.clientHeight * devicePixelRatio) };
  });
  expect(drawn.n).toBeGreaterThan(1000);
  expect(drawn.sharp, 'the canvas is drawn at its own size').toBe(true);
  // the drivetrain's terms show the shaft layout, the frame's the frame
  await terms.getByRole('button', { name: 'CVT', exact: true }).click();
  await expect(picture.locator('svg.drive-gear-svg')).toBeVisible();
  await picture.getByRole('link', { name: 'Equations' }).click();
  await expect(page).toHaveURL(/#ref-powertrain$/);
  await expect(page.locator('#ref-powertrain').getByRole('heading', { level: 2 })).toHaveText('Engine and CVT');
  // back from the equations, the term is still the one picked
  await page.goBack();
  await expect(page).toHaveURL(/#ref-terms$/);
  await expect(terms.getByRole('button', { name: 'CVT', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(terms.getByRole('button', { name: 'CVT', exact: true })).toBeInViewport();
  errors.check();
});

test('Terms takes the window: the list scrolls on its own and the picture stays in view, as tall as the window allows', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'ref-terms');
  const terms = page.locator('#ref-terms'), picture = terms.locator('#term-picture'), list = terms.locator('.terms__scroll');
  await expect(picture.locator('canvas')).toBeVisible();
  await page.evaluate(() => document.fonts.ready); // the navbar has its height once its fonts are in
  const fits = () => page.evaluate(() => ({ down: document.documentElement.scrollHeight - innerHeight, across: document.documentElement.scrollWidth - innerWidth }));
  expect(await fits(), 'the page itself does not scroll').toEqual({ down: 0, across: 0 });
  // the picture runs from the topic's top to the foot of the window, level with the list, whose tile the title heads
  const { height } = page.viewportSize();
  const [box, tile, head] = [await picture.boundingBox(), await terms.locator('.terms__list').boundingBox(), await terms.getByRole('heading', { level: 2 }).boundingBox()];
  expect(Math.abs(box.y - tile.y), 'the picture starts level with the list').toBeLessThanOrEqual(1);
  expect(head.y - tile.y, 'the topic\'s title is in the list\'s tile').toBeGreaterThan(0);
  expect(head.y + head.height, 'above its terms').toBeLessThanOrEqual((await terms.locator('.term').first().boundingBox()).y);
  expect(height - (box.y + box.height), 'and ends at the foot of the window').toBeLessThanOrEqual(24);
  expect((await picture.locator('.concept__view').boundingBox()).height, 'the drawing has most of the window\'s height').toBeGreaterThan(height * 0.5);
  // the list scrolls to its last term; the picture has not moved, and shows that term when it is picked
  const last = terms.getByRole('button', { name: 'Torsional stiffness', exact: true });
  await expect(last).not.toBeInViewport();
  await list.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await expect(last).toBeInViewport();
  expect(await list.evaluate((el) => el.scrollTop)).toBeGreaterThan(500);
  await expect(picture).toBeInViewport({ ratio: 1 });
  const after = await picture.boundingBox();
  for (const k of ['x', 'y', 'width', 'height']) expect(Math.abs(after[k] - box[k]), `the picture's ${k}`).toBeLessThanOrEqual(1);
  await last.click();
  await expect(picture.getByRole('heading', { name: 'Torsional stiffness' })).toBeVisible();
  await expect(picture).toBeInViewport({ ratio: 1 });
  await expect(last).toBeInViewport();
  expect(await fits()).toEqual({ down: 0, across: 0 });
  // the drawing keeps its size from term to term (the caption has one height)
  const size = async () => { const b = await picture.locator('.concept__view').boundingBox(); return [Math.round(b.width), Math.round(b.height)]; };
  const frame = await size();
  await list.evaluate((el) => { el.scrollTop = 0; });
  for (const name of ['Bump steer', 'Motion ratio', 'Camber']) {
    await terms.getByRole('button', { name, exact: true }).click();
    await expect(picture.getByRole('heading', { name })).toBeVisible();
    expect(await size(), name).toEqual(frame);
  }
  // the sidebar and the previous / next links are in the window too
  await expect(sidebar(page).getByRole('link', { name: 'Whole-car optimizer' })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('navigation', { name: 'Previous and next topic' }).getByRole('link', { name: /Units and conventions/ })).toBeInViewport({ ratio: 1 });
  errors.check();
});

test('the sidebar lists every topic in groups; a topic link shows that topic alone, with previous and next under it', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'resources');
  await expect(sidebar(page).getByRole('link')).toHaveText(TOPICS.map((t) => t.nav));
  for (const g of TOPIC_GROUPS) await expect(sidebar(page).getByRole('group', { name: g.title, exact: true }).getByRole('link')).toHaveCount(g.topics.length);
  // #resources opens the first topic
  await expect(page.locator('#ref-howto')).toBeVisible();
  await expect(sidebar(page).locator('[aria-current="page"]')).toHaveText('How to');
  await sidebar(page).getByRole('link', { name: 'Gears', exact: true }).click();
  await expect(page).toHaveURL(/#ref-gears$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Resources');
  await expect(page.locator('.page .section')).toHaveCount(1);
  await expect(page.locator('#ref-gears').getByRole('heading', { level: 2 })).toHaveText('Gears');
  await expect(page.locator('#ref-gears').getByRole('heading', { level: 2 })).toBeInViewport();
  await expect(page.locator('#ref-howto')).toHaveCount(0);
  await expect(sidebar(page).locator('[aria-current="page"]')).toHaveText('Gears');
  // the topic opens at the top of the page, its title clear of the sticky navbar
  expect(await page.evaluate(() => scrollY)).toBe(0);
  const [nav, title] = await Promise.all([page.locator('.navbar').boundingBox(), page.locator('#ref-gears h2').boundingBox()]);
  expect(title.y).toBeGreaterThanOrEqual(nav.y + nav.height);
  // previous and next walk the sidebar's order, across its groups; each topic opens at its top
  const pager = page.getByRole('navigation', { name: 'Previous and next topic' });
  await expect(pager.getByRole('link')).toHaveText([/Previous\s*Powertrain in the other tests/, /Next\s*Design checks/]);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await pager.getByRole('link', { name: /Previous/ }).click();
  await expect(page).toHaveURL(/#ref-heldspeed$/);
  await expect(page.locator('#ref-heldspeed').getByRole('heading', { level: 2 })).toBeInViewport();
  expect(await page.evaluate(() => scrollY), 'the next topic starts at its top').toBe(0);
  await expect(pager.getByRole('link')).toHaveText([/Previous\s*Acceleration and hill climb/, /Next\s*Gears/]);
  await pager.getByRole('link', { name: /Next/ }).click();
  await expect(page).toHaveURL(/#ref-gears$/);
  // the first topic has no previous, the last no next
  await sidebar(page).getByRole('link', { name: 'How to', exact: true }).click();
  await expect(pager.getByRole('link')).toHaveText([/Next\s*Terms/]);
  await sidebar(page).getByRole('link', { name: 'Whole-car optimizer', exact: true }).click();
  await expect(pager.getByRole('link')).toHaveText([/Previous\s*Optimizer/]);
  await sidebar(page).getByRole('link', { name: 'Gears', exact: true }).click();
  // a new topic takes the focus to its title
  await expect(page.locator('#ref-gears h2')).toBeFocused();
  // the navbar's second row has the page's three parts, the one in use marked; Models opens the first model
  const parts = page.getByRole('navigation', { name: 'Sections' });
  await expect(parts.getByRole('link')).toHaveText(['How to', 'Terms', 'Models']);
  await expect(parts.locator('[aria-current]')).toHaveText('Models');
  await parts.getByRole('link', { name: 'Terms' }).click();
  await expect(page).toHaveURL(/#ref-terms$/);
  await expect(parts.locator('[aria-current]')).toHaveText('Terms');
  await parts.getByRole('link', { name: 'Models' }).click();
  await expect(page).toHaveURL(/#ref-conventions$/);
  await expect(sidebar(page).locator('[aria-current="page"]')).toHaveText('Conventions');
  // back and forward are topic changes too
  await page.goBack();
  await expect(page.locator('#ref-terms')).toBeVisible();
  errors.check();
});

test('every topic\'s address opens it, from another page or from a cold start', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'suspension');
  for (const t of TOPICS) {
    await page.evaluate((a) => { location.hash = `#${a}`; }, t.anchor);
    await expect(page.locator(`#${t.anchor}`).getByRole('heading', { level: 2 }), t.anchor).toHaveText(t.title);
    await expect(page.getByRole('heading', { level: 1 }), t.anchor).toHaveText('Resources');
    await expect(page.locator('.page .section'), t.anchor).toHaveCount(1);
    await expect(sidebar(page).locator('[aria-current="page"]'), t.anchor).toHaveText(t.nav);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${t.anchor} fits the window`).toBeLessThanOrEqual(0);
  }
  await expect(page.locator('.katex-error')).toHaveCount(0);
  // a link someone was sent: the page opens on its topic
  await page.goto('/#suspension');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Suspension');
  await page.goto('/#ref-drop');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Resources');
  await expect(page.locator('#ref-drop').getByRole('heading', { level: 2 })).toBeInViewport();
  // and so does the page's old address
  await page.goto('/#assumptions');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Resources');
  await expect(page.locator('#ref-howto').getByRole('heading', { level: 2 })).toBeInViewport();
  errors.check();
});

test('at phone width a topic picker stands in for the sidebar, and a picked term\'s picture opens under it', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'resources');
  const across = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  await expect(sidebar(page)).toBeHidden();
  const picker = page.getByLabel('Topic', { exact: true });
  await expect(picker).toHaveValue('howto');
  expect(await picker.locator('option').allTextContents()).toEqual(TOPICS.map((t) => t.nav));
  expect(await across()).toBeLessThanOrEqual(0);
  await picker.selectOption({ label: 'Terms' });
  await expect(page).toHaveURL(/#ref-terms$/);
  const terms = page.locator('#ref-terms'), picture = terms.locator('#term-picture');
  // the picture is in the list, under the picked term
  const under = async (name) => {
    const [term, fig] = [await terms.getByRole('button', { name, exact: true }).boundingBox(), await picture.boundingBox()];
    return Math.abs(fig.y - (term.y + term.height));
  };
  await expect(picture.locator('canvas')).toBeVisible();
  expect(await under('Camber')).toBeLessThan(16);
  expect(await across()).toBeLessThanOrEqual(0);
  // far down the list: the tapped term stays where it was tapped, and its picture opens under it, in view
  const scrub = terms.getByRole('button', { name: 'Scrub radius', exact: true });
  await scrub.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 200));
  const before = (await scrub.boundingBox()).y;
  await scrub.click();
  await expect(scrub).toHaveAttribute('aria-pressed', 'true');
  await expect(picture).toHaveAccessibleName('Scrub radius');
  await expect(picture.locator('figcaption')).toContainText('Scrub radius warns over 3 in.');
  expect(await under('Scrub radius')).toBeLessThan(16);
  await expect(picture).toBeInViewport({ ratio: 1 });
  await expect(scrub).toBeInViewport({ ratio: 1 });
  expect((await scrub.boundingBox()).y, 'the term has not jumped away from the tap').toBeLessThanOrEqual(before + 1);
  expect(await across()).toBeLessThanOrEqual(0);
  errors.check();
});

test('at phone width a long equation wraps or scrolls inside its tile, never the page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'ref-acceleration');
  await expect(page.locator('#ref-acceleration .eq__math').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  const outside = await page.evaluate(() => [...document.querySelectorAll('.eq__math')].filter((el) => {
    const r = el.getBoundingClientRect(), tile = el.closest('.tile').getBoundingClientRect();
    return r.right > tile.right + 1;
  }).length);
  expect(outside, 'equations stay inside their tile').toBe(0);
});
