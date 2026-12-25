// Kiểu dữ liệu + nhãn của màn Digital Twin. Dữ liệu: GET /api/dispatch-board/twin (services/twinBoard.js).
import type { TwinGroup } from './twinLayout';

export interface TwinDevice {
    id: string;
    code: string;
    vehicleNumber: string; // biển số (máy thường không có)
    model: string;
    group: TwinGroup;
    department: { code: string; name: string } | null;
    deviceStatus: string; // available | in_use | maintenance | retired
    orderStatus: string | null; // lệnh trong ngày: in_progress | pending | warning | completed
    trips: number;
    cubicMeter: number;
    ton: number;
    fuelUsed: number | null; // lít; null = chưa có báo cáo ca có tồn cuối
}

export interface TwinData {
    date: string;
    generatedAt: string;
    devices: TwinDevice[];
    counts: Partial<Record<TwinGroup, number>>;
}

export const TWIN_GROUPS: { key: TwinGroup; label: string }[] = [
    { key: 'truck', label: 'Xe tải' },
    { key: 'excavator', label: 'Máy xúc' },
    { key: 'drill', label: 'Máy khoan' },
    { key: 'dozer', label: 'Máy gạt' },
];

export const ORDER_STATUS_LABEL: Record<string, string> = {
    in_progress: 'Đang chạy',
    pending: 'Chờ chạy',
    warning: 'Cảnh báo',
    completed: 'Đã hoàn thành',
};

/** Tên hiển thị chính của thiết bị: biển số nếu có, không thì mã. */
export const deviceTitle = (d: TwinDevice) => d.vehicleNumber || d.code;

/** Chuỗi tìm kiếm của một thiết bị. */
export const twinSearchText = (d: TwinDevice) => [d.vehicleNumber, d.code, d.model, d.department?.code, d.department?.name].filter(Boolean).join(' ').toLowerCase();
