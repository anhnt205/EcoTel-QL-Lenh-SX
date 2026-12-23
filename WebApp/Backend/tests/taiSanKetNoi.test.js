const { maHoa, giaiMa, chuanHoaUrl } = require('../services/taiSanKetNoi');

describe('taiSanKetNoi: token Tài sản lưu mã hoá', () => {
  const cu = process.env.JWT_SECRET;
  beforeAll(() => { process.env.JWT_SECRET = 'bi-mat-thu-nghiem-123'; });
  afterAll(() => { if (cu === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = cu; });

  test('mã hoá rồi giải mã ra đúng token; chuỗi lưu không chứa token gốc', () => {
    const token = 'tk_abcdef1234567890';
    const luu = maHoa(token);
    expect(luu).not.toContain(token);
    expect(giaiMa(luu)).toBe(token);
  });

  test('hai lần mã hoá cùng token cho kết quả khác nhau (IV ngẫu nhiên)', () => {
    expect(maHoa('tk_abcdef1234567890')).not.toBe(maHoa('tk_abcdef1234567890'));
  });

  test('đổi JWT_SECRET hoặc dữ liệu hỏng → giải mã ra rỗng, không ném lỗi', () => {
    const luu = maHoa('tk_abcdef1234567890');
    process.env.JWT_SECRET = 'bi-mat-khac';
    expect(giaiMa(luu)).toBe('');
    process.env.JWT_SECRET = 'bi-mat-thu-nghiem-123';
    expect(giaiMa('rac.rac')).toBe('');
    expect(giaiMa('')).toBe('');
  });

  test('không có JWT_SECRET thì từ chối mã hoá (không lưu token trần)', () => {
    delete process.env.JWT_SECRET;
    expect(() => maHoa('tk_abcdef1234567890')).toThrow(/JWT_SECRET/);
    process.env.JWT_SECRET = 'bi-mat-thu-nghiem-123';
  });
});

describe('chuanHoaUrl', () => {
  test('chỉ nhận http/https, bỏ / cuối', () => {
    expect(chuanHoaUrl('http://14.225.71.145:6886/')).toBe('http://14.225.71.145:6886');
    expect(chuanHoaUrl('https://taisan.example.vn/api/')).toBe('https://taisan.example.vn/api');
    expect(chuanHoaUrl('')).toBe('');
    expect(chuanHoaUrl('file:///etc/passwd')).toBeNull();
    expect(chuanHoaUrl('ftp://x')).toBeNull();
    expect(chuanHoaUrl('không phải url')).toBeNull();
  });
});
