/**
 * Số NGUYÊN trong bảng STD (m3, tấn, tkm, khối lượng thiết kế, chênh lệch) — chỉ Cung độ và Thể trọng mới có phần thập phân
 * (chủ dự án chốt 2026-12-21). Dán từ Excel kiểu Việt Nam thì "83.122" nghĩa là 83.122 (tám mươi ba nghìn…) chứ KHÔNG phải 83,122;
 * trước đây hàm đọc số coi dấu chấm là dấu thập phân → m3/tkm sai gấp 1000 lần so với tấn, HSTĐ (m3, tkm) ra ~0.
 *
 * Quy tắc: dấu chấm/phẩy chỉ là dấu nghìn khi các nhóm sau nó có đúng 3 chữ số ("1.045", "83.122", "1.234.567"); các dạng khác
 * ("83,5", "12.5") đọc là số thập phân rồi làm tròn thành số nguyên.
 */
export const parseWholeNumber = (raw: string): number | null => {
  const t = raw.trim().replace(/\s/g, "");
  if (t === "") return null;
  if (/^-?\d{1,3}([.,]\d{3})+$/.test(t)) return Number(t.replace(/[.,]/g, ""));
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) ? Math.round(n) : n;
};
