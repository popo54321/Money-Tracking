// Finds things drawn on top of each other, touching, cut off, or hidden under the bar at the bottom, on every page.
//   npm run check:layout   (about a minute; CHROME=/path/to/chrome when Playwright's own browser isn't there)
// POPUPS=1 also presses every button and looks at each pop-up that opens (slower)
// SKINS=space,dino,soft  SIZES=320,412,1280  ZOOM=1,1.3 (larger letters, as in Android's settings)   WHO=busy,new  PICS=/tmp/pics (a picture of each page with a fault)
const fs = require('fs');
const http = require('http');
const path = require('path');
const { chromium } = require('playwright-core');
const list = (k, d) => (process.env[k] || d).split(',');
const SKINS = list('SKINS', 'financial,space');
const SIZES = list('SIZES', '320,412,1280').map(Number);
const ZOOMS = list('ZOOM', '1,1.3').map(Number);
const WHOS = list('WHO', 'busy');
const POPUPS = process.env.POPUPS === '1';
const PICS = process.env.PICS;
const DIST = path.join(__dirname, '../../dist-proto');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };

// Runs inside the page. Returns one line per fault.
function look() {
  const out = new Set();
  const name = (e) => {
    const t = (e.getAttribute('aria-label') || e.innerText || e.placeholder || '').replace(/\s+/g, ' ').trim().slice(0, 28);
    return `${e.tagName.toLowerCase()}.${String(e.className?.baseVal ?? e.className).trim().replace(/\s+/g, '.')}"${t}"`;
  };
  const sheet = [...document.querySelectorAll('.sheet')].pop();
  const root = sheet || document.querySelector('#root');
  const seen = (e) => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const clear = (c) => c === 'transparent' || /,\s*0\)$/.test(c) || /\/ 0\)$/.test(c);
  // a solid ring (box-shadow with no blur) is part of what the eye sees as the button
  const ring = (cs) => {
    const m = [...cs.boxShadow.matchAll(/(-?[\d.]+)px (-?[\d.]+)px (-?[\d.]+)px (-?[\d.]+)px(?! inset)/g)].filter((x) => +x[3] === 0);
    return Math.max(0, ...m.map((x) => +x[4]));
  };
  // the part of a box its scrolling parents let through
  const box = (r, e, self) => {
    let [l, t, R, b] = [r.left, r.top, r.right, r.bottom];
    for (let p = self ? e : e.parentElement; p && p !== document.body; p = p.parentElement) {
      const c = getComputedStyle(p);
      if (c.overflowX === 'visible' && c.overflowY === 'visible') continue;
      const q = p.getBoundingClientRect();
      [l, t, R, b] = [Math.max(l, q.left), Math.max(t, q.top), Math.min(R, q.right), Math.min(b, q.bottom)];
    }
    return { l, t, r: R, b };
  };
  // fixed and sticky parts float over the page on purpose, so they are only compared with themselves
  const layer = (e) => {
    for (let p = e; p && p !== root; p = p.parentElement) if (/fixed|sticky/.test(getComputedStyle(p).position)) return p;
    return root;
  };
  const all = [...root.querySelectorAll('*')].filter((e) => !e.closest('svg') && seen(e));
  const boxes = [];
  const texts = [];
  for (const e of all) {
    const cs = getComputedStyle(e);
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const deco = e.closest('.sparkle, .mascot, [aria-hidden=true]');
    const painted = !clear(cs.backgroundColor) || cs.backgroundImage !== 'none' || parseFloat(cs.borderTopWidth) > 0;
    const control = e.matches('button, input, select, textarea, a');
    if ((painted || control) && !deco && cs.pointerEvents !== 'none') {
      const b = box(r, e);
      const g = painted ? ring(cs) : 0;
      if (b.r > b.l && b.b > b.t) boxes.push({ e, l: b.l - g, t: b.t - g, r: b.r + g, b: b.b + g, painted, control, lay: layer(e) });
    }
    for (const n of e.childNodes) {
      if (n.nodeType !== 3 || !n.data.trim()) continue;
      const g = document.createRange();
      g.selectNodeContents(n);
      for (const q of g.getClientRects()) {
        const b = box(q, e, true);
        if (q.width < 2 || b.r - b.l < 2 || b.b - b.t < 2) continue;
        // letters are shorter than their line
        const trim = Math.max(0, (q.height - parseFloat(cs.fontSize)) / 2) + 1;
        texts.push({ e, l: b.l, t: b.t + trim, r: b.r, b: b.b - trim, deco, lay: layer(e) });
        if (q.right > innerWidth + 1 && b.r > innerWidth + 1) out.add(`off the screen: ${name(e)}`);
      }
      // words cut short. Page titles and account names in a picker may end in “…”: people can name them at any length
      if (e.tagName !== 'H1' && e.className && e.scrollWidth > e.clientWidth + 1 && /hidden|clip/.test(cs.overflowX) && e.clientWidth) out.add(`cut short: ${name(e)}`);
    }
  }
  // words that reach outside the button or box they are in
  for (const a of texts) {
    const p = boxes.filter((b) => b.painted && b.e.contains(a.e) && !/inline$/.test(getComputedStyle(b.e).display)).pop();
    if (!p || p.lay !== a.lay) continue;
    const o = Math.max(p.l - a.l, a.r - p.r, p.t - a.t, a.b - p.b);
    if (o > 1) out.add(`words outside their box (${Math.round(o)}): ${name(a.e)}`);
  }
  const apart = (a, b) => a.e.contains(b.e) || b.e.contains(a.e);
  const over = (a, b) => [Math.min(a.r, b.r) - Math.max(a.l, b.l), Math.min(a.b, b.b) - Math.max(a.t, b.t)];
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const [a, b] = [boxes[i], boxes[j]];
      if (a.lay !== b.lay || apart(a, b)) continue;
      const [x, y] = over(a, b);
      if (x > 1 && y > 1) out.add(`${a.e.closest('.tabbar') ? '@' : ''}on top of each other (${Math.round(x)}x${Math.round(y)}): ${name(a.e)} | ${name(b.e)}`);
      else if (a.painted && b.painted && a.control && b.control && x > -3 && y > 8 && !a.e.closest('.seg, .list, .card .row')) out.add(`${a.e.closest('.tabbar') ? '@' : ''}touching sideways (${x.toFixed(1)}): ${name(a.e)} | ${name(b.e)}`);
      // two round-cornered boxes with no air between them, one above the other
      else if (a.painted && b.painted && x > 8 && y > -2 && a.e.parentElement === b.e.parentElement && [a, b].every((k) => parseFloat(getComputedStyle(k.e).borderTopLeftRadius) > 4)) out.add(`touching, one above the other (${y.toFixed(1)}): ${name(a.e)} | ${name(b.e)}`);
    }
  for (let i = 0; i < texts.length; i++) {
    const a = texts[i];
    for (let j = i + 1; j < texts.length; j++) {
      const b = texts[j];
      if (a.lay !== b.lay || a.e === b.e) continue;
      const [x, y] = over(a, b);
      if (x > 1 && y > 1) out.add(`words over words (${Math.round(x)}x${Math.round(y)}): ${name(a.e)} | ${name(b.e)}`);
    }
    for (const b of boxes) {
      if (a.lay !== b.lay || apart(a, b) || !b.painted || a.deco) continue;
      const [x, y] = over(a, b);
      if (x > 1 && y > 1) out.add(`words under a box (${Math.round(x)}x${Math.round(y)}): ${name(a.e)} | ${name(b.e)}`);
    }
  }
  // words against a drawn character or other decoration
  for (const d of all.filter((e) => e.matches('.sparkle, .mascot'))) {
    const q = d.getBoundingClientRect();
    const D = { e: d, l: q.left, t: q.top, r: q.right, b: q.bottom };
    for (const a of texts) {
      if (d.contains(a.e) || a.lay !== layer(d)) continue;
      const [x, y] = over(a, D);
      if (x > 2 && y > 2) out.add(`words over a picture (${Math.round(x)}x${Math.round(y)}): ${name(a.e)}`);
    }
  }
  if (document.documentElement.scrollWidth > innerWidth + 1) out.add(`page moves sideways by ${document.documentElement.scrollWidth - innerWidth}`);
  // scrolled to the end, nothing may stay under the bar
  const bar = document.querySelector('.tabbar-inner');
  if (bar && !sheet && !document.querySelector('.wide')) {
    const was = scrollY;
    scrollTo(0, 1e6);
    const top = Math.min(bar.getBoundingClientRect().top, document.querySelector('.tab-add').getBoundingClientRect().top - 3);
    for (const e of document.querySelectorAll('.page *')) {
      if (!seen(e) || layer(e) !== root) continue;
      const q = e.getBoundingClientRect();
      if (q.height && q.bottom > top + 1 && (e.matches('button,input,select') || [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()))) out.add(`stuck under the bottom bar: ${name(e)}`);
    }
    scrollTo(0, was);
  }
  return [...out];
}

