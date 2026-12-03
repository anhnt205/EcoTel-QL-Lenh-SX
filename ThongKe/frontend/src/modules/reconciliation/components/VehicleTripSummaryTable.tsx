import React, { useMemo, useState } from "react";
import { useVehicleTripSummaryQuery, type SummaryLine, type VehicleTripSummaryRow } from "../services/reconciliation.service";

/**
 * PHƯƠNG ÁN 2 — đối chiếu theo Ngày + Ca + Số xe + Máy xúc (chủ dự án 2026-11-30: "1 máy xúc sẽ xúc cho nhiều xe nên sẽ check
 * theo xe - máy xúc, giờ ca"; 2026-12-04: "bên vận tải hiển thị từng chuyến, bên khai thác hiện tổng như họ báo cũng được, bạn bố
 * trí cho tôi xem"). Mỗi NHÓM (một xe với một máy xúc trong một ca):
 *   - bên trái: TỪNG dòng chuyến Vận tải (Loại hàng, Số chuyến, Roda, Nơi nhận tải, Tầng nhận tải), thứ tự như lúc nhập;
 *   - bên phải: số liệu Khai thác NHƯ HỌ BÁO, gộp một ô cho cả nhóm (thường là một dòng tổng);
 *   - cuối nhóm: Tổng VT, Tổng KT, Chênh lệch, Kết quả (khớp khi tổng số chuyến hai bên bằng nhau).
 * Ghép theo SỐ XE + máy xúc + ca, không xét Thẻ lương.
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

const LINE_COLS: { key: keyof SummaryLine; label: string; right?: boolean }[] = [
  { key: "cargo", label: "Loại hàng" },
  { key: "trips", label: "Số chuyến", right: true },
  { key: "roda", label: "Roda" },
  { key: "receivingPoint", label: "Nơi nhận tải" },
  { key: "receivingFloor", label: "Tầng nhận tải" },
];

export const VehicleTripSummaryTable: React.FC<Props> = ({ fromDate, toDate, shiftIds, deviceIds, keyword }) => {
  const { data = [], isLoading } = useVehicleTripSummaryQuery({ fromDate, toDate, shiftIds, deviceIds });
  const [filter, setFilter] = useState<Filter>("all");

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

  const th = "border border-white/25 px-2 py-2 text-left font-bold whitespace-nowrap";
  const td = "border border-gray-200 dark:border-gray-700 px-2 py-1.5 align-middle";
  const tabs: { key: Filter; label: string }[] = [
    { key: "all", label: `Tất cả (${counts.all})` },
    { key: "mismatch", label: `Lệch / thiếu (${counts.mismatch})` },
    { key: "matched", label: `Khớp (${counts.matched})` },
  ];
  const cell = (l: SummaryLine | undefined, key: keyof SummaryLine) => {
    const v = l?.[key];
    return v == null || v === "" ? "—" : String(v);
  };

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
        <span className="text-gray-500">
          Mỗi nhóm = một xe với một máy xúc trong một ca. Vận tải hiện từng chuyến; Khai thác hiện như họ báo; khớp khi tổng số chuyến hai bên bằng nhau.
        </span>
      </div>
      <div className="overflow-auto border border-gray-200 dark:border-gray-700 rounded-lg max-h-[70vh]">
        <table className="w-full border-collapse text-xs">
          <thead className="sticky top-0 z-10 text-white">
            <tr>
              <th className={`${th} text-center bg-[#0b3a8c]`} colSpan={7}>THÔNG TIN CHUNG</th>
              <th className={`${th} text-center bg-[#0f8a4f]`} colSpan={5}>VẬN TẢI — TỪNG CHUYẾN</th>
              <th className={`${th} text-center bg-[#0e6fae]`} colSpan={5}>KHAI THÁC — NHƯ HỌ BÁO</th>
              <th className={`${th} text-center bg-[#4b5563]`} colSpan={4}>KẾT QUẢ ĐỐI CHIẾU</th>
            </tr>
            <tr>
              {["STT", "Năm", "Tháng", "Ngày", "Ca", "Số xe", "Máy xúc"].map((h) => (
                <th key={h} className={`${th} bg-[#14489e]`}>{h}</th>
              ))}
              {LINE_COLS.map((c) => (
                <th key={`t-${c.key}`} className={`${th} bg-[#139a5a] ${c.right ? "text-right" : ""}`}>{c.label}</th>
              ))}
              {LINE_COLS.map((c) => (
                <th key={`e-${c.key}`} className={`${th} bg-[#127cc0] ${c.right ? "text-right" : ""}`}>{c.label}</th>
              ))}
              <th className={`${th} bg-[#5b6472] text-right`}>Tổng VT</th>
              <th className={`${th} bg-[#5b6472] text-right`}>Tổng KT</th>
              <th className={`${th} bg-[#5b6472] text-right`}>Chênh lệch</th>
              <th className={`${th} bg-[#5b6472]`}>Kết quả</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td className={`${td} text-center text-gray-500`} colSpan={21}>Đang tải…</td>
              </tr>
            )}
            {!isLoading && rows.length === 0 && (
              <tr>
                <td className={`${td} text-center text-gray-500`} colSpan={21}>Không có dòng nào.</td>
              </tr>
            )}
            {rows.map((r, i) => {
              const st = statusOf(r);
              const bad = st !== "Khớp";
              const tl = r.transportLines ?? [];
              const el = r.excavationLines ?? [];
              const n = Math.max(tl.length, 1);
              const [y, m, d] = ymd(r.reportDate);
              const key = `${r.reportDate}|${r.shiftName}|${r.vehicleCode}|${r.excavatorName}`;
              const groupBg = bad ? "bg-red-50/60 dark:bg-red-950/20" : i % 2 ? "bg-gray-50/60 dark:bg-gray-900/40" : "";
              return Array.from({ length: n }, (_, j) => (
                <tr key={`${key}|${j}`} className={`${groupBg} ${j === n - 1 ? "border-b-2 border-gray-300 dark:border-gray-600" : ""}`}>
                  {j === 0 && (
                    <>
                      <td className={`${td} text-gray-500`} rowSpan={n}>{i + 1}</td>
                      <td className={td} rowSpan={n}>{y}</td>
                      <td className={td} rowSpan={n}>{m}</td>
                      <td className={td} rowSpan={n}>{d}</td>
                      <td className={td} rowSpan={n}>{r.shiftName != null ? `Ca ${r.shiftName}` : ""}</td>
                      <td className={`${td} font-semibold`} rowSpan={n}>{r.vehicleCode}</td>
                      <td className={td} rowSpan={n}>{r.excavatorName}</td>
                    </>
                  )}
                  {LINE_COLS.map((c) => (
                    <td key={`t-${c.key}`} className={`${td} ${c.right ? "text-right tabular-nums" : ""} ${tl.length ? "" : "text-gray-400"}`}>
                      {cell(tl[j], c.key)}
                    </td>
                  ))}
                  {j === 0 && (
                    <>
                      {LINE_COLS.map((c) => (
                        <td key={`e-${c.key}`} rowSpan={n} className={`${td} ${c.right ? "text-right tabular-nums font-semibold" : ""} ${el.length ? "" : "text-gray-400"}`}>
                          {el.length ? el.map((l, k) => <div key={k}>{cell(l, c.key)}</div>) : "—"}
                        </td>
                      ))}
                      <td className={`${td} text-right tabular-nums font-semibold`} rowSpan={n}>{r.transportTrips ?? "—"}</td>
                      <td className={`${td} text-right tabular-nums font-semibold`} rowSpan={n}>{r.excavationTrips ?? "—"}</td>
                      <td className={`${td} text-right tabular-nums font-semibold ${r.difference !== 0 ? "text-red-600" : ""}`} rowSpan={n}>
                        {r.difference > 0 ? `+${r.difference}` : r.difference}
                      </td>
                      <td className={`${td} font-semibold ${bad ? "text-red-600" : "text-green-700"}`} rowSpan={n}>{st}</td>
                    </>
                  )}
                </tr>
              ));
            })}
          </tbody>
          {rows.length > 0 && (
            <tfoot className="sticky bottom-0 bg-gray-50 dark:bg-gray-900 font-bold">
              <tr>
                <td className={td} colSpan={17}>Tổng ({rows.length} nhóm xe – máy xúc)</td>
                <td className={`${td} text-right tabular-nums`}>{total((r) => r.transportTrips)}</td>
                <td className={`${td} text-right tabular-nums`}>{total((r) => r.excavationTrips)}</td>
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
