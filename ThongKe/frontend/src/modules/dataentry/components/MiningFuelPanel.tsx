import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Fuel } from "lucide-react";
import { toast } from "sonner";
import { downloadPlainWorkbook } from "@/lib/excelBook";
import { loadXlsx } from "@/lib/xlsx";
import type { MiningRecord } from "@/modules/dataentry/types/thong-ke";
import { useMasterData } from "@/modules/dataentry/hooks/useMasterData";
import { useRowSelection } from "@/modules/dataentry/hooks/useRowSelection";
import { clearExcavationFuel, saveExcavationFuel, type ExcavationFuelItem } from "@/modules/dataentry/services/excavationTripReportService";
import { MiningFuelDataTable } from "@/modules/dataentry/components/MiningFuelDataTable";
import { MiningFuelEntryModal, type FuelFormInit } from "@/modules/dataentry/components/MiningFuelEntryModal";
/**
 * BẢNG BÁO NHIÊN LIỆU (2026-12-19). Nút chức năng nằm ở bộ nút CHUNG của trang (EntryActionBar); bảng này chỉ lộ `MiningFuelPanelHandle`
 * cho bộ nút đó. Chỉnh sửa / Xóa / Tải lên / Tải xuống ở đây chỉ tác động lên dòng NHIÊN LIỆU ("2 bảng do 2 đối tượng khác nhau nhập").
 */
const HEADERS = ["Năm", "Tháng", "Ngày", "Ca", "Máy xúc", "ĐVQL máy", "NL tồn đầu (lít)", "NL lĩnh (lít)", "NL tồn cuối (lít)", "NL sử dụng (lít)", "Người nhập"];
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const numOrNull = (v: unknown): number | null | "bad" => {
  const t = str(v).replace(/\s/g, "").replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : "bad";
};

/** Các việc của bảng nhiên liệu, để bộ nút chung của trang gọi (Chỉnh sửa / Xóa / Tải lên / Tải xuống). */
export type MiningFuelPanelHandle = {
  edit: () => void;
  remove: () => void;
  openUpload: () => void;
  /** all=true: cả bảng đang hiện; all=false: chỉ dòng đã chọn; không truyền: dòng chọn, không chọn thì cả bảng */
  download: (all?: boolean) => void;
};

