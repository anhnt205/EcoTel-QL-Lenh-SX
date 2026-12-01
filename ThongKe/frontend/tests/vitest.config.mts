import { defineConfig } from "vitest/config";
import path from "node:path";

// Chạy bằng tests/run.sh (container tạm, KHÔNG thêm vitest vào package.json/pnpm-lock của dự án).
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "../src") } },
  test: { environment: "node", include: ["tests/**/*.test.ts"] },
});
