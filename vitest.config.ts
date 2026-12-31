import { defineConfig } from "vitest/config";

// ドメインロジックは純粋に保って Node 上で高速にテストする。
// React Router / Cloudflare のプラグインは読み込まない。
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    include: ["{app,workers,test}/**/*.test.{ts,tsx}"],
  },
});
