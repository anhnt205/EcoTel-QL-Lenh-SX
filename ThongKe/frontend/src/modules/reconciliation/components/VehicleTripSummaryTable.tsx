import React, { useMemo, useState } from "react";
import { useVehicleTripSummaryQuery, type VehicleTripSummaryRow } from "../services/reconciliation.service";

/**
 * Đối chiếu TỔNG SỐ CHUYẾN theo Ngày + Ca + Số xe + Máy xúc (chủ dự án 2026-11-30: "1 máy xúc sẽ xúc cho nhiều xe nên sẽ
 * check theo xe - máy xúc, giờ ca"). Mỗi dòng cộng số chuyến mọi dòng nhập của hai bên cùng khoá — xe chở nhiều loại hàng /
 * mức tải trong ca vẫn so được tổng. Sửa số liệu: chuyển về chế độ "Theo chuyến" hoặc sửa ở Nhập liệu.
 */
interface Props {
  fromDate: string;
  toDate: string;
  shiftIds?: number[];
  deviceIds?: number[];
  keyword: string;
}

type Filter = "all" | "mismatch" | "matched";

const statusOf = (r: VehicleTripSummaryRow) =>
  r.transportTrips == null ? "Thiếu Vận tải" : r.excavationTrips == null ? "Thiếu Khai thác" : r.matched ? "Khớp" : "Lệch";

const ymd = (iso: string) => {
  const [y, m, d] = (iso ?? "").split("-");
  return [y ?? "", m ?? "", d ?? ""];
};

