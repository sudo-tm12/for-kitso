#!/usr/bin/env python3
"""Full check of the page with real touches, on phones held upright and sideways.
Run before every push:  python _dev/check.py [url]   (serve the folder first:
python -m http.server 8800)"""
import asyncio, sys
from playwright.async_api import async_playwright

PORTRAIT = ["iPhone 13", "iPhone SE", "Galaxy S9+", "Pixel 5"] if "--quick" not in sys.argv else ["iPhone 13"]
LANDSCAPE = ["iPhone 13 landscape", "iPhone SE landscape"] if "--quick" not in sys.argv else []
fails = []
def fail(p, msg): fails.append(f"[{p}] {msg}")

K = "window.__kitso"

async def touch(cdp, pts, steps=8, hold=16):
    (x0, y0), (x1, y1) = pts
    await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x0, 'y': y0}]})
    for i in range(1, steps + 1):
        await asyncio.sleep(hold / 1000)
        await cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [
            {'x': x0 + (x1 - x0) * i / steps, 'y': y0 + (y1 - y0) * i / steps}]})
    await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})

async def tap(cdp, x, y):
    await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
    await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})

LAYOUT = """() => {
  const sc = document.querySelector('.scene.is-active'); if (!sc) return null;
  const w = sc.querySelector('.words').getBoundingClientRect(), a = sc.querySelector('.art').getBoundingClientRect();
  const kids = [...sc.querySelectorAll('.words > *')].filter(e => getComputedStyle(e).visibility !== 'hidden');
  const land = matchMedia('(orientation:landscape)').matches;
  const li = sc.querySelector('.reply li.on');
  const lr = li ? li.getBoundingClientRect() : null;
  return { off: w.top < -1 || w.bottom > innerHeight + 1 || w.left < -1 || w.right > innerWidth + 1,
           lineOff: lr ? (lr.top < -1 || lr.bottom > innerHeight + 1) : false,
           overlap: land ? Math.max(0, a.right - w.left) : Math.max(0, a.bottom - w.top),
           art: land ? a.width : a.height, share: (land ? a.width / innerWidth : a.height / innerHeight),
           dim: kids.filter(e => +getComputedStyle(e).opacity < .99 && !e.classList.contains('slot') ).length,
           px: Math.min(...[...sc.querySelectorAll('.words h1,.words h2,.words p,.reply li.on,.hint,.again')].map(e => parseFloat(getComputedStyle(e).fontSize))),
           settled: sc.classList.contains('is-settled') };
}"""

