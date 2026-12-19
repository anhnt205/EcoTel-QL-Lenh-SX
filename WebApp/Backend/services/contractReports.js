// Số liệu Điều phối cho các biểu mẫu Bảng 5 – Phụ lục HĐ 9197/HĐ-TCS-KH (Hạng mục 1): thiết bị đầu ca, lệnh sản xuất theo ca,
// phiếu giao/nhận ca, sự cố – hỏng hóc, giờ hoạt động. Phần THUẦN (không DB) để test được; route ở routes/contractReport.routes.js.
// Màn Báo cáo thống kê (ThongKe) gọi các API này bằng token Điều phối (cùng origin) rồi dựng bảng.
const dayjs = require("dayjs");

const MAX_SPAN_DAYS = 62; // khoảng ngày tối đa mỗi lần gọi (quy ước tải: không có API "trả tất cả")
const DEFAULT_LIMIT = 500;
const MAX_LIMIT = 2000;
const OID_RE = /^[0-9a-fA-F]{24}$/;

// Ngày dạng YYYY-MM-DD đúng nghĩa (không dùng plugin customParseFormat): "2026-13-01" hay "2026-02-30" bị từ chối.
function strictDay(v) {
  const s = String(v || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = dayjs(s);
  return d.isValid() && d.format("YYYY-MM-DD") === s ? d : null;
}

/** Đọc & kiểm tra tham số chung. Trả { error } hoặc { from, to, shift, department, limit, page }. Máy chủ chạy múi giờ VN. */
function parseRange(q = {}) {
  const f = strictDay(q.from);
  const t = strictDay(q.to || q.from);
  if (!f || !t) return { error: "Cần tham số from, to dạng YYYY-MM-DD" };
  if (t.isBefore(f)) return { error: "Ngày kết thúc trước ngày bắt đầu" };
  if (t.diff(f, "day") + 1 > MAX_SPAN_DAYS) return { error: `Khoảng ngày tối đa ${MAX_SPAN_DAYS} ngày` };
  if (q.department && !OID_RE.test(String(q.department))) return { error: "department không hợp lệ" };
  const limit = Math.min(Math.max(parseInt(q.limit, 10) || DEFAULT_LIMIT, 1), MAX_LIMIT);
  const page = Math.max(parseInt(q.page, 10) || 1, 1);
  const shift = q.shift === undefined || q.shift === "" ? null : String(q.shift);
  return {
    from: f.startOf("day").toDate(),
    to: t.endOf("day").toDate(),
    shift,
    department: q.department ? String(q.department) : null,
    limit,
    page,
  };
}

const day = (d) => (d ? dayjs(d).format("YYYY-MM-DD") : null);
const iso = (d) => (d ? new Date(d).toISOString() : null);
const codeOf = (d) => (d && typeof d === "object" ? d.code || null : null);
const nameOf = (u) => (u && typeof u === "object" ? [u.salaryCode, u.fullName].filter(Boolean).join(" - ") || null : null);
const uniq = (a) => [...new Set(a.filter(Boolean))];

/** Một dòng lệnh sản xuất (đã populate) → dòng báo cáo 1.2. */
function orderRow(o) {
  return {
    id: String(o._id),
    ngay: day(o.workingDate),
    ca: o.shift?.name ?? null,
    donVi: o.department?.code ?? null,
    nhiemVu: o.job?.name ?? null,
    noiDung: o.workContent || null,
    thietBi: uniq((o.device || []).map(codeOf)),
    xeDieuPhoi: uniq((o.assignedVehicles || []).map(codeOf)),
    mayXuc: uniq((o.excavator || []).filter((e) => e.status !== false).map((e) => codeOf(e.device))),
    diemDo: uniq((o.location || []).map((l) => l?.name)),
    vatLieu: uniq((o.material || []).map((m) => m?.name)),
    nguoiNhan: nameOf(o.assignedTo),
    nguoiLap: nameOf(o.createdBy),
    thoiDiemGiao: iso(o.createdAt),
    trangThai: o.status || null,
  };
}

/** Phiếu giao ca – nhận lệnh (2.1): lệnh + báo cáo ca + số lần check-in. */
function handoverRow(o, report, checkins) {
  const vs = (report?.vehicleSummaries || []).map((v) => ({
    thietBi: codeOf(v.vehicle),
    tinhTrang: v.status === "fail" ? "Hỏng" : v.status === "good" ? "Tốt" : v.status || null,
    ghiChu: v.note || null,
    gps: v.gpsStatus || null,
    kepChi: v.sealStatus || null,
  }));
  return {
    id: String(o._id),
    ngay: day(o.workingDate),
    ca: o.shift?.name ?? null,
    donVi: o.department?.code ?? null,
    lenh: o.workContent || o.job?.name || null,
    nguoiNhan: nameOf(o.assignedTo),
    thoiDiemNhan: iso(o.startTime),
    thoiDiemKetThuc: iso(o.endTime),
    soLanCheckIn: checkins.length,
    checkInDauTien: iso(checkins[0]?.createdAt),
    tinhTrangThietBi: vs,
    gioGiaoCa: report?.handoverHours ?? null,
    ghiChuGiaoCa: report?.handoverNotes || null,
    trangThai: o.status || null,
  };
}

/** Thiết bị đầu ca (1.1) theo đơn vị: huy động = thiết bị có trong lệnh ngày/ca; nghỉ = đang bảo dưỡng/niêm cất hoặc báo hỏng trong lệnh. */
function buildStartOfShift({ orders, devices }) {
  const byId = new Map(devices.map((d) => [String(d._id), d]));
  const mobilized = new Map(); // deviceId -> {device, roles:Set}
  const repairNotes = new Map();
  const add = (d, role) => {
    const id = String(d?._id || d);
    if (!byId.has(id)) return;
    if (!mobilized.has(id)) mobilized.set(id, { d: byId.get(id), roles: new Set() });
    mobilized.get(id).roles.add(role);
  };
  for (const o of orders) {
    if (o.status === "cancel" || o.cancel) continue;
    (o.device || []).forEach((d) => add(d, "xe"));
    (o.assignedVehicles || []).forEach((d) => add(d, "xe"));
    (o.excavator || []).filter((e) => e.status !== false).forEach((e) => add(e.device, "máy xúc"));
    (o.repairVehicles || []).forEach((r) => {
      const id = String(r.device?._id || r.device || "");
      if (id) repairNotes.set(id, r.note || "Báo sửa chữa trong lệnh");
    });
  }
  const units = new Map();
  const unit = (d) => {
    const key = d.department?.code || "(chưa gán đơn vị)";
    if (!units.has(key)) units.set(key, { donVi: key, huyDong: [], nghi: [] });
    return units.get(key);
  };
  for (const [id, m] of mobilized) {
    if (repairNotes.has(id) || ["maintenance", "retired"].includes(m.d.status)) continue;
    unit(m.d).huyDong.push({ ma: m.d.code, loai: [...m.roles].join("/"), bienSo: m.d.vehicleNumber || null });
  }
  for (const d of devices) {
    const id = String(d._id);
    const lyDo = repairNotes.get(id) || (d.status === "maintenance" ? "Sửa chữa / bảo dưỡng" : d.status === "retired" ? "Niêm cất" : null);
    if (lyDo) unit(d).nghi.push({ ma: d.code, bienSo: d.vehicleNumber || null, lyDo });
  }
  const rows = [...units.values()].sort((a, b) => a.donVi.localeCompare(b.donVi, "vi"));
  rows.forEach((r) => {
    r.huyDong.sort((a, b) => String(a.ma).localeCompare(String(b.ma), "vi", { numeric: true }));
    r.nghi.sort((a, b) => String(a.ma).localeCompare(String(b.ma), "vi", { numeric: true }));
  });
  return {
    rows,
    totals: { huyDong: rows.reduce((s, r) => s + r.huyDong.length, 0), nghi: rows.reduce((s, r) => s + r.nghi.length, 0) },
  };
}

// Một ca không quá 24 giờ: số giờ ngoài khoảng 0..24 là nhập nhầm (vd số đồng hồ), không cộng vào tổng.
const MAX_SHIFT_HOURS = 24;
function validHours(v) {
  const n = Number(v);
  return v !== null && v !== undefined && v !== "" && Number.isFinite(n) && n >= 0 && n <= MAX_SHIFT_HOURS ? n : null;
}

/** Sự cố, hỏng hóc (1.8, 2.5): từ báo cáo ca (xe báo hỏng + lý do, thiết bị báo sửa chữa) và thiết bị sửa chữa ghi trong lệnh. */
function buildIncidents({ orders, reports }) {
  const repByOrder = new Map(reports.map((r) => [String(r.orderId), r]));
  const rows = [];
  for (const o of orders) {
    const base = { ngay: day(o.workingDate), ca: o.shift?.name ?? null, donVi: o.department?.code ?? null, lenh: String(o._id), nguoiBao: nameOf(o.assignedTo) };
    const r = repByOrder.get(String(o._id));
    for (const v of r?.vehicleSummaries || []) {
      if (v.status !== "fail" && !(validHours(v.repairHours) > 0)) continue;
      rows.push({
        ...base,
        thietBi: codeOf(v.vehicle),
        loai: v.status === "fail" ? "Hỏng" : "Dừng sửa chữa",
        moTa: v.note || null,
        gioDung: validHours(v.repairHours),
        nhapBatThuong: v.repairHours != null && validHours(v.repairHours) === null ? true : undefined,
        xuLy: null,
        nguon: "Báo cáo ca",
      });
    }
    for (const x of r?.vehicleRepair || []) {
      rows.push({
        ...base,
        thietBi: codeOf(x.device),
        loai: "Sửa chữa",
        moTa: x.noteRepair || null,
        gioDung: null,
        xuLy: x.status || null,
        nguon: "Báo cáo ca",
      });
    }
    for (const x of o.repairVehicles || []) {
      rows.push({ ...base, thietBi: codeOf(x.device), loai: "Báo sửa chữa trong lệnh", moTa: x.note || null, gioDung: null, xuLy: null, nguon: "Lệnh" });
    }
  }
  const per = new Map();
  for (const r of rows) {
    if (!r.thietBi) continue;
    const p = per.get(r.thietBi) || { thietBi: r.thietBi, donVi: r.donVi, soLan: 0, tongGioDung: 0 };
    p.soLan += 1;
    p.tongGioDung += Number(r.gioDung) || 0;
    per.set(r.thietBi, p);
  }
  const thongKe = [...per.values()].sort((a, b) => b.soLan - a.soLan || String(a.thietBi).localeCompare(String(b.thietBi), "vi", { numeric: true }));
  return { rows, thongKe };
}

/** Giờ hoạt động của thiết bị (2.3) từ báo cáo ca: giờ chạy, giờ sửa chữa theo xe; giờ ca/giao ca theo lệnh; giờ ca định nghĩa theo danh mục Ca. */
function buildDeviceHours({ orders, reports }) {
  const repByOrder = new Map(reports.map((r) => [String(r.orderId), r]));
  const rows = [];
  const lastMeter = new Map(); // thiết bị → số đồng hồ giờ máy (travelHours) của lần ghi trước trong khoảng đang xem
  for (const o of orders) {
    const r = repByOrder.get(String(o._id));
    if (!r) continue;
    for (const v of r.vehicleSummaries || []) {
      // travelHours là SỐ ĐỒNG HỒ giờ máy lũy kế (xem device.routes.js), không phải giờ chạy trong ca:
      // giờ hoạt động của ca = hiệu hai lần ghi liên tiếp của cùng thiết bị (chỉ nhận 0..24 giờ).
      const code = codeOf(v.vehicle);
      const meter = Number(v.travelHours);
      const hasMeter = v.travelHours !== null && v.travelHours !== undefined && Number.isFinite(meter);
      const delta = hasMeter && lastMeter.has(code) ? validHours(meter - lastMeter.get(code)) : null;
      if (hasMeter && code) lastMeter.set(code, meter);
      rows.push({
        ngay: day(o.workingDate),
        ca: o.shift?.name ?? null,
        gioBatDauCa: o.shift?.startTime ?? null,
        gioKetThucCa: o.shift?.endTime ?? null,
        donVi: o.department?.code ?? null,
        thietBi: codeOf(v.vehicle),
        gioHoatDong: delta,
        gioLuyKe: hasMeter ? meter : null,
        gioSuaChua: validHours(v.repairHours),
        nhapBatThuong: v.repairHours != null && validHours(v.repairHours) === null ? true : undefined,
        gioCaBaoCao: r.shiftHours ?? null,
        gioGiaoCa: r.handoverHours ?? null,
        kmChay: v.distanceKm ?? null,
        lenh: String(o._id),
      });
    }
  }
  const per = new Map();
  for (const r of rows) {
    if (!r.thietBi) continue;
    const p = per.get(r.thietBi) || { thietBi: r.thietBi, donVi: r.donVi, soCa: 0, tongGioHoatDong: 0, tongGioSuaChua: 0, gioLuyKeCuoi: null };
    p.soCa += 1;
    if (r.gioLuyKe !== null) p.gioLuyKeCuoi = r.gioLuyKe;
    p.tongGioHoatDong += Number(r.gioHoatDong) || 0;
    p.tongGioSuaChua += Number(r.gioSuaChua) || 0;
    per.set(r.thietBi, p);
  }
  return { rows, tongHop: [...per.values()].sort((a, b) => String(a.thietBi).localeCompare(String(b.thietBi), "vi", { numeric: true })) };
}

module.exports = { parseRange, orderRow, handoverRow, buildStartOfShift, buildIncidents, buildDeviceHours, MAX_SPAN_DAYS, MAX_LIMIT, DEFAULT_LIMIT };
