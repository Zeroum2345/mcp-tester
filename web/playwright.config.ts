import { defineConfig } from "@playwright/test";

const url = "http://127.0.0.1:4173";

export default defineConfig({
  testDir: "tests",
  fullyParallel: true,
  use: { baseURL: url },
  projects: [
    { name: "computer", use: { viewport: { width: 1280, height: 800 } } },
    { name: "phone", use: { viewport: { width: 375, height: 700 }, hasTouch: true } },
  ],
  webServer: {
    command: "npm run build && npm run preview -- --host 127.0.0.1 --port 4173 --strictPort",
    url,
  },
});
