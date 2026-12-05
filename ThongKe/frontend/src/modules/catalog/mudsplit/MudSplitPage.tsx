import { useMemo, useState } from "react";
import { useDraftResume } from "@/lib/useDraft";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@/config/api.config";
import { createCatalogService } from "../catalogService";
import { DesignListPage, type DesignColumn } from "../design/DesignListPage";
import { mudSplitCoefficientConfig } from "../configs";
import { downloadCatalogExcel, importCatalogRows, importSummary, loadCatalogRefs, parseCatalogExcel } from "../catalogExcel";
import { MudSplitYearModal } from "./MudSplitYearModal";
import { refLabel } from "../design/refLookup";
import { MudSplitYearTable, type VehicleInfo } from "./MudSplitYearTable";
import { groupLinesIntoYears, mudGroupOfCode, toLines, type MudCargo, type MudSplitResponse, type MudYear } from "./mudSplitTypes";

const BASE_PATH = "/mud-split-coefficients";

const listOf = <T,>(res: { data?: { data?: { content?: T[] } | T[] } }): T[] => {
  const d = res.data?.data;
  return (Array.isArray(d) ? d : d?.content ?? []) as T[];
};

/**
 * Màn danh mục HỆ SỐ TÁCH BÙN THEO XE — theo NĂM giống Tỷ trọng / Định mức ca (2026-12-04, chủ dự án: "chọn theo năm, bên trong
 * là phân thời gian chi tiết theo tháng"); bên trong mỗi xe một dòng với 4 cột như bảng mô hình theo số xe của sheet ĐẤT Book3
 * ("biểu diễn giống file đất", gộp theo nhóm bùn). Bản ghi lưu xuống vẫn phẳng (Số xe × Chủng loại hàng × khoảng tháng) — phần
 * tính Nhập liệu Khai thác tra theo đó, không đổi. Tải/nhập Excel dùng định dạng phẳng chung của danh mục.
 */
