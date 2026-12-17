const SITE_ORIGIN = "https://babacybercafe.in";

const PUBLIC_PATHS = [
  "/",
  "/about",
  "/services",
  "/services/insurance",
  "/services/revenue",
  "/services/smc",
  "/services/labour",
  "/services/handloom",
  "/services/rto",
  "/services/central",
  "/instant-services",
  "/insurance",
  "/print",
  "/challan",
  "/faq",
  "/contact",
  "/grievance",
  "/feedback",
  "/privacy",
  "/terms",
] as const;

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export async function onRequest(context: { request: Request }): Promise<Response> {
  const { request } = context;

  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", {
      status: 405,
      headers: {
        Allow: "GET, HEAD",
        "Cache-Control": "public, max-age=300",
        "Content-Type": "text/plain; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const entries = PUBLIC_PATHS.map((path) => {
    const location = escapeXml(`${SITE_ORIGIN}${path}`);
    return `  <url><loc>${location}</loc></url>`;
  });

  const sitemap = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    "</urlset>",
    "",
  ].join("\n");

  return new Response(request.method === "HEAD" ? null : sitemap, {
    status: 200,
    headers: {
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
      "Content-Type": "application/xml; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}
