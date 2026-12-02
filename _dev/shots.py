"""Screenshots of every scene on a set of phones. Usage: shots.py <url> <out-dir> [quick]"""
import asyncio, os, sys
from playwright.async_api import async_playwright

URL, OUT = sys.argv[1], sys.argv[2]
QUICK = len(sys.argv) > 3
os.makedirs(OUT, exist_ok=True)
PROFILES = [("iPhone 13", "iphone13")] if QUICK else [
    ("iPhone 13", "iphone13"), ("iPhone SE", "iphonese"), ("Galaxy S9+", "galaxys9"),
    ("iPhone 13 landscape", "iphone13-landscape"), ("iPhone SE landscape", "iphonese-landscape")]

async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch()
        for name, tag in PROFILES:
            ctx = await b.new_context(**pw.devices[name])
            pg = await ctx.new_page()
            errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)))
            await pg.goto(URL)
            await pg.wait_for_timeout(4600)
            n = await pg.evaluate("document.querySelectorAll('.scene').length")
            for i in range(n):
                if i:
                    await pg.evaluate("window.__kitso.forward()")
                    await pg.wait_for_timeout(4200)
                await pg.screenshot(path=os.path.join(OUT, f"{tag}-scene{i}.png"))
            for k in range(1, 10):
                await pg.evaluate("window.__kitso.forward()")
                await pg.wait_for_timeout(1500)
                if k in (2, 4, 8):
                    await pg.screenshot(path=os.path.join(OUT, f"{tag}-scene6-line{k+1}.png"))
            await pg.wait_for_timeout(4200)
            await pg.screenshot(path=os.path.join(OUT, f"{tag}-scene6-line10.png"))
            if errs: print(tag, "ERRORS", errs[:3])
            await ctx.close()
        if not QUICK:
            ctx = await b.new_context(viewport={"width": 1440, "height": 900})
            pg = await ctx.new_page()
            await pg.goto(URL); await pg.wait_for_timeout(4600)
            await pg.screenshot(path=os.path.join(OUT, "laptop-scene0.png"))
            for i in range(6):
                await pg.evaluate("window.__kitso.forward()"); await pg.wait_for_timeout(1000)
            await pg.wait_for_timeout(3000)
            for k in range(5):
                await pg.evaluate("window.__kitso.forward()"); await pg.wait_for_timeout(1300)
            await pg.screenshot(path=os.path.join(OUT, "laptop-scene6-line6.png"))
            await ctx.close()
        await b.close()

asyncio.run(main())
