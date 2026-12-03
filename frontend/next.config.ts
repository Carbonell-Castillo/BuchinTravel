import type { NextConfig } from "next";

/**
 * Sitio 100% estático (`next build` → carpeta `out/`).
 * Se sube tal cual a Hostinger junto a la carpeta `api/` (PHP).
 * No usamos rutas dinámicas: los IDs viajan en la query (?id=), así cada
 * página es un único index.html que funciona en cualquier hosting.
 */
const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
