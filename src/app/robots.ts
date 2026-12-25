import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: [
          "/",
          "/cofounder",
          "/about",
          "/contact",
          "/ai-analysis",
          "/reviews",
        ],
        disallow: [
          "/ceo",
          "/ceo/",
          "/dashboard",
          "/dashboard/",
          "/ai-analysis/dashboard",
          "/api/",
          "/auth/",
          "/signin",
          "/signup",
          "/forgot-password",
          "/reset-password",
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