export const VehicleTripSummaryTable: React.FC<Props> = ({ fromDate, toDate, shiftIds, deviceIds, keyword }) => {
  const { data = [], isLoading } = useVehicleTripSummaryQuery({ fromDate, toDate, shiftIds, deviceIds });
  const [filter, setFilter] = useState<Filter>("mismatch");

  const rows = useMemo(() => {
    const k = keyword.trim().toLowerCase();
    return data.filter((r) => {
      if (filter === "matched" && !r.matched) return false;
      if (filter === "mismatch" && r.matched) return false;
      if (!k) return true;
      return [r.vehicleCode, r.excavatorName, r.transportCargo, r.excavationCargo].some((v) => (v ?? "").toLowerCase().includes(k));
    });
  }, [data, filter, keyword]);

  const counts = useMemo(
    () => ({ all: data.length, matched: data.filter((r) => r.matched).length, mismatch: data.filter((r) => !r.matched).length }),
    [data],
  );
  const total = (pick: (r: VehicleTripSummaryRow) => number | null) => rows.reduce((n, r) => n + (pick(r) ?? 0), 0);

  const th = "border border-gray-200 dark:border-gray-700 px-2 py-2 text-left font-bold whitespace-nowrap";
  const td = "border border-gray-200 dark:border-gray-700 px-2 py-1.5";
  const tabs: { key: Filter; label: string }[] = [
    { key: "mismatch", label: `Lệch / thiếu (${counts.mismatch})` },
    { key: "matched", label: `Khớp (${counts.matched})` },
    { key: "all", label: `Tất cả (${counts.all})` },
  ];

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setFilter(t.key)}
            className={`h-8 rounded-md border px-3 font-semibold ${
              filter === t.key
                ? "border-blue-600 bg-blue-600 text-white"
                : "border-gray-300 bg-white text-gray-700 hover:bg-blue-50 dark:bg-gray-900 dark:text-gray-200 dark:border-gray-700"
            }`}
          >
            {t.label}
          </button>
        ))}
        <span className="text-gray-500">Mỗi dòng = một xe với một máy xúc trong một ca; số chuyến là TỔNG mọi dòng nhập của mỗi bên.</span>
      </div>
      <div className="overflow-auto border border-gray-200 dark:border-gray-700 rounded-lg max-h-[65vh]">
        <table className="w-full border-collapse text-xs">
          <thead className="sticky top-0 z-10 text-white">
            {/* 2026-12-04: 3 vùng giống Phương án 1 — Thông tin chung · Vận tải · Khai thác · Kết quả */}
            <tr>
              <th className={`${th} text-center bg-[#0b3a8c]`} colSpan={7}>THÔNG TIN CHUNG</th>
              <th className={`${th} text-center bg-[#0f8a4f]`} colSpan={3}>SỐ LIỆU BÁO CHUYẾN (VẬN TẢI)</th>
              <th className={`${th} text-center bg-[#0e6fae]`} colSpan={3}>SỐ LIỆU BÁO CHUYẾN (KHAI THÁC)</th>
              <th className={`${th} text-center bg-[#4b5563]`} colSpan={2}>KẾT QUẢ ĐỐI CHIẾU</th>
            </tr>
            <tr>
              <th className={`${th} bg-[#14489e]`}>STT</th>
              <th className={`${th} bg-[#14489e]`}>Năm</th>
              <th className={`${th} bg-[#14489e]`}>Tháng</th>
              <th className={`${th} bg-[#14489e]`}>Ngày</th>
              <th className={`${th} bg-[#14489e]`}>Ca</th>
              <th className={`${th} bg-[#14489e]`}>Số xe</th>
              <th className={`${th} bg-[#14489e]`}>Máy xúc</th>
              <th className={`${th} bg-[#139a5a]`}>Loại hàng</th>
              <th className={`${th} bg-[#139a5a] text-right`}>Tổng số chuyến</th>
              <th className={`${th} bg-[#139a5a] text-right`}>Số dòng</th>
              <th className={`${th} bg-[#127cc0]`}>Loại hàng</th>
              <th className={`${th} bg-[#127cc0] text-right`}>Tổng số chuyến</th>
              <th className={`${th} bg-[#127cc0] text-right`}>Số dòng</th>
              <th className={`${th} bg-[#5b6472] text-right`}>Chênh lệch (VT − KT)</th>
              <th className={`${th} bg-[#5b6472]`}>Kết quả</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td className={`${td} text-center text-gray-500`} colSpan={15}>
                  Đang tải…
                </td>
              </tr>
            )}
            {!isLoading && rows.length === 0 && (
              <tr>
                <td className={`${td} text-center text-gray-500`} colSpan={15}>
                  Không có dòng nào.
                </td>
              </tr>
            )}
            {rows.map((r, i) => {
              const st = statusOf(r);
              const bad = st !== "Khớp";
              return (
                <tr key={`${r.reportDate}|${r.shiftName}|${r.vehicleCode}|${r.excavatorName}`} className={bad ? "bg-red-50/60 dark:bg-red-950/20" : ""}>
                  <td className={`${td} text-gray-500`}>{i + 1}</td>
                  <td className={td}>{ymd(r.reportDate)[0]}</td>
                  <td className={td}>{ymd(r.reportDate)[1]}</td>
                  <td className={td}>{ymd(r.reportDate)[2]}</td>
                  <td className={td}>{r.shiftName != null ? `Ca ${r.shiftName}` : ""}</td>
                  <td className={`${td} font-semibold`}>{r.vehicleCode}</td>
                  <td className={td}>{r.excavatorName}</td>
                  <td className={td}>{r.transportCargo || "—"}</td>
                  <td className={`${td} text-right tabular-nums font-semibold`}>{r.transportTrips ?? "—"}</td>
                  <td className={`${td} text-right tabular-nums text-gray-500`}>{r.transportRows || "—"}</td>
                  <td className={td}>{r.excavationCargo || "—"}</td>
                  <td className={`${td} text-right tabular-nums font-semibold`}>{r.excavationTrips ?? "—"}</td>
                  <td className={`${td} text-right tabular-nums text-gray-500`}>{r.excavationRows || "—"}</td>
                  <td className={`${td} text-right tabular-nums font-semibold ${r.difference !== 0 ? "text-red-600" : ""}`}>
                    {r.difference > 0 ? `+${r.difference}` : r.difference}
                  </td>
                  <td className={`${td} font-semibold ${bad ? "text-red-600" : "text-green-700"}`}>{st}</td>
                </tr>
              );
            })}
          </tbody>
          {rows.length > 0 && (
            <tfoot className="sticky bottom-0 bg-gray-50 dark:bg-gray-900 font-bold">
              <tr>
                <td className={td} colSpan={8}>
                  Tổng ({rows.length} dòng)
                </td>
                <td className={`${td} text-right tabular-nums`}>{total((r) => r.transportTrips)}</td>
                <td className={td} colSpan={2} />
                <td className={`${td} text-right tabular-nums`}>{total((r) => r.excavationTrips)}</td>
                <td className={td} />
                <td className={`${td} text-right tabular-nums`}>{total((r) => r.difference)}</td>
                <td className={td} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
};
