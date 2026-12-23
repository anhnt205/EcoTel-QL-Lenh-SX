const { xayKeHoach, docCongSuat } = require('../services/taiSanDongBo');

const ts = (o) => ({ id: 'T1', soThe: 'M01', tenTaiSan: 'Máy xúc A', bienSo: '', tenNhom: 'Máy xúc', tenLoaiTaiSan: 'Máy xúc', nhomDieuPhoi: 'MAY', tenDonViHienThoi: 'CTKT1', dangSuDung: true, ...o });
const loai = [{ _id: 'L1', name: 'Máy xúc' }, { _id: 'L2', name: 'Vận tải' }];
const donVi = [{ _id: 'D1', name: 'CTKT1', code: 'KT1' }];
const dong = (kh, id) => kh.dong.find((r) => r.idTaiSan === id);

describe('xayKeHoach: bảng rà soát đồng bộ Tài sản', () => {
  test('không có thiết bị tương ứng → "moi", kèm loại/đơn vị đích', () => {
    const kh = xayKeHoach([ts({})], [], loai, donVi);
    const r = dong(kh, 'T1');
    expect(r.hanhDong).toBe('moi');
    expect(r.loaiDich).toBe('L1');
    expect(r.donViDich).toBe('D1');
    expect(r.macDinhChon).toBe(true);
    expect(kh.thongKe.moi).toBe(1);
  });

  test('thiết bị đã gắn đúng tài sản vẫn ghép được dù mã/biển số đã đổi → KHÔNG tạo trùng', () => {
    const tb = [{ _id: 'd1', code: 'CU', name: 'Tên cũ', vehicleNumber: '', externalTaiSanId: 'T1', category: 'L1', department: 'D1' }];
    const kh = xayKeHoach([ts({})], tb, loai, donVi);
    const r = dong(kh, 'T1');
    expect(r.hanhDong).toBe('capNhat');
    expect(r.thietBi.id).toBe('d1');
    expect(r.khacBiet.map((k) => k.truong).sort()).toEqual(['code', 'name']);
    expect(kh.thongKe.moi).toBe(0);
  });

  test('thiết bị cũ chưa gắn, khớp theo mã → "capNhat" có dòng gắn liên kết (không tạo mới)', () => {
    const tb = [{ _id: 'd1', code: 'm01', name: 'Máy xúc A', externalTaiSanId: undefined, category: 'L1', department: 'D1' }];
    const kh = xayKeHoach([ts({})], tb, loai, donVi);
    const r = dong(kh, 'T1');
    expect(r.hanhDong).toBe('capNhat');
    expect(r.khacBiet[0].truong).toBe('externalTaiSanId');
    expect(kh.thongKe.moi).toBe(0);
  });

  test('đã khớp hoàn toàn → "khongDoi", không mặc định chọn', () => {
    const tb = [{ _id: 'd1', code: 'M01', name: 'Máy xúc A', externalTaiSanId: 'T1', category: 'L1', department: 'D1' }];
    const r = dong(xayKeHoach([ts({})], tb, loai, donVi), 'T1');
    expect(r.hanhDong).toBe('khongDoi');
    expect(r.macDinhChon).toBe(false);
  });

  test('mơ hồ (2 thiết bị cùng mã) và xung đột liên kết → "canXem", không bao giờ mặc định chọn', () => {
    const tb = [
      { _id: 'd1', code: 'M01', name: 'a' },
      { _id: 'd2', code: 'M01', name: 'b' },
      { _id: 'd3', code: 'M02', name: 'c', externalTaiSanId: 'KHAC' },
    ];
    const kh = xayKeHoach([ts({ id: 'T1' }), ts({ id: 'T2', soThe: 'M02' })], tb, loai, donVi);
    expect(dong(kh, 'T1').hanhDong).toBe('canXem');
    expect(dong(kh, 'T2').hanhDong).toBe('canXem');
    expect(dong(kh, 'T1').macDinhChon).toBe(false);
    expect(kh.thongKe.canXem).toBe(2);
  });

  test('cảnh báo đơn vị/loại chưa có; tài sản dừng hoạt động không được tick sẵn khi thêm mới', () => {
    const r = dong(xayKeHoach([ts({ tenDonViHienThoi: 'PXXX', tenLoaiTaiSan: 'Lạ', tenNhom: 'Lạ', dangSuDung: false })], [], loai, donVi), 'T1');
    expect(r.canhBao.some((c) => c.includes('PXXX'))).toBe(true);
    expect(r.canhBao.some((c) => c.includes('Lạ'))).toBe(true);
    expect(r.canhBao.some((c) => c.includes('dừng hoạt động'))).toBe(true);
    expect(r.macDinhChon).toBe(false);
    expect(r.donViDich).toBeFalsy();
  });

  test('thiết bị Điều phối không khớp tài sản nào chỉ được LIỆT KÊ (chiCoOLocal / matLienKet)', () => {
    const tb = [
      { _id: 'd1', code: 'M01', name: 'a', externalTaiSanId: 'T1', category: 'L1', department: 'D1' },
      { _id: 'd9', code: 'XYZ', name: 'chỉ ở đây' },
      { _id: 'd8', code: 'OLD', name: 'mất liên kết', externalTaiSanId: 'DA-XOA' },
    ];
    const kh = xayKeHoach([ts({})], tb, loai, donVi);
    expect(kh.chiCoOLocal.map((d) => d.id)).toEqual(['d9']);
    expect(kh.matLienKet.map((d) => d.id)).toEqual(['d8']);
    expect(kh.thongKe.tongThietBiDieuPhoi).toBe(3);
  });

  test('chạy lại sau khi đã áp dụng (đã gắn + khớp) → không còn dòng nào cần ghi', () => {
    const tb = [{ _id: 'd1', code: 'M01', name: 'Máy xúc A', externalTaiSanId: 'T1', category: 'L1', department: 'D1' }];
    const kh = xayKeHoach([ts({})], tb, loai, donVi);
    expect(kh.thongKe.moi + kh.thongKe.capNhat + kh.thongKe.canXem).toBe(0);
  });
});

