// Bộ nhớ đệm ngắn hạn cho một phép tính nặng không phụ thuộc người gọi (vd bảng "lệnh mới nhất mỗi xe" của GET /api/devices:
// quét ~600k lệnh, 3–9 s mỗi lần, được gọi ~20 lần/phút -> MongoDB prod 1400% CPU, app báo "Kết nối quá hạn", 2026-12-16).
//  - Trong thời hạn ttlMs trả luôn kết quả đã tính.
//  - Nhiều request đến cùng lúc khi chưa có kết quả CHỈ chạy 1 lần tính (chia nhau cùng 1 promise).
//  - Lỗi KHÔNG được nhớ: lần gọi sau tính lại (hành vi như cũ: lỗi thì trả lỗi).
function makeTtlCache(loader, ttlMs, now = () => Date.now()) {
  let value;
  let has = false;
  let at = 0;
  let inflight = null;

  async function get() {
    if (has && now() - at < ttlMs) return value;
    if (inflight) return inflight;
    inflight = Promise.resolve()
      .then(loader)
      .then((v) => {
        value = v;
        has = true;
        at = now();
        return v;
      })
      .finally(() => {
        inflight = null;
      });
    return inflight;
  }
  get.clear = () => {
    has = false;
    value = undefined;
  };
  return get;
}

module.exports = { makeTtlCache };
