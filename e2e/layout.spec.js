// Every page loads without errors and fits the window, at desktop (1440), wide (1900) and phone (390) widths.
import { expect, test } from '@playwright/test';
import { drawer, open, openCompare, openSettings, watchErrors } from './helpers.js';

test('the driver shown from Settings leaves a usable car view beside the Vehicle drawer', async ({ page }) => {
  await open(page, 'simulation');
  const car = page.locator('.car-view');
  await openSettings(page, 'Vehicle');
  const group = drawer(page).locator('#driver-illustration');
  await group.getByRole('switch', { name: 'Show driver' }).check();
  await group.getByLabel('Recline from vertical', { exact: true }).scrollIntoViewIfNeeded();
  await expect(group.getByLabel('Recline from vertical', { exact: true })).toBeInViewport();
  const view = await car.getByRole('img', { name: /^Whole car/ }).boundingBox();
  expect(view.height).toBeGreaterThan(140);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const hash of ['suspension', 'frame', 'drivetrain', 'simulation', 'resources']) {
  test(`${hash} page loads without errors or sideways scrolling`, async ({ page }) => {
    const errors = watchErrors(page);
    await open(page, hash);
    await page.waitForTimeout(500); // let the sims and canvases settle
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, 'page is wider than the window').toBeLessThanOrEqual(0);
    errors.check();
  });
}

// Compare is a drawer over the page in use: it opens from the navbar on every page, its table fits it without
// scrolling sideways (the cards stack), and the page doesn't scroll sideways either.
test('the Compare drawer opens over every page and fits its table', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'suspension');
  for (const hash of ['suspension', 'frame', 'drivetrain', 'simulation', 'resources']) {
    await page.goto(`/#${hash}`);
    const d = await openCompare(page);
    await expect(d.locator('.compare-table tbody tr').first()).toBeVisible();
    const fit = await d.locator('.table-wrap').evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(fit, `the table fits the drawer on ${hash}`).toBeLessThanOrEqual(0);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `page is wider than the window on ${hash}`).toBeLessThanOrEqual(0);
  }
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Compare', exact: true })).toBeHidden();
  errors.check();
});

// One title per page, named as in the navbar, at the top left above everything else (Simulation's once sat over its
// right-hand column on wide screens) and larger than the section titles under it.
for (const [hash, title] of [['suspension', 'Suspension'], ['frame', 'Frame'], ['drivetrain', 'Drivetrain'], ['simulation', 'Simulation'], ['resources', 'Resources']]) {
  test(`${hash} page has one title, first and largest`, async ({ page }) => {
    await open(page, hash);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    const { h1, below, h2Size, left } = await page.evaluate(() => {
      const h1 = document.querySelector('h1').getBoundingClientRect();
      const main = document.querySelector('.page').getBoundingClientRect();
      const tops = [...document.querySelectorAll('.page h2, .page .tile')].map((el) => el.getBoundingClientRect().top);
      const h2 = document.querySelector('.page h2');
      return { h1: { left: h1.left, bottom: h1.bottom, size: parseFloat(getComputedStyle(document.querySelector('h1')).fontSize) },
        below: Math.min(...tops) >= h1.bottom, h2Size: h2 ? parseFloat(getComputedStyle(h2).fontSize) : 0,
        left: main.left + parseFloat(getComputedStyle(document.querySelector('.page')).paddingLeft) };
    });
    expect(below, 'every section and tile starts below the title').toBe(true);
    expect(Math.abs(h1.left - left), 'title starts at the page\'s left edge').toBeLessThan(2);
    expect(h1.size).toBeGreaterThan(h2Size);
  });
}

// The Resources page is a document (a sidebar of topics, one topic on screen), under the same two-row navbar: its
// title sits where Drivetrain's does on every kind of topic, so a page change keeps the title in place.
test('the Resources page\'s title sits where Drivetrain\'s does, on every kind of topic', async ({ page }) => {
  const head = async (hash, shown) => {
    await open(page, hash);
    await expect(page.locator(shown)).toBeVisible(); // past the page transition
    return page.locator('.page__head').boundingBox();
  };
  const drive = await head('drivetrain', '#drive-gears');
  for (const [hash, shown] of [['resources', '#ref-howto'], ['ref-terms', '#ref-terms'], ['ref-shock', '#ref-shock']]) {
    const at = await head(hash, shown);
    expect(Math.abs(at.y - drive.y), `${hash} title height`).toBeLessThanOrEqual(1);
    expect(Math.abs(at.x - drive.x), `${hash} title's left edge`).toBeLessThanOrEqual(1);
  }
});

