import {checkSlider,checkNews,checkEdgeCases} from "./slider.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const base = process.env.UI_BASE || "http://localhost:3199",
  browser = await chromium.launch({
    executablePath: process.env.CHROME || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
const errors = [],
  links = new Set();
try {
  await checkSlider(browser,base);
  await checkNews(browser,base);
  await checkEdgeCases(browser,base);
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [320, 640],
    [820, 1040],
  ]) {
    const p = await browser.newPage({
      viewport: { width, height },
      hasTouch: width < 900,
    });
    p.setDefaultTimeout(4500);
    const prefetchRequests=[];
    p.on("request", req => { if(req.url().includes("_rsc="))prefetchRequests.push(req.url()); });
    p.on("pageerror", (e) => errors.push(String(e)));
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 160));
    });
    await p.goto(base, { waitUntil: "networkidle" });
    const collect = async () => {
      for (const url of await p
        .locator('a[href^="/"]')
        .evaluateAll((els) => els.map((x) => x.pathname)))
        links.add(url);
    };
    assert.equal(prefetchRequests.length,0,"no speculative initial RSC fetches");
    const heroImage = p.locator(".hero picture[data-layer=current] img");
    await p.waitForFunction(el=>el.complete && el.naturalWidth>0,await heroImage.elementHandle());
    const selected=await heroImage.evaluate(el=>{const u=new URL(el.currentSrc,location.origin);return {path:u.pathname,source:u.searchParams.get("url")};});
    assert.equal(selected.path,"/_next/image");
    assert.equal(selected.source,width<680?"/cover-0.webp":"/ronin.webp");
    await collect();
    if (process.env.SHOTS)
      await p.screenshot({ path: "../screen" + width + ".jpg" });
    const check = async () =>
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        "overflow " + width + " " + p.url(),
      );
    await check();
    assert.equal(await p.locator(".moe-discover-links a").count(), 3);
    if (width > 680) {
      const pause = p.getByRole("button", { name: "Otomatik geçişi duraklat", exact: true });
      await pause.click();
      await p.getByRole("button", { name: "Otomatik geçişi başlat", exact: true }).waitFor();
    }
    const hero = await p.locator(".hero").boundingBox();
    assert.equal(hero.x, 0, "hero left edge");
    assert.equal(hero.width, width, "hero full bleed");
    assert.equal(
      await p.locator(".hero").evaluate((e) => getComputedStyle(e).borderRadius),
      "0px",
      "hero square corners",
    );
    const rail = p.locator(".manga-rail").first();
    const track = rail.locator(".rail-viewport");
    const firstCard = track.locator(".card").first();
    assert.ok((await firstCard.boundingBox()).x > 0, "card gutter");
    const cards = await track.locator(".card").evaluateAll((els) =>
      els.map((el) => ({x: el.offsetLeft, y: el.offsetTop})),
    );
    assert.ok(cards.every((card) => card.y === cards[0].y), "one visible row");
    const overflow = await track.evaluate((el) => el.scrollWidth > el.clientWidth + 2);
    if (overflow && width > 680) {
      const next = rail.locator(".rail-arrows button").last();
      await next.click();
      await p.waitForFunction((el) => el.scrollLeft > 1, await track.elementHandle());
    } else if (overflow) {
      await track.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
      await p.waitForFunction((el) => el.scrollLeft > 1, await track.elementHandle());
    }
    if (width < 680) {
      assert.equal(
        (await p.locator(".hero").boundingBox()).height,
        width * 1.25,
      );
      await p.click('[aria-label="Menü"]');
      await p.click('.drawer a[href="/haberler"]');
      await p.waitForURL("**/haberler");
      await check();
      await p.goto(base, { waitUntil: "networkidle" });
    }
    await p.locator(".copy .ghost").click();
    await p.goto(base + "/kutuphanem", { waitUntil: "networkidle" });
    await p.getByText("Kızıl Yemin", { exact: true }).first().waitFor();
    await p.locator(".card a").first().click();
    await p.waitForURL("**/manga/kizil-yemin");
    await check();
    await collect();
    await p.locator(".detail .btn").first().click();
    await p.waitForURL("**/oku/**");
    await p.waitForTimeout(400);
    if (process.env.SHOTS)
      await p.screenshot({ path: "../reader" + width + ".jpg" });
    await p.click('[aria-label="Okuma ayarları"]');
    await p.locator(".options select").first().selectOption("1");
    await p.locator(".options .head button").click();
    await p.click('[aria-label="Sonraki sayfa"]');
    await p.click('[aria-label="Yer imi"]');
    await p.reload({ waitUntil: "networkidle" });
    assert.equal(await p.locator(".readbottom b").innerText(), "2 / 4");
    assert.ok(
      await p
        .locator('[aria-label="Yer imi"]')
        .evaluate((e) => e.classList.contains("active")),
    );
    await p.keyboard.press("ArrowLeft");
    assert.equal(await p.locator(".readbottom b").innerText(), "3 / 4");
    await p.click('[aria-label="Okuma ayarları"]');
    for (const v of ["2", "3", "0"])
      await p.locator(".options select").first().selectOption(v);
    await p.locator(".options .head button").click();
    await p.waitForTimeout(250);
    await p.locator(".canvas").evaluate((el) => {
      el.scrollTop = 250;
    });
    await p.waitForTimeout(550);
    await p.reload({ waitUntil: "networkidle" });
    assert.ok(
      Math.abs(
        (await p.locator(".canvas").evaluate((el) => el.scrollTop)) - 250,
      ) < 12,
      "scroll position",
    );
    await p.close();
    console.log(width, "OK");
  }
  const ctx = await browser.newContext();
  const rejected=await ctx.request.get(base+"/_next/image?url=%2Fapi%2Fmutate&w=640&q=85");
  assert.equal(rejected.status(),400,"image optimizer must reject arbitrary application routes");

  assert.equal((await ctx.request.get(base+"/yonetim")).status(),404,"guest cannot access admin");
  for (const path of [
    "/robots.txt",
    "/manifest.webmanifest",
    "/sitemap.xml",

    "/profil",
    "/haberler/okuma-rehberi",
    ...links,
    ...[...links]
      .filter((x) => x.startsWith("/manga/"))
      .map((x) => x.replace("manga", "oku") + "/" + x.split("/")[2] + "-1"),
  ]) {
    const r = await ctx.request.get(base + path);
    assert.equal(r.status(), 200, path);
  }
  for (const path of ["mutate", "mal", "media"])
    assert.equal(
      (await ctx.request.post(base + "/api/" + path, { data: {} })).status(),
      503,
    );
  assert.equal(
    (await ctx.request.get(base + "/manga/bilinmeyen")).status(),
    404,
  );
  assert.deepEqual(errors, []);
  console.log("links", links.size, "checks passed");
} finally {
  await browser.close();
}
