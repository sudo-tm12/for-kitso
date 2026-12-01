#!/usr/bin/env python3
"""Full regression check for the page. Runs every test at once, on every
profile, and fails loudly. Run this before every push."""
import asyncio, sys
from playwright.async_api import async_playwright

PROFILES = ["iPhone 13", "Pixel 5", "iPhone SE"]
fails, warns = [], []

def fail(p, msg): fails.append(f"[{p}] {msg}")
def warn(p, msg): warns.append(f"[{p}] {msg}")

async def run_profile(pw, browser, name, url):
    ctx = await browser.new_context(**pw.devices[name])
    pg = await ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("response", lambda r: errs.append(f"HTTP {r.status} {r.url}") if r.status >= 400 else None)
    await pg.goto(url); await pg.wait_for_timeout(1200)

    # 1. the page has somewhere to scroll
    H = await pg.evaluate("document.documentElement.scrollHeight - innerHeight")
    vh = await pg.evaluate("innerHeight")
    if H < vh: fail(name, f"page barely scrolls: {H}px of travel")

    # 2. it draws itself on load without being touched
    await pg.wait_for_timeout(3200)
    first = await pg.evaluate("""() => {const g=document.querySelectorAll('#art > g')[0];
      const ps=[...g.querySelectorAll('path')].filter(p=>p.getAttribute('stroke-dasharray'));
      return ps.filter(p=>+p.getAttribute('stroke-dashoffset')<1).length/ps.length;}""")
    if first < 0.9: fail(name, f"opening scene only {first:.0%} drawn after 3.2s without scrolling")

    # 3. every scene is reachable, plays itself, and keeps its words
    sc = await pg.evaluate("parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--scene'))")
    total = await pg.evaluate("document.querySelectorAll('#art > g').length")
    reached = set()
    for i in range(total):
        await pg.evaluate(f"window.scrollTo(0,{sc}*{i}+30)")
        await pg.wait_for_timeout(3000)
        r = await pg.evaluate("""() => {
          const gs=[...document.querySelectorAll('#art > g')];
          const g=gs.find(x=>+x.getAttribute('opacity')>0); const i=gs.indexOf(g);
          const ps=[...g.querySelectorAll('path')].filter(p=>p.getAttribute('stroke-dasharray')&&!p.dataset.light);
          const beat=document.querySelectorAll('.beat')[i];
          const d=beat.querySelector('div').getBoundingClientRect();
          const a=document.querySelector('.stage').getBoundingClientRect();
          const ox=Math.min(a.right,d.right)-Math.max(a.left,d.left);
          const oy=Math.min(a.bottom,d.bottom)-Math.max(a.top,d.top);
          return {i, drawn: ps.filter(p=>+p.getAttribute('stroke-dashoffset')<1).length/ps.length,
                  text:+getComputedStyle(beat).opacity, overlap:(ox>0&&oy>0)?Math.min(ox,oy):0,
                  offscreen: d.top < -4 || d.bottom > innerHeight + 4};
        }""")
        reached.add(r["i"])
        if r["drawn"] < 0.85: fail(name, f"scene {r['i']} only {r['drawn']:.0%} drawn after 3s of sitting still")
        if r["text"] < 0.9:   fail(name, f"scene {r['i']} text at {r['text']:.2f} opacity after 3s")
        if r["overlap"] > 8:  fail(name, f"scene {r['i']} text sits {r['overlap']:.0f}px over the artwork")
        if r["offscreen"]:    fail(name, f"scene {r['i']} text runs off the screen")
    missing = set(range(total)) - reached
    if missing: fail(name, f"scenes never reachable by scrolling: {sorted(missing)}")

    # 4. the bottom of the page is the final scene
    await pg.evaluate(f"window.scrollTo(0,{H})"); await pg.wait_for_timeout(2600)
    last = await pg.evaluate("""() => {const gs=[...document.querySelectorAll('#art > g')];
      return gs.indexOf(gs.find(x=>+x.getAttribute('opacity')>0));}""")
    if last != total-1: fail(name, f"bottom of the page lands on scene {last}, not the last one")

    # 5. no screen anywhere with artwork and nothing to read
    blank = 0
    for i in range(30):
        await pg.evaluate(f"window.scrollTo(0,{H}*{i/29})"); await pg.wait_for_timeout(200)
        if not await pg.evaluate("[...document.querySelectorAll('.beat')].some(b=>+getComputedStyle(b).opacity>0.05)"):
            blank += 1
    if blank > 4: warn(name, f"{blank}/30 sampled screens had no text")

    # 6. tapping through his reply: every line shows and nothing overflows
    cdp = await ctx.new_cdp_session(pg)
    total_lines = await pg.evaluate("document.querySelectorAll('.dots i').length")
    probe = "() => { const m=document.getElementById('mirror'); const r=m.getBoundingClientRect(); return {text:m.textContent.trim(), off: r.bottom > innerHeight + 2 || r.top < -2}; }"
    seen = []
    for k in range(total_lines + 1):
        st = await pg.evaluate(probe)
        if st['text'] and st['text'] not in seen: seen.append(st['text'])
        if st['off']: fail(name, f"reply line {k} runs off screen")
        if len(st['text']) < 3: fail(name, f'reply line {k} is empty')
        await cdp.send('Input.dispatchTouchEvent', {'type':'touchStart','touchPoints':[{'x':120,'y':int(vh*0.72)}]})
        await cdp.send('Input.dispatchTouchEvent', {'type':'touchEnd','touchPoints':[]})
        await pg.wait_for_timeout(700)
    if len(seen) < total_lines: fail(name, f'only {len(seen)} of {total_lines} reply lines appeared')
    lit = await pg.evaluate("parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--light')||0)")
    if lit < 0.85: fail(name, f'book never fully lit after the whole reply (light {lit})')

    # 7. frame rate on a slow phone
    await cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
    fps = await pg.evaluate("""async () => {const h=document.documentElement.scrollHeight-innerHeight;
      let n=0; const t0=performance.now();
      return await new Promise(res=>{(function l(now){n++; scrollTo(0,h*((now/3000)%1)*0.9);
        if(now-t0<3000) requestAnimationFrame(l); else res(+(n/3).toFixed(1));})(performance.now());});}""")
    if fps < 24: fail(name, f"only {fps}fps with the CPU throttled 4x")

    real = [e for e in errs if "favicon" not in e.lower()]
    if real: fail(name, f"console/page errors: {real[:3]}")
    await ctx.close()
    return fps

async def main():
    url = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8800/index.html"
    print(f"checking {url}\n")
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        for name in PROFILES:
            fps = await run_profile(pw, b, name, url)
            print(f"  {name}: {fps}fps throttled")
        await b.close()
    print()
    for w in warns: print("WARN  " + w)
    for f in fails: print("FAIL  " + f)
    print(f"\n{len(fails)} failures, {len(warns)} warnings")
    sys.exit(1 if fails else 0)

asyncio.run(main())
