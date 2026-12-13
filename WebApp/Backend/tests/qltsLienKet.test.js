const { lapKeHoachLienKet, chuan } = require('../services/qltsLienKet');

const tb = (id, code, vehicleNumber, externalTaiSanId) => ({ _id: id, code, vehicleNumber, externalTaiSanId });

test('chuẩn hóa: bỏ dấu, khoảng trắng, ký tự lạ, hoa/thường', () => {
  expect(chuan(' 14C-123.45 ')).toBe('14c12345');
  expect(chuan('Máy Đào PC-200')).toBe('maydaopc200');
  expect(chuan(null)).toBe('');
});

test('khớp theo biển số hoặc mã; không có thì khongThay', () => {
  const kq = lapKeHoachLienKet(
    [{ id: 'T1', ma: 'x', bienSo: '14C-123.45' }, { id: 'T2', ma: 'pc200-1' }, { id: 'T3', ma: 'khong-co' }],
    [tb('d1', 'XE01', '14c12345'), tb('d2', 'PC200 1', ''), tb('d3', 'KHAC', '')],
  );
  expect(kq.ganDuoc).toEqual([{ idTaiSan: 'T1', thietBi: 'd1' }, { idTaiSan: 'T2', thietBi: 'd2' }]);
  expect(kq.khongThay).toEqual([{ idTaiSan: 'T3' }]);
});

test('không bao giờ ghi đè liên kết khác; liên kết cùng id là daGan', () => {
  const kq = lapKeHoachLienKet(
    [{ id: 'T1', ma: 'A' }, { id: 'T2', ma: 'B' }],
    [tb('d1', 'A', '', 'T1'), tb('d2', 'B', '', 'T9')],
  );
  expect(kq.daGan).toHaveLength(1);
  expect(kq.xungDot).toEqual([{ idTaiSan: 'T2', thietBi: 'd2', dangGanVoi: 'T9' }]);
  expect(kq.ganDuoc).toHaveLength(0);
});

test('mơ hồ: 1 tài sản khớp nhiều thiết bị, hoặc 2 tài sản cùng nhắm 1 thiết bị -> không gắn', () => {
  const nhieu = lapKeHoachLienKet([{ id: 'T1', ma: 'A' }], [tb('d1', 'A'), tb('d2', 'a')]);
  expect(nhieu.nhieuThietBi).toHaveLength(1);
  expect(nhieu.ganDuoc).toHaveLength(0);
  const trung = lapKeHoachLienKet([{ id: 'T1', ma: 'A' }, { id: 'T2', bienSo: 'a' }], [tb('d1', 'A')]);
  expect(trung.ganDuoc).toHaveLength(0);
  expect(trung.trungDich).toHaveLength(1);
});

test('tài sản thiếu id hoặc thiếu cả mã lẫn biển số bị bỏ qua, không lỗi', () => {
  const kq = lapKeHoachLienKet([{ ma: 'A' }, { id: 'T1' }], [tb('d1', 'A')]);
  expect(kq.ganDuoc).toHaveLength(0);
  expect(kq.khongThay).toEqual([{ idTaiSan: 'T1' }]);
});

test('ưu tiên khớp chặt: cả mã lẫn biển số phân định được khi biển số ngắn bị trùng', () => {
  // Dữ liệu thật: biển số chỉ là "86" có thể trùng nhiều xe, mã "86 CAT 773E" thì khác
  const kq = lapKeHoachLienKet(
    [{ id: 'T1', ma: '86 CAT 773E', bienSo: '86' }, { id: 'T2', bienSo: '86' }],
    [tb('d1', '86 CAT 773E', '86'), tb('d2', '86 CAT 777', '86')],
  );
  expect(kq.ganDuoc).toEqual([{ idTaiSan: 'T1', thietBi: 'd1' }]);
  expect(kq.nhieuThietBi).toEqual([{ idTaiSan: 'T2', thietBi: ['d1', 'd2'] }]);
});
