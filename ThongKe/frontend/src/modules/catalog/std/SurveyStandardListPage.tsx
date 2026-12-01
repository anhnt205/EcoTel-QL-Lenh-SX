import { useEffect, useMemo, useState } from "react";
import { useDraftResume } from "@/lib/useDraft";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { createCatalogService } from "../catalogService";
import type { CatalogConfig } from "../types";
import { DesignListPage, type DesignColumn } from "../design/DesignListPage";
import { SurveyStandardAddModal } from "./SurveyStandardAddModal";
import { SurveyStandardYearTable } from "./SurveyStandardYearTable";
import type { SurveyStandardResponse } from "./types";

type ModalMode = "create" | "view" | "edit" | "copy";

/** Một dòng của bảng ngoài — TẤT CẢ bản ghi STD của một THÁNG/NĂM gộp lại làm một. */
interface YearGroup {
  /** "YYYY-MM" */
  key: string;
  year: number;
  month: number;
  records: SurveyStandardResponse[];
}

/** Tháng/năm ("YYYY-MM") suy từ ngày hiệu lực bắt đầu — khớp cách modal "Thêm mới" chọn tháng/năm. */
const periodKeyOf = (r: SurveyStandardResponse): string => r.effectiveFrom.slice(0, 7);

/**
 * Màn danh mục STD (Đất CN / Đất SX/Than SX) — bảng theo thiết kế, dùng CHUNG một trang cho cả hai màn (nhận `config`).
 *
 * <b>Mỗi dòng của bảng ngoài là MỘT THÁNG/NĂM</b> (chủ dự án chốt 2026-11-27: STD cập nhật theo tháng/năm; trước là theo năm).
 * Xem/Sửa một tháng mở modal với TOÀN BỘ các dòng STD có `effectiveFrom` rơi vào tháng đó; xóa một tháng xóa hết các dòng con.
 * Dữ liệu cũ khai cả năm (1/1 – 31/12) nằm ở dòng THÁNG 1 của năm đó (cột Thời gian trong bảng chi tiết hiện rõ khoảng ngày).
 */
export default function SurveyStandardListPage({ config }: { config: CatalogConfig }) {
  const catalogType = config.fixedValues?.catalogType as "DAT_CN" | "DAT_SX_THAN_SX";

  const service = useMemo(
    () => createCatalogService<SurveyStandardResponse>(config.basePath),
    [config.basePath],
  );

  // Lấy TOÀN BỘ bản ghi của danh mục (không phân trang phía server) — bảng ngoài phân trang theo NĂM.
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["survey-standards", catalogType],
    queryFn: () => service.getAll({ catalogType, page: 0, size: 5000, sort: "id,ASC" }), // thứ tự đã nhập
  });

  const rows = data?.content ?? [];

  const yearGroups = useMemo<YearGroup[]>(() => {
    const byPeriod = new Map<string, SurveyStandardResponse[]>();
    for (const r of rows) {
      const k = periodKeyOf(r);
      if (!byPeriod.has(k)) byPeriod.set(k, []);
      byPeriod.get(k)!.push(r);
    }
    return Array.from(byPeriod.entries())
      .sort((a, b) => b[0].localeCompare(a[0])) // tháng mới nhất lên đầu
      .map(([key, records]) => ({ key, year: Number(key.slice(0, 4)) || 0, month: Number(key.slice(5, 7)) || 0, records }));
  }, [rows]);

  // ── Modal thêm mới / xem / sửa ────────────────────────────────────────────
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<ModalMode>("create");
  const [activeRecords, setActiveRecords] = useState<SurveyStandardResponse[] | undefined>(undefined);
  // mở từ nút "Bản nháp": Thêm mới ngay; Sửa/Sao chép (recordId = "edit:YYYY-MM" / "copy:YYYY-MM") đợi bảng tải xong rồi mở đúng tháng
  const [resumeYear, setResumeYear] = useState<{ mode: "edit" | "copy"; key: string } | null>(null);
  useDraftResume(
    (k) => k === `std-add:${catalogType}` || k.startsWith(`std-edit:${catalogType}:`) || k.startsWith(`std-copy:${catalogType}:`),
    (id) => {
      const m = /^(edit|copy):(\d{4}-\d{2})$/.exec(String(id ?? ""));
      if (m) return setResumeYear({ mode: m[1] as "edit" | "copy", key: m[2] });
      setModalMode("create");
      setActiveRecords(undefined);
      setModalOpen(true);
    },
  );
  useEffect(() => {
    if (!resumeYear) return;
    const g = yearGroups.find((x) => x.key === resumeYear.key);
    if (!g) return; // chưa tải xong dữ liệu
    setResumeYear(null);
    setActiveRecords(g.records);
    setModalMode(resumeYear.mode);
    setModalOpen(true);
  }, [resumeYear, yearGroups]);

  const open = (mode: ModalMode, g?: YearGroup) => {
    setActiveRecords(g?.records);
    setModalMode(mode);
    setModalOpen(true);
  };

  const handleDelete = async (groups: YearGroup[]) => {
    const ids = groups.flatMap((g) => g.records.map((r) => r.id));
    await service.bulkRemove(ids);
    toast.success(`Đã xóa ${ids.length} dòng STD của ${groups.length} tháng.`);
    refetch();
  };

  const columns = useMemo<DesignColumn<YearGroup>[]>(
    () => [
      { key: "thoiGian", label: "Thời gian", width: 260, value: (g) => `Tháng ${String(g.month).padStart(2, "0")}/${g.year}` },
    ],
    [],
  );

  return (
    <DesignListPage
      trail={config.breadcrumb}
      title={config.title}
      description="Quản lý số trắc địa theo tháng/năm"
      noun="STD"
      rows={yearGroups}
      getId={(g) => g.key}
      columns={columns}
      loading={isLoading}
      onRefresh={() => refetch()}
      onAdd={() => open("create")}
      onEdit={(g) => open("edit", g)}
      renderDetail={(g) => <SurveyStandardYearTable records={g.records} catalogType={catalogType} />}
      onCopy={(g) => open("copy", g)}
      onDelete={handleDelete}
    >
      <SurveyStandardAddModal
        open={modalOpen}
        catalogType={catalogType}
        mode={modalMode}
        records={activeRecords}
        onClose={() => setModalOpen(false)}
        onSaved={refetch}
      />
    </DesignListPage>
  );
}
