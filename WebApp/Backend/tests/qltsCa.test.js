const { dungDong, docKhoangNgay, ngayCuaLenh, sanLuongMay } = require('../services/qltsCa');

const dev = (id, extra = {}) => ({ _id: id, code: `M-${id}`, name: `Máy ${id}`, vehicleNumber: `51-${id}`, externalTaiSanId: `TS${id}`, ...extra });

describe('qltsCa: dữ liệu ca/nhiên liệu cho Quản lý tài sản', () => {
  test('ngày lệnh lấy theo UTC (workingDate lưu 00:00 UTC)', () => {
    expect(ngayCuaLenh(new Date('2026-12-10'))).toBe('2026-12-10');
    expect(ngayCuaLenh(null)).toBeNull();
  });

  test('khoảng ngày: đúng định dạng, từ<=đến, tối đa 62 ngày', () => {
    expect(docKhoangNgay('2026-12-01', '2026-12-31').tu).toEqual(new Date('2026-12-01'));
    expect(() => docKhoangNgay('01/12/2026', '2026-12-31')).toThrow(/YYYY-MM-DD/);
    expect(() => docKhoangNgay('2026-12-31', '2026-12-01')).toThrow(/nhỏ hơn/);
    expect(() => docKhoangNgay('2026-01-01', '2026-12-31')).toThrow(/tối đa/);
    expect(() => docKhoangNgay('2026-13-01', '2026-12-31')).toThrow();
  });

  test('mỗi thiết bị một dòng; có số liệu từ báo cáo ca, thiết bị chưa có số liệu thì coBaoCaoCa=false', () => {
    const o = {
      _id: 'L1', workingDate: new Date('2026-12-10'), shift: { name: 2 }, shiftHour: '15h-23h', status: 'completed',
      assignedTo: { fullName: 'Nguyễn A', salaryCode: 'NV01', username: 'a' },
      assignedVehicles: [dev('1'), dev('2')], device: [dev('1')],
    };
    const bc = { orderId: 'L1', vehicleSummaries: [{ vehicle: dev('1'), fuelRemain: 50, fuelReceived: '20', fuelRemainEnd: 30, travelHours: 6.5, repairHours: 0, distanceKm: 12, note: 'ok' }] };
    const kq = dungDong([o], [bc]);
    expect(kq).toHaveLength(2);
    const d1 = kq.find((x) => x.thietBi.idTaiSan === 'TS1');
    expect(d1).toMatchObject({ maDong: 'L1:1', ngay: '2026-12-10', ca: 2, coBaoCaoCa: true, nhienLieuDauCa: 50, nhienLieuNhan: 20, nhienLieuCuoiCa: 30, gioChay: 6.5, ghiChu: 'ok' });
    expect(d1.nguoiVanHanh).toEqual({ hoTen: 'Nguyễn A', maLuong: 'NV01', tenDangNhap: 'a' });
    const d2 = kq.find((x) => x.thietBi.idTaiSan === 'TS2');
    expect(d2).toMatchObject({ coBaoCaoCa: false, nhienLieuDauCa: null, gioChay: null });
  });

  test('thiết bị thủ công không gắn Tài sản có idTaiSan=null; số rỗng/NaN thành null', () => {
    const o = { _id: 'L2', workingDate: new Date('2026-12-11'), shift: { name: 1 }, status: 'in_progress', assignedVehicles: [dev('9', { externalTaiSanId: undefined })] };
    const bc = { orderId: 'L2', vehicleSummaries: [{ vehicle: dev('9', { externalTaiSanId: undefined }), fuelRemain: '', fuelReceived: 'abc', travelHours: 0 }] };
    const [d] = dungDong([o], [bc]);
    expect(d.thietBi.idTaiSan).toBeNull();
    expect(d.nhienLieuDauCa).toBeNull();
    expect(d.nhienLieuNhan).toBeNull();
    expect(d.gioChay).toBe(0);
    expect(d.nguoiVanHanh).toBeNull();
  });

  test('sản lượng theo máy: cộng chuyến mà máy là xe hoặc máy xúc; không có chuyến thì null', () => {
    const chuyen = [
      { orderId: 'L3', device: dev('1'), excavator: dev('7'), quantity: 4, totalTon: 100.5, totalCubicMeter: 60 },
      { orderId: 'L3', device: dev('1'), excavator: dev('7'), quantity: 2, totalTon: 50, totalCubicMeter: 30 },
      { orderId: 'L3', device: dev('2'), excavator: dev('7'), totalTon: 10 },
    ];
    expect(sanLuongMay(chuyen, '1')).toEqual({ tan: 150.5, khoi: 90, chuyen: 6 });
    expect(sanLuongMay(chuyen, '7')).toEqual({ tan: 160.5, khoi: 90, chuyen: 7 });
    expect(sanLuongMay(chuyen, '9')).toEqual({ tan: null, khoi: null, chuyen: null });
    expect(sanLuongMay(undefined, '1')).toEqual({ tan: null, khoi: null, chuyen: null });
    const o = { _id: 'L3', workingDate: new Date('2026-12-10'), shift: { name: 1 }, status: 'completed', assignedVehicles: [dev('1'), dev('9')] };
    const kq = dungDong([o], [], chuyen);
    expect(kq.find((x) => x.thietBi.idTaiSan === 'TS1')).toMatchObject({ sanLuongTan: 150.5, sanLuongKhoi: 90, soChuyen: 6 });
    expect(kq.find((x) => x.thietBi.idTaiSan === 'TS9')).toMatchObject({ sanLuongTan: null, sanLuongKhoi: null, soChuyen: null });
    // không truyền chuyến (cách gọi cũ) vẫn chạy, sản lượng null
    expect(dungDong([o], [])[0].sanLuongTan).toBeNull();
  });
});
