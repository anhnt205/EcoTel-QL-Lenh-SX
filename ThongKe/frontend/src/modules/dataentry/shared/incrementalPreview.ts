/**
 * TÍNH TRƯỚC TĂNG DẦN (2026-12-09, hiệu năng — "tiếp tục tối ưu"): form Khai thác trước đây gửi MỌI dòng (206 dòng) cho máy chủ
 * tính lại sau mỗi lần ngừng gõ. Máy chủ tính từng dòng độc lập, nên chỉ cần hỏi những dòng có đầu vào CHƯA TỪNG hỏi; dòng giữ
 * nguyên lấy lại kết quả cũ. Nhớ tối đa `ttlMs` để danh mục máy chủ vừa sửa vẫn được tính lại.
 */
export function createIncrementalPreview<I, R>(fetchMany: (items: I[]) => Promise<R[]>, ttlMs = 60_000, now: () => number = Date.now) {
  const cache = new Map<string, R>();
  let born = now();
  return {
    clear() {
      cache.clear();
      born = now();
    },
    /** Kết quả theo đúng thứ tự `items`. */
    async resolve(items: I[]): Promise<(R | undefined)[]> {
      if (now() - born > ttlMs) {
        cache.clear();
        born = now();
      }
      const keys = items.map((it) => JSON.stringify(it));
      const missing = new Map<string, I>();
      keys.forEach((k, i) => {
        if (!cache.has(k)) missing.set(k, items[i]);
      });
      const fresh = new Map<string, R>();
      if (missing.size) {
        const res = await fetchMany([...missing.values()]);
        [...missing.keys()].forEach((k, i) => {
          if (res[i] === undefined) return;
          fresh.set(k, res[i]);
          cache.set(k, res[i]);
        });
      }
      return keys.map((k) => fresh.get(k) ?? cache.get(k));
    },
  };
}
