import { lazy, Suspense } from "react";
import { useSearchParams } from "react-router-dom";

/**
 * Trang Dashboard có hai tab (2026-12-19, chủ dự án: "Lên cho tôi bảng điều hành này ở dashboard (thêm tab) giống bên lệnh"):
 * "Dashboard" = Dashboard sản lượng có sẵn (không đổi gì), "Bảng thống kê sản lượng" = bảng «Các chỉ tiêu khối lượng thực hiện» (TargetBoardPage).
 * Tab đang mở ghi trên địa chỉ (?tab=dieu-hanh) để tải lại / gửi đường dẫn vẫn mở đúng tab.
 */
const ProductionDashboardPage = lazy(() => import("./ProductionDashboardPage"));
const TargetBoardPage = lazy(() => import("./TargetBoardPage"));

const TABS = [
  { key: "", label: "Dashboard" },
  { key: "dieu-hanh", label: "Bảng thống kê sản lượng" },
] as const;

export default function DashboardTabsPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "dieu-hanh" ? "dieu-hanh" : "";
  const select = (key: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (key) next.set("tab", key);
        else next.delete("tab");
        return next;
      },
      { replace: true },
    );
  return (
    <div className="flex flex-col">
      <div role="tablist" aria-label="Dashboard" className="flex items-end gap-1 border-b border-slate-200 bg-white px-3 pt-1.5">
        {TABS.map((t) => {
          const on = t.key === tab;
          return (
            <button
              key={t.key || "dashboard"}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => select(t.key)}
              className={
                "px-4 py-2 text-[15px] font-semibold -mb-px border-b-[3px] transition-colors cursor-pointer " +
                (on ? "border-orange-500 text-orange-600" : "border-transparent text-slate-500 hover:text-slate-800")
              }
            >
              {t.label}
            </button>
          );
        })}
      </div>
      <Suspense fallback={<div className="p-6 text-sm text-slate-500">Đang tải…</div>}>
        {tab === "dieu-hanh" ? <TargetBoardPage /> : <ProductionDashboardPage />}
      </Suspense>
    </div>
  );
}
