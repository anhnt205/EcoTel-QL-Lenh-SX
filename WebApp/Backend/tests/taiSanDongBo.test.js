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