export default function MudSplitPage() {
  const service = useMemo(() => createCatalogService<MudSplitResponse>(BASE_PATH), []);
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["mud-split", "all"],
    queryFn: async () => listOf<MudSplitResponse>(await api.get(BASE_PATH, { params: { size: 5000, sort: "id,ASC" } })),
  });
  const cargoQ = useQuery({
    queryKey: ["mud-split", "cargo-types"],
    queryFn: async () => listOf<{ id: number; code?: string }>(await api.get("/cargo-types", { params: { size: 2000 } })),
  });
  const vehicleQ = useQuery({
    queryKey: ["mud-split", "vehicles"],
    queryFn: async () =>
      listOf<{ id: number; code?: string; name?: string; departmentCode?: string; departmentName?: string; vehicleTypeCode?: string; vehicleTypeName?: string }>(
        await api.get("/devices", { params: { categoryGroup: "XE", size: 3000 } }),
      ),
  });

  const cargos = useMemo<MudCargo[]>(
    () =>
      (cargoQ.data ?? []).flatMap((c) => {
        const g = mudGroupOfCode(c.code);
        return g ? [{ id: c.id, group: g }] : [];
      }),
    [cargoQ.data],
  );
  const vehicles = useMemo(
    () =>
      new Map<number, VehicleInfo>(
        (vehicleQ.data ?? []).map((v) => [v.id, { code: v.code ?? String(v.id), unit: v.departmentCode || v.departmentName || "", type: v.vehicleTypeCode || v.vehicleTypeName || "" }]),
      ),
    [vehicleQ.data],
  );
  // 2026-12-05 (chủ dự án: "combo box hiện mã-tên để chọn, sau khi chọn thì hiện mã trong ô"): giá trị = MÃ xe, nhãn "mã - tên"
  const vehicleOpts = useMemo(
    () =>
      (vehicleQ.data ?? [])
        .map((v) => {
          const code = v.code ?? String(v.id);
          return { value: code, label: refLabel(code, v.name) };
        })
        .sort((a, b) => a.value.localeCompare(b.value, "vi", { numeric: true })),
    [vehicleQ.data],
  );
  const years = useMemo(() => {
    const groupOf = new Map(cargos.map((c) => [c.id, c.group]));
    return groupLinesIntoYears(toLines(data ?? [], (id) => (id == null ? null : groupOf.get(id) ?? null)));
  }, [data, cargos]);

  const [createOpen, setCreateOpen] = useState(false);
  useDraftResume((k) => k === "mud-split-add", () => setCreateOpen(true)); // nút "Bản nháp" → mở lại Thêm mới (2026-12-04)
  const [yearEditKey, setYearEditKey] = useState<string | null>(null);
  const [yearCopyKey, setYearCopyKey] = useState<string | null>(null);
  const yearEdit = years.find((y) => y.key === yearEditKey);
  const yearCopy = years.find((y) => y.key === yearCopyKey);

  const handleDelete = async (rows: MudYear[]) => {
    const ids = rows.flatMap((y) => y.lines.flatMap((l) => l.records.map((r) => r.id)));
    await service.bulkRemove(ids);
    toast.success(`Đã xóa ${rows.length} năm — ${ids.length} bản ghi hệ số tách bùn.`);
    refetch();
  };

  const handleExport = async (selected: MudYear[]) => {
    try {
      const recs = selected.length > 0 ? selected.flatMap((y) => y.lines.flatMap((l) => l.records)) : (data ?? []);
      const { count } = await downloadCatalogExcel(mudSplitCoefficientConfig, recs as never[], await loadCatalogRefs(mudSplitCoefficientConfig));
      toast.success(`Đã tải ${count} dòng hệ số tách bùn.`);
    } catch {
      toast.error("Tải file thất bại.");
    }
  };

  const [isImporting, setIsImporting] = useState(false);
  const handleImport = async (file: File) => {
    setIsImporting(true);
    try {
      const refs = await loadCatalogRefs(mudSplitCoefficientConfig);
      const parsed = await parseCatalogExcel(mudSplitCoefficientConfig, file, refs.lookups);
      if (parsed.errors.length > 0) {
        toast.error(`File có ${parsed.errors.length} lỗi:\n${parsed.errors.slice(0, 5).join("\n")}${parsed.errors.length > 5 ? `\n… và ${parsed.errors.length - 5} lỗi khác` : ""}`, {
          duration: 10000,
        });
        if (parsed.payloads.length === 0) return;
      }
      const result = await importCatalogRows(mudSplitCoefficientConfig, service as never, parsed, (data ?? []) as never[]);
      toast.success(importSummary(mudSplitCoefficientConfig, result));
      refetch();
    } catch (e: unknown) {
      const res = (e as { response?: { data?: { message?: string } } }).response;
      toast.error(res?.data?.message ?? (e instanceof Error ? e.message : "Nhập file thất bại."));
    } finally {
      setIsImporting(false);
    }
  };

  const columns = useMemo<DesignColumn<MudYear>[]>(
    () => [
      { key: "nam", label: "Năm", width: 160, value: (y) => `Năm ${y.year}` },
      { key: "xe", label: "Số xe", width: 140, value: (y) => String(new Set(y.lines.map((l) => l.vehicleId)).size) },
      { key: "dong", label: "Số dòng", width: 120, value: (y) => String(y.lines.length) },
    ],
    [],
  );

  return (
    <DesignListPage
      trail={["Danh mục", "Thống kê sản lượng"]}
      title="Hệ số tách bùn theo xe"
      description="Theo năm; mỗi xe có thời gian riêng theo tháng. Bùn nguyên khối / Bùn khối rời (m3) ở Nhập liệu Khai thác = giá trị m3/chuyến × Số chuyến × Roda (như sheet ĐẤT Book3)."
      noun="hệ số tách bùn"
      rows={years}
      getId={(y) => y.key}
      columns={columns}
      loading={isLoading || cargoQ.isLoading || vehicleQ.isLoading}
      onRefresh={() => refetch()}
      onAdd={() => setCreateOpen(true)}
      onEdit={(y) => setYearEditKey(y.key)}
      onCopy={(y) => setYearCopyKey(y.key)}
      renderDetail={(y) => <MudSplitYearTable year={y} vehicles={vehicles} />}
      onDelete={handleDelete}
      onImport={handleImport}
      isImporting={isImporting}
      onExport={handleExport}
      extraSearch={(y) => y.lines.map((l) => `${l.vehicleName ?? ""} ${l.period}`).join(" ")}
      extraSearchLabel="số xe, thời gian"
    >
      <MudSplitYearModal open={createOpen} mode="create" vehicles={vehicles} vehicleOpts={vehicleOpts} cargos={cargos} onClose={() => setCreateOpen(false)} onSaved={refetch} />
      <MudSplitYearModal open={!!yearEdit} mode="editYear" yearLines={yearEdit?.lines} vehicles={vehicles} vehicleOpts={vehicleOpts} cargos={cargos} onClose={() => setYearEditKey(null)} onSaved={refetch} />
      <MudSplitYearModal open={!!yearCopy} mode="copyYear" yearLines={yearCopy?.lines} vehicles={vehicles} vehicleOpts={vehicleOpts} cargos={cargos} onClose={() => setYearCopyKey(null)} onSaved={refetch} />
    </DesignListPage>
  );
}
