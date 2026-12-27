import { useSearchParams } from "react-router-dom";
import { FileSpreadsheet, BarChart3, Fuel } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * 2 tab của Nhập liệu Vận tải / Khai thác (2026-12-06, chủ dự án: "trong mỗi danh mục nhập liệu VT/KT tách thành 2 tab cho
 * tôi, 1 tab là Báo chuyến (màn hiện tại), 1 tab là Sản lượng"). Tab nằm trên địa chỉ trang (`?tab=san-luong`) — tải lại
 * trang / gửi đường dẫn vẫn đúng tab; tab Báo chuyến chỉ bị ẨN khi xem Sản lượng (giữ bộ lọc, vị trí cuộn).
 */
export type EntryTab = "bao-chuyen" | "san-luong" | "nhien-lieu";

export function useEntryTab(): [EntryTab, (t: EntryTab) => void] {
  const [params, setParams] = useSearchParams();
  const picked = params.get("tab");
  const tab: EntryTab = picked === "san-luong" || picked === "nhien-lieu" ? picked : "bao-chuyen";
  const setTab = (t: EntryTab) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (t === "bao-chuyen") next.delete("tab");
        else next.set("tab", t);
        return next;
      },
      { replace: true },
    );
  return [tab, setTab];
}

const TABS: { key: EntryTab; label: string; icon: typeof FileSpreadsheet }[] = [
  { key: "bao-chuyen", label: "Báo chuyến", icon: FileSpreadsheet },
  { key: "san-luong", label: "Sản lượng", icon: BarChart3 },
  { key: "nhien-lieu", label: "Nhiên liệu", icon: Fuel },
];

export function EntryTabs({ value, onChange }: { value: EntryTab; onChange: (t: EntryTab) => void }) {
  return (
    <div role="tablist" aria-label="Báo chuyến / Sản lượng / Nhiên liệu" className="flex gap-1 border-b border-gray-200 dark:border-gray-800 -mt-2">
      {TABS.map(({ key, label, icon: Icon }) => {
        const active = value === key;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(key)}
            className={cn(
              "inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold border-b-2 -mb-px transition-colors",
              active
                ? "border-blue-600 text-blue-700 dark:text-blue-300 dark:border-blue-400"
                : "border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-200",
            )}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        );
      })}
    </div>
  );
}