// Terms: with room for two columns the topic takes the window (the page doesn't scroll; the list does, beside the
// picture); on a phone the page scrolls and the picture is in the list under the picked term. Its topics are in a
// sidebar, or a picker where there is no room for one. Never a sideways scroll.
test('Terms fits the window beside its sidebar, or on a phone opens its picture in the list under a topic picker', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'ref-terms');
  const terms = page.locator('#ref-terms'), picture = terms.locator('#term-picture'), list = terms.locator('.terms__list');
  await expect(picture.locator('canvas')).toBeVisible();
  await page.waitForTimeout(300); // let the canvas settle
  const { width, height } = page.viewportSize();
  const over = await page.evaluate(() => ({ across: document.documentElement.scrollWidth - innerWidth, down: document.documentElement.scrollHeight - innerHeight }));
  expect(over.across, 'page is wider than the window').toBeLessThanOrEqual(0);
  const [fig, box] = [await picture.boundingBox(), await list.boundingBox()];
  const sidebar = page.getByRole('navigation', { name: 'Topics', exact: true }), picker = page.getByLabel('Topic', { exact: true });
  if (width > 760) {
    await expect(sidebar).toBeVisible();
    await expect(picker).toBeHidden();
    expect(over.down, 'the page does not scroll').toBe(0);
    expect(fig.x, 'the picture is beside the list').toBeGreaterThanOrEqual(box.x + box.width);
    await expect(picture).toBeInViewport({ ratio: 1 });
    expect(fig.height, 'the picture has the window\'s height under the title').toBeGreaterThan(height * 0.7);
    // a wide screen gives the picture the room, not the list
    if (width >= 1800) expect(fig.width).toBeGreaterThan(box.width * 1.3);
    // the sidebar starts under the page title, level with the list and the picture (the topic's title heads the list)
    const [side, title] = [await sidebar.boundingBox(), await page.locator('.page__head').boundingBox()];
    expect(side.y).toBeGreaterThanOrEqual(title.y + title.height);
    expect(Math.abs(box.y - side.y), 'the list starts level with the sidebar').toBeLessThanOrEqual(1);
    expect(Math.abs(fig.y - side.y), 'and so does the picture').toBeLessThanOrEqual(1);
    expect(side.x + side.width).toBeLessThanOrEqual(box.x);
  } else {
    await expect(sidebar).toBeHidden();
    await expect(picker).toBeVisible();
    await expect(picker).toHaveValue('terms');
    expect(over.down, 'the page scrolls').toBeGreaterThan(0);
    const term = await terms.getByRole('button', { name: 'Camber', exact: true }).boundingBox();
    expect(Math.abs(fig.y - (term.y + term.height)), 'the picture is under its term').toBeLessThan(16);
    expect(fig.x).toBeGreaterThanOrEqual(box.x);
    expect(fig.x + fig.width).toBeLessThanOrEqual(box.x + box.width);
  }
  errors.check();
});

// Settings opens from the navbar's gear on every page, never from the dock; the bar's controls (page links, Profiles,
// the gear, the theme switch) are one height.
for (const hash of ['suspension', 'frame', 'drivetrain', 'simulation', 'resources']) {
  test(`${hash} page: one Settings gear, in the navbar, the same height as the navbar's other controls`, async ({ page }) => {
    await open(page, hash);
    const settings = page.getByRole('button', { name: 'Settings', exact: true });
    await expect(settings).toHaveCount(1);
    await expect(page.locator('.navbar').getByRole('button', { name: 'Settings', exact: true })).toBeVisible();
    const heights = await page.locator('.navbar__links a, .navbar__end > .btn, .navbar__end > .seg').evaluateAll((els) =>
      els.filter((el) => el.getClientRects().length).map((el) => [el.textContent.trim() || el.getAttribute('aria-label'), Math.round(el.getBoundingClientRect().height)]));
    expect(heights.length).toBeGreaterThan(5);
    const gear = await settings.evaluate((el) => Math.round(el.getBoundingClientRect().height));
    for (const [name, h] of heights) expect(h, name).toBe(gear);
  });
}

