/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

// Where question images live (see src/lib/questionImages.ts). The manifest is
// fetched same-origin at /question-images/* — vercel.json rewrites that to R2
// in production; here the dev server proxies it to the same place the images
// come from (the local Supabase bucket, per .env.development).
const R2_QUESTION_IMAGES =
  "https://pub-1bf92105a2d0482ba5cbe61f4bc39021.r2.dev/question-images";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const images = new URL(env.VITE_QUESTION_IMAGES_URL || R2_QUESTION_IMAGES);
  const imagesPath = images.pathname.replace(/\/+$/, "");

  return {
    server: {
      host: "::",
      port: 3050,
      proxy: {
        "/question-images": {
          target: images.origin,
          changeOrigin: true,
          rewrite: (p: string) => p.replace(/^\/question-images/, imagesPath),
        },
      },
    },
    plugins: [react()],
    resolve: {
      alias: { "@": path.resolve(__dirname, "./src") },
      dedupe: ["react", "react-dom"],
    },
    test: {
      environment: "node",
      include: ["src/**/*.test.ts"],
      // Ratchet floor over the exam-logic library (src/lib). Set just below the
      // current measured coverage so a drop — untested new logic — fails, without
      // forcing coverage of the browser-only modules (pdfRender, domSelection,
      // paperStorage) that can't run under the node test env. Raise it as those
      // get covered; never lower it silently.
      coverage: {
        provider: "v8",
        include: ["src/lib/**"],
        exclude: ["src/lib/**/*.test.ts"],
        thresholds: { lines: 68, functions: 60, statements: 66, branches: 60 },
      },
    },
  };
});