describe('docCongSuat', () => {
  test('chỉ nhận số thuần', () => {
    expect(docCongSuat('150')).toBe(150);
    expect(docCongSuat('12,5')).toBe(12.5);
    expect(docCongSuat('150 HP')).toBeUndefined();
    expect(docCongSuat('')).toBeUndefined();
    expect(docCongSuat(null)).toBeUndefined();
  });
});

describe('xayKeHoach: đặc điểm dữ liệu thật của Tài sản (đo 23/12/2026)', () => {
  test('bienSo của API là KIỂU MÁY: không dùng để ghép, không đổi vehicleNumber', () => {
    // thiết bị Điều phối có biển số "CAT 777D" không được ghép nhầm với tài sản có kiểu máy "CAT 777D"
    const tb = [{ _id: 'd1', code: 'KHAC-1', name: 'Xe khác', vehicleNumber: 'CAT 777D' }];
    const r = dong(xayKeHoach([ts({ soThe: '912', bienSo: 'CAT 777D', tenTaiSan: 'Xe tải 912', nhomDieuPhoi: 'XE' })], tb, loai, donVi), 'T1');
    expect(r.hanhDong).toBe('moi');
    expect(r.kieu).toBe('CAT 777D');
  });

  test('soThe trùng nhiều thiết bị → cần xử lý tay, không đoán', () => {
    const tb = [{ _id: 'd1', code: '912', name: 'a' }, { _id: 'd2', code: '912', name: 'b' }];
    expect(dong(xayKeHoach([ts({ soThe: '912' })], tb, loai, donVi), 'T1').hanhDong).toBe('canXem');
  });

  test('không thấy theo soThe nhưng trùng TÊN với đúng 1 thiết bị chưa gắn → ghép, kèm cảnh báo', () => {
    const tb = [{ _id: 'd1', code: 'LA', name: 'Máy xúc A', category: 'L1', department: 'D1' }];
    const r = dong(xayKeHoach([ts({ soThe: 'M99' })], tb, loai, donVi), 'T1');
    expect(r.hanhDong).toBe('capNhat');
    expect(r.thietBi.id).toBe('d1');
    expect(r.canhBao.some((c) => c.includes('TÊN'))).toBe(true);
    expect(r.khacBiet.map((k) => k.truong)).toEqual(['externalTaiSanId']); // không ghi đè mã khi ghép theo tên
  });

  test('hai tài sản cùng tên cùng nhắm một thiết bị → không ghép theo tên', () => {
    const tb = [{ _id: 'd1', code: 'LA', name: 'Máy xúc A' }];
    const kh = xayKeHoach([ts({ id: 'T1', soThe: 'M98' }), ts({ id: 'T2', soThe: 'M99' })], tb, loai, donVi);
    expect(dong(kh, 'T1').hanhDong).toBe('moi');
    expect(dong(kh, 'T2').hanhDong).toBe('moi');
  });

  test('đơn vị ghép theo mã phòng ban (idDonViHienThoi) trước, tên sau', () => {
    const r = dong(xayKeHoach([ts({ idDonViHienThoi: 'KT1', tenDonViHienThoi: 'Tên khác hẳn' })], [], loai, donVi), 'T1');
    expect(r.donViDich).toBe('D1');
  });

  test('xe đã gắn tài sản mà biển số không còn khớp → đề xuất đổi biển số; máy → đổi mã', () => {
    const tbXe = [{ _id: 'd1', code: 'X', name: 'Xe', vehicleNumber: '111', externalTaiSanId: 'T1', category: 'L2', department: 'D1' }];
    const xe = dong(xayKeHoach([ts({ soThe: '912', tenTaiSan: 'Xe', tenNhom: 'Vận tải', tenLoaiTaiSan: 'Vận tải', nhomDieuPhoi: 'XE' })], tbXe, loai, donVi), 'T1');
    expect(xe.khacBiet.map((k) => k.truong)).toEqual(['vehicleNumber']);
    const tbMay = [{ _id: 'd2', code: 'CU', name: 'Máy xúc A', externalTaiSanId: 'T1', category: 'L1', department: 'D1' }];
    const may = dong(xayKeHoach([ts({ soThe: 'M01' })], tbMay, loai, donVi), 'T1');
    expect(may.khacBiet.map((k) => k.truong)).toEqual(['code']);
  });
});
