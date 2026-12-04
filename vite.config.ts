import { defineConfig } from "vite";

export default defineConfig({
  server: {
    // The game server (`npm run dev:server`) answers everything under /api, including the live connection.
    proxy: { "/api": { target: "http://127.0.0.1:8787", ws: true } },
  },
  build: {
    // The map library alone is about 1 MB minified and can't be split, so the default 500 kB warning would always fire.
    chunkSizeWarningLimit: 1200,
    rolldownOptions: {
      output: {
        // The map library and three.js are each about 1 MB, so they go in their own files.
        // Browsers then download them alongside the game's code and keep them cached between updates.
        codeSplitting: {
          groups: [
            { name: "maplibre", test: /node_modules[\\/]maplibre-gl/ },
            { name: "three", test: /node_modules[\\/]three/ },
          ],
        },
      },
    },
  },
});
