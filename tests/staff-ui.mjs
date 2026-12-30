import { chromium } from "playwright-core";
import {
  cookie,
  userA,
  userB,
} from "./fixtures/reading-discussion-session.mjs";
import assert from "node:assert/strict";
const base = "http://localhost:3198";
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
async function context(id, aal2 = true) {
  const c = await b.newContext();
  await c.route("https://**", (route) => route.abort());
  await c.routeWebSocket("wss://**", (ws) => ws.close());
  const x = cookie(id),
    j = JSON.parse(Buffer.from(x.value.slice(7), "base64url"));
  if (aal2) {
    const parts = j.access_token.split(".");
    parts[1] = Buffer.from(
      JSON.stringify({
        ...JSON.parse(Buffer.from(parts[1], "base64url")),
        aal: "aal2",
      }),
    ).toString("base64url");
    j.access_token = parts.join(".");
  }
  x.value = "base64-" + Buffer.from(JSON.stringify(j)).toString("base64url");
  await c.addCookies([x]);
  const p = await c.newPage();
  p.on("pageerror", (e) => console.log("UI exception", e.message));
  p.on("response", (r) => {
    if (r.url().includes("/api/desk") && r.status() >= 400)
      console.log("desk HTTP", r.status());
  });
  p.setDefaultTimeout(25000);
  return p;
}
const click = (p, name) =>
  p.getByRole("button", { name, exact: true }).first().click();
const check = async (p) =>
  assert.equal(
    await p.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
    true,
  );
const a = await context(userA),
  ed = await context(userB);
try {
  await a.goto(base + "/yonetim", { timeout: 90000 });
  await a.getByText("Toplam yetkili").waitFor();
  assert.equal(await ed.locator(".moe-desk").count(), 0);
  await ed.goto(base + "/yonetim");
  assert.equal(await ed.locator(".moe-desk").count(), 0);
  await click(a, "Yetkili Ekle");
  await a.locator(".desk-pick").first().click();
  for (const name of ["Yorum Moderatörü", "Haber Editörü"])
    await a.getByRole("checkbox", { name: new RegExp(name) }).check();
  await click(a, "Görevleri kaydet");
  await a.getByRole("dialog").waitFor({ state: "hidden" });
  await click(a, "Yetkili Yönetimi");
  await a.getByText("@qa_beta").first().waitFor();
  await check(a);
  await a.screenshot({ path: "../desktop.png", animations: "disabled" });
  await ed.reload();
  await ed.getByText("İşlemlerim", { exact: true }).waitFor();
  assert.equal(
    await ed
      .locator(".moe-desk aside")
      .innerText()
      .then((v) =>
        /Kurucu araçları|Yetkili Yönetimi|Kullanıcılar|Duyurular/.test(v),
      ),
    false,
  );
  await ed.setViewportSize({ width: 390, height: 844 });
  await check(ed);
  await click(ed, "Yönetim menüsü");
  await click(ed, "Haberler");
  await click(ed, "Haber oluştur");
  await ed.locator("dialog input").first().fill("Yayın öncesi test");
  await ed.locator("dialog textarea").first().fill("Deneme içeriği");
  await click(ed, "Mobil önizleme");
  await check(ed);
  await ed.screenshot({ path: "../mobile.png", animations: "disabled" });
  await click(ed, "Taslak kaydet");
  await ed.getByText("Yayın öncesi test", { exact: true }).first().waitFor();
  const mfa = await context(userB, false);
  await mfa.goto(base + "/yonetim");
  await mfa.getByText(/iki aşamalı doğrulamayı tamamla/).waitFor();
  await a.setViewportSize({ width: 360, height: 800 });
  await check(a);
  await a.locator(".desk-card summary").first().click();
  await check(a);
  await click(a, "Yetkileri askıya al");
  await a.locator("dialog textarea").fill("QA");
  await click(a, "İşlemi onayla");
  await a.getByRole("dialog").waitFor({ state: "hidden" });
  const result = await ed.evaluate(
    async (actor) =>
      (
        await fetch("/api/desk", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ actor, op: "news", read: true }),
        })
      ).status,
    userB,
  );
  assert.equal(result, 403);
  console.log(
    "PASS staff UI, mobile and desktop, MFA, scoped menus, real local SQL grant, draft save, suspension",
  );
} catch (e) {
  for (const p of [a, ed])
    console.log(p.url(), (await p.locator("body").innerText()).slice(0, 800));
  throw e;
} finally {
  await b.close();
}
