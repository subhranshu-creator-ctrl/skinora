import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/app",
    name: "GlowAi4U",
    short_name: "GlowAi4U",
    description:
      "GlowAi4U — AI-Powered Skincare Analysis, personalised daily routines, and skin progress tracking.",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    prefer_related_applications: false,
    background_color: "#FAF6F0",
    theme_color: "#FAF6F0",
    categories: ["beauty", "health", "lifestyle"],
    icons: [
      {
        src: "/icons/icon-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/icon-maskable-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Analyse My Skin",
        short_name: "Analyse",
        description: "Open live GlowAi4U face scanner",
        url: "/app?screen=11",
        icons: [
          {
            src: "/icons/icon-192x192.png",
            sizes: "192x192",
            type: "image/png",
          },
        ],
      },
      {
        name: "Skin History & Progress",
        short_name: "History",
        description: "Compare previous & current skin analyses",
        url: "/app?screen=17",
        icons: [
          {
            src: "/icons/icon-192x192.png",
            sizes: "192x192",
            type: "image/png",
          },
        ],
      },
    ],
  };
}
