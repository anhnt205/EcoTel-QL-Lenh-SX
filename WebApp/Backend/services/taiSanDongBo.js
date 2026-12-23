// Đồng bộ danh mục thiết bị (xe/máy) từ phần mềm Quản lý tài sản (QL-TAISAN) — CÓ BƯỚC RÀ SOÁT.
//
// Luồng: (1) xemTruoc(): kéo danh sách từ Tài sản, so với danh mục thiết bị hiện có, trả BẢNG RÀ SOÁT (không ghi gì);
//        (2) apDung(ids): admin tick dòng nào thì dòng đó mới được ghi. Kế hoạch được TÍNH LẠI ở máy chủ lúc áp dụng
//        (không tin kế hoạch do trình duyệt gửi lên), nên dữ liệu đổi giữa hai bước không gây ghi sai.
//
// Khác taiSanSync.js cũ (upsert mù theo externalTaiSanId — chạy trên dữ liệu thật chưa gắn sẽ nhân đôi cả 458 thiết bị):
//  - thiết bị ĐÃ CÓ được ghép theo externalTaiSanId, rồi theo mã / biển số (qltsLienKet.js) trước khi coi là "mới";
//  - trường hợp mơ hồ (nhiều thiết bị trùng, thiết bị đang gắn tài sản khác, hai tài sản cùng nhắm một thiết bị)
//    chỉ được LIỆT KÊ để người duyệt xử lý tay, không bao giờ tự ghi;
//  - chỉ ghi phần "gốc" (mã, tên, biển số, loại, đơn vị, công suất, liên kết); KHÔNG đụng trạng thái, toạ độ, file đính kèm.
//
// Nguồn dữ liệu: GET {địa chỉ}/api/dieu-phoi/thiet-bi?idcongty=  (header X-Service-Key = token do Tài sản sinh; kết nối nhập ở giao diện — services/taiSanKetNoi.js).

const axios = require("axios");
const { lapKeHoachLienKet, chuan } = require("./qltsLienKet");

const TOI_DA_DONG_CHI_CO_O_DIEU_PHOI = 500;

const chuoi = (v) => (v === undefined || v === null ? "" : String(v).trim());

// congSuat bên Tài sản là chuỗi tự do ("150 HP", "12 tấn"): chỉ lấy khi là số thuần, còn lại bỏ qua thay vì ép sai đơn vị.
function docCongSuat(v) {
  const s = chuoi(v);
  if (!s) return undefined;
  const n = Number(s.replace(",", "."));
  return Number.isFinite(n) ? n : undefined;
}

async function keoDanhSachTaiSan() {
  const { baseUrl, idCongTy, token: serviceKey } = await require("./taiSanKetNoi").layCauHinh();
  const thieu = [
    ["địa chỉ Tài sản", baseUrl],
    ["token", serviceKey],
    ["mã công ty", idCongTy],
  ].filter(([, v]) => !v).map(([k]) => k);
  if (thieu.length) {
    const e = new Error(`Chưa có kết nối Quản lý tài sản: thiếu ${thieu.join(", ")} (nhập ở mục "Kết nối" phía trên)`);
    e.status = 503;
    throw e;
  }
  let data;
  try {
    ({ data } = await axios.get(`${String(baseUrl).replace(/\/+$/, "")}/api/dieu-phoi/thiet-bi`, {
      params: { idcongty: idCongTy },
      headers: { "X-Service-Key": serviceKey },
      timeout: 20000,
    }));
  } catch (err) {
    const e = new Error(
      err.response
        ? `Quản lý tài sản từ chối (HTTP ${err.response.status}) — kiểm tra token / mã công ty`
        : `Không gọi được Quản lý tài sản (${err.code || err.message})`,
    );
    e.status = 502;
    throw e;
  }
  if (!data || data.success === false) {
    const e = new Error((data && data.message) || "Quản lý tài sản trả về lỗi không xác định");
    e.status = 502;
    throw e;
  }
  return Array.isArray(data.data) ? data.data : [];
}

/**
 * Hàm thuần — dựng bảng rà soát.
 * @param taiSan   mảng từ /api/dieu-phoi/thiet-bi
 * @param thietBi  [{ _id, code, name, vehicleNumber, power, externalTaiSanId, category, department }] (lean)
 * @param loai     [{ _id, name }]  loại thiết bị của Điều phối
 * @param donVi    [{ _id, name, code }] đơn vị (phòng ban) của Điều phối
 */
