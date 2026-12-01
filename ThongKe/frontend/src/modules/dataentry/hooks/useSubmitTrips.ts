import { useMemo, useState } from "react";
import { toast } from "sonner";
import { tripIdsToSubmit, type SubmitRow } from "../shared/submitTrips";

/**
 * Nút "Báo chuyến" của trang Nhập liệu (Vận tải / Khai thác): Lưu chỉ là NHÁP (Chưa báo); bấm nút này mới chuyển các chuyến
 * sang Chờ duyệt để vào Đối chiếu (chủ dự án chốt 2026-11-27). Có chọn dòng → báo các dòng đã chọn; không chọn → hỏi lại rồi báo
 * tất cả chuyến Chưa báo đang hiển thị.
 */
export function useSubmitTrips(
  rows: SubmitRow[],
  selectedIds: Set<string>,
  submit: (tripIds: number[]) => Promise<number>,
  refetch: () => unknown,
  clearSelection: () => void,
) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const draftCount = useMemo(() => rows.filter((r) => r.status === "DRAFT").length, [rows]);

  const handleSubmitTrips = async () => {
    const { ids, fromSelection } = tripIdsToSubmit(rows, selectedIds);
    if (ids.length === 0) {
      toast.info(fromSelection ? "Các dòng đã chọn không có chuyến nào Chưa báo." : "Không có chuyến nào Chưa báo trong bảng.");
      return;
    }
    if (!fromSelection && !window.confirm(`Báo chuyến tất cả ${ids.length} chuyến Chưa báo đang hiển thị sang Đối chiếu?`)) return;
    setIsSubmitting(true);
    try {
      const n = await submit(ids);
      toast.success(`Đã báo ${n} chuyến — đã chuyển sang Đối chiếu.`);
      clearSelection();
      await refetch();
    } catch (e) {
      const msg = (e as { response?: { data?: { message?: string } } }).response?.data?.message ?? (e instanceof Error ? e.message : "Lỗi kết nối máy chủ API");
      toast.error(`Báo chuyến thất bại: ${msg}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return { handleSubmitTrips, isSubmitting, draftCount };
}
