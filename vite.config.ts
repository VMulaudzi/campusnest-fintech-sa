import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { nitro } from "nitro/vite";
import { liveVoiceDev } from "./live-vite-plugin";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  // Inline (empty) PostCSS config stops Vite from loading postcss.config.mjs,
  // which belongs to the Next.js build. Tailwind runs via @tailwindcss/vite here.
  css: { postcss: { plugins: [] } },
  plugins: [
    tanstackStart({
      server: { entry: "server" },
    }),
    react(),
    tailwindcss(),
    liveVoiceDev(),
    nitro({ preset: "node-server" }),
  ],
});
