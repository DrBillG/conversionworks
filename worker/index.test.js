import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import worker, { decorateGtme, isSermonPageAlias, sermonAssetPath } from "./index.js";

const SERMON = "sermonvideo.conversionworks.site";
const GTME = "gotomarketexperts.app";
const GTME_PAGE = readFileSync(new URL("../public/gotomarketexperts/index.html", import.meta.url), "utf8");
const GTME_PRIVACY = readFileSync(new URL("../public/gotomarketexperts/privacy/index.html", import.meta.url), "utf8");
const GTME_TERMS = readFileSync(new URL("../public/gotomarketexperts/terms/index.html", import.meta.url), "utf8");
const GTME_ROBOTS = readFileSync(new URL("../public/gotomarketexperts/robots.txt", import.meta.url), "utf8");
const GTME_SITEMAP = readFileSync(new URL("../public/gotomarketexperts/sitemap.xml", import.meta.url), "utf8");
const GTME_SAMPLE = readFileSync(new URL("../public/gotomarketexperts/sample-plan/index.html", import.meta.url), "utf8");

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
      "/gotomarketexperts/privacy/index.html": { body: GTME_PRIVACY, type: "text/html" },
      "/gotomarketexperts/terms/index.html": { body: GTME_TERMS, type: "text/html" },
      "/gotomarketexperts/sample-plan/index.html": { body: GTME_SAMPLE, type: "text/html" },
      "/gotomarketexperts/robots.txt": { body: GTME_ROBOTS, type: "text/plain; charset=utf-8" },
      "/gotomarketexperts/sitemap.xml": { body: GTME_SITEMAP, type: "application/xml" },
      "/gotomarketexperts/fonts/inter-400.woff2": { body: "woff", type: "font/woff2" },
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
  assert.match(GTME_PAGE, /<title>Go-To-Market Experts — Complete Plans, Seven AI Experts<\/title>/);
  assert.match(GTME_PAGE, /fonts\/inter-400\.woff2/);
  assert.match(GTME_PAGE, /"@type": "FAQPage"/);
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

test("gotomarketexperts.app serves privacy, terms, robots, and sitemap only on that host", async () => {
  const env = { ASSETS: gtmeAssets() };

  const privacy = await call(GTME, "/privacy", env);
  assert.equal(privacy.status, 200);
  assert.equal(privacy.headers.get("content-type"), "text/html; charset=utf-8");
  assert.equal(privacy.headers.get("x-content-type-options"), "nosniff");
  assert.equal(privacy.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
  assert.equal(privacy.headers.get("strict-transport-security"), null);
  assert.equal(privacy.headers.get("content-security-policy"), null);
  assert.match(await privacy.text(), /Privacy Policy for Go-To-Market Experts/);

  const privacySlash = await call(GTME, "/privacy/", env);
  assert.equal(privacySlash.status, 200);
  assert.match(await privacySlash.text(), /Ministry Dynamics LLC/);

  const terms = await call(GTME, "/terms", env);
  assert.equal(terms.status, 200);
  const termsBody = await terms.text();
  assert.match(termsBody, /Terms of Use for Go-To-Market Experts/);
  assert.match(termsBody, /Shasta County, California/);

  const robots = await call(GTME, "/robots.txt", env, "text/plain");
  assert.equal(robots.status, 200);
  const robotsBody = await robots.text();
  assert.match(robotsBody, /User-agent: \*/);
  assert.match(robotsBody, /Allow: \//);
  assert.match(robotsBody, /Sitemap: https:\/\/gotomarketexperts\.app\/sitemap\.xml/);
  assert.doesNotMatch(robotsBody, /GPTBot|ClaudeBot|Google-Extended|CCBot|Bytespider|anthropic-ai/i);

  const sitemap = await call(GTME, "/sitemap.xml", env, "application/xml");
  assert.equal(sitemap.status, 200);
  const sitemapBody = await sitemap.text();
  assert.match(sitemapBody, /<loc>https:\/\/gotomarketexperts\.app\/<\/loc>/);
  assert.match(sitemapBody, /<loc>https:\/\/gotomarketexperts\.app\/privacy<\/loc>/);
  assert.match(sitemapBody, /<loc>https:\/\/gotomarketexperts\.app\/terms<\/loc>/);
  assert.match(sitemapBody, /<loc>https:\/\/gotomarketexperts\.app\/sample-plan<\/loc>/);

  const sample = await call(GTME, "/sample-plan", env);
  assert.equal(sample.status, 200);
  assert.equal(sample.headers.get("content-type"), "text/html; charset=utf-8");
  const sampleBody = await sample.text();
  assert.match(sampleBody, /<title>Sample Go-To-Market Plan — Go-To-Market Experts<\/title>/);
  assert.match(sampleBody, /Sample plan for a fictional company, Acme Analytics/);
  assert.equal(sampleBody.match(/chat\.js\?appId=Z1kR36e9JV7Q/g).length, 1);

  const sampleSlash = await call(GTME, "/sample-plan/", env);
  assert.equal(sampleSlash.status, 200);
  assert.match(await sampleSlash.text(), /Build a plan like this for your client/);

  const mainSample = await call("conversionworks.site", "/sample-plan", env);
  assert.equal(mainSample.status, 404);
  assert.equal(await mainSample.text(), "missing");

  const sermonSample = await call(SERMON, "/sample-plan", env);
  assert.equal(sermonSample.status, 200);
  assert.match(await sermonSample.text(), /id="start"/);

  const font = await call(GTME, "/fonts/inter-400.woff2", env, "font/woff2");
  assert.equal(font.status, 200);
  assert.equal(font.headers.get("cache-control"), "public, max-age=604800");

  const mainPrivacy = await call("conversionworks.site", "/privacy", env);
  assert.equal(mainPrivacy.status, 404);
  assert.equal(await mainPrivacy.text(), "missing");

  const mainRobots = await call("conversionworks.site", "/robots.txt", env, "text/plain");
  assert.equal(mainRobots.status, 404);

  const sermonPrivacy = await call(SERMON, "/privacy", env);
  assert.equal(sermonPrivacy.status, 200);
  assert.match(await sermonPrivacy.text(), /id="start"/);
  assert.equal(sermonPrivacy.headers.get("x-content-type-options"), null);

  const sermonRobots = await call(SERMON, "/robots.txt", env, "text/plain");
  assert.equal(sermonRobots.status, 404);
});

test("fingerprinted fonts and images would cache for a year", () => {
  const response = decorateGtme(
    new Response("font", { headers: { "content-type": "font/woff2" } }),
    "/fonts/inter-400.a1b2c3d4.woff2",
  );
  assert.equal(response.headers.get("cache-control"), "public, max-age=31536000, immutable");
});
