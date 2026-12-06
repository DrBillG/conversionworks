import assert from "node:assert/strict";
import test from "node:test";
import worker, { isSermonPageAlias, sermonAssetPath } from "./index.js";

const SERMON = "sermonvideo.conversionworks.site";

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
