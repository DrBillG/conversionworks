// Serves the Sermon Video Stylizer page on its subdomain from public/sermonvideo,
// which Astro copies to dist/sermonvideo. Every other host is unchanged.
const SERMON_HOST = "sermonvideo.conversionworks.site";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname !== SERMON_HOST) {
      return env.ASSETS.fetch(request);
    }

    const assetUrl = new URL(request.url);
    assetUrl.pathname = sermonAssetPath(url.pathname);
    let response = await env.ASSETS.fetch(new Request(assetUrl, request));
    if (response.status === 404 && acceptsHtml(request)) {
      const indexUrl = new URL(assetUrl);
      indexUrl.pathname = "/sermonvideo/index.html";
      response = await env.ASSETS.fetch(new Request(indexUrl, request));
    }
    return response;
  },
};

function sermonAssetPath(pathname) {
  if (pathname === "/" || pathname === "" || pathname === "/index.html") {
    return "/sermonvideo/index.html";
  }
  if (pathname.startsWith("/sermonvideo/")) return pathname;
  return `/sermonvideo${pathname.startsWith("/") ? pathname : `/${pathname}`}`;
}

function acceptsHtml(request) {
  const accept = request.headers.get("accept") || "";
  return accept.includes("text/html");
}
