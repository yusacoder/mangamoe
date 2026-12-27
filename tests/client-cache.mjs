import test from "node:test";
import assert from "node:assert/strict";
import {
  transitionAccount,
  clearAccountData,
  accountMarker,
} from "../lib/client-session.ts";
import { catalogKey, MAL_TTL } from "../lib/mal-cache-key.ts";
function fakeStorage(entries) {
  const m = new Map(entries);
  return {
    get length() {
      return m.size;
    },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => m.set(k, v),
    removeItem: (k) => m.delete(k),
  };
}
test("same account reuses resumable upload and reader state across refresh; another account cannot see prior local data", () => {
  const s = fakeStorage([
    [accountMarker, "A"],
    ["moe:recent:A-chapter", "read"],
    ["moe:tus:file", "signed"],
    ["tus::same", "upload"],
    ["moe:reader:manga", "rtl"],
    ["moe:shelf", "guest-shelf"],
    ["moe:progress", "guest-history"],
    ["unrelated", "keep"],
  ]);
  transitionAccount(s, undefined, "A");
  assert.equal(s.getItem("moe:tus:file"), "signed");
  assert.equal(s.getItem("moe:recent:A-chapter"), "read");
  transitionAccount(s, "A", "B");
  assert.equal(s.getItem(accountMarker), "B");
  for (const k of ["moe:recent:A-chapter", "moe:tus:file", "tus::same"])
    assert.equal(s.getItem(k), null);
  assert.equal(s.getItem("moe:reader:manga"), "rtl");
  assert.equal(s.getItem("moe:shelf"), "guest-shelf");
  assert.equal(s.getItem("moe:progress"), "guest-history");
  assert.equal(s.getItem("unrelated"), "keep");
  s.setItem("moe:recent:B", "saved");
  clearAccountData(s);
  assert.equal(s.getItem("moe:recent:B"), null);
  assert.equal(s.getItem(accountMarker), null);
});
test("catalog cache groups canonical manga IDs and equal normalized public queries, not providers", () => {
  assert.equal(MAL_TTL, 86400);
  const mal = catalogKey("https://myanimelist.net/manga/0042/name", "mal");
  assert.deepEqual(mal.key, catalogKey("42", "mal").key);
  assert.equal(mal.tag, "mal:42");
  assert.notDeepEqual(mal.key, catalogKey("42", "jikan").key);
  assert.deepEqual(
    catalogKey("  One    Piece ", "mal").key,
    catalogKey("one piece", "mal").key,
  );
  assert.ok(!catalogKey("One Piece", "mal").tag.includes("Piece"));
  assert.notEqual(
    catalogKey("One Piece", "mal").tag,
    catalogKey("Blue Lock", "mal").tag,
  );
});