test('suspension page shows every section and the default results', async ({ page }) => {
  await open(page);
  for (const id of ['sec-travel', 'sec-ride', 'sec-geo']) await expect(page.locator(`#${id}`)).toBeVisible();
  await expect(page.locator('#sec-loads')).toHaveCount(0); // link loads are on Simulation only
  // Default design numbers from CLAUDE.md, as the readouts show them.
  const row = (name) => page.locator('#sec-geo tr', { hasText: name });
  await expect(row('Width (in), 64 max')).toContainText('62.4');
  await expect(row('Total wheel travel (in)')).toContainText('10.3');
  await expect(row('Total wheel travel (in)')).toContainText('12.0');
});

// Travel curves (2 × 2) beside Geometry on wide screens, the same height, with Ride and roll's row of four under both;
// narrower, the sections stack: Travel curves, Ride and roll, Geometry.
test('the suspension page\'s curves: beside Geometry and in a row under it on wide screens, stacked otherwise', async ({ page }) => {
  await open(page);
  const box = (id) => page.locator(`#${id}`).boundingBox();
  const [travel, ride, geo] = [await box('sec-travel'), await box('sec-ride'), await box('sec-geo')];
  const tiles = await page.locator('#sec-ride .curve-tile').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
  expect(tiles).toHaveLength(4);
  if (page.viewportSize().width >= 1800) {
    expect(travel.x).toBeGreaterThan(geo.x + geo.width - 1);
    expect(Math.abs(travel.height - geo.height)).toBeLessThanOrEqual(1);
    expect(ride.y).toBeGreaterThan(geo.y + geo.height - 1);
    expect(Math.abs(ride.x - geo.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(ride.x + ride.width - (travel.x + travel.width))).toBeLessThanOrEqual(1);
    expect(new Set(tiles).size, 'one row of four').toBe(1);
  } else {
    expect(ride.y).toBeGreaterThan(travel.y + travel.height - 1);
    expect(geo.y).toBeGreaterThan(ride.y + ride.height - 1);
  }
});

// On wide screens Suspension's and Simulation's first rows are Drivetrain's frame (two equal columns, the same gap; on
// Suspension the same height too), and every page title sits at the same height under the two-row navbar, so a page
// change between them keeps the layout in place.
test('Suspension and Simulation are laid out in Drivetrain\'s frame on wide screens', async ({ page }) => {
  test.skip(page.viewportSize().width < 1800, 'the pages stack their sections');
  const row = async (hash, ids) => {
    await open(page, hash);
    const all = ['.page__head', ...ids.map((id) => `#${id}`)].map((s) => page.locator(s).first());
    for (const el of all) await expect(el).toBeVisible(); // past the page transition
    return Promise.all(all.map((el) => el.boundingBox()));
  };
  const [driveHead, gears, performance] = await row('drivetrain', ['drive-gears', 'drive-performance']);
  for (const [hash, ids, keys] of [
    ['suspension', ['sec-geo', 'sec-travel'], ['x', 'y', 'width', 'height']],
    ['simulation', ['sec-vehicle', 'sec-sims'], ['x', 'y', 'width']],
  ]) {
    const [head, left, right] = await row(hash, ids);
    expect(Math.abs(head.y - driveHead.y), `${hash} title`).toBeLessThanOrEqual(1);
    for (const [s, d, name] of [[left, gears, 'left'], [right, performance, 'right']]) {
      for (const k of keys) expect(Math.abs(s[k] - d[k]), `${hash} ${name} column ${k}`).toBeLessThanOrEqual(1);
    }
  }
});

// Simulation's navbar row links to its sections, as the design pages' do.
test('Simulation\'s section links open its sections', async ({ page }) => {
  test.skip(page.viewportSize().width <= 760, 'phones have no section row');
  await open(page, 'simulation');
  const nav = page.getByRole('navigation', { name: 'Simulation sections' });
  await expect(nav.getByRole('link')).toHaveText(['Vehicle response', 'Suspension response', 'Speed and powertrain', 'Link loads']);
  await nav.getByRole('link', { name: 'Link loads' }).click();
  await expect(page).toHaveURL(/#sec-loads$/);
  await expect(page.locator('#sec-loads .section__head')).toBeInViewport();
  await expect(page.locator('.simulation-page')).toBeVisible();
});

for (const hash of ['simulation']) {
  test(`the ${hash} page's dock stays inside the window`, async ({ page }) => {
    await open(page, hash);
    const dock = page.getByRole('toolbar', { name: 'Global scenario' });
    await expect(dock).toBeVisible();
    const box = await dock.boundingBox(), vw = page.viewportSize().width;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(vw);
  });
}

// The Whole car title row: the view picker (and on Suspension, Geometry's Whole car / 2D switch) on the title's line,
// centred on it, not hanging below it like a second row. On a phone, the title and the switch share the first line and
// the picker has the next.
for (const hash of ['simulation', 'suspension']) {
  test(`the ${hash} page's Whole car view picker is in the title row`, async ({ page }) => {
    await open(page, hash);
    const head = page.locator('.car-view > .tile__head');
    const mid = async (loc) => { const b = await loc.boundingBox(); return b.y + b.height / 2; };
    // how far a control's middle is below the title's; polled, because the row settles after the page opens (it was
    // read 14.5 px off right after opening)
    const below = async (loc) => (await mid(loc)) - (await mid(head.locator('.tile__title h3')));
    const picker = head.getByRole('group', { name: 'View', exact: true });
    const phone = page.viewportSize().width < 600;
    if (hash === 'suspension') await expect.poll(async () => Math.abs(await below(head.getByRole('group', { name: 'Geometry view' })))).toBeLessThanOrEqual(1);
    if (phone && hash === 'suspension') await expect.poll(() => below(picker)).toBeGreaterThan(20);
    else await expect.poll(async () => Math.abs(await below(picker))).toBeLessThanOrEqual(1);
  });
}

test('powered simulation views have usable widths with and without the settings drawer', async ({ page }) => {
  await open(page, 'simulation');
  await page.getByRole('button', { name: 'Acceleration', exact: true }).click();
  const widths = async () => {
    for (const tile of await page.locator('.simulation-views > .tile').all()) {
      const box = await tile.boundingBox();
      expect(box.width).toBeGreaterThan(260);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width);
    }
    const car = await page.locator('.simulation-views .car-view').boundingBox();
    // stacked (one column) the car stays short; beside the charts (1800+ px available) it spans their rows
    const columns = await page.locator('.simulation-side').evaluate((e) => getComputedStyle(e).display !== 'contents');
    if (!columns) expect(car.height).toBeLessThanOrEqual(380);
    const canvas = await page.locator('.simulation-views .car-view canvas').first().boundingBox();
    expect(canvas.height).toBeGreaterThan(150);
    expect(canvas.y + canvas.height).toBeLessThan(car.y + car.height);
  };
  await widths();
  expect(await page.locator('#sec-loads .load-range').evaluateAll(ranges => ranges.every(range => range.scrollWidth <= range.clientWidth))).toBe(true);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await widths();
});

test('simulation car fits a 14-inch laptop viewport', async ({ page }) => {
  await page.setViewportSize({ width: 1512, height: 800 });
  await open(page, 'simulation');
  for (const name of ['Drop', 'Acceleration']) {
    await page.getByRole('button', { name, exact: true }).click();
    const car = await page.locator('.simulation-views .car-view').boundingBox();
    expect(car.height).toBeLessThanOrEqual(320);
    expect(car.y + car.height).toBeLessThan(600);
  }
});

test('simulation fits a large monitor: views lined up with the rows of charts, all of them in the window', async ({ page }) => {
  // a 32-inch monitor (a 1300 px window, plots two to a row): the car beside the first three rows, the powertrain
  // beside the last, every row above the dock; a 4K screen (four to a row): the car beside the suspension response,
  // the powertrain beside its own plots
  for (const [vw, vh, carRows] of [[2560, 1300, [0, 2]], [3840, 2160, [0, 0]]]) {
    await page.setViewportSize({ width: vw, height: vh });
    await open(page, 'simulation');
    const box = (s) => page.locator(s).first().boundingBox();
    // the page and the navbar span the window, not the 1440 / 2800 px column of the other pages
    expect((await box('.navbar')).width).toBeGreaterThan(vw - 60);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(vw);
    for (const name of ['Drop', 'Acceleration']) {
      await page.getByRole('button', { name, exact: true }).click();
      await expect(async () => {
        const side = await box('.simulation-side'), main = await box('.simulation-main');
        expect(side.x + side.width).toBeLessThan(main.x); // the views on the left, the charts on the right
        expect(main.x + main.width).toBeGreaterThan(vw - 40);
        // the eight plots are one size, in rows (tops, in order)
        const charts = await page.locator('#sec-sims .tile, #drive-sims .tile').evaluateAll((all) => all.map((t) => t.getBoundingClientRect().toJSON()));
        expect(charts).toHaveLength(8);
        expect(Math.max(...charts.map((c) => c.height)) - Math.min(...charts.map((c) => c.height))).toBeLessThanOrEqual(1);
        const rows = [...new Set(charts.map((c) => Math.round(c.top)))].map((top) => charts.find((c) => Math.round(c.top) === top));
        const car = await box('.simulation-views .car-view'), power = await box('.simulation-views > .tile:last-child');
        const near = (a, b) => expect(Math.abs(a - b)).toBeLessThanOrEqual(1);
        near(car.y, rows[carRows[0]].top);
        near(car.y + car.height, rows[carRows[1]].bottom);
        near(power.y, rows.at(-1).top);
        near(power.y + power.height, rows.at(-1).bottom);
        expect(car.height).toBeGreaterThan(280);
        // all of it in the window, above the dock, without scrolling
        expect(rows.at(-1).bottom).toBeLessThan((await box('.dock')).y);
      }).toPass();
    }
  }
});

test('link loads show front and rear together: rows of two, one row of four on the widest screens', async ({ page }) => {
  for (const [width, perRow] of [[390, 1], [1440, 2], [1900, 2], [2100, 2], [2250, 4], [3840, 4]]) {
    await page.setViewportSize({ width, height: 1100 });
    await open(page, 'simulation');
    const tiles = page.locator('#sec-loads .bento > .tile');
    await expect(tiles).toHaveCount(4);
    await expect(page.getByRole('table', { name: 'Front link loads' })).toBeVisible();
    await expect(page.getByRole('table', { name: 'Rear link loads' })).toBeVisible();
    await expect(async () => {
      const tops = await tiles.evaluateAll((all) => all.map((t) => Math.round(t.getBoundingClientRect().top)));
      expect(tops.filter((top) => top === tops[0]).length, `tiles in the first row at ${width} px`).toBe(perRow);
      // the tables fit their tiles, ranges included, without scrolling sideways
      const scroll = await page.locator('#sec-loads .table-wrap').evaluateAll((all) => all.map((w) => w.scrollWidth - w.clientWidth));
      if (width > 390) expect(scroll.every((d) => d <= 1), `tables scroll sideways at ${width} px`).toBe(true);
      if (perRow === 4) {
        // one row: under both columns, the whole width of the page, and each (min, max) range on one line
        const section = await page.locator('#sec-loads').boundingBox(), main = await page.locator('.simulation-main').boundingBox();
        expect(section.width).toBeGreaterThan(width - 80);
        expect(section.y).toBeGreaterThan(main.y + main.height - 1);
        const ranges = page.locator('#sec-loads .load-range');
        const wrapped = await ranges.evaluateAll((all) => all.filter((r) => r.getBoundingClientRect().height > 20).length);
        expect(wrapped, `ranges wrapped at ${width} px`).toBe(0);
        const spilled = await ranges.evaluateAll((all) => all.filter((r) => r.scrollWidth > r.clientWidth).length);
        expect(spilled, `ranges spill out of their cells at ${width} px`).toBe(0);
      }
      if (width >= 1900) {
        // the car's column stops above the link loads, never over them
        await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
        await expect(async () => {
          const side = await page.locator('.simulation-side').boundingBox(), loads = await page.locator('#sec-loads').boundingBox();
          expect(side.y + side.height).toBeLessThanOrEqual(loads.y);
        }).toPass();
      }
    }).toPass();
  }
});
