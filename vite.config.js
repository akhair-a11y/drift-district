import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // test hooks are compiled out of normal builds
  define: { __TEST_HOOKS__: JSON.stringify(process.env.TEST_HOOKS === "1") },
  build: { outDir: "dist", chunkSizeWarningLimit: 2000 },
});
