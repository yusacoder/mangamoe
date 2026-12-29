import assert from "node:assert/strict";

// Exercise the production bundle with MOE_LOCAL_TEST_FIXTURES, including both loop edges.
export async function checkSlider(browser, base) {
  const p = await browser.newPage({
    viewport: { width: 414, height: 896 },
    hasTouch: true,
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript(() => {
    window.moves = [];
    new MutationObserver(() => {
      const hero = document.querySelector(".hero[data-motion]");
      if (!hero) return;
      const incoming = hero.querySelector("[data-layer=current]");
      const outgoing = hero.querySelector("[data-layer=leaving]");
      const move = {
        start: performance.now(),
        title: hero.querySelector("h1").innerText,
        frames: [],
      };
      window.moves.push(move);
      function sample() {
        if (!outgoing.isConnected || outgoing.dataset.layer !== "leaving")
          return;
        move.frames.push([
          incoming.getBoundingClientRect().x,
          outgoing.getBoundingClientRect().x,
        ]);
        requestAnimationFrame(sample);
      }
      sample();
    }).observe(document, {
      subtree: true,
      attributes: true,
      attributeFilter: ["data-motion"],
    });
  });
  await p.goto(base, { waitUntil: "networkidle" });
  const pause = p.locator(".moe-slider-pause");
  const next = p.locator('[aria-label="Sonraki manga"]');
  const prev = p.locator('[aria-label="Önceki manga"]');
  const titles = await p
    .locator(".slider div button")
    .evaluateAll((es) => es.map((e) => e.ariaLabel));
  const moves = () => p.evaluate(() => window.moves);
  const check = (move, index, sign) => {
    assert.equal(move.title, titles[index]);
    const frames = move.frames.filter(([x]) => Math.abs(x) > 1);
    assert.ok(frames.length >= 2);
    for (const [x, y] of frames) {
      assert.ok(sign * x > 0 && sign * y <= 0);
      assert.ok(Math.abs(x - y - sign * 414) < 1);
    }
    assert.ok(Math.abs(frames[0][0]) > Math.abs(frames.at(-1)[0]));
  };
  const interval = (ms) => assert.ok(ms >= 6900 && ms < 7400, "interval " + ms);
  await pause.click();
  await prev.click();
  await p.waitForTimeout(800);
  check((await moves())[0], titles.length - 1, -1);
  await next.click();
  await p.waitForTimeout(800);
  check((await moves())[1], 0, 1);
  for (const dx of [-120, 120]) {
    await p.evaluate((dx) => {
      const h = document.querySelector(".hero");
      for (const type of ["touchstart", "touchend"]) {
        const t = new Touch({
          identifier: 1,
          target: h,
          clientX: 200 + (type === "touchend" ? dx : 0),
          clientY: 220,
        });
        h.dispatchEvent(
          new TouchEvent(type, {
            bubbles: true,
            touches: type === "touchstart" ? [t] : [],
            changedTouches: [t],
          }),
        );
      }
    }, dx);
    await p.waitForTimeout(800);
    check((await moves()).at(-1), dx < 0 ? 1 : 0, dx < 0 ? 1 : -1);
  }
  await next.click();
  await p.locator(".hero[data-motion]").waitFor();
  await prev.click();
  await p.waitForTimeout(1500);
  check((await moves())[4], 1, 1);
  check((await moves())[5], 0, -1);
  await pause.click();
  await p.waitForTimeout(6000);
  await pause.click();
  await p.waitForTimeout(30000);
  assert.equal((await moves()).length, 6);
  await next.click();
  await p.waitForTimeout(15000);
  assert.equal((await moves()).length, 7);
  const restart = await pause.evaluate((el) => {
    el.click();
    return performance.now();
  });
  await p.waitForTimeout(22400);
  const auto = (await moves()).slice(7);
  assert.equal(auto.length, 3);
  auto.forEach((move, i) => {
    interval(move.start - (i ? auto[i - 1].start : restart));
    check(move, (i + 2) % titles.length, 1);
  });
  await prev.click();
  await p.waitForTimeout(8100);
  const [manual, after] = (await moves()).slice(10);
  interval(after.start - manual.start);
  console.log(
    "autoplay",
    auto.map((x) => x.start),
    "manual reset",
    after.start - manual.start,
  );
  assert.deepEqual(errors, []);
  await p.close();
}

export async function checkNews(browser, base) {
  const p = await browser.newPage();
  const widths = [
    320, 360, 375, 390, 414, 430, 768, 820, 1024, 1280, 1366, 1440, 1536, 1920,
  ];
  const sizes = new Map();
  for (const path of ["/", "/haberler"]) {
    await p.goto(base + path, { waitUntil: "networkidle" });
    await p.evaluate(() => {
      const grid = document.querySelector(".newsGrid");
      const first = grid.querySelector(".newsCard");
      for (let i = 0; i < 8; i++) {
        const copy = first.cloneNode(true);
        copy.querySelector("h3").textContent = "Başlık".repeat(50 * i);
        copy.querySelector("p").textContent = "Haber ".repeat(i * 60);
        copy.querySelector("time").textContent = "30 Temmuz 2026";
        if (i % 2) copy.querySelector("img")?.remove();
        grid.append(copy);
      }
    });
    for (const width of widths) {
      await p.setViewportSize({
        width,
        height: { 414: 896, 1366: 768, 1920: 1080 }[width] || 900,
      });
      const rows = await p.locator(".newsCard").evaluateAll((cards) =>
        cards.map((c) => {
          const r = c.getBoundingClientRect();
          const rect = (s) => c.querySelector(s).getBoundingClientRect();
          return [
            r.width,
            r.height,
            rect(".newsImage").height,
            ...["h3", "p", "time", "strong"].map((s) => rect(s).y - r.y),
            rect("strong").x - rect("time").right,
            r.right - rect("strong").right,
          ];
        }),
      );
      if (!sizes.has(width)) sizes.set(width, rows[0]);
      for (const row of rows) {
        row
          .slice(0, 7)
          .forEach((x, i) =>
            assert.ok(
              Math.abs(x - sizes.get(width)[i]) <= 1,
              JSON.stringify({ width, path, row, expected: sizes.get(width) }),
            ),
          );
        assert.ok(row[7] > 0 && row[8] > 0);
      }
    }
    assert.deepEqual(
      await p
        .locator(".newsCard")
        .last()
        .evaluate((c) =>
          ["h3", "p"].map(
            (s) => getComputedStyle(c.querySelector(s)).webkitLineClamp,
          ),
        ),
      ["2", "3"],
    );
    await p.locator(".newsCard").first().locator("strong").click();
    await p.waitForURL("**/haberler/okuma-rehberi");
  }
  await p.close();
}

// Replace the local fixture's empty settings only in the browser's Next navigation response.
export async function checkEdgeCases(browser, base) {
  for (const count of [0, 1, 3]) {
    const p = await browser.newPage();
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const slides = Array.from({ length: count }, (_, i) => ({
      id: "slide" + i,
      title: "Slide " + i,
      description: "",
      book: "",
      enabled: true,
      order: i,
      desktop: ["/moe-logo.png", "/slow.webp", "/moe-logo.jpg"][i],
      mobile: "",
      desktopX: 50,
      desktopY: 50,
      mobileX: 50,
      mobileY: 50,
      duration: 3,
    }));
    let injected = false;
    await p.route("**/?_rsc=*", async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(
        '"settings":{}',
        '"settings":' + JSON.stringify({ heroSlides: JSON.stringify(slides) }),
      );
      injected = body.includes("heroSlides");
      await route.fulfill({ response, body });
    });
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    await p.route("**/slow.webp", async (r) => {
      await gate;
      await r.fulfill({ status: 404, body: "" });
    });
    await p.goto(base + "/haberler", { waitUntil: "networkidle" });
    await p
      .locator('a[href="/"]')
      .first()
      .evaluate((el) => el.click());
    await p.waitForURL(base + "/");
    await p.locator("main.home").waitFor();
    assert.ok(injected);
    assert.equal(await p.locator(".slider").count(), Number(count > 1));
    if (count) assert.equal(await p.locator(".hero h1").innerText(), "Slide 0");
    if (count === 3) {
      await p.waitForTimeout(7300);
      await p.locator(".moe-slider-pause").click();
      release();
      await p.waitForTimeout(600);
      assert.equal(await p.locator(".hero h1").innerText(), "Slide 0");
      await p.locator('[aria-label="Sonraki manga"]').click();
      await p
        .getByRole("heading", { name: "Slide 2", exact: true })
        .waitFor({ timeout: 4000 });
    }
    assert.deepEqual(errors, []);
    await p.close();
  }
}
