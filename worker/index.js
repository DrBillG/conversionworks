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
      const redirect = Response.redirect(target.toString(), 301);
      return root === GTME_ROOT ? decorateGtme(redirect, url.pathname) : redirect;
    }

    const direct = root === GTME_ROOT ? gtmeDirectAsset(url.pathname) : null;
    const assetUrl = new URL(request.url);
    assetUrl.pathname = direct || assetPath(url.pathname, root);
    let response = await fetchAsset(env, assetUrl, request);
    if (!direct && response.status === 404 && acceptsHtml(request)) {
      const indexUrl = new URL(assetUrl);
      indexUrl.pathname = `${root}/`;
      response = await fetchAsset(env, indexUrl, request);
    }
    return root === GTME_ROOT ? decorateGtme(response, url.pathname) : response;
  },
};

const STATIC_ASSET = /\.(?:avif|gif|ico|jpe?g|png|svg|webp|woff2?|ttf|otf)$/i;
const FINGERPRINTED_ASSET = /\.[0-9a-f]{8,}\.(?:avif|gif|ico|jpe?g|png|svg|webp|woff2?|ttf|otf)$/i;

export function gtmeDirectAsset(pathname) {
  const bare = pathname === "/" ? pathname : pathname.replace(/\/index\.html$/, "").replace(/\/+$/, "");
  if (bare === "/privacy") return "/gotomarketexperts/privacy/index.html";
  if (bare === "/terms") return "/gotomarketexperts/terms/index.html";
  if (bare === "/sample-plan") return "/gotomarketexperts/sample-plan/index.html";
  if (pathname === "/robots.txt") return "/gotomarketexperts/robots.txt";
  if (pathname === "/sitemap.xml") return "/gotomarketexperts/sitemap.xml";
  return null;
}

export function decorateGtme(response, pathname) {
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.delete("Strict-Transport-Security");
  headers.delete("Content-Security-Policy");
  const contentType = headers.get("content-type") || "";
  if (/^text\/html\b/i.test(contentType)) {
    headers.set("content-type", "text/html; charset=utf-8");
  }
  if (STATIC_ASSET.test(pathname)) {
    headers.set(
      "Cache-Control",
      FINGERPRINTED_ASSET.test(pathname)
        ? "public, max-age=31536000, immutable"
        : "public, max-age=604800",
    );
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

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
