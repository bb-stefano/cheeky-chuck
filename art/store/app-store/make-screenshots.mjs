// App Store screenshots of Cheeky Chuck, rendered from the web build (site/play) in headless Chrome.
//
// Run from the repo root, with the site served on port 4181 (any static server for site/ will do):
//   python3 -m http.server 4181 --directory site &
//   node art/store/app-store/make-screenshots.mjs            # both sets, one after the other (about 9 min each)
//   node art/store/app-store/make-screenshots.mjs iphone     # or: ipad
// Needs Google Chrome (playwright-core drives it, channel "chrome"). Writes, numbered in this order:
//   iphone-NN-<scene>.png  1206x2622 (iPhone 6.3": 402x874 points at 3x)
//   ipad-NN-<scene>.png    2064x2752 (iPad 13": 1032x1376 points at 2x)
//   01 meet-chuck           Chuck at home, idle
//   02 cheeky-laugh         annoyed, he plays a prank on you and bursts out laughing
//   03 feeling-sick         in the desert, after a shake
//   04 shake-him-dizzy      shaking the phone: he flies about, dizzy (desert)
//   05 falls-on-the-screen  phone turned face down: he lands on the glass, the ceiling fan behind him
//   06 kick-his-foot        double tap on his foot
//   07 blow-him-up          two fingers spread on his belly blow him up like a balloon
// (01-05 are the moments of the Google Play screenshots, art/store/screenshot-1..5.png.) The prank (02) is the
// game's own random pick, so when a scene is missed the device plays another game (up to three in all) for it.
// A scene still missing after that is left out and the next ones move up: check both sets have the same list.
// Options: BASE_URL=http://host:port (default http://localhost:4181); KEEP=1 also keeps every candidate frame in
// art/store/app-store/.frames/<device>/ (to pick another moment by hand); OUT_DIR=<dir> writes there instead.
//
// How it plays: a fresh browser profile per device, so it is a first game (home screen, three intro pages,
// "Ready? Go!"); sound muted; the network limited to the local server (no analytics events leave the machine);
// the calendar pinned to a plain mid-November morning (no Christmas or Valentine's scene, no cuckoo clock on the
// hour); and the phone's motion sensor faked with DeviceMotionEvents, which index.html turns into window.ccMotion,
// so tilting, turning face down and shaking are the game's own accelerometer reactions. Touches go through CDP,
// so taps, double taps, drags and two-finger spreads arrive as real touches.
// The game opens each animation frame's picture from its (Emscripten) file system as it draws it, so a hook on
// FS.open tells which animation and frame is on screen: every picture is taken on a chosen frame, not after a
// guessed delay. Chuck is found on screen by the colour of his hair, so gestures land on him wherever he wanders,
// and a swipe across his legs walks him back to the middle. Ten discoveries (the stars) unlock the desert, so the
// run plays ten different reactions before the desert scenes. The "Stuck? Let me help you out" hint dialog and the
// "new environment" dialog are closed whenever they show up. Nothing in the game or the site is changed.
//
// On the iPad the web build keeps its canvas at the 320x693 shape of build.settings' defaultView, so the
// pictures have wide black bands left and right: that is how the web build looks in a 1032x1376 window. On the
// iPhone the canvas is 402x870 in 402x874, and the 2-point black strips above and below are scaled away (0.5%).
import {chromium} from 'playwright-core';
import {mkdirSync, readdirSync, unlinkSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const OUT = process.env.OUT_DIR || dirname(fileURLToPath(import.meta.url));
const BASE = (process.env.BASE_URL || 'http://localhost:4181').replace(/\/$/, '');
const KEEP = !!process.env.KEEP;
const DEVICES = {
  iphone: {viewport: {width: 402, height: 874}, deviceScaleFactor: 3, size: [1206, 2622]},  // iPhone 6.3"
  ipad: {viewport: {width: 1032, height: 1376}, deviceScaleFactor: 2, size: [2064, 2752]},  // iPad 13"
};
const ORDER = ['meet-chuck', 'cheeky-laugh', 'feeling-sick', 'shake-him-dizzy', 'falls-on-the-screen', 'kick-his-foot', 'blow-him-up'];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function run(name, have = {}) {
  const dev = DEVICES[name];
  const {width: W, height: H} = dev.viewport;
  const browser = await chromium.launch({channel: 'chrome', headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required']});
  const ctx = await browser.newContext({viewport: dev.viewport, deviceScaleFactor: dev.deviceScaleFactor, isMobile: true, hasTouch: true});
  const local = new URL(BASE).host;
  await ctx.route('**/*', r => {
    const u = new URL(r.request().url());
    return u.host === local || u.protocol === 'data:' || u.protocol === 'blob:' ? r.continue() : r.abort();
  });
  await ctx.addInitScript(() => {
    // calendar: 15 Nov 2026 10:20 when the page opens, then the real clock runs on
    const D = Date, off = new D(2026, 10, 15, 10, 20, 0).getTime() - D.now();
    class PinnedDate extends D {
      constructor(...a) { if (a.length === 0) super(D.now() + off); else super(...a); }
      static now() { return D.now() + off; }
    }
    window.Date = PinnedDate;
    // motion sensor at 50 Hz, in Solar2D's convention (g units; phone upright in portrait: y = -1; face up: z = -1).
    // index.html (Android branch) divides the browser's m/s^2 by -9.81, hence the sign here.
    window.__g = {x: 0, y: -1, z: 0};
    if (typeof DeviceMotionEvent === 'function') setInterval(() => {
      const g = window.__g;
      window.dispatchEvent(new DeviceMotionEvent('devicemotion', {accelerationIncludingGravity: {x: -9.81 * g.x, y: -9.81 * g.y, z: -9.81 * g.z}}));
    }, 20);
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => log('page error:', e.message));
  const cdp = await ctx.newCDPSession(page);

  // ---- geometry: the game's 320x480 content, letterboxed (scale "letterbox") into the canvas. The web runtime
  // keeps the canvas at the 320x693 shape of build.settings' defaultView, centred in the window (set once loaded).
  let s, ox, oy, screenBottom, cv;
  const c = (x, y) => [ox + x * s, oy + y * s];
  async function measure() {
    cv = await page.evaluate(() => document.getElementById('canvas').getBoundingClientRect().toJSON());
    s = Math.min(cv.width / 320, cv.height / 480);
    ox = cv.x + (cv.width - 320 * s) / 2; oy = cv.y + (cv.height - 480 * s) / 2;
    screenBottom = (cv.y + cv.height - oy) / s;  // content y of the canvas's bottom edge
    log(`  canvas ${cv.width}x${cv.height} at ${cv.x},${cv.y} in a ${W}x${H} window`);
  }

  // ---- touches
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: pts.map(([x, y], id) => ({x, y, id}))});
  async function tap([x, y], ms = 50) { await touch('touchStart', [[x, y]]); await sleep(ms); await touch('touchEnd', []); }
  async function doubleTap(p) { await tap(p); await sleep(90); await tap(p); }
  async function drag(path, stepMs = 20) {
    await touch('touchStart', [path[0]]);
    for (const p of path.slice(1)) { await sleep(stepMs); await touch('touchMove', [p]); }
    await sleep(stepMs); await touch('touchEnd', []);
  }
  async function pinch([a0, a1], [b0, b1], n = 20, hold = 600) {  // two fingers, content coordinates
    const at = (p, q, t) => c(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t);
    await touch('touchStart', [c(...a0), c(...b0)]);
    for (let i = 1; i <= n; i++) { await sleep(25); await touch('touchMove', [at(a0, a1, i / n), at(b0, b1, i / n)]); }
    await sleep(hold); await touch('touchEnd', []);
  }
  const line = (a, b, n) => Array.from({length: n + 1}, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]);

  // ---- motion
  const tilt = (x, y, z) => page.evaluate(g => { window.__g = g; }, {x, y, z});
  const upright = () => tilt(0, -1, 0);
  async function startShaking(amp = 2.5) {
    await page.evaluate(a => {
      let t = 0;
      window.__shake = setInterval(() => { t++; const k = t % 2 ? 1 : -1; window.__g = {x: k * a, y: -1 + k * a * 0.6, z: 0}; }, 60);
    }, amp);
  }
  const stopShaking = () => page.evaluate(() => { clearInterval(window.__shake); window.__g = {x: 0, y: -1, z: 0}; });

  // ---- what the game is drawing: every picture it opens, in order
  const hookFiles = () => page.evaluate(() => {
    window.__files = [];
    const open = FS.open;
    FS.open = function (p, ...a) {
      if (typeof p === 'string' && /\.(png|jpg)$/.test(p) && !p.includes('@4x')) {  // (@4x: looked up first, never there)
        const L = window.__files, n = p.replace(/^.*\//, '').replace(/\.(png|jpg)$/, '');
        if (L[L.length - 1] !== n) L.push(n);
      }
      return open.call(this, p, ...a);
    };
  });
  const mark = () => page.evaluate(() => { window.__mark = window.__files.length; return window.__mark; });
  // waits until a picture whose name contains one of `parts` has been opened since the last mark()
  async function waitFor(parts, ms, since) {
    parts = [].concat(parts);
    try {
      await page.waitForFunction(([q, since]) => window.__files.slice(since ?? window.__mark ?? 0).some(f => q.some(p => f.includes(p))), [parts, since], {timeout: ms, polling: 30});
      return true;
    } catch { return false; }
  }

  // ---- reading the screen: decode a screenshot in the page and look at its pixels
  const decode = (buf, fn, arg) => page.evaluate(async ([b64, src, arg]) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
    const g = cv.getContext('2d'); g.drawImage(img, 0, 0);
    return (0, eval)(src)(g.getImageData(0, 0, img.width, img.height), img.width / innerWidth, arg);
  }, [buf.toString('base64'), fn.toString(), arg]);
  const screen = () => page.screenshot({type: 'png'});
  // the hint dialog ("Stuck? Let me help you out..."): a dark panel over the top of the scene
  const hintIn = buf => decode(buf, (im, k, pts) => pts.every(([x, y]) => {
    const i = (Math.round(y * k) * im.width + Math.round(x * k)) * 4;
    return im.data[i] + im.data[i + 1] + im.data[i + 2] < 180;
  }), [c(20, 100), c(300, 100)]);
  // (the same dark panel carries "You've unlocked a new environment!", with its tick in the middle)
  async function clearHint() {
    for (let i = 0; i < 6 && await hintIn(await screen()); i++) {
      log('  closing a dialog');
      await tap(i % 2 ? c(160, 262) : c(70, 255));
      await sleep(900);
    }
  }
  // where Chuck is: the centre of his hair (153,52,1), in content coordinates; null when not found
  async function findChuck(buf) {
    const r = await decode(buf || await screen(), (im, k) => {
      const d = im.data; let n = 0, sx = 0, sy = 0;
      for (let y = Math.floor(im.height * 0.05); y < im.height * 0.75; y += 3)
        for (let x = 0; x < im.width; x += 3) {
          const i = (y * im.width + x) * 4;
          if (d[i] >= 146 && d[i] <= 160 && d[i + 1] >= 46 && d[i + 1] <= 58 && d[i + 2] <= 8) { n++; sx += x; sy += y; }
        }
      return n > 50 ? {x: sx / n / k, y: sy / n / k} : null;
    });
    return r && {x: (r.x - ox) / s, y: (r.y - oy) / s};
  }
  const centred = h => h && Math.abs(h.x - 160) < 30;
  // walks him back to the middle: a swipe across his legs makes him walk that way (the game's "force walk")
  async function bringToCentre(tries = 6) {
    for (let i = 0; i < tries; i++) {
      await clearHint();
      const h = await findChuck();
      if (!h) return false;
      if (Math.abs(h.x - 160) < 22) return true;
      const dir = h.x > 160 ? -1 : 1, y = h.y + 80;
      await drag(line(c(h.x - dir * 20, y), c(h.x + dir * 100, y), 12), 20);
      await sleep(2500);
    }
    return centred(await findChuck());
  }
  // Chuck's body parts relative to the hair centre (content px; standing, front view)
  async function chuck() {
    const h = await findChuck() || {x: 160, y: 170};
    return {face: c(h.x, h.y + 4), hairTop: c(h.x, h.y - 18), belly: c(h.x, h.y + 56), foot: c(h.x - 9, h.y + 112), hx: h.x, hy: h.y};
  }

  // ---- screenshots
  const frames = join(OUT, '.frames', name);
  if (KEEP) mkdirSync(frames, {recursive: true});
  let shotNo = 0;
  // The canvas's shape is a hair off the iPhone's (402x870 in 402x874): it leaves 2-point black strips above and
  // below. When the canvas fills the window but for such strips (under 1%), the store picture is the canvas
  // scaled to the full size; otherwise (the iPad's wide side bands) the window as it is.
  async function finish(buf) {
    if (Math.abs(cv.width - W) > 1 || H - cv.height > H * 0.01 || (H === cv.height)) return buf;
    const url = await page.evaluate(async ([b64, cv, W, H, dpr]) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const out = document.createElement('canvas'); out.width = W * dpr; out.height = H * dpr;
      const g = out.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      g.drawImage(img, Math.round(cv.x * dpr), Math.round(cv.y * dpr), Math.round(cv.width * dpr), Math.round(cv.height * dpr), 0, 0, W * dpr, H * dpr);
      return out.toDataURL('image/png');
    }, [buf.toString('base64'), cv, W, H, dev.deviceScaleFactor]);
    return Buffer.from(url.split(',')[1], 'base64');
  }
  async function grab(tag) {
    const buf = await screen();
    if (KEEP) writeFileSync(join(frames, `${String(++shotNo).padStart(3, '0')}-${tag}.png`), buf);
    return buf;
  }
  // the scenes, in the order of the store listing (the 2012 Google Play set first: home, laugh, sick, dizzy, on
  // the glass; then extras); scenes that could not be caught are left out and the rest numbered 01, 02, ...
  const shots = {};
  function save(n, slug, buf) { if (have[slug]) return; shots[slug] = buf; log(`  got ${slug}`); }
  // the screenshot taken as soon as a picture matching `parts` is opened (after mark()), then `delay` ms later;
  // null on timeout or when the hint dialog is in the way
  async function grabAt(parts, ms, tag, delay = 0) {
    if (!await waitFor(parts, ms)) return null;
    if (delay) await sleep(delay);
    const buf = await grab(tag);
    if (await hintIn(buf)) { log(`  (${tag}: the hint dialog was in the way)`); return null; }
    return buf;
  }
  // discoveries: the game shows a coin (uipic coin_on) for every new reaction found; 10 unlock the desert
  let found = 0;
  const coins = () => page.evaluate(() => window.__files.slice(window.__mark || 0).filter(f => f === 'coin_on').length);
  async function discover(label, action, tries = 3, settle = 4000) {
    for (let i = 0; i < tries; i++) {
      await clearHint();
      await mark();
      await action(await chuck());
      await sleep(settle);
      if (await coins() > 0) { found++; log(`  found: ${label} (${found})`); return true; }
    }
    log(`  (${label}: no discovery)`);
    return false;
  }

  // ================= play =================
  log(`${name}: loading ${BASE}/play/`);
  await page.goto(BASE + '/play/');
  await page.waitForSelector('#gatePlay:not([hidden])', {timeout: 30000});
  await page.evaluate(() => document.getElementById('gatePlay').click());
  await page.waitForFunction(() => document.getElementById('loading').hidden, null, {timeout: 180000});
  await page.evaluate(() => { document.getElementById('gate').hidden = true; });
  await page.waitForFunction(() => typeof FS !== 'undefined' && FS.open, null, {timeout: 10000});
  await hookFiles();
  await page.waitForFunction(() => document.getElementById('canvas').getBoundingClientRect().width > 300, null, {timeout: 20000});
  await sleep(1000);
  await measure();
  log('  game running; home screen');

  // home screen: NEW GAME sits in the bottom-right corner (its centre at 252,445), moved down by tallbg.lua's SPLASH_SHIFT_DOWN
  const shiftDown = Math.max(0, Math.min(120, screenBottom - 24 - 481));
  await sleep(4000);
  for (let i = 0; ; i++) {
    if (i === 6) throw new Error('NEW GAME did not respond');
    await mark();
    await tap(c(252, 445 + shiftDown));
    if (await waitFor('intro', 2500)) break;
  }
  // the three intro pages (arrow bottom-right), then "Ok, time to start!" (tick in the middle)
  for (let i = 0; i < 3; i++) { await sleep(1800); await tap(c(283, 444)); }
  await sleep(2000);
  await mark();
  await tap(c(160, 252));
  // a first game opens with Chuck dozing off and waking up; wait for him to stand and breathe
  if (!await waitFor('breath_front', 20000)) log('  (no idle breathing seen)');
  await sleep(1500);

  // 01: Chuck at home, in the middle of the room
  await bringToCentre();
  await sleep(3000);
  for (let i = 0; i < 3; i++) {
    await clearHint();
    await mark();
    const buf = await grabAt('breath_front_head', 8000, 'home');
    if (buf) { save(1, 'meet-chuck', buf); break; }
  }

  // 05: phone turned face down: Chuck falls onto the glass, the ceiling and its fan behind him
  await bringToCentre(); await sleep(1500);
  await discover('fall on screen', async () => {
    await tilt(0, -0.3, 0.95);
    if (await waitFor('fall_on_screen_loop', 8000)) {
      await sleep(2600);  // the discovery coin has gone by then
      const buf = await grab('on-the-glass');
      if (!await hintIn(buf)) save(5, 'falls-on-the-screen', buf);
    }
    await upright();
    await waitFor('leave_screen_back', 8000);
  }, 3, 3500);

  // 08: two fingers spread across his belly blow him up like a balloon; a tap pops him
  await bringToCentre(); await sleep(1500);
  await discover('make fat', async ch => {
    const [hx, hy] = [ch.hx, ch.hy + 56];
    await pinch([[hx - 15, hy], [hx - 80, hy]], [[hx + 15, hy], [hx + 80, hy]]);
  }, 3, 500);
  if (await waitFor('blow2_loop', 4000)) {
    await sleep(2600);
    const buf = await grab('balloon');
    if (!await hintIn(buf)) save(8, 'blow-him-up', buf);
  }
  for (let i = 0; i < 3 && (await page.evaluate(() => window.__files.slice(-40).some(f => f.startsWith('blow2_loop')))); i++) {
    const ch = await chuck(); await mark(); await tap(ch.belly); await waitFor('blow2_part3', 3000); await sleep(2500);
  }
  await sleep(2000);

  // 07: kick his foot (double tap on it): it hurts. The first kick is a discovery (coin on screen), the picture is
  // from a second one.
  await discover('kick foot', async ch => doubleTap(ch.foot));
  await sleep(2000);
  await bringToCentre(); await sleep(1500);
  for (let i = 0; i < 4; i++) {
    await clearHint();
    await mark();
    await doubleTap((await chuck()).foot);
    const buf = await grabAt('foot_hurt_front_head', 3000, 'foot', 250);
    await sleep(4000);
    if (buf) { save(7, 'kick-his-foot', buf); break; }
  }

  // punches (double taps on face and belly) make him cross, which is when he plays his pranks
  await discover('punch face', async ch => doubleTap(ch.face), 3, 2500);
  await discover('punch belly', async ch => doubleTap(ch.belly), 3, 2500);
  for (let i = 0; i < 10; i++) {  // down to an orange mood bar: the cross Chuck picks a prank more often
    await clearHint();
    const ch = await chuck(); await doubleTap(i % 2 ? ch.belly : ch.face);
    await sleep(1800);
  }

  // pull his hair and shake the phone now: with those two found (and the punch in the face), the game stops
  // offering its "Stuck?" hints, which keep interrupting him
  await discover('drag from hair', async ch => drag(line(ch.hairTop, ch.hairTop, 5).concat(line(ch.hairTop, c(ch.hx, 20), 20)), 20));
  await discover('shake', async () => { await startShaking(); await sleep(2500); await stopShaking(); }, 3, 9000);

  // 02: cross enough, he plays a prank on you and bursts out laughing (wherever he stands: the first laugh is kept,
  // a later one with him in the middle of the room replaces it)
  {
    let buf = null, mid = false, punches = 0, walked = 0, peek = Date.now();
    const t0 = Date.now();
    while (!mid && Date.now() - t0 < (buf ? 240000 : 200000)) {
      await clearHint();
      // walk him back to the middle now and then (not too often: a walk is not idling, and pranks come from idling)
      if (Date.now() - walked > 20000 && !centred(await findChuck())) { walked = Date.now(); await bringToCentre(2); }
      if (KEEP && Date.now() - peek > 15000) { peek = Date.now(); await grab('waiting-for-a-prank'); }
      await mark();
      if (await waitFor('naughty_laughter_front', 4000)) {
        const b = await grabAt(['naughty_laughter_front_head_1-12', 'naughty_laughter_front_head_1-13'], 3000, 'laugh');
        if (b) { mid = centred(await findChuck(b)); if (mid || !buf) buf = b; log(`  laugh (${mid ? 'in the middle' : 'off to one side'})`); }
      } else if (punches < 14 && Date.now() - t0 > 20000 * (punches + 1)) {
        punches++;  // keep him cross: a punch in the belly now and then
        await doubleTap((await chuck()).belly);
      }
    }
    if (buf) save(2, 'cheeky-laugh', buf); else log('  (no laughter seen)');
    await sleep(3000);
  }

  // three more discoveries make ten, which unlock the desert
  const before = await mark();
  await discover('stroke belly', async ch => {
    const [x, y] = [ch.hx, ch.hy + 56], p = [];
    for (let k = 0; k < 10; k++) p.push(...line(c(x - 15, y), c(x + 15, y), 5), ...line(c(x + 15, y), c(x - 15, y), 5));
    await drag(p, 25);
  });
  await discover('upside down', async () => { await tilt(0, 1, 0); await sleep(4000); await upright(); }, 3, 5000);
  await discover('fall to the side', async () => { await tilt(-1, 0, 0); await sleep(3000); await upright(); }, 3, 5000);
  if (found < 10) log(`  only ${found} discoveries: the desert needs 10`);
  if (await waitFor('background_unlocked', 9000, before)) {
    await sleep(2500);
    await clearHint();  // "You've unlocked a new environment!"
  }
  const desert = await waitFor('background_02', 8000, before);
  log(desert ? '  desert unlocked' : '  (the desert did not unlock)');
  await sleep(4000);
  await clearHint();
  if (KEEP) await grab('after-unlock');

  // 04: shake him in the desert: dizzy, flying about; 03: then he feels sick. Taken with him near the middle
  // when he gets there (he walks about); otherwise wherever he is.
  {
    let d = null, n = null, dMid = false, nMid = false;
    for (let i = 0; i < 4 && !(dMid && nMid); i++) {
      await bringToCentre();
      await mark();
      await startShaking(); await sleep(2500); await stopShaking();
      const d1 = await grabAt('dizzy_front_head_1-2', 3000, 'dizzy');
      const n1 = await grabAt('dizzy_breath_front_head_1-11', 9000, 'sick');
      const dm = d1 && centred(await findChuck(d1)), nm = n1 && centred(await findChuck(n1));
      if (d1 && (!d || (dm && !dMid))) { d = d1; dMid = dm; }
      if (n1 && (!n || (nm && !nMid))) { n = n1; nMid = nm; }
      log(`  shake ${i + 1}: dizzy ${d1 ? (dm ? 'in the middle' : 'off-centre') : 'missed'}, sick ${n1 ? (nm ? 'in the middle' : 'off-centre') : 'missed'}`);
      await sleep(3000);
    }
    if (d) save(4, 'shake-him-dizzy', d);
    if (n) save(3, 'feeling-sick', n);
  }

  const done = {};
  for (const slug in shots) done[slug] = await finish(shots[slug]);
  if (process.env.DUMP) writeFileSync(join(OUT, `${name}-files.json`), JSON.stringify(await page.evaluate(() => window.__files)));
  await browser.close();
  return done;
}

const which = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(DEVICES);
for (const name of which) {
  if (!DEVICES[name]) throw new Error(`unknown device ${name} (iphone, ipad)`);
  // the prank (02) is the game's own random pick, so a scene can be missed: play again (up to three games)
  // for whatever is missing, keeping what the earlier games caught
  const got = {};
  for (let attempt = 1; attempt <= 3 && ORDER.some(s => !got[s]); attempt++) {
    if (attempt > 1) log(`${name}: playing again for ${ORDER.filter(s => !got[s]).join(', ')}`);
    Object.assign(got, await run(name, got));
  }
  for (const f of readdirSync(OUT)) if (new RegExp(`^${name}-\\d\\d-.*\\.png$`).test(f)) unlinkSync(join(OUT, f));
  let n = 0;
  for (const slug of ORDER) {
    if (!got[slug]) { log(`  missing: ${slug}`); continue; }
    const f = join(OUT, `${name}-${String(++n).padStart(2, '0')}-${slug}.png`);
    writeFileSync(f, got[slug]);
    log(`  wrote ${f}`);
  }
}
