// Số liệu Điều phối cho biểu mẫu Bảng 5 HĐ 9197 — phần thuần của services/contractReports.js (không cần DB).
const svc = require("../services/contractReports");

const OID = (c) => String(c).repeat(24).slice(0, 24);
const dev = (c, code, extra = {}) => ({ _id: OID(c), code, department: { code: "PXVT6" }, ...extra });

describe("parseRange", () => {
  test("thiếu / sai ngày → lỗi; to trước from → lỗi", () => {
    expect(svc.parseRange({}).error).toBeTruthy();
    expect(svc.parseRange({ from: "2026-13-01" }).error).toBeTruthy();
    expect(svc.parseRange({ from: "2026-12-10", to: "2026-12-01" }).error).toBeTruthy();
  });
  test("khoảng quá 62 ngày bị từ chối; đúng 62 ngày thì được", () => {
    expect(svc.parseRange({ from: "2026-01-01", to: "2026-03-05" }).error).toMatch(/62/);
    expect(svc.parseRange({ from: "2026-01-01", to: "2026-03-03" }).error).toBeUndefined();
  });
  test("chỉ có from thì to = from; limit bị chặn trong [1, 2000]; department phải là ObjectId", () => {
    const p = svc.parseRange({ from: "2026-12-10", limit: "999999" });
    expect(p.limit).toBe(svc.MAX_LIMIT);
    expect(p.to.getTime()).toBeGreaterThan(p.from.getTime());
    expect(svc.parseRange({ from: "2026-12-10", limit: "0" }).limit).toBe(svc.DEFAULT_LIMIT);
    expect(svc.parseRange({ from: "2026-12-10", department: "abc" }).error).toBeTruthy();
    expect(svc.parseRange({ from: "2026-12-10", department: OID("a") }).department).toBe(OID("a"));
  });
});

describe("buildStartOfShift", () => {
  const devices = [
    dev("1", "00912"),
    dev("2", "00108", { status: "maintenance" }),
    dev("3", "V6", { department: { code: "STTT" } }),
    dev("4", "00200", { status: "retired" }),
    dev("5", "00300"),
  ];
  test("huy động = có trong lệnh; thiết bị bảo dưỡng/niêm cất hoặc báo sửa trong lệnh thì vào danh sách nghỉ", () => {
    const orders = [
      { status: "in_progress", device: [OID("1"), OID("2")], excavator: [{ device: OID("3"), status: true }], repairVehicles: [{ device: OID("5"), note: "Hỏng bơm" }] },
      { status: "cancel", device: [OID("4")] },
    ];
    const r = svc.buildStartOfShift({ orders, devices });
    const pxvt = r.rows.find((x) => x.donVi === "PXVT6");
    expect(pxvt.huyDong.map((d) => d.ma)).toEqual(["00912"]);
    expect(pxvt.nghi.map((d) => [d.ma, d.lyDo]).sort()).toEqual([["00108", "Sửa chữa / bảo dưỡng"], ["00200", "Niêm cất"], ["00300", "Hỏng bơm"]]);
    expect(r.rows.find((x) => x.donVi === "STTT").huyDong[0]).toMatchObject({ ma: "V6", loai: "máy xúc" });
    expect(r.totals).toEqual({ huyDong: 2, nghi: 3 });
  });
  test("máy xúc bị tắt (status=false) và lệnh huỷ không tính huy động", () => {
    const r = svc.buildStartOfShift({
      orders: [{ status: "in_progress", excavator: [{ device: OID("3"), status: false }] }, { cancel: true, device: [OID("1")] }],
      devices,
    });
    expect(r.totals.huyDong).toBe(0);
  });
});