async def run(pw, browser, name, url, sideways):
    ctx = await browser.new_context(**pw.devices[name])
    pg = await ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("response", lambda r: errs.append(f"HTTP {r.status} {r.url}") if r.status >= 400 else None)
    await pg.goto(url)
    cdp = await ctx.new_cdp_session(pg)
    vw, vh = await pg.evaluate("[innerWidth, innerHeight]")
    cx = vw / 2
    up = [(cx, vh * .7), (cx, vh * .3)]
    down = [(cx, vh * .3), (cx, vh * .7)]

    # 1. it starts by itself and the page cannot scroll or be dragged about
    await pg.wait_for_timeout(5200)
    if await pg.evaluate(f"{K}.scene") != 0: fail(name, "did not start on the first scene")
    if await pg.evaluate("document.documentElement.scrollHeight > innerHeight + 1"): fail(name, "the page can scroll")
    total = await pg.evaluate("document.querySelectorAll('.scene').length")

    # 2. every scene: one swipe moves exactly one scene, the words fit, the loop goes to sleep
    for i in range(total):
        if i:
            await touch(cdp, up, steps=4, hold=8)          # a quick flick
            await pg.wait_for_timeout(120)
            await touch(cdp, up, steps=4, hold=8)          # and an impatient second one
            await pg.wait_for_timeout(900)
            at = await pg.evaluate(f"{K}.scene")
            if at != i: fail(name, f"flick from scene {i-1} landed on scene {at}")
            await pg.evaluate(f"while ({K}.scene < {i}) {{ if (!{K}.forward()) break; }}")
            await pg.wait_for_timeout(4400)
        r = await pg.evaluate(LAYOUT)
        if not r: fail(name, f"scene {i} never became active"); continue
        if r["off"]: fail(name, f"scene {i} words run off the screen")
        if r["overlap"] > 2: fail(name, f"scene {i} words sit {r['overlap']:.0f}px over the drawing")
        if r["dim"]: fail(name, f"scene {i} has {r['dim']} faded text blocks at rest")
        if r["px"] < 10.9: fail(name, f"scene {i} text is only {r['px']:.1f}px")
        if not sideways and r["share"] < .3: fail(name, f"scene {i} drawing gets only {r['share']:.0%} of the height")
        if not r["settled"]: fail(name, f"scene {i} had not finished drawing after 4.4s")
        await pg.wait_for_timeout(2600)
        if i < total - 1 and await pg.evaluate(f"{K}.running"):
            fail(name, f"scene {i} keeps animating when nothing is moving")

    # 3. a slow drag that stops short springs back and loses nothing
    await touch(cdp, [(cx, vh * .6), (cx, vh * .55)], steps=10, hold=30)
    await pg.wait_for_timeout(700)
    if await pg.evaluate(f"[{K}.scene, {K}.page].join()") != f"{total-1},0": fail(name, "a short drag changed the scene or line")

    # 4. the reply: tap = one line, double tap = one line, swipe = one line, left = back
    lines = await pg.evaluate("document.querySelectorAll('.reply li').length")
    page = lambda: pg.evaluate(f"{K}.page")
    tx, ty = vw * .7, vh * .5
    await tap(cdp, tx, ty); await pg.wait_for_timeout(700)
    if await page() != 1: fail(name, f"one tap went to line {await page()}, expected 1")
    await pg.wait_for_timeout(2600)
    if await pg.evaluate(f"{K}.running"): fail(name, "the book scene keeps animating when nothing is moving")
    await tap(cdp, tx, ty); await pg.wait_for_timeout(70); await tap(cdp, tx, ty); await pg.wait_for_timeout(700)
    if await page() != 2: fail(name, f"a double tap went to line {await page()}, expected 2")
    await touch(cdp, up); await pg.wait_for_timeout(700)
    if await page() != 3: fail(name, f"a swipe up went to line {await page()}, expected 3")
    await tap(cdp, vw * .1, ty); await pg.wait_for_timeout(700)
    if await page() != 2: fail(name, f"a tap on the left went to line {await page()}, expected 2")
    await touch(cdp, down); await pg.wait_for_timeout(700)
    if await page() != 1: fail(name, f"a swipe down went to line {await page()}, expected 1")
    if await pg.evaluate(f"{K}.scene") != total - 1: fail(name, "swiping back a line left the last scene")
    seen = set()
    for k in range(lines + 2):
        st = await pg.evaluate("(document.querySelector('.reply li.on') || {textContent: ''}).textContent.trim()")
        if len(st) > 3: seen.add(st)
        r = await pg.evaluate(LAYOUT)
        if r["off"] or r["lineOff"]: fail(name, f"reply line {await page()} runs off the screen")
        await tap(cdp, tx, ty); await pg.wait_for_timeout(650)
    if len(seen) < lines - 1: fail(name, f"only {len(seen)} reply lines were seen while tapping through")
    if await page() != lines - 1: fail(name, f"tapping through ended on line {await page()}")
    await pg.wait_for_timeout(3600)
    if not await pg.evaluate("document.getElementById('again').classList.contains('show')"): fail(name, "no 'read again' at the end")
    box = await pg.evaluate("(() => { const r = document.getElementById('again').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.bottom]; })()")
    if box[2] > vh: fail(name, "'read again' is off the screen")
    await pg.touchscreen.tap(box[0], box[1]); await pg.wait_for_timeout(1500)
    got = await pg.evaluate(f"[{K}.scene, {K}.page, {K}.busy].join()")
    if not got.startswith("0,0"): fail(name, f"'read again' did not return to the start (at {got}, tapped {box})")

    # 5. frame rate while a scene draws itself, on a slow phone (the bouquet is the heaviest)
    MEASURE = """(ms) => new Promise(res => { let n = 0; const t0 = performance.now();
      (function l(now) { n++; if (now - t0 < ms) requestAnimationFrame(l); else res(+(n / (ms / 1000)).toFixed(1)); })(t0); })"""
    await pg.wait_for_timeout(4200)
    await cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
    await pg.evaluate(f"{K}.forward()")
    heart = await pg.evaluate(MEASURE, 2000)
    await pg.wait_for_timeout(900)
    await pg.evaluate(f"{K}.back()")
    await pg.wait_for_timeout(500)
    bouquet = await pg.evaluate(MEASURE, 2800)
    await cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
    fps = min(heart, bouquet)
    if fps < 45: fail(name, f"only {fps}fps while drawing with the CPU slowed 4x (heart {heart}, bouquet {bouquet})")

    real = [e for e in errs if "favicon" not in e.lower()]
    if real: fail(name, f"console/page errors: {real[:3]}")
    await ctx.close()
    return fps

