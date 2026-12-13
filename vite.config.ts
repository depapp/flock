import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// One build serves both the web demo and the Electron app (which loads it from disk).
export default defineConfig({
  base: "./",
  plugins: [react()],
  server: { proxy: { "/api": "http://localhost:8787" } },
});
