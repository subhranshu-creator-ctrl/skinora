import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Skinbeauty4u",
    short_name: "Skinbeauty4u",
    description:
      "Skinbeauty4u — YOUR SKIN, YOUR HAIR, OUR SCIENCE. AI-powered skin and visible hair analysis, personalised guidance, and official AI assessment reports.",
    start_url: "/",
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
        name: "AI Skin & Hair Analysis",
        short_name: "AI Analysis",
        description: "Start a Skinbeauty4u AI assessment",
        url: "/ai-analysis",
        icons: [
          {
            src: "/icons/icon-192x192.png",
            sizes: "192x192",
            type: "image/png",
          },
        ],
      },
      {
        name: "My Dashboard",
        short_name: "Dashboard",
        description: "Open your Skinbeauty4u personal dashboard",
        url: "/dashboard",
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