async def extras(pw, browser, url):
    # calmer motion: a tap must not throw sparks; and the page must still work
    ctx = await browser.new_context(**pw.devices["iPhone 13"], reduced_motion="reduce")
    pg = await ctx.new_page(); await pg.goto(url); await pg.wait_for_timeout(1800)
    await pg.touchscreen.tap(200, 300); await pg.wait_for_timeout(120)
    if await pg.evaluate(f"{K}.sparks") != 0: fail("reduced motion", "a tap still throws sparks")
    await pg.evaluate(f"{K}.forward()"); await pg.wait_for_timeout(1200)
    if await pg.evaluate(f"{K}.scene") != 1: fail("reduced motion", "cannot move between scenes")
    head = await pg.evaluate("""() => ({ robots: (document.querySelector('meta[name=robots]') || {}).content || '',
      og: ['og:title','og:description','og:image'].every(p => document.querySelector(`meta[property="${p}"]`)),
      external: [...document.querySelectorAll('link[href^=http],script[src^=http]')].length })""")
    if "noindex" not in head["robots"]: fail("head", "no noindex")
    if not head["og"]: fail("head", "sharing preview tags missing")
    if head["external"]: fail("head", "the page still loads files from another site")
    await ctx.close()
    # with scripting off she still gets the whole letter
    ctx = await browser.new_context(**pw.devices["iPhone 13"], java_script_enabled=False)
    pg = await ctx.new_page(); await pg.goto(url); await pg.wait_for_timeout(600)
    txt = await pg.inner_text("body")
    if "Yours, Your Husband" not in txt or "Flowers that" not in txt: fail("no script", "the plain letter is not readable")
    await ctx.close()

async def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    url = args[0] if args else "http://127.0.0.1:8800/index.html"
    print(f"checking {url}\n")
    async with async_playwright() as pw:
        # a phone puts the layers together on its graphics chip; let the test browser do the same,
        # otherwise the frame rate below measures this PC's software renderer, not the page
        b = await pw.chromium.launch(args=["--enable-gpu", "--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu-rasterization"])
        for name in PORTRAIT + LANDSCAPE:
            fps = await run(pw, b, name, url, name in LANDSCAPE)
            print(f"  {name}: {fps}fps while drawing, CPU slowed 4x")
        await extras(pw, b, url)
        await b.close()
    print()
    for f in fails: print("FAIL  " + f)
    print(f"\n{len(fails)} failures")
    sys.exit(1 if fails else 0)

asyncio.run(main())
