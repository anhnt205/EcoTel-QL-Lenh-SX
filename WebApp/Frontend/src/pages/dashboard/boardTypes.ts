// Kiểu dữ liệu + hàm dùng chung của Bảng điều hành (ExcavatorBoard, BoardPanels, BoardCard). Dữ liệu: GET /api/dispatch-board/excavators.
import type { Output } from './boardSummary';
import type { Palette } from './overviewTheme';
import { UI_FONT } from '../../theme/uiTheme';

export interface BoardVehicle {
    id: string;
    code: string;
    vehicleNumber: string;
    model: string;
    department: { code: string; name: string } | null;
    status: string | null; // in_progress | pending | warning | completed
    trips: number;
    cubicMeter: number;
    ton: number;
    land?: Output; // Đất / Than: chỉ có khi máy chủ đã tách theo vật liệu (máy chủ cũ không gửi → coi như 0)
    coal?: Output;
}

export interface BoardExcavator {
    id: string;
    code: string;
    name: string;
    model: string;
    department: { code: string; name: string } | null;
    locations: string[]; // điểm đổ
    fromLocations?: string[]; // điểm xúc (nơi máy xúc làm việc)
    vehicleCount: number;
    activeCount: number;
    selfActive?: boolean; // máy tự làm việc, không phục vụ xe vận tải
    trips: number;
    cubicMeter: number;
    ton: number;
    land?: Output;
    coal?: Output;
    vehicles: BoardVehicle[];
}

/** Xe vận tải đang hoạt động (trạng thái thiết bị = nhập lệnh), kể cả xe không gắn máy xúc. Trạng thái hiện tại, không theo ngày. */
export interface BoardFleetVehicle {
    id: string;
    code: string;
    vehicleNumber: string;
    model: string;
    department: { code: string; name: string } | null;
}

export interface BoardData {
    date: string;
    generatedAt: string;
    orders: number;
    excavators: BoardExcavator[];
    /** vehicles = xe đang hoạt động; all = TỔNG xe vận tải/khai thác trong danh mục (máy chủ cũ chưa gửi thì thiếu) */
    fleet?: { count: number; vehicles: BoardFleetVehicle[]; all?: BoardFleetVehicle[]; eligibleIds: string[] }; // máy chủ cũ chưa gửi: dùng cách đếm cũ (chỉ xe gắn máy xúc)
    totals: { excavators: number; vehicles: number; trips: number; cubicMeter: number; ton: number; land?: Output; coal?: Output };
}

// Cùng phông với menu trên cùng (Header.tsx dùng UI_FONT) để giao diện đồng bộ
export const SANS = UI_FONT;

// Ảnh trong public/image/board (ảnh chủ dự án cung cấp)
export const IMG = {
    excavator: '/image/board/may-xuc.png',
    truck: '/image/board/xe-tai.png',
    mine: '/image/board/mo-than.webp',
};

export const fmt = (n: number, d = 1) => (n || 0).toLocaleString('vi-VN', { maximumFractionDigits: d });

/** Màu phân biệt Đất / Than trên cả nền tối lẫn nền sáng. */
export const kindColors = (p: Palette) => (p.mode === 'dark' ? { land: '#e0a458', coal: '#7cc4ff' } : { land: '#b7791f', coal: '#1d6fb8' });

/** Chuỗi để tìm kiếm trên một thẻ: máy xúc, đơn vị, điểm xúc/đổ, mã/kiểu/đơn vị của các xe. */
export const searchText = (e: BoardExcavator) =>
    [e.code, e.name, e.model, e.department?.code, e.department?.name, ...e.locations, ...(e.fromLocations ?? []), ...e.vehicles.flatMap((v) => [v.code, v.vehicleNumber, v.model, v.department?.code])]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

/** Đất tính bằng m³; Than tính bằng tấn (không có tấn thì dùng m³). */
export const landText = (o?: Output) => (o && o.cubicMeter > 0 ? `${fmt(o.cubicMeter, 0)} m³` : '—');
export const coalText = (o?: Output) => (o && o.ton > 0 ? `${fmt(o.ton, 0)} tấn` : o && o.cubicMeter > 0 ? `${fmt(o.cubicMeter, 0)} m³` : '—');