function xayKeHoach(taiSan, thietBi, loai = [], donVi = []) {
  const loaiTheoTen = new Map();
  for (const l of loai) loaiTheoTen.set(chuan(l.name), l);
  const donViTheoTen = new Map();
  for (const d of donVi) {
    if (d.name) donViTheoTen.set(chuan(d.name), d);
    if (d.code && !donViTheoTen.has(chuan(d.code))) donViTheoTen.set(chuan(d.code), d);
  }
  const loaiTheoId = new Map(loai.map((l) => [String(l._id), l]));
  const donViTheoId = new Map(donVi.map((d) => [String(d._id), d]));
  const thietBiTheoId = new Map(thietBi.map((d) => [String(d._id), d]));

  const ts = taiSan
    .filter((t) => t && t.id !== undefined && t.id !== null && chuoi(t.id))
    .map((t) => ({
      id: chuoi(t.id),
      // Trên dữ liệu thật: soThe = biển số / số xe / số hiệu máy (KHÔNG duy nhất); "bienSo" của API thực chất là KIỂU MÁY (vd "CAT 777D").
      // Khoá ghép chắc chắn duy nhất là id; tên tài sản (tenTaiSan) cũng không trùng nhau ở lần đo 23/12/2026.
      ma: chuoi(t.soThe),
      kieu: chuoi(t.bienSo),
      donViMa: chuoi(t.idDonViHienThoi),
      ten: chuoi(t.tenTaiSan),
      nhom: chuoi(t.tenNhom),
      loai: chuoi(t.tenLoaiTaiSan),
      xeMay: chuoi(t.nhomDieuPhoi),
      donVi: chuoi(t.tenDonViHienThoi),
      congSuat: docCongSuat(t.congSuat),
      dangSuDung: t.dangSuDung === undefined || t.dangSuDung === null ? true : t.dangSuDung === true || t.dangSuDung === 1 || t.dangSuDung === "1",
    }));
  // Tài sản trùng id trong danh sách (không nên có): chỉ lấy dòng đầu
  const daThay = new Set();
  const dsTaiSan = ts.filter((t) => (daThay.has(t.id) ? false : (daThay.add(t.id), true)));

  // Bước 1: thiết bị đã gắn đúng tài sản (externalTaiSanId) — ghép chắc chắn, không phụ thuộc mã/biển số có đổi hay không
  const theoLienKet = new Map();
  for (const d of thietBi) {
    if (!d.externalTaiSanId) continue;
    const k = String(d.externalTaiSanId);
    if (!theoLienKet.has(k)) theoLienKet.set(k, d);
  }
  const ghepChac = new Map(); // idTaiSan -> thiết bị
  for (const t of dsTaiSan) if (theoLienKet.has(t.id)) ghepChac.set(t.id, theoLienKet.get(t.id));
  const daDung = new Set([...ghepChac.values()].map((d) => String(d._id)));

  // Bước 2: tài sản còn lại ghép theo mã / biển số với các thiết bị chưa bị giành (qltsLienKet — cùng luật với /api/qlts/lien-ket)
  const conLai = dsTaiSan.filter((t) => !ghepChac.has(t.id));
  // soThe vừa là mã vừa là biển số bên Điều phối (mã máy / biển số xe): đưa vào cả hai, luật ghép của qltsLienKet lo phần còn lại
  const conTrong = thietBi.filter((d) => !daDung.has(String(d._id)));
  const kh = lapKeHoachLienKet(
    conLai.map((t) => ({ id: t.id, ma: t.ma, bienSo: t.ma })),
    conTrong,
  );
  const ganDuoc = new Map(kh.ganDuoc.map((x) => [x.idTaiSan, x.thietBi]));
  const xungDot = new Map(kh.xungDot.map((x) => [x.idTaiSan, x]));
  const nhieu = new Map(kh.nhieuThietBi.map((x) => [x.idTaiSan, x]));
  const trungDich = new Set(kh.trungDich.map((x) => x.idTaiSan));
  // Không thấy theo soThe: thử theo TÊN, chỉ nhận khi đúng 1 thiết bị chưa gắn, chưa bị tài sản khác giành, tên trùng khít
  const daGiu = new Set([...ganDuoc.values()].map(String));
  const theoTen = new Map();
  for (const d of conTrong) {
    if (d.externalTaiSanId || daGiu.has(String(d._id)) || !chuan(d.name)) continue;
    const k = chuan(d.name);
    theoTen.set(k, [...(theoTen.get(k) || []), d]);
  }
  const khongThayIds = new Set(kh.khongThay.map((x) => x.idTaiSan));
  const nhanTheoTen = new Map(); // thiết bị -> các tài sản cùng nhắm tới
  for (const t of conLai) {
    if (!khongThayIds.has(t.id) || !chuan(t.ten)) continue;
    const ds = theoTen.get(chuan(t.ten)) || [];
    if (ds.length === 1) nhanTheoTen.set(String(ds[0]._id), [...(nhanTheoTen.get(String(ds[0]._id)) || []), t.id]);
  }
  for (const [dId, tsIds] of nhanTheoTen) {
    if (tsIds.length === 1) ganDuoc.set(tsIds[0], dId); // hai tài sản cùng tên cùng nhắm một thiết bị → để nguyên "mới"/xử lý tay, không đoán
  }
  const theoTenIds = new Set([...nhanTheoTen.values()].filter((a) => a.length === 1).flat());

  const dong = [];
  for (const t of dsTaiSan) {
    const loaiDP = loaiTheoTen.get(chuan(t.nhom)) || loaiTheoTen.get(chuan(t.loai)) || null;
    const donViDP = (t.donViMa && donViTheoTen.get(chuan(t.donViMa))) || (t.donVi ? donViTheoTen.get(chuan(t.donVi)) : null) || null;
    const canhBao = [];
    if ((t.donVi || t.donViMa) && !donViDP) canhBao.push(`Đơn vị "${t.donVi || t.donViMa}" chưa có trong danh mục đơn vị của Điều phối`);
    if (!loaiDP) canhBao.push(`Loại "${t.loai || t.nhom || "(trống)"}" chưa khớp loại thiết bị nào của Điều phối`);
    if (!t.dangSuDung) canhBao.push("Tài sản đang dừng hoạt động bên Quản lý tài sản");
    if (!t.ma) canhBao.push("Tài sản không có số thẻ (biển số / số hiệu) — chỉ ghép được theo tên");
    if (theoTenIds.has(t.id)) canhBao.push("Ghép với thiết bị cũ theo TÊN (mã / biển số không khớp) — kiểm tra kỹ trước khi tick");

    const dongChung = {
      idTaiSan: t.id,
      ma: t.ma,
      kieu: t.kieu,
      ten: t.ten,
      nhom: t.nhom,
      loai: t.loai,
      xeMay: t.xeMay,
      donVi: t.donVi,
      dangSuDung: t.dangSuDung,
      thietBi: null,
      khacBiet: [],
      canhBao,
    };

    const dichTheoMaBS = ganDuoc.get(t.id);
    const dich = ghepChac.get(t.id) || (dichTheoMaBS ? thietBiTheoId.get(dichTheoMaBS) : null);

    if (nhieu.has(t.id) || xungDot.has(t.id) || trungDich.has(t.id)) {
      const lyDo = nhieu.has(t.id)
        ? "Khớp nhiều thiết bị cùng lúc (mã/biển số trùng) — xử lý tay"
        : xungDot.has(t.id)
          ? "Thiết bị khớp đang gắn với một tài sản khác — xử lý tay"
          : "Hai tài sản cùng nhắm một thiết bị — xử lý tay";
      const ids = nhieu.has(t.id) ? nhieu.get(t.id).thietBi : xungDot.has(t.id) ? [xungDot.get(t.id).thietBi] : [];
      dong.push({
        ...dongChung,
        hanhDong: "canXem",
        lyDo,
        thietBiLienQuan: ids.map((i) => thietBiTheoId.get(String(i))).filter(Boolean).map((d) => ({ id: String(d._id), code: d.code, name: d.name, vehicleNumber: d.vehicleNumber })),
        macDinhChon: false,
      });
      continue;
    }

    if (!dich) {
      dong.push({ ...dongChung, hanhDong: "moi", lyDo: "Chưa có thiết bị tương ứng — sẽ thêm mới", macDinhChon: t.dangSuDung && !!t.ma, loaiDich: loaiDP && String(loaiDP._id), donViDich: donViDP && String(donViDP._id) });
      continue;
    }

    // Có thiết bị tương ứng: tính phần khác biệt của các trường "gốc"
    const khac = [];
    const so = (nhan, truong, cu, moi) => {
      if (chuoi(cu) !== chuoi(moi)) khac.push({ truong, nhan, cu: chuoi(cu), moi: chuoi(moi) });
    };
    if (t.ten) so("Tên", "name", dich.name, t.ten);
    // soThe (biển số / số hiệu) chỉ đề xuất đổi khi thiết bị đã gắn ĐÚNG tài sản này mà cả mã lẫn biển số đều không còn khớp
    // (xe → biển số, máy → mã). Thiết bị ghép theo mã/biển số/tên thì soThe đã khớp hoặc đã được cảnh báo — không ghi đè.
    if (t.ma && ghepChac.has(t.id) && chuan(dich.code) !== chuan(t.ma) && chuan(dich.vehicleNumber) !== chuan(t.ma)) {
      if (t.xeMay === "XE") so("Biển số", "vehicleNumber", dich.vehicleNumber, t.ma);
      else so("Mã", "code", dich.code, t.ma);
    }
    if (t.congSuat !== undefined && Number(dich.power) !== t.congSuat) khac.push({ truong: "power", nhan: "Công suất", cu: chuoi(dich.power), moi: String(t.congSuat) });
    if (loaiDP && String(dich.category || "") !== String(loaiDP._id)) {
      khac.push({ truong: "category", nhan: "Loại", cu: (loaiTheoId.get(String(dich.category || "")) || {}).name || "", moi: loaiDP.name });
    }
    if (donViDP && String(dich.department || "") !== String(donViDP._id)) {
      khac.push({ truong: "department", nhan: "Đơn vị", cu: (donViTheoId.get(String(dich.department || "")) || {}).name || "", moi: donViDP.name });
    }
    const chuaGan = !dich.externalTaiSanId;
    if (chuaGan) khac.unshift({ truong: "externalTaiSanId", nhan: "Liên kết Tài sản", cu: "(chưa gắn)", moi: "gắn" });

    dong.push({
      ...dongChung,
      thietBi: { id: String(dich._id), code: dich.code, name: dich.name, vehicleNumber: dich.vehicleNumber },
      khacBiet: khac,
      hanhDong: khac.length ? "capNhat" : "khongDoi",
      lyDo: khac.length ? (chuaGan ? "Thiết bị đã có — gắn liên kết" + (khac.length > 1 ? " và cập nhật thông tin" : "") : "Thiết bị đã có — thông tin khác Tài sản") : "Đã khớp, không đổi",
      macDinhChon: khac.length > 0,
      loaiDich: loaiDP && String(loaiDP._id),
      donViDich: donViDP && String(donViDP._id),
    });
  }

  // Thiết bị Điều phối không khớp tài sản nào: chỉ báo để người duyệt biết (không xoá, không sửa)
  const dungRoi = new Set(dong.filter((r) => r.thietBi).map((r) => r.thietBi.id));
  const lienQuan = new Set(dong.flatMap((r) => (r.thietBiLienQuan || []).map((d) => d.id)));
  const idTaiSan = new Set(dsTaiSan.map((t) => t.id));
  const chiCoOLocal = [];
  const matLienKet = [];
  for (const d of thietBi) {
    const id = String(d._id);
    if (dungRoi.has(id) || lienQuan.has(id)) continue;
    if (d.externalTaiSanId && !idTaiSan.has(String(d.externalTaiSanId))) matLienKet.push({ id, code: d.code, name: d.name, vehicleNumber: d.vehicleNumber });
    else if (!d.externalTaiSanId) chiCoOLocal.push({ id, code: d.code, name: d.name, vehicleNumber: d.vehicleNumber });
  }

  const dem = (h) => dong.filter((r) => r.hanhDong === h).length;
  return {
    tong: dong.length,
    thongKe: {
      moi: dem("moi"),
      capNhat: dem("capNhat"),
      khongDoi: dem("khongDoi"),
      canXem: dem("canXem"),
      chiCoOLocal: chiCoOLocal.length,
      matLienKet: matLienKet.length,
      tongThietBiDieuPhoi: thietBi.length,
    },
    dong,
    chiCoOLocal: chiCoOLocal.slice(0, TOI_DA_DONG_CHI_CO_O_DIEU_PHOI),
    matLienKet: matLienKet.slice(0, TOI_DA_DONG_CHI_CO_O_DIEU_PHOI),
  };
}

