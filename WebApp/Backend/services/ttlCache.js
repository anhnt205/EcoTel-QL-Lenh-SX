// Bộ nhớ đệm ngắn hạn cho một phép tính nặng không phụ thuộc người gọi (vd bảng "lệnh mới nhất mỗi xe" của GET /api/devices:
// quét ~600k lệnh, 3–9 s mỗi lần, được gọi ~20 lần/phút -> MongoDB prod 1400% CPU, app báo "Kết nối quá hạn", 2026-12-16).
//  - Trong thời hạn ttlMs trả luôn kết quả đã tính.
//  - Quá hạn nhưng đã có kết quả cũ (chưa quá maxStaleMs): trả NGAY kết quả cũ và tính lại NGẦM (không ai phải chờ 3–9 s).
//  - Chưa có kết quả: người gọi chờ; nhiều request đến cùng lúc CHỈ chạy 1 lần tính (chia nhau cùng 1 promise).
//  - Tính lỗi: nếu còn kết quả cũ thì vẫn trả kết quả cũ; chưa có thì trả lỗi. Sau lỗi nghỉ errorBackoffMs mới tính lại
//    (tránh mỗi request lại chạy một lần quét nặng khi CSDL đang lỗi/chậm).
function makeTtlCache(loader, ttlMs, opts = {}) {
  const now = opts.now || (() => Date.now());
  const maxStaleMs = opts.maxStaleMs === undefined ? ttlMs * 20 : opts.maxStaleMs; // quá cũ thì bắt chờ số mới
  const errorBackoffMs = opts.errorBackoffMs === undefined ? 5000 : opts.errorBackoffMs;
  const onError = opts.onError || (() => {});

  let value;
  let has = false;
  let at = 0;
  let inflight = null;
  let lastError = null;
  let lastErrorAt = 0;

  let gen = 0; // tăng mỗi lần clear(): kết quả của lần tính BẮT ĐẦU TRƯỚC clear() không được ghi đè (tránh số cũ sống lại sau khi dữ liệu vừa đổi)

  function refresh() {
    if (inflight) return inflight;
    const g = gen;
    const p = Promise.resolve()
      .then(loader)
      .then((v) => {
        if (g === gen) {
          value = v;
          has = true;
          at = now();
          lastError = null;
        }
        return v;
      })
      .catch((err) => {
        if (g === gen) {
          lastError = err;
          lastErrorAt = now();
          onError(err);
        }
        throw err;
      })
      .finally(() => {
        if (inflight === p) inflight = null;
      });
    inflight = p;
    return p;
  }

  async function get() {
    const age = now() - at;
    if (has && age < ttlMs) return value;
    const inBackoff = lastError && now() - lastErrorAt < errorBackoffMs;

    if (has && age < maxStaleMs) {
      // Có số cũ: trả ngay, làm mới ngầm (trừ khi đang nghỉ sau lỗi)
      if (!inBackoff) refresh().catch(() => {});
      return value;
    }
    if (inflight) return inflight;
    if (inBackoff) throw lastError; // chưa có số nào và vừa lỗi: không dồn thêm một lần quét nặng nữa
    return refresh();
  }

  get.clear = () => {
    gen += 1;
    inflight = null;
    has = false;
    value = undefined;
    lastError = null;
  };
  return get;
}

// Bộ nhớ đệm theo khoá (vd khoảng ngày của /api/qlts/ca): mỗi khoá một makeTtlCache, giữ tối đa maxKeys khoá (bỏ khoá cũ nhất).
function makeKeyedTtlCache(loader, ttlMs, opts = {}) {
  const maxKeys = opts.maxKeys || 20;
  const caches = new Map();
  function get(key) {
    let c = caches.get(key);
    if (!c) {
      if (caches.size >= maxKeys) caches.delete(caches.keys().next().value);
      c = makeTtlCache(() => loader(key), ttlMs, opts);
      caches.set(key, c);
    }
    return c();
  }
  get.clear = () => caches.clear();
  return get;
}

module.exports = { makeTtlCache, makeKeyedTtlCache };
