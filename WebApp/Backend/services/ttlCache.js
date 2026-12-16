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

  function refresh() {
    if (inflight) return inflight;
    inflight = Promise.resolve()
      .then(loader)
      .then((v) => {
        value = v;
        has = true;
        at = now();
        lastError = null;
        return v;
      })
      .catch((err) => {
        lastError = err;
        lastErrorAt = now();
        onError(err);
        throw err;
      })
      .finally(() => {
        inflight = null;
      });
    return inflight;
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
    has = false;
    value = undefined;
    lastError = null;
  };
  return get;
}

module.exports = { makeTtlCache };
