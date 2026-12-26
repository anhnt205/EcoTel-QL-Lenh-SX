// Màn Hệ thống > Kết nối Thống kê: "Kiểm tra kết nối" gọi Thống kê bằng địa chỉ + token ĐÃ LƯU ở máy chủ. Người dùng hay nhập địa chỉ / dán token
// rồi bấm thẳng "Kiểm tra kết nối" mà chưa "Lưu kết nối" → báo "Chưa có địa chỉ Thống kê" (2026-12-26). Hàm này cho biết còn thay đổi chưa lưu
// để màn tự lưu trước rồi mới kiểm tra.
export interface DuLieuNhap {
    /** Địa chỉ đang gõ trong ô (null = chưa đụng tới ô, dùng giá trị đã lưu). */
    baseUrl: string | null;
    /** Token đang dán trong ô (rỗng = không đổi token). */
    token: string;
}

/** Nội dung cần gửi khi lưu: chỉ những phần thật sự khác bản đã lưu. Trả null nếu không có gì cần lưu. */
export function canLuuTruocKhiThu(daLuuBaseUrl: string | undefined, nhap: DuLieuNhap): { baseUrl?: string; token?: string } | null {
    const body: { baseUrl?: string; token?: string } = {};
    if (nhap.baseUrl !== null) {
        const moi = nhap.baseUrl.trim();
        if (moi && moi !== (daLuuBaseUrl ?? '').trim()) body.baseUrl = moi;
    }
    if (nhap.token.trim()) body.token = nhap.token.trim();
    return Object.keys(body).length ? body : null;
}
