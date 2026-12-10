/**
 * Chép nội dung MỘT dòng sang các dòng khác của bảng nhập (2026-12-10, chủ dự án: "chưa có nút sao chép dọc ngang … bổ sung hết"):
 * người dùng gõ số dòng đích "3", "3-5" hoặc "2,4,7" (đếm từ 1, như cột STT). Hàm thuần — dùng chung cho mọi hộp thoại Danh mục.
 */
export type RowSpecResult = { ok: true; targets: number[] } | { ok: false; error: string };

export function parseRowSpec(spec: string, sourceNo: number, maxRows = 2000): RowSpecResult {
  const out = new Set<number>();
  for (const t of spec.split(/[,;\s]+/).filter(Boolean)) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(t);
    if (!m) return { ok: false, error: `"${t}" không hợp lệ. Nhập số dòng, vd 3 hoặc 3-5 hoặc 2,4.` };
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    for (let n = Math.min(a, b); n <= Math.max(a, b) && n <= maxRows; n++) if (n >= 1 && n !== sourceNo) out.add(n);
  }
  if (out.size === 0) return { ok: false, error: "Chưa chọn dòng đích nào (khác dòng nguồn)." };
  return { ok: true, targets: [...out].sort((x, y) => x - y) };
}
