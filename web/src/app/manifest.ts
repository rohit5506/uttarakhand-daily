import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Uttarakhand Daily",
    short_name: "UK Daily",
    description:
      "Daily Uttarakhand News, Haldwani Local Updates & Govt Jobs",
    start_url: "/",
    display: "standalone",
    background_color: "#fafaf9",
    theme_color: "#065f46",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
