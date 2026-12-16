const express = require("express");
const crypto = require("crypto");
const Order = require("../models/Order");
const ShiftReport = require("../models/ShiftReport");
const Report = require("../models/Report");
const { STATUS_ORDER } = require("../config/config");
const Device = require("../models/Device");
const { dungDong, docKhoangNgay } = require("../services/qltsCa");
const { lapKeHoachLienKet } = require("../services/qltsLienKet");
const { makeKeyedTtlCache } = require("../services/ttlCache");

const router = express.Router();

// Phần mềm Quản lý tài sản (QL-TAISAN) kéo dữ liệu ca/nhiên liệu về — gọi từ máy chủ sang máy chủ bằng khóa dịch vụ riêng
// (header X-Service-Key, biến môi trường QLTS_SERVICE_KEY). Chưa cấu hình khóa thì từ chối mọi lời gọi.
// Dữ liệu ca/nhiên liệu chỉ ĐỌC; duy nhất đường ghi là POST /lien-ket (chỉ điền Device.externalTaiSanId còn trống).
const khopKhoa = (gui) => {
  const khoa = process.env.QLTS_SERVICE_KEY;
  if (!khoa || !gui) return false;
  const a = Buffer.from(String(gui));
  const b = Buffer.from(khoa);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

router.use((req, res, next) => {
  if (!process.env.QLTS_SERVICE_KEY) {
    return res.status(503).send({ status: "error", message: "Chưa cấu hình khóa liên thông với Quản lý tài sản (QLTS_SERVICE_KEY)." });
  }
  if (!khopKhoa(req.headers["x-service-key"])) {
    return res.status(401).send({ status: "error", message: "Khóa dịch vụ không đúng." });
  }
  next();
});

// POST /api/qlts/lien-ket  { taiSan: [{ id, ma, bienSo }], apply?: true }
// Gắn Device.externalTaiSanId cho thiết bị ĐÃ CÓ theo mã/biển số. Mặc định chỉ XEM TRƯỚC (không ghi); apply=true mới ghi.
// Không tạo thiết bị, không ghi đè liên kết khác, bỏ qua mọi trường hợp mơ hồ — xem services/qltsLienKet.js.
router.post("/lien-ket", async (req, res) => {
  try {
    const taiSan = req.body && req.body.taiSan;
    if (!Array.isArray(taiSan) || taiSan.length === 0 || taiSan.length > 5000) {
      return res.status(400).send({ status: "error", message: "taiSan phải là mảng 1–5000 phần tử {id, ma, bienSo}" });
    }
    const thietBi = await Device.find({}, "code vehicleNumber externalTaiSanId").lean();
    const kh = lapKeHoachLienKet(taiSan, thietBi);
    // Cho người duyệt bản xem trước thấy ngay mã/biển số hai bên để soát khớp nhầm (biển số ở đây có khi chỉ là "86")
    const theoId = new Map(thietBi.map((d) => [String(d._id), d]));
    const taiSanTheoId = new Map(taiSan.map((t) => [String(t && t.id), t]));
    kh.ganDuoc = kh.ganDuoc.map((x) => ({
      ...x,
      thietBiMa: theoId.get(x.thietBi)?.code || null,
      thietBiBienSo: theoId.get(x.thietBi)?.vehicleNumber || null,
      taiSanMa: taiSanTheoId.get(x.idTaiSan)?.ma || null,
      taiSanBienSo: taiSanTheoId.get(x.idTaiSan)?.bienSo || null,
    }));
    const apply = req.body.apply === true;
    let daGhi = 0;
    if (apply && kh.ganDuoc.length) {
      const r = await Device.bulkWrite(
        kh.ganDuoc.map((x) => ({
          updateOne: {
            filter: { _id: x.thietBi, $or: [{ externalTaiSanId: { $exists: false } }, { externalTaiSanId: null }, { externalTaiSanId: "" }] },
            update: { $set: { externalTaiSanId: x.idTaiSan } },
          },
        })),
      );
      daGhi = r.modifiedCount || 0;
      require("../services/cacheInvalidation").changed("devices");
    }
    res.status(200).send({
      status: "success",
      apply,
      daGhi,
      tong: taiSan.length,
      soLuong: Object.fromEntries(Object.entries(kh).map(([k, v]) => [k, v.length])),
      chiTiet: kh,
    });
  } catch (err) {
    req.logger?.error("❌ Lỗi API qlts/lien-ket", err);
    res.status(500).send({ status: "error", message: err.message });
  }
});

// Tính dữ liệu ca của một khoảng ngày (nặng: ~0,7 s mỗi ngày, 9 ngày ≈ 6,5 s đo trên bản thật). Dùng chung cho mọi lời gọi cùng khoảng trong 60 s,
// nhiều lời gọi đồng thời chỉ chạy một lần tính.
const tinhCa = async (khoa) => {
  const [tuIso, denIso] = khoa.split("|");
  const tu = new Date(tuIso);
  const den = new Date(denIso);
  const data = [];
  // Đọc TỪNG NGÀY rồi gom: lấy cả khoảng 62 ngày một lượt (~90.000 lệnh) làm tràn bộ nhớ máy chủ Lệnh (đo trên bản sao dữ liệu thật,
  // heap 1 GB bị tràn) — sập luôn việc giao/nhận lệnh. Mỗi ngày ~800-1.500 lệnh nên bộ nhớ chỉ bằng một ngày.
  for (let ngay = new Date(tu); ngay <= den; ngay = new Date(ngay.getTime() + 86400000)) {
    const orders = await Order.find({
      workingDate: { $gte: ngay, $lt: new Date(ngay.getTime() + 86400000) },
      cancel: { $ne: true },
      status: { $ne: STATUS_ORDER.CANCEL },
    })
      .populate("shift", "name")
      .populate("assignedTo", "fullName salaryCode username")
      .populate("assignedVehicles", "code name vehicleNumber externalTaiSanId")
      .populate("device", "code name vehicleNumber externalTaiSanId")
      .sort({ workingDate: 1, createdAt: 1 })
      .lean();
    const reports = await ShiftReport.find({ orderId: { $in: orders.map((o) => o._id) } })
      .populate("vehicleSummaries.vehicle", "code name vehicleNumber externalTaiSanId")
      .lean();
    // Chuyến của các lệnh trong ngày → sản lượng (tấn, m3, số chuyến) theo máy
    const chuyen = await Report.find({ orderId: { $in: orders.map((o) => o._id) } })
      .select("orderId device excavator quantity totalTon totalCubicMeter")
      .lean();
    for (const dong of dungDong(orders, reports, chuyen)) data.push(dong);
  }
  return data;
};
const layCa = makeKeyedTtlCache(tinhCa, 60000, { maxStaleMs: 300000, maxKeys: 30 });

// GET /api/qlts/ca?tuNgay=YYYY-MM-DD&denNgay=YYYY-MM-DD
router.get("/ca", async (req, res) => {
  try {
    const { tu, den } = docKhoangNgay(req.query.tuNgay, req.query.denNgay);
    const data = await layCa(`${tu.toISOString()}|${den.toISOString()}`);
    res.status(200).send({ status: "success", data });
  } catch (err) {
    const loiDauVao = /tuNgay|denNgay|tối đa/.test(err.message);
    req.logger?.error("❌ Lỗi API qlts/ca", err);
    res.status(loiDauVao ? 400 : 500).send({ status: "error", message: err.message });
  }
});

module.exports = router;
