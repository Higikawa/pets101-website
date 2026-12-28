import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://petsandhuman.in"
  ).replace(/\/+$/, "");

  return {
    rules: [
      {
        userAgent: "*",
        allow: [
          "/",
          "/store",
          "/recommend",
          "/privacy-policy",
          "/terms",
          "/refund-policy",
          "/shipping-policy",
          "/contact",
        ],
        disallow: ["/admin", "/account", "/api/"],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
