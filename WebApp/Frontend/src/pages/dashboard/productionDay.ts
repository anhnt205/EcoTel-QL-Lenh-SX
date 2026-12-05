// NGÀY SẢN XUẤT (không phải ngày lịch): ca 3 chạy 23:00–07:00, phần sau nửa đêm thuộc ngày hôm trước — cùng quy ước với
// backend (routes/device.routes.js getWorkShiftInfo). Trước 07:00 → ngày hôm trước. Dashboard Tổng quan và các hộp chi
// tiết mặc định theo ngày này (trước đây theo ngày lịch nên 0h–7h không thấy ca 3 đang chạy).
import { useEffect, useState } from 'react';
import dayjs, { type Dayjs } from 'dayjs';

export const SHIFT1_START_HOUR = 7;

/** Đầu ngày sản xuất chứa thời điểm `now`. */
export function productionDay(now: Dayjs = dayjs()): Dayjs {
    return (now.hour() < SHIFT1_START_HOUR ? now.subtract(1, 'day') : now).startOf('day');
}

/** Ngày sản xuất hiện tại, tự chuyển lúc 07:00 mà không cần tải lại trang (kiểm tra mỗi phút). */
export function useProductionDay(): Dayjs {
    const [day, setDay] = useState(() => productionDay());
    useEffect(() => {
        const id = setInterval(() => {
            const next = productionDay();
            setDay((cur) => (cur.isSame(next, 'day') ? cur : next));
        }, 60 * 1000);
        return () => clearInterval(id);
    }, []);
    return day;
}
