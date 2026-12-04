import { useMemo, useState } from "react";
import { useDraftResume } from "@/lib/useDraft";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@/config/api.config";
import { createCatalogService } from "../catalogService";
import { DesignListPage, type DesignColumn } from "../design/DesignListPage";
import { ModelAddModal } from "./ModelAddModal";
import { ModelYearTable, groupIntoYears, type ModelYear } from "./ModelYearTable";
import { downloadModelExcel, importModelRows, loadModelRefs, parseModelExcel } from "./modelExcel";
import type { ModelPeriodResponse } from "./types";

const BASE_PATH = "/model-periods";

/**
 * Màn danh mục Mô hình — danh sách theo NĂM (giống Tỷ trọng): mỗi dòng một năm; bấm Xem mở ngay dưới dòng bảng mô hình chi tiết của năm
 * (gom theo mã chủng loại hàng, chủng loại xe là các cột ngang); Sửa = sửa CẢ bảng của năm trong cửa sổ giống Tạo mới; Sao chép = chép cả
 * bảng sang năm khác; Xóa = xóa mọi bản ghi của năm. Bản ghi lưu xuống vẫn phẳng (mỗi mã hàng × khoảng thời gian một `ModelPeriod`).
 */
export default function ModelPeriodsPage() {
  const service = useMemo(() => createCatalogService<ModelPeriodResponse>(BASE_PATH), []);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["model-periods", "all"],
    queryFn: async () => {
      const res = await api.get(BASE_PATH, { params: { size: 1000, sort: "id,ASC" } }); // thứ tự đã nhập
      return (res.data?.data?.content ?? []) as ModelPeriodResponse[];
    },
  });

  const years = useMemo(() => groupIntoYears(data ?? []), [data]);

  const [createOpen, setCreateOpen] = useState(false);
  // mở từ nút "Bản nháp": thêm mới, hoặc sửa/sao chép đúng năm đang làm dở (recordId = "edit:<năm>" / "copy:<năm>")
  useDraftResume(
    (k) => k === "model-add" || k.startsWith("model-edit:") || k.startsWith("model-copy:"),
    (id) => {
      const s = String(id ?? "");
      if (s.startsWith("edit:")) setYearEditKey(s.slice(5));
      else if (s.startsWith("copy:")) setYearCopyKey(s.slice(5));
      else setCreateOpen(true);
    },
  );
  const [yearEditKey, setYearEditKey] = useState<string | null>(null);
  const [yearCopyKey, setYearCopyKey] = useState<string | null>(null);
  const yearEdit = years.find((y) => y.key === yearEditKey);
  const yearCopy = years.find((y) => y.key === yearCopyKey);

  /** Xóa các NĂM — tức xóa mọi bản ghi của năm. */
  const handleDelete = async (rows: ModelYear[]) => {
    const ids = rows.flatMap((y) => y.records.map((r) => r.id));
    await service.bulkRemove(ids);
    toast.success(`Đã xóa ${rows.length} năm — ${ids.length} bản ghi mô hình.`);
    refetch();
  };

  // ── Xuất / nhập Excel — thao tác trên BẢN GHI PHẲNG (mỗi dòng = một khoảng thời gian của một chủng loại hàng), xem modelExcel.ts ──
  /** Tải xuống: các năm đang chọn, không chọn năm nào thì TẤT CẢ dữ liệu đã có — kèm ô chọn lấy từ danh mục. */
  const handleExport = async (selected: ModelYear[]) => {
    try {
      const recs = selected.length > 0 ? selected.flatMap((y) => y.records) : (data ?? []);
      const { count } = await downloadModelExcel(recs, await loadModelRefs());
      toast.success(
        selected.length > 0 ? `Đã tải ${count} dòng từ ${selected.length} năm đã chọn.` : `Đã tải toàn bộ ${count} dòng mô hình kèm dòng trống để nhập thêm.`,
      );
    } catch {
      toast.error("Tải file thất bại.");
    }
  };

  const [isImporting, setIsImporting] = useState(false);
  const handleImport = async (file: File) => {
    setIsImporting(true);
    try {
      const refs = await loadModelRefs();
      const parsed = await parseModelExcel(file, refs);
      if (parsed.errors.length > 0) {
        toast.error(
          `File có ${parsed.errors.length} lỗi:\n${parsed.errors.slice(0, 5).join("\n")}${parsed.errors.length > 5 ? `\n… và ${parsed.errors.length - 5} lỗi khác` : ""}`,
          { duration: 10000 },
        );
        if (parsed.items.length === 0) return;
      }
      const r = await importModelRows(parsed, data ?? [], refs.vehicles);
      toast.success(`Đã nhập file mô hình: ${r.created ? `thêm mới ${r.created}` : ""}${r.created && r.updated ? ", " : ""}${r.updated ? `cập nhật ${r.updated}` : ""}.`);
      refetch();
    } catch (e: unknown) {
      const res = (e as { response?: { data?: { message?: string } } }).response;
      toast.error(res?.data?.message ?? (e instanceof Error ? e.message : "Nhập file thất bại."));
    } finally {
      setIsImporting(false);
    }
  };

  const columns = useMemo<DesignColumn<ModelYear>[]>(
    () => [
      { key: "nam", label: "Năm", width: 160, value: (y) => `Năm ${y.year}` },
      { key: "khuvuc", label: "Khu vực xúc", width: 220, value: (y) => [...new Set(y.records.map((r) => r.excavationAreaName || "Tất cả khu vực"))].join(", ") },
    ],
    [],
  );

  return (
    <DesignListPage
      trail={["Danh mục", "Loại hàng"]}
      title="Mô hình"
      description="Quản lý danh mục mô hình theo năm"
      noun="mô hình"
      rows={years}
      getId={(y) => y.key}
      columns={columns}
      loading={isLoading}
      onRefresh={() => refetch()}
      onAdd={() => setCreateOpen(true)}
      onEdit={(y) => setYearEditKey(y.key)}
      onCopy={(y) => setYearCopyKey(y.key)}
      renderDetail={(y) => <ModelYearTable year={y} />}
      onDelete={handleDelete}
      onImport={handleImport}
      isImporting={isImporting}
      onExport={handleExport}
      extraSearch={(y) => y.records.map((r) => `${r.cargoTypeCode} ${r.cargoTypeName} ${r.excavationAreaName ?? ""}`).join(" ")}
      extraSearchLabel="mã, tên chủng loại hàng"
    >
      <ModelAddModal open={createOpen} mode="create" onClose={() => setCreateOpen(false)} onSaved={refetch} />
      <ModelAddModal open={!!yearEdit} mode="editYear" yearRecords={yearEdit?.records} onClose={() => setYearEditKey(null)} onSaved={refetch} />
      <ModelAddModal open={!!yearCopy} mode="copyYear" yearRecords={yearCopy?.records} onClose={() => setYearCopyKey(null)} onSaved={refetch} />
    </DesignListPage>
  );
}
