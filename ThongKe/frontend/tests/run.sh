#!/usr/bin/env bash
# Chạy test hồi quy của phần logic thuần (không cần Node/pnpm trên máy, không sửa package.json).
# Cách dùng (từ thư mục ThongKe/frontend):  bash tests/run.sh
set -e
cd "$(dirname "$0")/.."
docker run --rm -v "$(pwd -W 2>/dev/null || pwd)":/app:ro node:20-alpine sh -c '
  mkdir -p /w && cp -r /app/src /app/tests /w/ && cd /w &&
  npm init -y >/dev/null &&
  npm i --no-audit --no-fund vitest@3 zustand@5 zod@4 react@19 >/dev/null 2>&1 &&
  npx vitest run --config tests/vitest.config.mts'
