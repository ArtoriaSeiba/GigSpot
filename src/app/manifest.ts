import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "GigSpot",
    short_name: "GigSpot",
    description: "Band management and WebAR rehearsal",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#151419",
    theme_color: "#101014",
    icons: [
      { src: "/gigspot-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/gigspot-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/gigspot-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

