// Dữ liệu LỆNH / CA / NHIÊN LIỆU để phần mềm Quản lý tài sản (QL-TAISAN) kéo về — chỉ đọc.
// Mỗi dòng = một thiết bị trong một lệnh (một ca). Số liệu nhiên liệu, giờ chạy lấy từ báo cáo ca của lệnh;
// lệnh chưa có báo cáo ca vẫn được liệt kê (coBaoCaoCa = false) để QL-TAISAN hiển thị nhưng không nhập thành ca.

const num = (v) => (v === undefined || v === null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
const idOf = (x) => (x && x._id ? String(x._id) : x ? String(x) : null);

/** Ngày làm việc của lệnh lưu là 00:00 UTC của ngày đó (xem device.routes.js getWorkShiftInfo) → lấy phần ngày theo UTC. */
const ngayCuaLenh = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);

const duocNgay = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(s).getTime());

/** Khoảng ngày hợp lệ: cả hai đều đúng định dạng, từ <= đến, tối đa maxNgay ngày. Trả {tu, den} (Date) hoặc ném Error. */
function docKhoangNgay(tuNgay, denNgay, maxNgay = 62) {
  if (!duocNgay(tuNgay) || !duocNgay(denNgay)) throw new Error("tuNgay/denNgay phải có dạng YYYY-MM-DD");
  const tu = new Date(tuNgay);
  const den = new Date(denNgay);
  if (tu > den) throw new Error("tuNgay phải nhỏ hơn hoặc bằng denNgay");
  if ((den - tu) / 86400000 + 1 > maxNgay) throw new Error(`Chỉ lấy tối đa ${maxNgay} ngày một lần`);
  return { tu, den };
}

/**
 * @param orders  Order đã populate: shift, assignedTo, device, assignedVehicles (mỗi thiết bị populate sẵn)
 * @param reports ShiftReport (vehicleSummaries.vehicle đã populate)
 */
function dungDong(orders, reports) {
  const baoCaoTheoLenh = new Map(reports.map((r) => [String(r.orderId), r]));
  const kq = [];
  for (const o of orders) {
    const bc = baoCaoTheoLenh.get(String(o._id));
    const nguoi = o.assignedTo
      ? { hoTen: o.assignedTo.fullName || null, maLuong: o.assignedTo.salaryCode || null, tenDangNhap: o.assignedTo.username || null }
      : null;
    // Thiết bị của lệnh: ưu tiên dòng có số liệu trong báo cáo ca, sau đó các thiết bị được giao nhưng chưa có số liệu
    const soLieu = new Map();
    for (const v of bc?.vehicleSummaries || []) {
      const id = idOf(v.vehicle);
      if (id) soLieu.set(id, v);
    }
    const thietBi = new Map();
    for (const d of [...(o.assignedVehicles || []), ...(o.device || []), ...[...soLieu.values()].map((v) => v.vehicle)]) {
      const id = idOf(d);
      if (id && !thietBi.has(id)) thietBi.set(id, d);
    }
    for (const [id, d] of thietBi) {
      const v = soLieu.get(id);
      const coSoLieu = !!v;
      kq.push({
        maLenh: String(o._id),
        maDong: `${o._id}:${id}`,
        ngay: ngayCuaLenh(o.workingDate),
        ca: o.shift && o.shift.name !== undefined ? Number(o.shift.name) : null,
        gioCa: o.shiftHour || null,
        batDau: o.startTime || null,
        ketThuc: o.endTime || null,
        trangThaiLenh: o.status,
        noiDungCongViec: o.workContent || null,
        nguoiVanHanh: nguoi,
        thietBi: {
          idTaiSan: d && d.externalTaiSanId ? String(d.externalTaiSanId) : null,
          ma: d && d.code ? d.code : null,
          ten: d && d.name ? d.name : null,
          bienSo: d && d.vehicleNumber ? d.vehicleNumber : null,
        },
        coBaoCaoCa: coSoLieu,
        nhienLieuDauCa: coSoLieu ? num(v.fuelRemain) : null,
        nhienLieuNhan: coSoLieu ? num(v.fuelReceived) : null,
        nhienLieuCuoiCa: coSoLieu ? num(v.fuelRemainEnd) : null,
        gioChay: coSoLieu ? num(v.travelHours) : null,
        gioSua: coSoLieu ? num(v.repairHours) : null,
        kmDi: coSoLieu ? num(v.distanceKm) : null,
        ghiChu: coSoLieu && v.note ? String(v.note) : null,
      });
    }
  }
  return kq;
}

module.exports = { dungDong, docKhoangNgay, ngayCuaLenh };
