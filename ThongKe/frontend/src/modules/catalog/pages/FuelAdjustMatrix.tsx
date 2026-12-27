import { useMemo, useState } from "react";
import { useDraftResume } from "@/lib/useDraft";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { matrixService } from "../matrix/matrixService";
import { DesignListPage, type DesignColumn } from "../design/DesignListPage";
import { FuelAdjustAddModal } from "../fueladjust/FuelAdjustAddModal";
import { FuelAdjustYearTable } from "../fueladjust/FuelAdjustYearTable";
import { HSNL_SPEC, type FuelAdjustSpec } from "../fueladjust/fuelAdjustKeys";
import { groupIntoYears, type VehicleOutputYear } from "../vehicleoutput/VehicleOutputYearTable";

/** Nhóm khu vực của một năm: suy từ hậu tố `.CS`/`.KC` của các cột tháng/năm. */
const areaLabelOf = (y: VehicleOutputYear): string => {
  const set = new Set<string>();
  y.versions.forEach((v) => v.cols.forEach((c) => set.add(c.key.slice(c.key.lastIndexOf(".") + 1))));
  return [...set].filter((a) => a === "CS" || a === "KC").sort().join(", ");
};

/**
 * Màn danh mục HS điều chỉnh NLĐM — danh sách theo NĂM (cùng kiểu Năng suất xe / Tỷ trọng / Mô hình): mỗi dòng một năm; bấm Xem mở ngay dưới dòng
 * bảng chi tiết (Chủng loại xe (NL) + Hạng + Phân loại × 12 tháng); Sửa = sửa CẢ bảng trong cửa sổ giống Thêm mới; Sao chép = chép cả bảng sang năm
 * khác; Xóa = xóa các phiên bản của năm. Dữ liệu vẫn là lưới dùng chung (`matrixService`), mỗi năm một phiên bản.
 * Màn HSDML dùng lại nguyên màn này, chỉ khác `spec` (một hệ số thay cho 12 tháng).
 */
export function FuelAdjustCatalog({ spec }: { spec: FuelAdjustSpec }) {
  const CODE = spec.code;
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["matrix", CODE, "years"],
    queryFn: async () => {
      const versions = await matrixService.versions(CODE);
      return Promise.all(versions.map((v) => matrixService.getGrid(CODE, v.versionId)));
    },
  });

  const years = useMemo(() => groupIntoYears(data ?? []), [data]);

  const [createOpen, setCreateOpen] = useState(false);
  useDraftResume((k) => k === spec.draftKey, () => setCreateOpen(true)); // mở từ nút "Bản nháp"
  const [editKey, setEditKey] = useState<string | null>(null);
  const [copyKey, setCopyKey] = useState<string | null>(null);
  const yearEdit = years.find((y) => y.key === editKey);
  const yearCopy = years.find((y) => y.key === copyKey);

  /** Xóa các NĂM — tức xóa mọi phiên bản của năm (máy chủ từ chối nếu đó là phiên bản cuối cùng của lưới). */
  const handleDelete = async (rows: VehicleOutputYear[]) => {
    try {
      for (const y of rows) {
        for (const v of y.versions) await matrixService.deleteVersion(CODE, v.versionId);
      }
      toast.success(`Đã xóa ${rows.length} năm ${spec.noun}.`);
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } }).response?.data?.message;
      toast.error(msg ?? "Không xóa được — lưới phải còn ít nhất một phiên bản.");
    } finally {
      refetch();
    }
  };

  const columns = useMemo<DesignColumn<VehicleOutputYear>[]>(
    () => [
      { key: "time", label: "Thời gian", value: (y) => String(y.year) },
      { key: "area", label: "Nhóm khu vực", width: 260, value: areaLabelOf },
    ],
    [],
  );

  return (
    <DesignListPage
      trail={spec.trail}
      title={spec.noun}
      description={spec.description}
      noun={spec.noun}
      rows={years}
      getId={(y) => y.key}
      columns={columns}
      loading={isLoading}
      onRefresh={() => refetch()}
      onAdd={() => setCreateOpen(true)}
      onEdit={(y) => setEditKey(y.key)}
      onCopy={(y) => setCopyKey(y.key)}
      renderDetail={(y) => <FuelAdjustYearTable year={y} spec={spec} />}
      onDelete={handleDelete}
      extraSearch={(y) => y.versions.flatMap((v) => v.rows.map((r) => r.key)).join(" ")}
      extraSearchLabel="chủng loại xe, chất lượng, phân loại"
    >
      <FuelAdjustAddModal spec={spec} open={createOpen} mode="create" onClose={() => setCreateOpen(false)} onSaved={refetch} />
      <FuelAdjustAddModal spec={spec} open={!!yearEdit} mode="editYear" versions={yearEdit?.versions} onClose={() => setEditKey(null)} onSaved={refetch} />
      <FuelAdjustAddModal spec={spec} open={!!yearCopy} mode="copyYear" versions={yearCopy?.versions} onClose={() => setCopyKey(null)} onSaved={refetch} />
    </DesignListPage>
  );
}

export default function FuelAdjustMatrix() {
  return <FuelAdjustCatalog spec={HSNL_SPEC} />;
}
