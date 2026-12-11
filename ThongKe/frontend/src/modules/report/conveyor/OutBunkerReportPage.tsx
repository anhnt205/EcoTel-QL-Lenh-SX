import { Mountain } from "lucide-react";
import ListFilter from "./ListFilter";
import OutPaper from "./OutPaper";
import { exportOutBunker } from "./outExcel";
import { buildOutSheet, defaultOutDoc, parseDensity, type OutRow, type OutSheet } from "./outLogic";
import { conveyorService } from "./conveyorService";
import TableReportPage, { type TableReportSpec } from "./TableReportPage";
import type { ReportCommand } from "./ConveyorReportPage";
import type { ReactNode } from "react";

/**
 * Báo cáo "Đá xúc ra khỏi bunke băng tải" (2026-12-12, "làm y vậy chỉ khác mẫu báo cáo"): dùng khung chung TableReportPage,
 * chỉ khác bảng: mỗi dòng là ngày × máy xúc × PXVT × số xe. Bộ lọc: areas = PXVT, floors = Số xe, excavators = Máy xúc.
 */
const spec: TableReportSpec<OutRow, OutSheet> = {
  defaultDoc: defaultOutDoc,
  fetchRows: conveyorService.outRows,
  param: (doc) => parseDensity(doc.density),
  build: (rows, hidden, density) => buildOutSheet(rows, hidden, density as number | null),
  pendingOf: (s) => s.pending,
  hiddenCount: (s, h) =>
    h.areas.filter((a) => s.options.units.includes(a)).length + h.floors.filter((a) => s.options.vehicles.includes(a)).length + h.excavators.filter((a) => s.options.excavators.includes(a)).length,
  filters: (s, h, change) => (
    <>
      <ListFilter title="Máy xúc" options={s.options.excavators.map((v) => ({ value: v, label: v || "(chưa có máy xúc)" }))} hidden={h.excavators} onChange={(excavators) => change({ excavators })} />
      <ListFilter title="PXVT" options={s.options.units.map((v) => ({ value: v, label: v || "(chưa có PXVT)" }))} hidden={h.areas} onChange={(areas) => change({ areas })} />
      <ListFilter title="Số xe" options={s.options.vehicles.map((v) => ({ value: v, label: v || "(chưa có số xe)" }))} hidden={h.floors} onChange={(floors) => change({ floors })} />
    </>
  ),
  Paper: OutPaper,
  exportExcel: exportOutBunker,
  extraForm: (doc, edit) => (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center gap-2 bg-blue-600 px-3 py-2 text-white">
        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-white/20"><Mountain className="h-3.5 w-3.5" /></span>
        <h2 className="text-[13px] font-bold">3. Thể trọng bình quân</h2>
      </div>
      <p className="px-3 pt-2 text-xs leading-snug text-slate-500">Khối lượng (tấn) = thể trọng × V (m³), làm tròn tới tấn. Đổi số này thì cả bảng tính lại.</p>
      <div className="p-3 pt-2">
        <label className="block">
          <span className="text-xs font-semibold text-slate-700">Thể trọng (tấn/m³)</span>
          <input
            id="f-density"
            value={doc.density ?? ""}
            onChange={(e) => edit({ density: e.target.value })}
            inputMode="decimal"
            className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-right text-sm text-slate-800 shadow-sm outline-none hover:border-slate-400 focus:border-sky-500"
          />
        </label>
      </div>
    </section>
  ),
  note: (
    <>
      Số liệu: Chủng loại hàng, Nơi nhận tải, Nơi dỡ tải và Khu vực xúc theo ô chọn ở trên (mặc định <b>DaBunKe</b>, nơi nhận tải <b>Băng tải</b>); mỗi dòng là một ngày × máy xúc × PXVT × số xe, cộng số chuyến và V (m³) từ các chuyến Vận tải. Gõ ở khung trái, tờ bên phải đổi theo; bấm vào một chỗ trên tờ giấy để nhảy tới ô của nó.{" "}
    </>
  ),
  warn: (doc) => (parseDensity(doc.density) === null ? <span className="text-red-600"> Chưa nhập thể trọng nên cột khối lượng (tấn) đang để 0.</span> : null),
};

export default function OutBunkerReportPage(props: { name: string; reportKey: string; leading?: ReactNode; command?: ReportCommand | null; onSaved?: () => void; onActiveVersion?: (id: number | null) => void }) {
  return <TableReportPage {...props} spec={spec} />;
}
