import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import worker, { isSermonPageAlias, sermonAssetPath } from "./index.js";

const SERMON = "sermonvideo.conversionworks.site";
const GTME = "gotomarketexperts.app";
const GTME_PAGE = readFileSync(new URL("../public/gotomarketexperts/index.html", import.meta.url), "utf8");

function assetsFrom(files, redirects = {}) {
  return {
    async fetch(request) {
      const url = new URL(request.url);
      const location = redirects[url.pathname];
      if (location) {
        return new Response(null, { status: 307, headers: { location } });
      }
      if (Object.hasOwn(files, url.pathname)) {
        return new Response(files[url.pathname].body, {
          status: 200,
          headers: { "content-type": files[url.pathname].type },
        });
      }
      return new Response("missing", { status: 404 });
    },
  };
}

function sermonAssets() {
  return assetsFrom(
    {
      "/sermonvideo/": { body: "<html id=\"start\">sermon</html>", type: "text/html" },
      "/sermonvideo/img/before.jpg": { body: "jpeg", type: "image/jpeg" },
      "/sermonvideo/clips/cinematic.mp4": { body: "mp4", type: "video/mp4" },
      "/": { body: "directory home", type: "text/html" },
    },
    { "/sermonvideo/index.html": "/sermonvideo/" },
  );
}

function call(host, path, env, accept = "text/html") {
  return worker.fetch(new Request(`https://${host}${path}`, { headers: { accept } }), env);
}

test("root asset path is the sermon directory, not index.html", () => {
  assert.equal(sermonAssetPath("/"), "/sermonvideo/");
  assert.equal(sermonAssetPath("/index.html"), "/sermonvideo/");
  assert.equal(sermonAssetPath("/img/before.jpg"), "/sermonvideo/img/before.jpg");
  assert.equal(sermonAssetPath("/clips/cinematic.mp4"), "/sermonvideo/clips/cinematic.mp4");
  assert.equal(isSermonPageAlias("/sermonvideo/"), true);
  assert.equal(isSermonPageAlias("/sermonvideo/img/before.jpg"), false);
});

test("sermon host / returns the page with 200 and does not redirect", async () => {
  const response = await call(SERMON, "/", { ASSETS: sermonAssets() });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("location"), null);
  assert.match(await response.text(), /id="start"/);
});

test("sermon host follows the index.html 307 internally", async () => {
  const response = await call(SERMON, "/index.html", { ASSETS: sermonAssets() });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("location"), null);
});

test("sermon host /sermonvideo/ 301s to / and keeps the query", async () => {
  const response = await call(SERMON, "/sermonvideo/?ref=1", { ASSETS: sermonAssets() });
  assert.equal(response.status, 301);
  assert.equal(response.headers.get("location"), `https://${SERMON}/?ref=1`);
});

test("relative img and clips load from the sermon root", async () => {
  const env = { ASSETS: sermonAssets() };
  const image = await call(SERMON, "/img/before.jpg", env, "image/jpeg");
  const clip = await call(SERMON, "/clips/cinematic.mp4", env, "video/mp4");
  assert.equal(image.status, 200);
  assert.equal(image.headers.get("content-type"), "image/jpeg");
  assert.equal(clip.status, 200);
  assert.equal(clip.headers.get("content-type"), "video/mp4");
});

test("prefixed sermon assets still load", async () => {
  const response = await call(SERMON, "/sermonvideo/img/before.jpg", { ASSETS: sermonAssets() }, "image/jpeg");
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "jpeg");
});

test("other hosts are not rewritten", async () => {
  const env = { ASSETS: sermonAssets() };
  const home = await call("conversionworks.site", "/", env);
  assert.equal(home.status, 200);
  assert.equal(await home.text(), "directory home");

  const alias = await call("conversionworks.site", "/sermonvideo/", env);
  assert.equal(alias.status, 200);
  assert.match(await alias.text(), /id="start"/);
  assert.equal(alias.headers.get("location"), null);
});

