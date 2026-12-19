import { NavLink } from "react-router-dom";
import { ArrowLeftRight } from "lucide-react";

/** Hai màn Đối chiếu riêng (2026-12-19): Vận tải ↔ Khai thác (duyệt) | Vận tải ↔ Sàng tuyển tiêu thụ (chỉ xem lệch). */
export const RECONCILIATION_SANG_TUYEN_PATH = "/nhap-lieu/doi-chieu/sang-tuyen";

const TABS = [
  { to: "/nhap-lieu/doi-chieu", label: "Vận tải ↔ Khai thác", end: true },
  { to: RECONCILIATION_SANG_TUYEN_PATH, label: "Vận tải ↔ Sàng tuyển tiêu thụ", end: false },
];

export function ReconciliationTabs() {
  return (
    <nav className="flex flex-wrap gap-2" aria-label="Chọn màn đối chiếu">
      {TABS.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          end={t.end}
          className={({ isActive }) =>
            `inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-sm font-bold transition-colors ${
              isActive
                ? "border-blue-600 bg-blue-600 text-white shadow-sm"
                : "border-gray-300 bg-white text-blue-700 hover:bg-blue-50 dark:border-gray-700 dark:bg-gray-900"
            }`
          }
        >
          <ArrowLeftRight className="h-3.5 w-3.5" />
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
}
