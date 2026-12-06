// Không cho 1 việc định kỳ (cron) chạy CHỒNG lên chính nó.
// Bản thật 2026-12-06 giờ 14: cron "tính sản lượng" chạy mỗi phút nhưng mỗi lượt mất 50–80 giây (tính lại cả tháng) →
// 2 lượt chạy song song, backend (Node 1 luồng) đứng 4–9 giây nhiều lần → điện thoại chờ lâu, tự huỷ (499), vài lỗi 502.
// Lượt sau tính lại TOÀN BỘ tháng nên bỏ qua 1 lượt khi lượt trước chưa xong không làm sai/thiếu kết quả.
function makeExclusive(name, fn, logger = console, now = () => Date.now()) {
  let running = false;
  let startedAt = 0;
  return async (...args) => {
    if (running) {
      logger.log(`[CRON] ${name}: lượt trước chưa xong (${Math.round((now() - startedAt) / 1000)}s) — bỏ qua lượt này`);
      return undefined;
    }
    running = true;
    startedAt = now();
    try {
      return await fn(...args);
    } finally {
      running = false;
    }
  };
}

module.exports = { makeExclusive };