function gtmeAssets() {
  return assetsFrom(
    {
      "/gotomarketexperts/": { body: GTME_PAGE, type: "text/html" },
      "/": { body: "directory home", type: "text/html" },
      "/sermonvideo/": { body: "<html id=\"start\">sermon</html>", type: "text/html" },
    },
    { "/gotomarketexperts/index.html": "/gotomarketexperts/" },
  );
}

test("gotomarketexperts.app / returns the landing page", async () => {
  const response = await call(GTME, "/", { ASSETS: gtmeAssets() });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("location"), null);
  const body = await response.text();
  const text = body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  assert.match(text, /Give every client a complete go-to-market plan, built with seven AI experts on your team/);
  assert.match(body, /© 2026 Go-To-Market Experts/);
});

test("gotomarketexperts.app follows the index.html 307 internally", async () => {
  const response = await call(GTME, "/index.html", { ASSETS: gtmeAssets() });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("location"), null);
  assert.match(await response.text(), /Go-To-Market Experts/);
});

test("gotomarketexperts.app folder alias 301s to / and keeps the query", async () => {
  const response = await call(GTME, "/gotomarketexperts/?ref=1", { ASSETS: gtmeAssets() });
  assert.equal(response.status, 301);
  assert.equal(response.headers.get("location"), `https://${GTME}/?ref=1`);
});

test("gotomarketexperts.app unknown html path falls back to the page", async () => {
  const response = await call(GTME, "/no-such", { ASSETS: gtmeAssets() });
  assert.equal(response.status, 200);
  assert.match(await response.text(), /<h1>/);
});

test("gotomarketexperts.app missing asset stays 404 when the client does not want html", async () => {
  const response = await call(GTME, "/missing.png", { ASSETS: gtmeAssets() }, "image/png");
  assert.equal(response.status, 404);
});

test("www.gotomarketexperts.app redirects to the apex and keeps path and query", async () => {
  const response = await call("www.gotomarketexperts.app", "/start?ref=1", { ASSETS: gtmeAssets() });
  assert.equal(response.status, 301);
  assert.equal(response.headers.get("location"), `https://${GTME}/start?ref=1`);
});

test("existing hosts stay put when the new site is in the asset set", async () => {
  const env = { ASSETS: gtmeAssets() };
  const home = await call("conversionworks.site", "/", env);
  assert.equal(home.status, 200);
  assert.equal(home.headers.get("location"), null);
  assert.equal(await home.text(), "directory home");

  const sermon = await call(SERMON, "/", env);
  assert.equal(sermon.status, 200);
  assert.match(await sermon.text(), /id="start"/);

  const onMainHost = await call("conversionworks.site", "/gotomarketexperts/", env);
  assert.equal(onMainHost.status, 200);
  assert.equal(onMainHost.headers.get("location"), null);
  assert.match(await onMainHost.text(), /Go-To-Market Experts/);

  const otherWww = await call("www.conversionworks.site", "/", env);
  assert.equal(otherWww.status, 200);
  assert.equal(await otherWww.text(), "directory home");
});

test("landing page keeps the approved copy and does not name the other brands", () => {
  assert.equal(
    GTME_PAGE.match(/<script async src="https:\/\/meclabsai\.com\/embed\/chat\.js\?appId=Z1kR36e9JV7Q"><\/script>/g).length,
    1,
  );
  assert.equal(GTME_PAGE.match(/Start a plan for a client/g).length, 2);
  assert.match(GTME_PAGE, /MecAI\("open"\)/);
  assert.match(GTME_PAGE, /Who is this for\?/);
  assert.match(GTME_PAGE, /Four founding pilot seats are open at no cost\. After that, join the list for founding pricing\./);
  const visible = GTME_PAGE.replace(/<script\b[\s\S]*?<\/script>/gi, "");
  for (const banned of [
    "MinistryAI",
    "church",
    "ministry",
    "ConversionWorks",
    "conversionworks",
    "Sermon Video",
    "MECLABS",
    "meclabs",
  ]) {
    assert.equal(visible.toLowerCase().includes(banned.toLowerCase()), false, banned);
  }
});
