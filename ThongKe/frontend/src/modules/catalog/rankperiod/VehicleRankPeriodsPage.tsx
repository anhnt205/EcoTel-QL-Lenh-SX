import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@/config/api.config";
import { useDraftResume } from "@/lib/useDraft";
import { createCatalogService } from "../catalogService";
import { DesignListPage, type DesignColumn } from "../design/DesignListPage";
import { fmtDMY } from "../design/dateDMY";
import { VehicleRankPeriodModal } from "./VehicleRankPeriodModal";
import { VehicleRankPeriodTable } from "./VehicleRankPeriodTable";
import { groupIntoBatches, type VehicleRankBatch, type VehicleRankPeriodResponse } from "./types";

export const VEHICLE_RANK_PERIOD_PATH = "/vehicle-rank-periods";

/**
 * Màn danh mục HẠNG XE THEO THỜI GIAN (2026-12-24, chủ dự án: "Hạng xe bạn cho user nhập theo Từ ngày- Đến ngày", "Cho 1 danh mục riêng
 * đi, chỗ màn Xe chỉ để hiển thị thôi", "Sẽ có Thời gian chung - Thời gian riêng Số xe- Hạng xe (logic giống màn Tỷ trọng ấy)"): mỗi
 * dòng một Thời gian chung; Xem mở bảng chi tiết ngay dưới dòng; Sửa = sửa cả lượt; Sao chép = chép lượt sang khoảng kế tiếp; Xóa = xóa
 * mọi dòng của lượt. Lưu xong máy chủ tự tính lại sản lượng/nhiên liệu các tháng bị ảnh hưởng.
 */
export default function VehicleRankPeriodsPage() {
  const service = useMemo(() => createCatalogService<VehicleRankPeriodResponse>(VEHICLE_RANK_PERIOD_PATH), []);
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["vehicle-rank-periods", "all"],
    queryFn: async () => {
      const res = await api.get(VEHICLE_RANK_PERIOD_PATH, { params: { size: 2000 } });
      return (res.data?.data?.content ?? []) as VehicleRankPeriodResponse[];
    },
  });
  const batches = useMemo(() => groupIntoBatches(data ?? []), [data]);

  const [createOpen, setCreateOpen] = useState(false);
  useDraftResume((k) => k === "vehicle-rank-period-add", () => setCreateOpen(true));
  const [editKey, setEditKey] = useState<string | null>(null);
  const [copyKey, setCopyKey] = useState<string | null>(null);
  const editing = batches.find((b) => b.key === editKey);
  const copying = batches.find((b) => b.key === copyKey);

  const handleDelete = async (rows: VehicleRankBatch[]) => {
    const ids = rows.flatMap((b) => b.records.map((r) => r.id));
    await service.bulkRemove(ids);
    toast.success(`Đã xóa ${rows.length} thời gian chung — ${ids.length} dòng hạng xe. Sản lượng các tháng liên quan đang được tính lại.`);
    refetch();
  };

  const columns = useMemo<DesignColumn<VehicleRankBatch>[]>(
    () => [
      { key: "time", label: "Thời gian chung", width: 240, value: (b) => `${fmtDMY(b.groupFrom)} – ${fmtDMY(b.groupTo)}` },
      // 2026-12-24 chủ dự án: "bỏ cột số dòng, số xe đi, ghi là Số lượng xe"
      { key: "xe", label: "Số lượng xe", width: 140, value: (b) => String(new Set(b.records.map((r) => r.deviceId)).size) },
    ],
    [],
  );

  return (
    <DesignListPage
      trail={["Danh mục", "Thiết bị"]}
      title="Hạng xe theo thời gian"
      description="Hạng xe/máy của từng xe theo Từ ngày – Đến ngày. Tính sản lượng, nhiên liệu lấy hạng của ngày chuyến chạy; ngày chưa khai thì dùng hạng đang hiện ở màn Xe."
      noun="hạng xe theo thời gian"
      rows={batches}
      getId={(b) => b.key}
      columns={columns}
      loading={isLoading}
      onRefresh={() => refetch()}
      onAdd={() => setCreateOpen(true)}
      onEdit={(b) => setEditKey(b.key)}
      onCopy={(b) => setCopyKey(b.key)}
      renderDetail={(b) => <VehicleRankPeriodTable batch={b} />}
      onDelete={handleDelete}
      extraSearch={(b) => b.records.map((r) => `${r.vehicleNumber} ${r.departmentName ?? ""} ${r.vehicleTypeName ?? ""} ${r.vehicleRankCode} ${fmtDMY(r.effectiveFrom)} ${fmtDMY(r.effectiveTo)}`).join(" ")}
      extraSearchLabel="số xe, đơn vị, chủng loại xe, hạng xe, thời gian"
    >
      <VehicleRankPeriodModal open={createOpen} mode="create" onClose={() => setCreateOpen(false)} onSaved={refetch} />
      <VehicleRankPeriodModal open={!!editing} mode="edit" batch={editing} onClose={() => setEditKey(null)} onSaved={refetch} />
      <VehicleRankPeriodModal open={!!copying} mode="copy" batch={copying} onClose={() => setCopyKey(null)} onSaved={refetch} />
    </DesignListPage>
  );
}
