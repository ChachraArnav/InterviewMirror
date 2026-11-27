import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // MediaPipe's package doesn't export its WebAssembly files, so point at them directly.
      "mediapipe-wasm": fileURLToPath(
        new URL("./node_modules/@mediapipe/tasks-vision/wasm", import.meta.url),
      ),
    },
  },
  worker: { format: "es" },
  // Same headers as vercel.json: cross-origin isolation lets the speech model use several threads.
  server: {
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "credentialless",
    },
  },
  test: {
    environment: "jsdom",
    include: ["tests/unit/**/*.test.{ts,tsx}"],
    setupFiles: ["tests/unit/setup.ts"],
  },
});
