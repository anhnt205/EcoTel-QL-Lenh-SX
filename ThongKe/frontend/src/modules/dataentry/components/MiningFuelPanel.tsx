import React, { useRef, useState } from "react";
import { Download, Fuel, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { downloadPlainWorkbook } from "@/lib/excelBook";
import { loadXlsx } from "@/lib/xlsx";
import type { MiningRecord } from "@/modules/dataentry/types/thong-ke";
import { useMasterData } from "@/modules/dataentry/hooks/useMasterData";
import { useRowSelection } from "@/modules/dataentry/hooks/useRowSelection";
import { clearExcavationFuel, saveExcavationFuel, type ExcavationFuelItem } from "@/modules/dataentry/services/excavationTripReportService";
import { MiningFuelDataTable } from "@/modules/dataentry/components/MiningFuelDataTable";
import { MiningFuelEntryModal, type FuelFormInit } from "@/modules/dataentry/components/MiningFuelEntryModal";

/**
 * BẢNG BÁO NHIÊN LIỆU MÁY XÚC với bộ nút RIÊNG (2026-12-18, chủ dự án: "bảng Nhiên liệu bạn để các nút tính năng riêng cho tôi,
 * không dùng chung báo chuyến"; "2 bảng do 2 đối tượng khác nhau nhập"): Thêm mới / Chỉnh sửa / Xóa / Tải lên / Tải xuống chỉ tác động
 * lên dòng NHIÊN LIỆU — chọn dòng ở bảng này không ảnh hưởng nút của bảng báo chuyến và ngược lại.
 */
const HEADERS = ["Năm", "Tháng", "Ngày", "Ca", "Máy xúc", "ĐVQL máy", "NL tồn đầu (lít)", "NL lĩnh (lít)", "NL tồn cuối (lít)", "NL sử dụng (lít)", "Người nhập"];
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const numOrNull = (v: unknown): number | null | "bad" => {
  const t = str(v).replace(/\s/g, "").replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : "bad";
};

export const MiningFuelPanel: React.FC<{
  rows: MiningRecord[];
  total: number;
  pageSize: number;
  onChanged: () => void;
  addOpen: boolean;
  setAddOpen: (open: boolean) => void;
}> = ({ rows, total, pageSize, onChanged, addOpen, setAddOpen }) => {
  const md = useMasterData();
  const selection = useRowSelection(rows);
  const [editInit, setEditInit] = useState<FuelFormInit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const selected = rows.filter((r) => r.id != null && selection.selectedIds.has(String(r.id)));
  const n = selected.length;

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
  const handleDownload = async () => {
    const list = n ? selected : rows;
    const table = list.map((r) => [
      r.year ?? "", r.month ?? "", r.day ?? "", str(r.shift), str(r.mineCode), str(r.excavatorManagementUnit),
      r.initialFuel ?? "", r.receivedFuel ?? "", r.finalFuel ?? "", usedOf(r), str(r.createdBy),
    ]);
    await downloadPlainWorkbook(`nhien-lieu-may-xuc${list.length ? "" : "-mau"}.xlsx`, [
      { name: "Nhiên liệu", headers: HEADERS, rows: table, widths: [8, 8, 8, 8, 14, 16, 16, 14, 16, 16, 28], freezeCols: 0 },
    ]);
  };

  /** Tải lên: cột Năm/Tháng/Ngày/Ca/Máy xúc + NL tồn đầu/lĩnh/cuối (cột ĐVQL máy, NL sử dụng, Người nhập bỏ qua). */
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

  const btn = "h-8 gap-1.5 px-3 text-xs font-semibold";
  return (
    <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-gray-900 dark:text-gray-100">
        <Fuel className="w-4 h-4 text-blue-600 dark:text-blue-400" />
        <span>BẢNG BÁO NHIÊN LIỆU MÁY XÚC</span>
        <span className="text-xs font-normal text-gray-500">(nhiên liệu không bắt buộc — do người nhập nhiên liệu báo riêng)</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => setAddOpen(true)} className={`${btn} bg-blue-600 text-white hover:bg-blue-700`}>
          <Plus className="h-4 w-4" /> Thêm mới
        </Button>
        <Button size="sm" variant="outline" onClick={handleEdit} disabled={busy} className={btn}>
          <Pencil className="h-4 w-4" /> Chỉnh sửa
        </Button>
        <Button size="sm" variant="outline" onClick={() => void handleDelete()} disabled={busy} className={`${btn} text-red-600 hover:text-red-700`}>
          <Trash2 className="h-4 w-4" /> Xóa
        </Button>
        <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()} disabled={busy} className={btn}>
          <Upload className="h-4 w-4" /> Tải lên (Excel)
        </Button>
        <Button size="sm" variant="outline" onClick={() => void handleDownload()} disabled={busy} className={btn}>
          <Download className="h-4 w-4" /> Tải xuống (Excel)
        </Button>
        {n > 0 && <span className="text-xs text-gray-500">Đã chọn {n} dòng</span>}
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
      </div>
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
};
