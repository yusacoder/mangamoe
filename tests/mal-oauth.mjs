import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import {
  malOAuthConfig,
  newMalState,
  validateMalState,
  malError,
} from "../lib/mal-oauth.ts";
const config = {
  MAL_CLIENT_ID: "mock",
  MAL_CLIENT_SECRET: "mock-secret",
  MAL_CALLBACK: "https://www.mangamoe.net/api/mal",
};
test("only complete HTTPS OAuth settings enable account linking, not catalogue alone", () => {
  assert.equal(malOAuthConfig({ MAL_CLIENT_ID: "mock" }), null);
  assert.equal(malOAuthConfig({ ...config, MAL_CALLBACK: "not-url" }), null);
  assert.equal(
    malOAuthConfig({
      ...config,
      MAL_CALLBACK: "https://www.mangamoe.net/api/mal?next=evil",
    }),
    null,
  );
  assert.equal(malOAuthConfig(config).callback, config.MAL_CALLBACK);
});
test("provider-supported plain PKCE state and verifier are random and bound to current account", () => {
  const a = newMalState("a"),
    b = newMalState("a");
  assert.notEqual(a.state, b.state);
  assert.equal(validateMalState(a.cookie, "a", a.state), a.verifier);
  for (const [member, state] of [
    ["b", a.state],
    ["a", b.state],
    ["a", null],
    ["a", "0"],
  ])
    assert.equal(validateMalState(a.cookie, member, state), null);
  assert.equal(validateMalState(a.cookie + ".x", "a", a.state), null);
  assert.equal(malError(429), "rate");
  assert.equal(malError(403), "permission");
  assert.equal(malError(400), "expired");
});
const source = fs.readFileSync(
  new URL("../app/api/mal/route.ts", import.meta.url),
  "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
test("actual route with mocked provider: flow, account binding, denial, optional favorites, replay rejection", async () => {
  const previousEnv = { ...process.env };
  Object.assign(process.env, config);
  let cookie = "",
    writes = [],
    tokenCalls = 0,
    rateCalls = 0,
    owner = "a",
    responseStatus = 200;
  const oldFetch = global.fetch;
  try {
    global.fetch = async (url, options) => {
      assert.equal(options.cache, "no-store");
      if (url.endsWith("/token")) {
        tokenCalls++;
        assert.equal(options.body.get("code_verifier").length, 96);
        assert.equal(options.body.get("redirect_uri"), config.MAL_CALLBACK);
        return Response.json(
          { access_token: "mock-access" },
          { status: responseStatus },
        );
      }
      if (url.endsWith("/@me")) return Response.json({ name: "mock-user" });
      if (url.includes("/mangalist?"))
        return Response.json({
          data: [
            {
              node: { id: 12, title: "Mock manga" },
              list_status: { status: "reading" },
            },
          ],
          paging: {},
        });
      if (url.includes("/favorites"))
        throw Error("optional service unavailable");
      throw Error("unexpected path");
    };
    const modules = {
      "@/lib/http": { post: (fn) => fn },
      "@/lib/server": {
        active: true,
        gate: async () => ({
          user: { id: owner },
          d: {
            from: () => ({
              upsert: (row) => ({ throwOnError: async () => writes.push(row) }),
            }),
          },
        }),
        limit: async () => {
          rateCalls++;
        },
      },
      "next/cache": {},
      "@/lib/mal-cache-key": {},
      "@/lib/mal-oauth": {
        malOAuthConfig,
        newMalState,
        validateMalState,
        malError,
      },
      "next/headers": {
        cookies: async () => ({
          get: () => ({ value: cookie }),
          set: (_, value) => {
            cookie = value;
          },
        }),
      },
      "next/server": {
        NextResponse: {
          redirect: (url, opts) => ({ url: String(url), ...opts }),
        },
      },
    };
    const lookup = {};
    const js=ts.transpileModule(fs.readFileSync(new URL("../lib/manga-lookup.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    new Function("require","exports",js)(name=>name==="./server"?modules["@/lib/server"]:{},lookup);
    modules["@/lib/manga-lookup"]=lookup;
    const exports = {};
    new Function("require", "exports", compiled)((name) => {
      if (!(name in modules)) throw Error(name);
      return modules[name];
    }, exports);
    const invoke = (suffix, headers = {}) =>
      exports.GET(new Request(config.MAL_CALLBACK + suffix, { headers }));
    const start = await invoke("?connect=1");
    assert.match(start.url, /myanimelist.net\/v1\/oauth2\/authorize/);
    const params = new URL(start.url).searchParams;
    const state = params.get("state");
    assert.equal(params.get("code_challenge_method"), "plain");
    assert.equal(params.get("code_challenge").length, 96);
    assert.equal(start.headers["Cache-Control"], "private, no-store");
    owner = "b";
    assert.match((await invoke("?code=x&state=" + state)).url, /mal=expired$/);
    assert.equal(tokenCalls, 0);
    owner = "a";
    const denyState = new URL(
      (await invoke("?connect=1")).url,
    ).searchParams.get("state");
    assert.match(
      (await invoke("?error=access_denied&state=" + denyState)).url,
      /mal=denied$/,
    );
    assert.equal(tokenCalls, 0);
    assert.equal(cookie, "");
    const valid = new URL((await invoke("?connect=1")).url).searchParams.get(
      "state",
    );
    assert.match((await invoke("?code=x&state=" + valid)).url, /mal=linked$/);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].member, "a");
    assert.equal(writes[0].list[0].mal_id, "12");
    assert.equal(writes[0].list[0].reading, "reading");
    assert.equal(JSON.stringify(writes).includes("mock-access"), false);
    assert.match((await invoke("?code=x&state=" + valid)).url, /mal=expired$/);
    const limited = new URL((await invoke("?connect=1")).url).searchParams.get(
      "state",
    );
    responseStatus = 429;
    assert.match((await invoke("?code=x&state=" + limited)).url, /mal=rate$/);
    assert.equal(writes.length, 1);
    assert.ok(rateCalls >= 4);
    assert.match(
      (await invoke("?connect=1", { "sec-fetch-site": "cross-site" })).url,
      /mal=expired$/,
    );
    assert.equal(cookie, "");
  } finally {
    global.fetch = oldFetch;
    for (const key of Object.keys(config)) {
      if (previousEnv[key] === undefined) delete process.env[key];
      else process.env[key] = previousEnv[key];
    }
  }
});
test("actual Google callback mocked: single-use code exchange, confirmed email, fixed same-origin return", async () => {
  const source = fs.readFileSync(
    new URL("../app/auth/callback/route.ts", import.meta.url),
    "utf8",
  );
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  let confirmed = true,
    exchangeError = false,
    calls = 0,
    signouts = 0;
  const modules = {
    "next/server": {
      NextResponse: {
        redirect: (url, opts) => ({ url: String(url), ...opts }),
      },
    },
    "@/lib/server": {
      active: true,
      session: async () => ({
        auth: {
          exchangeCodeForSession: async () => {
            calls++;
            return { error: exchangeError };
          },
          getUser: async () => ({
            data: { user: confirmed ? { email_confirmed_at: "today" } : {} },
            error: null,
          }),
          signOut: async () => {
            signouts++;
          },
        },
      }),
    },
  };
  const exports = {};
  new Function("require", "exports", compiled)(
    (name) => modules[name],
    exports,
  );
  const invoke = (suffix) =>
    exports.GET(new Request("https://www.mangamoe.net/auth/callback" + suffix));
  const success = await invoke("?code=single&next=https://evil.invalid");
  assert.equal(success.url, "https://www.mangamoe.net/profil");
  assert.equal(success.headers["Cache-Control"], "no-store");
  assert.match((await invoke("?error=access_denied")).url, /auth=failed$/);
  assert.equal(calls, 1);
  confirmed = false;
  assert.match((await invoke("?code=fake")).url, /auth=failed$/);
  assert.equal(signouts, 1);
  exchangeError = true;
  assert.match((await invoke("?code=expired")).url, /auth=failed$/);
});