(async () => {
  const server = http.createServer((q, s) => {
    const f = path.join(DIST, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
    if (!f.startsWith(DIST) || !fs.existsSync(f)) return s.writeHead(404).end();
    s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(s);
  });
  await new Promise((ok) => server.listen(0, ok));
  const url = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const found = new Map();
  let looks = 0;
  let opened = 0;
  const one = async (who, size, zoom, skin) => {
    const c = await browser.newContext({ viewport: { width: size, height: size < 900 ? 851 : 900 }, hasTouch: size < 900, reducedMotion: 'reduce' });
    const p = await c.newPage();
    p.setDefaultTimeout(2000);
    const where = `${who} ${size}px x${zoom} ${skin}`;
    const add = (pageName, line) => {
      // the bar is the same on every page: say it once
      if (line[0] === '@') [pageName, line] = ['bottom bar', line.slice(1)];
      const k = `${pageName}: ${line.replace(/\(.*?\)/, '')}`;
      found.set(k, [...(found.get(k) || []), `${where} ${(line.match(/\((.*?)\)/) || [])[1] || ''}`.trim()]);
    };
    p.on('pageerror', (e) => add('error', e.message));
    await p.goto(url);
    await p.waitForSelector('.topbar');
    await p.evaluate(() => document.fonts.ready);
    // Android's larger text setting makes every letter bigger and leaves the boxes alone
    if (zoom !== 1)
      await p.evaluate((z) => {
        const go = (rules) => {
          for (const r of rules) {
            const m = r.style && /^([\d.]+)px$/.exec(r.style.fontSize);
            if (m) r.style.setProperty('font-size', `${m[1] * z}px`, r.style.getPropertyPriority('font-size'));
            if (r.cssRules) go(r.cssRules);
          }
        };
        for (const f of document.styleSheets) go(f.cssRules);
      }, zoom);
    const settle = () => p.waitForTimeout(120);
    const check = async (n) => {
      await settle();
      looks++;
      const r = await p.evaluate(look);
      r.forEach((l) => add(n, l));
      if (PICS && (r.length || process.env.ALL)) {
        fs.mkdirSync(PICS, { recursive: true });
        await p.screenshot({ path: `${PICS}/${skin}-${size}-${zoom}-${who}-${n.replace(/\W+/g, '_')}.png` });
      }
    };
    // a page, then each of its tabs
    const popups = async (n, open, i) => {
      const back = async () => {
        await open();
        if (i) await p.locator('.ptabs button').nth(i).click();
        await settle();
      };
      const sel = `${i === undefined ? '' : '.pane:not([hidden]) '}button:visible`;
      const names = await p.locator('.page').locator(sel).evaluateAll((es) => es.map((e) => (e.getAttribute('aria-label') || e.innerText).replace(/\s+/g, ' ').trim()));
      const done = new Set();
      for (let k = 0; k < names.length; k++) {
        // rows of one list open the same pop-up, and some buttons leave the page or the app
        const kind = names[k].replace(/[\d.,฿]+/g, '#');
        if (done.has(kind) || done.size > 30 || /leave|erase|export|share|download|backup|tour|guide/i.test(kind)) continue;
        done.add(kind);
        try {
          await p.locator('.page').locator(sel).nth(k).click({ timeout: 700 });
          await settle();
          if (await p.locator('.sheet').count()) {
            await check(`${n} > ${kind.slice(0, 30)}`);
            opened++;
            for (let c = 0; c < 4 && (await p.locator('.sheet').count()); c++) {
              await p.locator('.sheet').last().locator('.sheet-head button').last().click();
              await settle();
            }
          }
        } catch {
          // covered or gone after an earlier press: the next one starts afresh
        }
        try {
          await back();
        } catch {
          return add('could not go back', `${n} after ${kind}`);
        }
      }
    };
    const page = async (n, open) => {
      await check(n);
      const tabs = p.locator('.ptabs button');
      const k = await tabs.count();
      for (let i = 1; i < k; i++) {
        await tabs.nth(i).click();
        await check(`${n} tab ${i + 1}`);
        if (POPUPS && open) await popups(`${n} tab ${i + 1}`, open, i);
      }
      if (k > 1) await tabs.nth(0).click();
      if (POPUPS && open) await popups(n, open, k > 1 ? 0 : undefined);
    };
    const step = async (n, f) => {
      try {
        await f();
      } catch (e) {
        add('could not open', `${n}: ${String(e.message).split('\n')[0]}`);
      }
    };
    const tab = async (n) => {
      // pages such as Add entry have no bar: go back first
      for (let i = 0; i < 4 && !(await p.locator('.tabbar').count()); i++) {
        await p.locator('[aria-label=Back]').last().click();
        await settle();
      }
      await p.locator(`.tabbar [data-tour="tab-${n}"]`).click();
    };
    const tile = async (k) => {
      await tab('more');
      await p.locator(`.page [data-tour="tile-${k}"]`).click();
    };
    if (who === 'new') {
      await p.click('.pbar >> text=Empty');
      await p.waitForTimeout(700);
    }
    await step('look', async () => {
      await p.evaluate((s) => window.mtLook(s), skin === 'soft' ? { skin: 'financial', softLook: true } : { skin, softLook: false });
      await p.waitForTimeout(250);
    });
    await step('home', async () => (await tab('home'), await page('home', () => tab('home'))));
    await step('entry', async () => {
      await p.click('.tab-add');
      await page('entry', async () => (await tab('home'), await p.click('.tab-add')));
      for (const k of ['Income', 'Move']) {
        await p.locator('.page .seg button', { hasText: k }).first().click();
        await check(`entry ${k}`);
      }
      await p.click('[aria-label=Back]');
    });
    await step('accounts', async () => (await tab('accounts'), await page('accounts', () => tab('accounts'))));
    if (who === 'busy')
      for (const [n, t] of [['account', 'Kbank'], ['card', 'Visa card'], ['fund', 'S&P']])
        await step(n, async () => {
          const open = async () => {
            await tab('accounts');
            await p.locator(`.row:has-text("${t}")`).first().click();
          };
          const edit = async () => (await open(), await p.click('[aria-label="Edit account"]'));
          await open();
          await page(n, open);
          await edit();
          await page(`${n} edit`, edit);
        });
    await step('summary', async () => {
      await tab('summary');
      await page('summary', () => tab('summary'));
      for (const k of ['Year', 'Dates', 'Month']) {
        await p.locator('.page .seg button', { hasText: k }).first().click();
        await check(`summary ${k}`);
      }
    });
    await step('more', async () => (await tab('more'), await page('more')));
    for (const k of ['recurring', 'bills', 'trips', 'debts', 'budget', 'goals', 'wealth', 'household', 'convert', 'entries', 'categories', 'settings'])
      await step(k, async () => (await tile(k), await page(k, () => tile(k))));
    if (who === 'busy')
      for (const k of ['bills', 'trips', 'debts'])
        await step(`${k} item`, async () => {
          const open = async () => {
            await tile(k);
            await p.locator('.page .list .row').first().click();
          };
          await open();
          await page(`${k} item`, open);
        });
    await c.close();
  };
  const jobs = WHOS.flatMap((w) => SIZES.flatMap((s) => ZOOMS.flatMap((z) => SKINS.map((k) => [w, s, z, k]))));
  // with nothing chosen, every theme gets a turn on an ordinary phone, and so does somebody who has just started
  if (!['SKINS', 'SIZES', 'ZOOM', 'WHO'].some((k) => process.env[k])) {
    for (const k of ['financial', 'queenbee', 'fantasy', 'dino', 'wildlife', 'space', 'soft']) jobs.push(['busy', 360, 1, k]);
    jobs.push(['busy', 360, 1.3, 'financial'], ['new', 360, 1, 'space'], ['new', 320, 1.3, 'financial']);
  }
  await Promise.all([1, 2, 3, 4].map(async () => { while (jobs.length) await one(...jobs.shift()); }));
  for (const [k, v] of [...found].sort()) console.log(`${k}\n      ${v.length}x: ${v.slice(0, 3).join(' · ')}`);
  console.log(`\n${looks} looks, ${opened} pop-ups, ${found.size} kinds of fault`);
  await browser.close();
  server.close();
  process.exit(found.size ? 1 : 0);
})();
