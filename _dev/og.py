"""Makes og.jpg, the picture WhatsApp shows next to the link. Serve the folder first."""
import asyncio, sys
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8800/index.html"
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch()
        pg = await (await b.new_context(viewport={"width": 1200, "height": 630}, device_scale_factor=1)).new_page()
        await pg.goto(URL)
        await pg.add_style_tag(content=".rail,.cue,.motes{display:none!important}")
        await pg.wait_for_timeout(6500)
        await pg.screenshot(path="og.jpg", type="jpeg", quality=88)
        await b.close()
asyncio.run(main())
