import { defineConfig } from "vitest/config";
import path from "path";

process.env.TZ = "Pacific/Auckland";

export default defineConfig({
  test: {
    globals: true,
    include: ["lib/__tests__/**/*.db.spec.ts"],
    globalSetup: ["./vitest.db.setup.ts"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
    },
  },
});
