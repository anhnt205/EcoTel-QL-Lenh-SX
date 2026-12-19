export type CardFilterType = "all" | "pending" | "approved" | "not_approved" | "matched" | "mismatch";
export type KpiCardConfig = {
    key: CardFilterType;
    label: string;
    icon: React.ElementType;
    value: number;
    suffix?: string; // "chuyến" hoặc "%"
    colorClasses: {
        active: string;
        iconBg: string;
        label: string;
        value: string;
        hover: string;
    };
};

export const KpiCard: React.FC<{ config: KpiCardConfig; isActive: boolean; onClick: () => void }> = ({
                                                                                                  config,
                                                                                                  isActive,
                                                                                                  onClick,
                                                                                              }) => {
    const Icon = config.icon;
    return (
        <div
            onClick={onClick}
            className={`p-3 rounded-xl border transition-all cursor-pointer flex items-center gap-2.5 select-none ${
                isActive
                    ? config.colorClasses.active
                    : `bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 shadow-xs ${config.colorClasses.hover}`
            }`}
        >
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${config.colorClasses.iconBg}`}>
                <Icon className="w-4 h-4" />
            </div>
            <div className="min-w-0">
                <div className={`text-[10px] font-bold uppercase tracking-wider truncate ${config.colorClasses.label}`}>
                    {config.label}
                </div>
                <div className="flex items-baseline gap-1 mt-0.5">
                    <span className={`text-lg font-extrabold ${config.colorClasses.value}`}>{config.value}</span>
                    <span className={`text-[11px] font-medium ${config.colorClasses.label}`}>
            {config.suffix ?? "chuyến"}
          </span>
                </div>
            </div>
        </div>
    );
};
/**
 * Ô SỐ NHANH (2026-12-19, chủ dự án: "hiển thị thêm 2 ô số nhanh: Báo chuyến Khai thác, Báo chuyến Vận tải / Báo chuyến Vận tải,
 * Báo chuyến STTT"): tổng Số chuyến báo của một bên theo dữ liệu đang lọc. Chỉ để xem, không bấm lọc.
 */
export const StatCard: React.FC<{ label: string; value: number; icon: React.ElementType; tone: "emerald" | "sky" | "violet"; active?: boolean; onClick?: () => void }> = ({ label, value, icon: Icon, tone, active, onClick }) => {
    const t = {
        emerald: { bg: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300", text: "text-emerald-900 dark:text-emerald-300", num: "text-emerald-700 dark:text-emerald-300" },
        sky: { bg: "bg-sky-100 text-sky-700 dark:bg-sky-900/60 dark:text-sky-300", text: "text-sky-900 dark:text-sky-300", num: "text-sky-700 dark:text-sky-300" },
        violet: { bg: "bg-violet-100 text-violet-700 dark:bg-violet-900/60 dark:text-violet-300", text: "text-violet-900 dark:text-violet-300", num: "text-violet-700 dark:text-violet-300" },
    }[tone];
    return (
        <div
            onClick={onClick}
            className={`p-3 rounded-xl border bg-white dark:bg-gray-900 shadow-xs flex items-center gap-2.5 select-none ${onClick ? "cursor-pointer hover:shadow-md" : ""} ${active ? "border-slate-500 ring-2 ring-slate-500/40 shadow-md" : "border-gray-200 dark:border-gray-800"}`}
        >
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${t.bg}`}>
                <Icon className="w-4 h-4" />
            </div>
            <div className="min-w-0">
                <div className={`text-[10px] font-bold uppercase tracking-wider truncate ${t.text}`}>{label}</div>
                <div className="flex items-baseline gap-1 mt-0.5">
                    <span className={`text-lg font-extrabold tabular-nums ${t.num}`}>{value.toLocaleString("vi-VN")}</span>
                    <span className={`text-[11px] font-medium ${t.text}`}>chuyến</span>
                </div>
            </div>
        </div>
    );
};