async function taiBoiCanh() {
  const Device = require("../models/Device");
  const DeviceType = require("../models/DeviceType");
  const Department = require("../models/Department");
  const [thietBi, loai, donVi] = await Promise.all([
    Device.find({}, "code name vehicleNumber power externalTaiSanId category department").lean(),
    DeviceType.find({}, "name").lean(),
    Department.find({}, "name code").lean(),
  ]);
  return { thietBi, loai, donVi };
}

async function xemTruoc() {
  const taiSan = await keoDanhSachTaiSan();
  const { thietBi, loai, donVi } = await taiBoiCanh();
  return { ...xayKeHoach(taiSan, thietBi, loai, donVi), daKeoLuc: new Date().toISOString() };
}

/**
 * Ghi các dòng admin đã chọn. Kế hoạch tính lại ở đây; dòng "canXem"/"khongDoi" hoặc không còn trong kế hoạch bị bỏ qua.
 * @param ids      mảng idTaiSan được tick
 * @param nguoiDung id user để ghi createdBy/updatedBy (có thể rỗng)
 */
async function apDung(ids, nguoiDung) {
  const Device = require("../models/Device");
  const chon = new Set((Array.isArray(ids) ? ids : []).map(String));
  if (!chon.size) {
    const e = new Error("Chưa chọn dòng nào để cập nhật");
    e.status = 400;
    throw e;
  }
  const taiSan = await keoDanhSachTaiSan();
  const { thietBi, loai, donVi } = await taiBoiCanh();
  const kh = xayKeHoach(taiSan, thietBi, loai, donVi);
  const ketQua = { tao: 0, capNhat: 0, boQua: 0, loi: [] };
  const trongDs = new Set(kh.dong.map((r) => r.idTaiSan));
  for (const id of chon) if (!trongDs.has(id)) { ketQua.boQua++; ketQua.loi.push({ idTaiSan: id, thongBao: "Không còn trong danh sách Tài sản" }); }

  for (const r of kh.dong) {
    if (!chon.has(r.idTaiSan)) continue;
    if (r.hanhDong !== "moi" && r.hanhDong !== "capNhat") { ketQua.boQua++; continue; }
    try {
      if (r.hanhDong === "moi") {
        const ma = r.ma || r.idTaiSan;
        const doc = { code: ma, name: r.ten || ma, externalTaiSanId: r.idTaiSan };
        if (r.xeMay === "XE" && r.ma) doc.vehicleNumber = r.ma; // xe: soThe là biển số / số xe
        if (r.loaiDich) doc.category = r.loaiDich;
        if (r.donViDich) doc.department = r.donViDich;
        const ts = taiSan.find((t) => chuoi(t.id) === r.idTaiSan);
        const cs = ts ? docCongSuat(ts.congSuat) : undefined;
        if (cs !== undefined) doc.power = cs;
        if (nguoiDung) { doc.createdBy = nguoiDung; doc.updatedBy = nguoiDung; }
        await Device.create(doc);
        ketQua.tao++;
      } else {
        const set = {};
        for (const k of r.khacBiet) {
          if (k.truong === "externalTaiSanId") set.externalTaiSanId = r.idTaiSan;
          else if (k.truong === "power") set.power = Number(k.moi);
          else if (k.truong === "category") set.category = r.loaiDich;
          else if (k.truong === "department") set.department = r.donViDich;
          else set[k.truong] = k.moi;
        }
        if (nguoiDung) set.updatedBy = nguoiDung;
        // Không ghi đè liên kết của tài sản khác nếu giữa hai bước có ai gắn thiết bị này
        const loc = { _id: r.thietBi.id };
        if (set.externalTaiSanId) loc.$or = [{ externalTaiSanId: { $exists: false } }, { externalTaiSanId: null }, { externalTaiSanId: "" }, { externalTaiSanId: r.idTaiSan }];
        const kq = await Device.updateOne(loc, { $set: set });
        if (kq.matchedCount === 0) { ketQua.boQua++; ketQua.loi.push({ idTaiSan: r.idTaiSan, thongBao: "Thiết bị vừa được gắn với tài sản khác — bỏ qua" }); }
        else ketQua.capNhat++;
      }
    } catch (err) {
      ketQua.loi.push({ idTaiSan: r.idTaiSan, thongBao: err.message });
    }
  }
  require("./cacheInvalidation").changed("devices");
  return ketQua;
}

module.exports = { xayKeHoach, xemTruoc, apDung, docCongSuat, keoDanhSachTaiSan };
