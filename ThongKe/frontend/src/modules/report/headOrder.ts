/**
 * Thứ tự biểu trong một nhóm của danh sách báo cáo. Mặc định theo id (thứ tự tạo); nhóm nào chủ dự án chỉ định thứ tự thì khai ở đây theo mã biểu.
 * Số thứ tự hiển thị (04, 05…) vẫn là số của chính biểu — chỉ đổi vị trí trong nhóm.
 */
export const HEAD_ORDER: string[] = [
  // "Biên bản nghiệm thu nhiên liệu Khai thác" (2026-12-23): STTT, Khoan, Cơ khí cầu đường, Khai thác 1, 2, 3, Báo cáo quyết toán nhiên liệu
  "NTNL-CTR-STTT",
  "NTNL-CT-KHOAN",
  "NTNL-CKCD",
  "NTNL-CTR-KT1",
  "NTNL-CTR-KT2",
  "NTNL-CT-KT3",
  "NTNL-TONG-HOP-DNMM",
  "NTNL-VUOT-MAY-XUC-966",
  // "Biên bản nghiệm thu nhiên liệu Vận tải" (2026-12-23): Bảng tổng hợp sản lượng tháng, Hệ số ngày mưa, Chênh lệch trắc địa,
  // Quyết toán nhiên liệu PXVT 1, 4, 5, 6, 9, Báo cáo quyết toán nhiên liệu Vận tải
  "NLTH-SAN-LUONG",
  "NLTH-HS-NGAY-MUA",
  "NLTH-CHENH-LECH-TDIA",
  "NLTH-CA-XE-SX",
  "NLTH-QTNL-VT1",
  "NLTH-QTNL-VT4",
  "NLTH-QTNL-VT5",
  "NLTH-QTNL-VT6",
  "NLTH-QTNL-VT9",
  "NLTH-THNL-NGTHU",
];

const rank = (code?: string) => {
  const i = code ? HEAD_ORDER.indexOf(code) : -1;
  return i < 0 ? Number.MAX_SAFE_INTEGER : i;
};

/** Xếp các biểu của một nhóm: biểu có trong HEAD_ORDER đổi chỗ cho nhau theo thứ tự khai (trong các vị trí chúng đang đứng), biểu khác giữ nguyên chỗ. */
export function orderGroupItems<T>(items: T[], codeOf: (x: T) => string | undefined): T[] {
  const slots = items.map((x, i) => (rank(codeOf(x)) < Number.MAX_SAFE_INTEGER ? i : -1)).filter((i) => i >= 0);
  const ranked = slots.map((i) => items[i]).sort((a, b) => rank(codeOf(a)) - rank(codeOf(b)));
  const out = [...items];
  slots.forEach((slot, k) => (out[slot] = ranked[k]));
  return out;
}
