import { defineConfig } from "vite";

export default defineConfig({
  base: "./", // GitHub Pages serves the site from a subfolder
  build: {
    // Keeps light-dark() as written: the rewrite for older browsers breaks a theme set on one section.
    cssTarget: ["chrome125", "firefox125", "safari17.5"],
    rolldownOptions: { input: ["index.html", "design.html"] },
  },
});
