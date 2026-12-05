/**
 * GOM NHÓM HIỂN THỊ ở bảng Đối chiếu (2026-12-04, chủ dự án: "bạn hiện dạng như phương án 2 vừa nãy á, kiểu gom gom lại",
 * "các thông tin chung hiện 1 dòng thôi"): các dòng LIỀN NHAU cùng Ngày + Ca + Số xe + Máy xúc là một NHÓM; ở mỗi cột Thông
 * tin chung, các dòng liền nhau trong nhóm có cùng giá trị gộp thành MỘT ô (rowSpan). Số liệu từng chuyến (Vận tải, Khai
 * thác, Kết quả, Chỉnh sửa, ô chọn, STT) vẫn mỗi dòng một chuyến để tick gộp / sửa.
 */
export const SPAN_COLS = [
  "year",
  "month",
  "day",
  "shift",
  "excavationArea",
  "vehicleNo",
  "vehicleUnit",
  "excavatorEquipment",
  "excavatorUnit",
  "unloadLocationName",
  "unloadBench",
] as const;

export interface RowSpanInfo {
  /** rowSpan của ô cột đó ở dòng này; 0 = ô nằm trong ô gộp của dòng trên (không vẽ) */
  spans: Record<string, number>;
  /** dòng cuối của nhóm (kẻ vạch đậm phân nhóm) */
  groupEnd: boolean;
  /** số thứ tự nhóm (0, 1, 2…) — tô nền xen kẽ theo nhóm */
  groupIndex: number;
}

export function computeCommonSpans<T>(
  rows: T[],
  groupKey: (r: T) => string,
  value: (r: T, colId: string) => string,
  cols: readonly string[] = SPAN_COLS,
): RowSpanInfo[] {
  const out: RowSpanInfo[] = rows.map(() => ({ spans: {}, groupEnd: false, groupIndex: 0 }));
  let start = 0;
  let gi = 0;
  while (start < rows.length) {
    const key = groupKey(rows[start]);
    let end = start;
    while (end + 1 < rows.length && groupKey(rows[end + 1]) === key) end++;
    for (let i = start; i <= end; i++) out[i].groupIndex = gi;
    out[end].groupEnd = true;
    for (const c of cols) {
      let i = start;
      while (i <= end) {
        let j = i;
        while (j + 1 <= end && value(rows[j + 1], c) === value(rows[i], c)) j++;
        out[i].spans[c] = j - i + 1;
        for (let k = i + 1; k <= j; k++) out[k].spans[c] = 0;
        i = j + 1;
      }
    }
    gi++;
    start = end + 1;
  }
  return out;
}
