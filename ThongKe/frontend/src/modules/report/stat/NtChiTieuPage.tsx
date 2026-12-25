import type { ReactNode } from "react";
import NtDocManual from "./NtDocManual";

/**
 * Báo cáo "Các chỉ tiêu khối lượng thực hiện" (biểu 23) — gõ tay / dán từ Excel theo mẫu Book1.xlsx (2026-12-25, chủ dự án: "thay cho biểu 23 … gõ tay").
 * Cùng khung với biên bản nghiệm thu CTPX (NtDocManual, khóa lưu nt-chitieu); nhận đúng các prop của trang báo cáo cũ để thay chỗ.
 */
export default function NtChiTieuPage({ leading }: { name?: string; reportKey?: string; leading?: ReactNode; command?: unknown; onSaved?: () => void; onActiveVersion?: (id: number | null) => void }) {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      {leading && <div className="border-b border-slate-200 px-3 py-2">{leading}</div>}
      <NtDocManual template="chitieu" />
    </div>
  );
}
