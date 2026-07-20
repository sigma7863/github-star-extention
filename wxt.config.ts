import { defineConfig } from "wxt";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  outDir: "dist",
  manifest: {
    name: "GitHub Star Marker",
    description:
      "Shows whether you have starred repositories on GitHub profile, organization, and repository listing pages.",
    permissions: ["storage"],
    host_permissions: ["https://github.com/*", "https://api.github.com/*"],
    options_ui: {
      page: "options.html",
      open_in_tab: true
    }
  }
});
