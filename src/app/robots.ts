// Served at /robots.txt.

import type { MetadataRoute } from "next";

import { SITE_URL } from "@/src/lib/site-url";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Client galleries are passkey-gated; keep them out of the index.
      // /studio is the photographers' side and has nothing for a crawler.
      disallow: ["/api/", "/*/galleries/", "/*/account", "/studio"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
