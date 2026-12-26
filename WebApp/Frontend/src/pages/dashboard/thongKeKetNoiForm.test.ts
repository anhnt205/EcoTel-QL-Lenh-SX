import { canLuuTruocKhiThu } from './thongKeKetNoiForm';

describe('canLuuTruocKhiThu', () => {
    it('chưa đụng tới ô nào → không cần lưu', () => {
        expect(canLuuTruocKhiThu('http://a/tk-api/api', { baseUrl: null, token: '' })).toBeNull();
        expect(canLuuTruocKhiThu(undefined, { baseUrl: null, token: '   ' })).toBeNull();
    });
    it('gõ địa chỉ mới khi máy chủ chưa lưu gì (ca bị lỗi "Chưa có địa chỉ Thống kê") → phải lưu địa chỉ', () => {
        expect(canLuuTruocKhiThu('', { baseUrl: ' http://14.225.71.145:6883/tk-api/api ', token: '' })).toEqual({ baseUrl: 'http://14.225.71.145:6883/tk-api/api' });
        expect(canLuuTruocKhiThu(undefined, { baseUrl: 'http://x/tk-api', token: '' })).toEqual({ baseUrl: 'http://x/tk-api' });
    });
    it('địa chỉ gõ trùng bản đã lưu thì không gửi lại; dán token thì gửi token', () => {
        expect(canLuuTruocKhiThu('http://x/tk-api', { baseUrl: 'http://x/tk-api', token: '' })).toBeNull();
        expect(canLuuTruocKhiThu('http://x/tk-api', { baseUrl: 'http://x/tk-api', token: ' tkx_abcdefgh ' })).toEqual({ token: 'tkx_abcdefgh' });
        expect(canLuuTruocKhiThu('', { baseUrl: 'http://x', token: 'tkx_abcdefgh' })).toEqual({ baseUrl: 'http://x', token: 'tkx_abcdefgh' });
    });
    it('xoá trắng ô địa chỉ không tính là thay đổi (không lưu địa chỉ rỗng đè lên)', () => {
        expect(canLuuTruocKhiThu('http://x', { baseUrl: '  ', token: '' })).toBeNull();
    });
});
