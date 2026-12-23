// Gắn thiết bị của Điều phối với tài sản bên Quản lý tài sản (trường Device.externalTaiSanId) cho thiết bị ĐÃ CÓ.
// Chỉ khớp theo mã hoặc biển số, KHÔNG BAO GIỜ tạo thiết bị mới và không ghi đè liên kết đang có khác —
// khác với taiSanSync cũ (upsert mù theo externalTaiSanId: chạy trên dữ liệu thật chưa gắn sẽ nhân đôi cả 458 thiết bị — đã bỏ, thay bằng taiSanDongBo.js có bảng rà soát).

const chuan = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/**
 * @param taiSan  [{ id, ma, bienSo }] danh sách tài sản gửi sang
 * @param thietBi [{ _id, code, vehicleNumber, externalTaiSanId }]
 * @returns { ganDuoc:[{idTaiSan,thietBi}], daGan:[...], khongThay:[...], nhieuThietBi:[...], xungDot:[...], trungDich:[...] }
 */
function lapKeHoachLienKet(taiSan, thietBi) {
  const kq = { ganDuoc: [], daGan: [], khongThay: [], nhieuThietBi: [], xungDot: [], trungDich: [] };
  const khoaThietBi = thietBi.map((d) => ({ d, c: chuan(d.code), v: chuan(d.vehicleNumber) }));
  // Từ chặt đến lỏng: khớp cả mã lẫn biển số > chỉ mã > chỉ biển số > chéo (mã↔biển số). Dừng ở mức đầu tiên có thiết bị;
  // mức đó mà >1 thiết bị thì coi là mơ hồ (biển số trên dữ liệu thật có khi chỉ là "86", trùng nhiều xe).
  const timThietBi = (ma, bs) => {
    const tang = [
      ma && bs ? ({ c, v }) => c === ma && v === bs : null,
      ma ? ({ c }) => c === ma : null,
      bs ? ({ v }) => v === bs : null,
      ({ c, v }) => (bs && c === bs) || (ma && v === ma),
    ];
    for (const kiemTra of tang) {
      if (!kiemTra) continue;
      const ung = khoaThietBi.filter(kiemTra).map(({ d }) => d);
      if (ung.length) return ung;
    }
    return [];
  };
  const daNhan = new Map(); // thiết bị -> idTaiSan đã giành trước
  const dichTrung = new Set();

  for (const ts of taiSan) {
    const id = ts && ts.id ? String(ts.id) : null;
    if (!id) continue;
    const ma = chuan(ts.ma);
    const bs = chuan(ts.bienSo);
    if (!ma && !bs) { kq.khongThay.push({ idTaiSan: id }); continue; }
    const ung = timThietBi(ma, bs);
    if (ung.length === 0) { kq.khongThay.push({ idTaiSan: id }); continue; }
    if (ung.length > 1) { kq.nhieuThietBi.push({ idTaiSan: id, thietBi: ung.map((d) => String(d._id)) }); continue; }
    const d = ung[0];
    const dId = String(d._id);
    if (d.externalTaiSanId && String(d.externalTaiSanId) === id) { kq.daGan.push({ idTaiSan: id, thietBi: dId }); continue; }
    if (d.externalTaiSanId) { kq.xungDot.push({ idTaiSan: id, thietBi: dId, dangGanVoi: String(d.externalTaiSanId) }); continue; }
    if (daNhan.has(dId)) { dichTrung.add(dId); continue; }
    daNhan.set(dId, id);
    kq.ganDuoc.push({ idTaiSan: id, thietBi: dId });
  }
  // thiết bị bị 2 tài sản cùng nhắm tới: không gắn cái nào (tránh gắn nhầm)
  if (dichTrung.size) {
    kq.trungDich = kq.ganDuoc.filter((x) => dichTrung.has(x.thietBi));
    kq.ganDuoc = kq.ganDuoc.filter((x) => !dichTrung.has(x.thietBi));
  }
  return kq;
}

module.exports = { lapKeHoachLienKet, chuan };