export const MiningFuelPanel = forwardRef<MiningFuelPanelHandle, {
  rows: MiningRecord[];
  total: number;
  pageSize: number;
  onChanged: () => void;
  addOpen: boolean;
  setAddOpen: (open: boolean) => void;
  /** số dòng đang chọn ở bảng này (cho nút Xóa (n) chung) */
  onSelectedCountChange?: (n: number) => void;
}>(({ rows, total, pageSize, onChanged, addOpen, setAddOpen, onSelectedCountChange }, ref) => {
  const md = useMasterData();
  const selection = useRowSelection(rows);
  const [editInit, setEditInit] = useState<FuelFormInit[] | null>(null);
  const [, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const selected = rows.filter((r) => r.id != null && selection.selectedIds.has(String(r.id)));
  const n = selected.length;
  useEffect(() => { onSelectedCountChange?.(n); }, [n, onSelectedCountChange]);

  const shiftValueOf = (label: string) => md.shiftOptions.find((o) => o.label === label || o.value === label)?.value ?? label;
  const toInit = (r: MiningRecord): FuelFormInit => ({
    year: str(r.year),
    month: str(r.month),
    day: str(r.day),
    shift: shiftValueOf(str(r.shift)),
    excavator: str(r.mineCode),
    begin: str(r.initialFuel),
    received: str(r.receivedFuel),
    end: str(r.finalFuel),
    reportId: r.reportId != null && Number.isFinite(Number(r.reportId)) ? Number(r.reportId) : undefined,
  });
  const usedOf = (r: MiningRecord) => r.fuelConsumption ?? ((Number(r.initialFuel) || 0) + (Number(r.receivedFuel) || 0) - (Number(r.finalFuel) || 0));

  const handleEdit = () => {
    if (!n) return void toast.error("Chọn ít nhất một dòng nhiên liệu để chỉnh sửa.");
    setEditInit(selected.map(toInit));
  };

  const handleDelete = async () => {
    if (!n) return void toast.error("Chọn ít nhất một dòng nhiên liệu để xóa.");
    if (!window.confirm(`Xóa nhiên liệu của ${n} dòng đã chọn? (Chuyến báo của các máy xúc đó vẫn giữ nguyên.)`)) return;
    setBusy(true);
    try {
      const ids = selected.map((r) => Number(r.reportId)).filter((x) => Number.isFinite(x));
      await clearExcavationFuel(ids);
      toast.success(`Đã xóa nhiên liệu ${ids.length} dòng.`);
      selection.clearSelection();
      onChanged();
    } catch {
      toast.error("Không xóa được nhiên liệu.");
    } finally {
      setBusy(false);
    }
  };

  /** Tải xuống: các dòng đã chọn, không chọn thì cả bảng đang hiện; bảng trống → file mẫu để điền rồi Tải lên. */
  const handleDownload = async (all?: boolean) => {
    // all=false: "Danh sách đang chọn" — chưa chọn dòng nào thì báo, không tải file mẫu nhầm; all=true: cả bảng đang hiện; không truyền: như cũ
    if (all === false && !n) return void toast.error("Chưa chọn dòng nhiên liệu nào — tick dòng, hoặc chọn \"Tất cả\".");
    const list = all === true ? rows : n ? selected : rows;
    const table = list.map((r) => [
      r.year ?? "", r.month ?? "", r.day ?? "", str(r.shift), str(r.mineCode), str(r.excavatorManagementUnit),
      r.initialFuel ?? "", r.receivedFuel ?? "", r.finalFuel ?? "", usedOf(r), str(r.createdBy),
    ]);
    await downloadPlainWorkbook(`nhien-lieu-may-xuc${list.length ? "" : "-mau"}.xlsx`, [
      { name: "Nhiên liệu", headers: HEADERS, rows: table, widths: [8, 8, 8, 8, 14, 16, 16, 14, 16, 16, 28], freezeCols: 0 },
    ]);
  };

  /** Tải lên: cột Năm/Tháng/Ngày/Ca/Máy xúc + NL tồn đầu/lĩnh/cuối (cột ĐVQL máy, NL sử dụng, Người nhập bỏ qua). */
  useImperativeHandle(ref, () => ({
    edit: () => handleEdit(),
    remove: () => void handleDelete(),
    openUpload: () => fileRef.current?.click(),
    download: (all?: boolean) => void handleDownload(all),
  }));

  const handleUpload = async (file: File) => {
    setBusy(true);
    try {
      const X = await loadXlsx();
      const wb = X.read(await file.arrayBuffer(), { type: "array" });
      const data = X.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]], { defval: "" });
      const pick = (row: Record<string, unknown>, ...keys: string[]) => {
        for (const k of Object.keys(row)) if (keys.some((x) => k.trim().toLowerCase().startsWith(x))) return row[k];
        return "";
      };
      const items: ExcavationFuelItem[] = [];
      for (const [i, row] of data.entries()) {
        const line = `Dòng ${i + 2}`;
        const y = Number(pick(row, "năm")), m = Number(pick(row, "tháng")), d = Number(pick(row, "ngày"));
        const date = new Date(y, m - 1, d);
        if (!y || !m || !d || date.getMonth() !== m - 1) return void toast.error(`${line}: Năm/Tháng/Ngày không hợp lệ.`);
        const caText = str(pick(row, "ca")).toLowerCase();
        const shift = md.shiftOptions.find((o) => o.value.toLowerCase() === caText || o.label.toLowerCase() === caText);
        const shiftId = shift ? Number((shift.rawData as { id?: number })?.id) : NaN;
        if (!shiftId) return void toast.error(`${line}: Ca "${str(pick(row, "ca"))}" không có trong danh mục.`);
        const code = str(pick(row, "máy xúc")).toLowerCase();
        const dev = (md.rawExcavators as { id: number; code?: string; name?: string }[]).find(
          (x) => (x.code ?? "").toLowerCase() === code || (x.name ?? "").toLowerCase() === code,
        );
        if (!dev) return void toast.error(`${line}: Máy xúc "${str(pick(row, "máy xúc"))}" không có trong danh mục.`);
        const vals = [numOrNull(pick(row, "nl tồn đầu")), numOrNull(pick(row, "nl lĩnh")), numOrNull(pick(row, "nl tồn cuối"))];
        if (vals.some((v) => v === "bad")) return void toast.error(`${line}: nhiên liệu phải là số.`);
        if (vals.every((v) => v === null)) continue;
        items.push({
          reportDate: `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
          shiftId,
          excavatorDeviceId: dev.id,
          fuelBeginning: vals[0] as number | null,
          fuelReceived: vals[1] as number | null,
          fuelEnding: vals[2] as number | null,
        });
      }
      if (!items.length) return void toast.error("File không có dòng nhiên liệu nào để tải lên.");
      await saveExcavationFuel(items);
      toast.success(`Đã tải lên ${items.length} dòng nhiên liệu.`);
      onChanged();
    } catch {
      toast.error("Không đọc / lưu được file nhiên liệu.");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-gray-900 dark:text-gray-100">
        <Fuel className="w-4 h-4 text-blue-600 dark:text-blue-400" />
        <span>BẢNG BÁO NHIÊN LIỆU</span>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleUpload(f);
        }}
      />
      {total > pageSize && (
        <p className="text-xs text-amber-700 dark:text-amber-400">
          Đang hiện {pageSize} phiếu mới nhất trong {total} phiếu — thu hẹp khoảng ngày hoặc lọc máy xúc để xem đủ.
        </p>
      )}
      <MiningFuelDataTable
        data={rows}
        selectedIds={selection.selectedIds}
        onToggleSelectAll={selection.toggleSelectAll}
        onToggleSelectRow={selection.toggleSelect}
      />
      <MiningFuelEntryModal
        open={addOpen || editInit !== null}
        initial={editInit ?? undefined}
        onClose={() => {
          setAddOpen(false);
          setEditInit(null);
        }}
        onSaved={() => {
          selection.clearSelection();
          onChanged();
        }}
      />
    </div>
  );
});
MiningFuelPanel.displayName = "MiningFuelPanel";
