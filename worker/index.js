// Sermon Video Stylizer lives in dist/sermonvideo (from public/sermonvideo).
// On sermonvideo.conversionworks.site the site root is that folder. Asset
// routing redirects /sermonvideo/index.html to /sermonvideo/ with a 307; that
// redirect is followed here so the browser stays on /. Other hosts are untouched.
const SERMON_HOST = "sermonvideo.conversionworks.site";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname !== SERMON_HOST) {
      return env.ASSETS.fetch(request);
    }

    if (isSermonPageAlias(url.pathname)) {
      const target = new URL("/", url.origin);
      target.search = url.search;
      return Response.redirect(target.toString(), 301);
    }

    const assetUrl = new URL(request.url);
    assetUrl.pathname = sermonAssetPath(url.pathname);
    let response = await fetchAsset(env, assetUrl, request);
    if (response.status === 404 && acceptsHtml(request)) {
      const indexUrl = new URL(assetUrl);
      indexUrl.pathname = "/sermonvideo/";
      response = await fetchAsset(env, indexUrl, request);
    }
    return response;
  },
};

export function isSermonPageAlias(pathname) {
  return (
    pathname === "/sermonvideo" ||
    pathname === "/sermonvideo/" ||
    pathname === "/sermonvideo/index.html"
  );
}

export function sermonAssetPath(pathname) {
  if (pathname === "/" || pathname === "" || pathname === "/index.html") {
    return "/sermonvideo/";
  }
  if (pathname.startsWith("/sermonvideo/")) return pathname;
  return `/sermonvideo${pathname.startsWith("/") ? pathname : `/${pathname}`}`;
}

async function fetchAsset(env, assetUrl, request) {
  let current = new URL(assetUrl);
  const seen = new Set();
  for (let hop = 0; hop < 4; hop++) {
    if (seen.has(current.pathname)) break;
    seen.add(current.pathname);
    const response = await env.ASSETS.fetch(new Request(current, request));
    if (response.status < 300 || response.status >= 400) return response;
    const location = response.headers.get("location");
    if (!location) return response;
    const next = new URL(location, current);
    if (next.origin !== current.origin) return response;
    current = next;
  }
  return env.ASSETS.fetch(new Request(current, request));
}

function acceptsHtml(request) {
  const accept = request.headers.get("accept") || "";
  return accept.includes("text/html");
}
