import { lazy, Suspense, type ReactNode } from "react";
import { CheckCircle2, CircleAlert } from "lucide-react";
import type { ReportCommand } from "../conveyor/ConveyorReportPage";
import { KHOAN_CONFIG } from "@/modules/deptentry/entryConfigs";
import { contractByCode, type ContractEmbed, type ContractReport } from "./contractReports";

const DynamicPage = lazy(() => import("../conveyor/DynamicReportPage"));
const KhoanView = lazy(() => import("@/modules/deptentry/SheetProductionView").then((m) => ({ default: m.SheetProductionView })));
const QuickProductionView = lazy(() => import("@/modules/dataentry/quickproduction/QuickProductionView"));
const ReconciliationPage = lazy(() => import("@/modules/reconciliation/pages/ReconciliationPage").then((m) => ({ default: m.ReconciliationPage })));
const FuelSettlementPage = lazy(() => import("@/modules/production/FuelSettlementPage"));

/** Bảng dùng lại của Thống kê cho các biểu "embed". */
function Embedded({ which }: { which: ContractEmbed }) {
  if (which === "khoan") return <KhoanView config={KHOAN_CONFIG} />;
  if (which === "sangTuyen") return <QuickProductionView side="sangTuyen" />;
  if (which === "doiChieu") return <ReconciliationPage />;
  return <FuelSettlementPage />;
}

/** Thông tin biểu mẫu theo hợp đồng (note của đầu báo cáo: Đơn vị lập → nơi nhận | Tần suất | Nội dung | CN) + nguồn số liệu thật. */
function ContractHeader({ name, note, report, leading }: { name: string; note?: string; report: ContractReport; leading?: ReactNode }) {
  const [route, freq, content, cn] = (note ?? "").split("|").map((s) => s.trim());
  const ready = report.kind !== "template";
  return (
    <div className="mb-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        {leading}
        <h1 className="text-[15px] font-bold text-slate-800">{name}</h1>
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${ready ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
          {ready ? <CheckCircle2 className="h-3.5 w-3.5" /> : <CircleAlert className="h-3.5 w-3.5" />}
          {ready ? "Có số liệu" : "Chưa có dữ liệu"}
        </span>
        <span className="ml-auto text-xs text-slate-400">Bảng 5 — Phụ lục HĐ 9197/HĐ-TCS-KH</span>
      </div>
      <dl className="mt-2 grid gap-x-6 gap-y-1 text-[13px] text-slate-600 sm:grid-cols-[auto_minmax(0,1fr)]">
        {route && (<><dt className="font-semibold text-slate-500">Đơn vị lập → nơi nhận</dt><dd>{route}</dd></>)}
        {freq && (<><dt className="font-semibold text-slate-500">Tần suất</dt><dd>{freq}</dd></>)}
        {content && (<><dt className="font-semibold text-slate-500">Nội dung chính</dt><dd>{content}</dd></>)}
        {cn && (<><dt className="font-semibold text-slate-500">Chức năng</dt><dd>{cn}</dd></>)}
        <dt className="font-semibold text-slate-500">Nguồn số liệu</dt>
        <dd>{report.source}</dd>
        {report.missing && (<><dt className="font-semibold text-amber-700">Chưa có</dt><dd className="text-amber-800">{report.missing}</dd></>)}
      </dl>
    </div>
  );
}

/** Khung biểu mẫu khi chưa có số: chỉ tiêu đề cột, không có dòng số nào. */
function TemplatePaper({ name, columns }: { name: string; columns: string[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-4 text-center text-base font-bold uppercase text-slate-800">{name.replace(/^\d+\.\d+\s+/, "")}</div>
      <table className="w-full border-collapse text-[13px]">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c} className="border border-slate-400 bg-[#dbe5f1] px-2 py-2 text-center font-semibold text-slate-800">{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td colSpan={columns.length} className="border border-slate-300 px-2 py-8 text-center italic text-slate-400">
              Chưa có dữ liệu — số liệu sẽ lấy từ phần Lệnh sản xuất (Điều phối) khi được nối.
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** Trang của một biểu theo Bảng 5 HĐ 9197 trong màn Báo cáo. */
export default function ContractReportPage(props: {
  code: string;
  name: string;
  note?: string;
  reportKey: string;
  leading?: ReactNode;
  command?: ReportCommand | null;
  onSaved?: () => void;
  onActiveVersion?: (id: number | null) => void;
}) {
  const report = contractByCode(props.code);
  if (!report) return null;
  const loading = <div className="rounded-xl bg-white p-6 text-sm text-slate-500 shadow-sm">Đang tải…</div>;
  return (
    <div>
      <ContractHeader name={props.name} note={props.note} report={report} leading={report.kind === "dynamic" ? undefined : props.leading} />
      <Suspense fallback={loading}>
        {report.kind === "dynamic" ? (
          <DynamicPage name={props.name} reportKey={props.reportKey} leading={props.leading} command={props.command} onSaved={props.onSaved} onActiveVersion={props.onActiveVersion} />
        ) : report.kind === "embed" && report.embed ? (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <Embedded which={report.embed} />
          </div>
        ) : (
          <TemplatePaper name={props.name} columns={report.columns ?? []} />
        )}
      </Suspense>
    </div>
  );
}
