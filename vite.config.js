import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { gameIncludes } from "./scripts/includes.mjs";

export default defineConfig({
  plugins: [gameIncludes(), react()],
  // test hooks are compiled out of normal builds
  define: { __TEST_HOOKS__: JSON.stringify(process.env.TEST_HOOKS === "1") },
  build: { outDir: "dist", chunkSizeWarningLimit: 2000 },
});
