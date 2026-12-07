import { useMemo, useState } from "react";
import { useDraftResume } from "@/lib/useDraft";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@/config/api.config";
import { createCatalogService } from "../catalogService";
import { DesignListPage, type DesignColumn } from "../design/DesignListPage";
import { shiftNormConfig } from "../configs";
import { EMPTY_TEMPLATE_MSG, downloadCatalogExcel, importCatalogRows, importSummary, loadCatalogRefs, parseCatalogExcel } from "../catalogExcel";
import { ShiftNormYearModal } from "./ShiftNormYearModal";
import { ShiftNormYearTable } from "./ShiftNormYearTable";
import { groupIntoYears, type ShiftNormResponse, type ShiftNormYear } from "./shiftNormTypes";

const BASE_PATH = "/shift-norms";

/**
 * Màn danh mục ĐỊNH MỨC CA THEO MÁY XÚC — danh sách theo NĂM giống Tỷ trọng / Mô hình (2026-12-03, chủ dự án: "bạn để theo năm
 * chung, và bên dưới sẽ set thời gian riêng nhé, tham khảo thời gian của bảng tỷ trọng/mô hình"): mỗi dòng một năm; Xem mở bảng
 * chi tiết ngay dưới dòng; Sửa = sửa CẢ năm; Sao chép = chép cả năm sang năm khác; Xóa = xóa mọi bản ghi của năm. Bản ghi lưu
 * xuống vẫn PHẲNG như cũ (mỗi máy xúc × khoảng tháng) — dữ liệu đã nhập giữ nguyên; tải/nhập Excel dùng chung cơ chế danh mục.
 */
export default function ShiftNormsPage() {
  const service = useMemo(() => createCatalogService<ShiftNormResponse>(BASE_PATH), []);
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["shift-norms", "all"],
    queryFn: async () => {
      const res = await api.get(BASE_PATH, { params: { size: 2000, sort: "id,ASC" } });
      return (res.data?.data?.content ?? []) as ShiftNormResponse[];
    },
  });
  const years = useMemo(() => groupIntoYears(data ?? []), [data]);

  const [createOpen, setCreateOpen] = useState(false);
  useDraftResume((k) => k === "shift-norm-add", () => setCreateOpen(true)); // nút "Bản nháp" → mở lại Thêm mới (2026-12-04)
  const [yearEditKey, setYearEditKey] = useState<string | null>(null);
  const [yearCopyKey, setYearCopyKey] = useState<string | null>(null);
  const yearEdit = years.find((y) => y.key === yearEditKey);
  const yearCopy = years.find((y) => y.key === yearCopyKey);

  const handleDelete = async (rows: ShiftNormYear[]) => {
    const ids = rows.flatMap((y) => y.records.map((r) => r.id));
    await service.bulkRemove(ids);
    toast.success(`Đã xóa ${rows.length} năm — ${ids.length} dòng định mức ca.`);
    refetch();
  };

  const handleExport = async (selected: ShiftNormYear[]) => {
    try {
      // không chọn năm nào = FILE TRỐNG chỉ có tiêu đề cột (2026-12-07)
      const recs = selected.flatMap((y) => y.records);
      const { count } = await downloadCatalogExcel(shiftNormConfig, recs as never[], await loadCatalogRefs(shiftNormConfig));
      toast.success(selected.length > 0 ? `Đã tải ${count} dòng từ ${selected.length} năm đã chọn.` : EMPTY_TEMPLATE_MSG);
    } catch {
      toast.error("Tải file thất bại.");
    }
  };

  const [isImporting, setIsImporting] = useState(false);
  const handleImport = async (file: File) => {
    setIsImporting(true);
    try {
      const refs = await loadCatalogRefs(shiftNormConfig);
      const parsed = await parseCatalogExcel(shiftNormConfig, file, refs.lookups);
      if (parsed.errors.length > 0) {
        toast.error(`File có ${parsed.errors.length} lỗi:\n${parsed.errors.slice(0, 5).join("\n")}${parsed.errors.length > 5 ? `\n… và ${parsed.errors.length - 5} lỗi khác` : ""}`, {
          duration: 10000,
        });
        if (parsed.payloads.length === 0) return;
      }
      const result = await importCatalogRows(shiftNormConfig, service as never, parsed, (data ?? []) as never[]);
      toast.success(importSummary(shiftNormConfig, result));
      refetch();
    } catch (e: unknown) {
      const res = (e as { response?: { data?: { message?: string } } }).response;
      toast.error(res?.data?.message ?? (e instanceof Error ? e.message : "Nhập file thất bại."));
    } finally {
      setIsImporting(false);
    }
  };

  const columns = useMemo<DesignColumn<ShiftNormYear>[]>(
    () => [
      { key: "nam", label: "Năm", width: 160, value: (y) => `Năm ${y.year}` },
      { key: "may", label: "Số máy xúc", width: 140, value: (y) => String(new Set(y.records.map((r) => r.excavatorId)).size) },
      { key: "dong", label: "Số dòng", width: 120, value: (y) => String(y.records.length) },
    ],
    [],
  );

  return (
    <DesignListPage
      trail={["Danh mục", "Thống kê sản lượng"]}
      title="Định mức ca theo máy xúc"
      description="Theo năm; mỗi máy xúc có thời gian riêng theo tháng. Hiện ở cột Định mức ca của Nhập liệu Khai thác đất."
      noun="định mức ca"
      rows={years}
      getId={(y) => y.key}
      columns={columns}
      loading={isLoading}
      onRefresh={() => refetch()}
      onAdd={() => setCreateOpen(true)}
      onEdit={(y) => setYearEditKey(y.key)}
      onCopy={(y) => setYearCopyKey(y.key)}
      renderDetail={(y) => <ShiftNormYearTable year={y} />}
      onDelete={handleDelete}
      onImport={handleImport}
      isImporting={isImporting}
      onExport={handleExport}
      extraSearch={(y) => y.records.map((r) => `${r.excavatorName ?? ""} ${r.period}`).join(" ")}
      extraSearchLabel="máy xúc, thời gian"
    >
      <ShiftNormYearModal open={createOpen} mode="create" onClose={() => setCreateOpen(false)} onSaved={refetch} />
      <ShiftNormYearModal open={!!yearEdit} mode="editYear" yearRecords={yearEdit?.records} onClose={() => setYearEditKey(null)} onSaved={refetch} />
      <ShiftNormYearModal open={!!yearCopy} mode="copyYear" yearRecords={yearCopy?.records} onClose={() => setYearCopyKey(null)} onSaved={refetch} />
    </DesignListPage>
  );
}