describe("buildIncidents / buildDeviceHours", () => {
  const order = { _id: OID("o"), workingDate: new Date("2026-12-10T00:00:00"), shift: { name: 2, startTime: "07:00", endTime: "15:00" }, department: { code: "PXVT6" }, assignedTo: { salaryCode: "9244", fullName: "A" }, repairVehicles: [{ device: { code: "00108" }, note: "Gãy trục" }] };
  const report = {
    orderId: OID("o"),
    shiftHours: 8,
    handoverHours: 0.5,
    vehicleSummaries: [
      { vehicle: { code: "00912" }, status: "fail", note: "Nổ lốp", repairHours: 2, travelHours: 5, distanceKm: 40 },
      { vehicle: { code: "00200" }, status: "good", repairHours: 0, travelHours: 7.5 },
    ],
    vehicleRepair: [{ device: { code: "00912" }, status: "Đã sửa xong", noteRepair: "Thay lốp" }],
  };
  test("sự cố: xe báo hỏng, báo sửa chữa trong báo cáo ca và trong lệnh; thống kê số lần + giờ dừng theo thiết bị", () => {
    const r = svc.buildIncidents({ orders: [order], reports: [report] });
    expect(r.rows.map((x) => [x.thietBi, x.loai])).toEqual([["00912", "Hỏng"], ["00912", "Sửa chữa"], ["00108", "Báo sửa chữa trong lệnh"]]);
    expect(r.rows[0]).toMatchObject({ ngay: "2026-12-10", ca: 2, donVi: "PXVT6", moTa: "Nổ lốp", gioDung: 2 });
    expect(r.thongKe[0]).toMatchObject({ thietBi: "00912", soLan: 2, tongGioDung: 2 });
  });
  test("xe tốt không giờ sửa chữa không phải sự cố", () => {
    const r = svc.buildIncidents({ orders: [order], reports: [report] });
    expect(r.rows.some((x) => x.thietBi === "00200")).toBe(false);
  });
  test("giờ hoạt động: travelHours là SỐ ĐỒNG HỒ lũy kế, không phải giờ chạy trong ca; lệnh chưa có báo cáo ca bị bỏ qua", () => {
    const r = svc.buildDeviceHours({ orders: [order, { ...order, _id: OID("p") }], reports: [report] });
    expect(r.rows).toHaveLength(2);
    // một lần ghi duy nhất: chưa có lần trước để lấy hiệu → giờ hoạt động để trống, số đồng hồ giữ nguyên
    expect(r.rows[0]).toMatchObject({ thietBi: "00912", gioHoatDong: null, gioLuyKe: 5, gioSuaChua: 2, gioBatDauCa: "07:00", gioKetThucCa: "15:00", gioCaBaoCao: 8 });
    expect(r.tongHop.find((x) => x.thietBi === "00200")).toMatchObject({ soCa: 1, tongGioHoatDong: 0, gioLuyKeCuoi: 7.5 });
  });
  test("giờ hoạt động của ca = hiệu hai lần ghi số đồng hồ của cùng thiết bị; hiệu ngoài 0..24 bị loại", () => {
    const o2 = { ...order, _id: OID("q") };
    const o3 = { ...order, _id: OID("r") };
    const rep = (id, meter) => ({ orderId: OID(id), vehicleSummaries: [{ vehicle: { code: "P23" }, travelHours: meter, repairHours: 0 }] });
    const r = svc.buildDeviceHours({ orders: [order, o2, o3], reports: [rep("o", 59540), rep("q", 59548), rep("r", 60000)] });
    expect(r.rows.map((x) => x.gioHoatDong)).toEqual([null, 8, null]);
    expect(r.tongHop[0]).toMatchObject({ tongGioHoatDong: 8, gioLuyKeCuoi: 60000 });
  });
  test("số giờ sửa chữa ngoài 0..24 là nhập bất thường: không cộng vào tổng, có cờ", () => {
    const bad = { orderId: OID("o"), vehicleSummaries: [{ vehicle: { code: "P23" }, status: "fail", note: "x", repairHours: 94608 }] };
    const inc = svc.buildIncidents({ orders: [{ ...order, repairVehicles: [] }], reports: [bad] });
    expect(inc.rows[0]).toMatchObject({ thietBi: "P23", gioDung: null, nhapBatThuong: true });
    expect(inc.thongKe[0]).toMatchObject({ soLan: 1, tongGioDung: 0 });
    const hrs = svc.buildDeviceHours({ orders: [order], reports: [bad] });
    expect(hrs.rows[0]).toMatchObject({ gioSuaChua: null, nhapBatThuong: true });
  });
});

describe("orderRow / handoverRow", () => {
  const o = {
    _id: OID("o"),
    workingDate: new Date("2026-12-10T00:00:00"),
    shift: { name: 1 },
    department: { code: "PXVT5" },
    job: { name: "Vận chuyển đất" },
    device: [{ code: "00912" }, { code: "00912" }],
    excavator: [{ device: { code: "P12" }, status: true }, { device: { code: "P99" }, status: false }],
    location: [{ name: "Bãi thải Tây" }],
    material: [{ name: "Đất" }],
    assignedTo: { salaryCode: "9244", fullName: "Nguyễn A" },
    startTime: new Date("2026-12-10T06:55:00Z"),
    status: "in_progress",
  };
  test("dòng lệnh: bỏ trùng mã thiết bị, bỏ máy xúc bị tắt, người nhận gồm số thẻ", () => {
    const r = svc.orderRow(o);
    expect(r).toMatchObject({ ngay: "2026-12-10", ca: 1, donVi: "PXVT5", thietBi: ["00912"], mayXuc: ["P12"], diemDo: ["Bãi thải Tây"], nguoiNhan: "9244 - Nguyễn A" });
  });
  test("phiếu giao nhận: thời điểm nhận = startTime, tình trạng thiết bị đổi fail→Hỏng, đếm check-in", () => {
    const r = svc.handoverRow(o, { vehicleSummaries: [{ vehicle: { code: "00912" }, status: "fail", note: "x" }], handoverNotes: "ok" }, [{ createdAt: new Date("2026-12-10T07:00:00Z") }]);
    expect(r).toMatchObject({ thoiDiemNhan: "2026-12-10T06:55:00.000Z", soLanCheckIn: 1, ghiChuGiaoCa: "ok" });
    expect(r.tinhTrangThietBi[0]).toMatchObject({ thietBi: "00912", tinhTrang: "Hỏng" });
  });
  test("lệnh chưa có báo cáo ca vẫn ra phiếu (rỗng, không lỗi)", () => {
    const r = svc.handoverRow(o, undefined, []);
    expect(r.tinhTrangThietBi).toEqual([]);
    expect(r.soLanCheckIn).toBe(0);
  });
});
