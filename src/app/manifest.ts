import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/app",
    name: "Skinbeauty4u",
    short_name: "Skinbeauty4u",
    description:
      "Skinbeauty4u — YOUR SKIN, YOUR HAIR, OUR SCIENCE. AI-powered skin and visible hair analysis, personalised guidance, and official AI assessment reports.",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    prefer_related_applications: false,
    background_color: "#FAF8F2",
    theme_color: "#FAF8F2",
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
        name: "Start Skin Analysis",
        short_name: "Skin Scan",
        description: "Open guided AI skin scan in Skinbeauty4u App",
        url: "/app?tab=analysis",
        icons: [
          {
            src: "/icons/icon-192x192.png",
            sizes: "192x192",
            type: "image/png",
          },
        ],
      },
      {
        name: "My Skin Progress",
        short_name: "Progress",
        description: "Compare past & recent AI skin analyses",
        url: "/app?tab=progress",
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
