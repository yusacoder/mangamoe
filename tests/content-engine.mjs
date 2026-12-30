import { test } from "node:test";
import assert from "node:assert/strict";
import {
  chapterLinks,
  catalog,
  chapter,
  gaps,
  parseNumber,
  normalize,
  indexBooks,
} from "../lib/content-engine/catalog.ts";
import { download } from "../lib/validate.ts";
test("Turkish aliases, Unicode and independent ID/format vetoes", () => {
  const match = indexBooks([
    {
      id: "attack",
      data: {
        title: "Shingeki no Kyojin",
        en: "Attack on Titan",
        original: "Titanlara Saldırı",
        aliases: "Titanlara Saldırı, Attack on Titan, Yan seri",
        ja: "進撃の巨人",
        mal_id: "23390",
        format: "Manga",
      },
    },
  ]);
  assert.equal(
    match({
      title: "Yan seri",
      format: "Manga",
      mal_id: "23390",
      chapters: [],
    })[0].automatic,
    false,
  );
  for (const title of [
    "Titanlara Saldiri",
    "Attack-on-Titan Manga",
    "進撃の巨人",
  ]) {
    const series = { title, format: "Manga", chapters: [] };
    assert.equal(match(series)[0].automatic, false);
    assert.equal(match({ ...series, mal_id: "23390" })[0].automatic, true);
    assert.deepEqual(match({ ...series, mal_id: "1" }), []);
    assert.deepEqual(match({ ...series, format: "Light Novel" }), []);
  }
  for (const [a, b] of [
    ["Tokyo Ghoul", "Tokyo Ghoul:re"],
    ["Solo Leveling", "Solo Leveling Ragnarok"],
    ["Naruto", "Boruto"],
  ])
    assert.notEqual(normalize(a), normalize(b));
});
test("Printed numbers, extras and gaps", () => {
  for (const s of [
    "1. Bölüm",
    "Bölüm 1",
    "CH 001",
    "Ch. 1",
    "Volume 1 Chapter 1",
    "Cilt 1 Bölüm 1",
  ])
    assert.equal(parseNumber(s).key, "1");
  assert.deepEqual(
    ["10.10", "11", "10.1", "2", "1", "10.2"]
      .map(parseNumber)
      .sort((a, b) => a.order - b.order)
      .map((n) => n.key),
    ["1", "2", "10.1", "10.2", "10.10", "11"],
  );
  assert.equal(parseNumber("Omake").key, "omake");
  assert.deepEqual(gaps([1, 3, 4, 6]), [2, 5]);
});
test("Catalog and chapter discovery stay on the same source and series", () => {
  const url = "https://example.com/manga/test";
  assert.equal(
    catalog("<loc>" + url + '</loc><a href="https://evil.test/seri/test">', url)
      .length,
    1,
  );
  assert.deepEqual(
    chapterLinks(
      '<a href="/manga/test/bolum-1"><a href="/manga/other/bolum-2">',
      url,
    ),
    [url + "/bolum-1"],
  );
  assert.throws(() => catalog("<html>Forbidden</html>", url));
});
test("Truncated and duplicate chapters stay out", () => {
  const data = {
    externalChapterId: "c",
    chapterNumber: "1",
    language: "tr",
    publishedAt: "2026-01-01T00:00:00Z",
    pages: ["https://example.com/a"],
    pageCount: 2,
  };
  assert.equal(chapter.safeParse(data).success, false);
  assert.equal(
    chapter.safeParse({ ...data, pages: [...data.pages, ...data.pages] })
      .success,
    false,
  );
});
test("Reject unsafe transport and address literals before networking", async () => {
  for (const url of [
    "http://example.org",
    "https://127.1",
    "https://localhost",
    "https://[::1]",
    "https://user@example.org",
  ])
    await assert.rejects(download(new URL(url), false));
});
import { externalLinks, readerAddress } from "../lib/content-engine/links.ts";
test("External reader keeps original source, series and printed label", () => {
  const base = "https://toontaku.com/sitemap-series/bleach.xml",
    url = "https://toontaku.com/seri/bleach/bolum/";
  assert.equal(readerAddress(base), "https://toontaku.com/seri/bleach");
  assert.deepEqual(
    externalLinks(base, [
      url + "10.10",
      url + "10.1",
      url + "1",
      url + "1",
      "https://other.example/seri/bleach/bolum/2",
      url + "../other",
    ]).map((l) => l.label),
    ["1", "10.1", "10.10"],
  );
  assert.deepEqual(externalLinks("https://example.org", [url + "1"]), []);
  assert.deepEqual(
    chapterLinks(
      '<a href="/webtoon/test/3">',
      "https://trmanga.com/webtoon/test",
    ),
    ["https://trmanga.com/webtoon/test/3"],
  );
});

import { pageList } from "../lib/content-engine/panels.ts";
test("Reader uses only complete public chapter lists in publisher order",()=>{
 const root="https://cdn.toontaku.com/manga/abc/chapter/def/";
 const urls=[root+"05.png", root+"10.jpg"];
 const doc=JSON.stringify({chapterNumber:1,isAccessDenied:false,isLocked:false,accessDecision:{canRead:true,isPurchased:false,accessType:"allowed"},readerContent:{readerContentKind:"images",imageUrls:urls,totalPages:2}});
 assert.deepEqual(pageList(doc,"1"),urls);
 assert.throws(()=>pageList(doc,"2"));
 for(const bad of [doc.replace("allowed","preview"),doc.replace("false","true"),doc.replace("10.jpg","05.png"),doc.replace("cdn.","outside."),doc.replace("Pages\":2","Pages\":3"),doc.replace("def/10","other/10")])assert.throws(()=>pageList(bad,"1"));
});
