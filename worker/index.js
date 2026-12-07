// Hostname sites are static folders in dist/ (copied from public/ on build).
// sermonvideo.conversionworks.site serves /sermonvideo at the site root.
// gotomarketexperts.app serves /gotomarketexperts at the site root.
// www.gotomarketexperts.app 301s to the apex. Both names have to be attached
// to this Worker in the Cloudflare dashboard; wrangler.jsonc intentionally
// has no routes, so this file does not declare the domains.
// Asset routing redirects /folder/index.html to /folder/ with a 307; that
// redirect is followed here so the browser stays on /. Other hosts are untouched.
const SERMON_HOST = "sermonvideo.conversionworks.site";
const SERMON_ROOT = "/sermonvideo";
const GTME_APEX = "gotomarketexperts.app";
const GTME_WWW = "www.gotomarketexperts.app";
const GTME_ROOT = "/gotomarketexperts";

const HOST_ROOTS = {
  [SERMON_HOST]: SERMON_ROOT,
  [GTME_APEX]: GTME_ROOT,
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.hostname === GTME_WWW) {
      const target = new URL(request.url);
      target.hostname = GTME_APEX;
      return Response.redirect(target.toString(), 301);
    }

    const root = HOST_ROOTS[url.hostname];
    if (!root) {
      return env.ASSETS.fetch(request);
    }

    if (isPageAlias(url.pathname, root)) {
      const target = new URL("/", url.origin);
      target.search = url.search;
      return Response.redirect(target.toString(), 301);
    }

    const assetUrl = new URL(request.url);
    assetUrl.pathname = assetPath(url.pathname, root);
    let response = await fetchAsset(env, assetUrl, request);
    if (response.status === 404 && acceptsHtml(request)) {
      const indexUrl = new URL(assetUrl);
      indexUrl.pathname = `${root}/`;
      response = await fetchAsset(env, indexUrl, request);
    }
    return response;
  },
};

export function isSermonPageAlias(pathname) {
  return isPageAlias(pathname, SERMON_ROOT);
}

export function sermonAssetPath(pathname) {
  return assetPath(pathname, SERMON_ROOT);
}

function isPageAlias(pathname, root) {
  return pathname === root || pathname === `${root}/` || pathname === `${root}/index.html`;
}

function assetPath(pathname, root) {
  if (pathname === "/" || pathname === "" || pathname === "/index.html") {
    return `${root}/`;
  }
  if (pathname.startsWith(`${root}/`)) return pathname;
  return `${root}${pathname.startsWith("/") ? pathname : `/${pathname}`}`;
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
