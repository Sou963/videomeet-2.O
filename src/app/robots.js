export default function robots() {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/"],
    },
    sitemap: "https://videomeet-2-o-k5ui.onrender.com/sitemap.xml",
  };
}
