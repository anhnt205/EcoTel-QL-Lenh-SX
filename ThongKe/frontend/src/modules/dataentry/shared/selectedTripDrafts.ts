/**
 * Nút "Chỉnh sửa" khi tick NHIỀU dòng ở bảng chuyến (2026-12-23, chủ dự án: "ấn chỉnh sửa không đúng dữ liệu đã chọn").
 *
 * Trước đây nạp cả PHIẾU chứa các chuyến đã tick → form sửa hiện luôn các chuyến khác của phiếu (máy xúc / nơi nhận khác) mà
 * người dùng không chọn. Nay: mỗi chuyến đã tick thành MỘT phiếu nháp chỉ có đúng chuyến đó, gắn `singleTripId` → lưu đi theo
 * đường "sửa 1 chuyến" (PUT /trips/{id}), các chuyến khác của phiếu không bị đụng tới. Thứ tự = thứ tự các dòng đã tick.
 *
 * Phiếu nháp lấy từ `mapReportResponseToDraft` (giữ thông tin đầu phiếu: ngày, ca, xe, nhiên liệu, thẻ lương), rồi cắt `trips`
 * còn đúng chuyến có cùng vị trí trong `report.trips` (bộ chuyển giữ nguyên thứ tự).
 */
export function draftsForSelectedTrips<TResponse, TDraft>(
  reports: TResponse[],
  selectedRows: unknown[],
  mapReportResponseToDraft: (report: TResponse) => TDraft,
): TDraft[] {
  const byTripId = new Map<number, { report: TResponse; idx: number }>();
  for (const report of reports) {
    const trips = ((report as { trips?: { id?: number }[] }).trips ?? []);
    trips.forEach((t, idx) => {
      if (t?.id != null) byTripId.set(Number(t.id), { report, idx });
    });
  }
  const out: TDraft[] = [];
  const seen = new Set<number>();
  for (const row of selectedRows) {
    const tripId = Number((row as { tripId?: number | string })?.tripId);
    if (!Number.isFinite(tripId) || tripId <= 0 || seen.has(tripId)) continue;
    const hit = byTripId.get(tripId);
    if (!hit) continue;
    seen.add(tripId);
    const draft = mapReportResponseToDraft(hit.report) as TDraft & { _tempId?: string; trips?: unknown[] };
    const trip = draft.trips?.[hit.idx];
    if (trip === undefined) continue;
    out.push({ ...draft, _tempId: `${draft._tempId ?? "sess_edit"}_trip_${tripId}`, singleTripId: tripId, trips: [trip] });
  }
  return out;
}
