import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  define: { __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC") },
  base: "./",
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icons/*.png", "splash/*.png", "apple-touch-icon*.png"],
      manifest: {
        name: "Pace",
        short_name: "Pace",
        description: "Personal running coach",
        start_url: "./",
        scope: "./",
        display: "standalone",
        orientation: "portrait",
        background_color: "#000000",
        theme_color: "#000000",
        icons: [
          { src: "icons/icon-192.png?v=2", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png?v=2", sizes: "512x512", type: "image/png" },
          { src: "icons/icon-512-maskable.png?v=2", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        navigateFallback: "index.html",
        // App shell + the Python runtime + engine: the whole app works offline after first load.
        globPatterns: ["**/*.{js,mjs,css,html,svg,png,ico,webmanifest}", "pyodide/*.{wasm,json,txt}", "engine-bundle.json"],
        // Text recognition files are large and only needed when reading a screenshot: cached on first use.
        globIgnores: ["tesseract/**"],
        maximumFileSizeToCacheInBytes: 16 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.origin === "https://fonts.googleapis.com" || url.origin === "https://fonts.gstatic.com",
            handler: "StaleWhileRevalidate",
            options: { cacheName: "pace-fonts", cacheableResponse: { statuses: [0, 200] } },
          },
          {
            urlPattern: ({ url }) => url.pathname.includes("/tesseract/"),
            handler: "CacheFirst",
            options: { cacheName: "pace-ocr", cacheableResponse: { statuses: [200] } },
          },
        ],
      },
    }),
  ],
});
