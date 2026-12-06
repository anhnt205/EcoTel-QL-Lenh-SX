const { makeExclusive } = require("../services/cronGuard");

const quietLogger = () => {
  const lines = [];
  return { lines, log: (m) => lines.push(m) };
};

describe("cron không chạy chồng (bản thật 2026-12-06: cron sản lượng 50–80s/lượt, chạy mỗi phút)", () => {
  test("lượt thứ 2 khi lượt 1 chưa xong bị bỏ qua, có ghi log", async () => {
    let release;
    let calls = 0;
    const logger = quietLogger();
    const job = makeExclusive("tính sản lượng", () => {
      calls += 1;
      return new Promise((r) => (release = r));
    }, logger);
    const first = job();
    await job(); // đang chạy -> bỏ qua ngay
    expect(calls).toBe(1);
    expect(logger.lines[0]).toMatch(/bỏ qua lượt này/);
    release("xong");
    await expect(first).resolves.toBe("xong");
  });

  test("lượt trước xong thì lượt sau chạy bình thường", async () => {
    let calls = 0;
    const job = makeExclusive("x", async () => ++calls, quietLogger());
    await job();
    await job();
    expect(calls).toBe(2);
  });

  test("lượt trước LỖI vẫn mở khoá cho lượt sau", async () => {
    let calls = 0;
    const job = makeExclusive("x", async () => {
      calls += 1;
      if (calls === 1) throw new Error("hỏng");
    }, quietLogger());
    await expect(job()).rejects.toThrow("hỏng");
    await job();
    expect(calls).toBe(2);
  });
});
