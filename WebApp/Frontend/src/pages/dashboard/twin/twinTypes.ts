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
    excavatorId: string | null; // xe tải: máy xúc đang phục vụ theo lệnh trong ngày
    work?: TwinWork | null; // máy xúc: vật liệu + bãi theo lệnh trong ngày (backend cũ chưa có trường này → undefined)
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

/** Sản lượng một xe trong ngày lấy từ Thống kê (GET /dispatch-board/twin-thongke). */
export interface TkVehicleOutput {
    trips: number;
    m3: number;
    ton: number;
    tkm: number;
}
export interface TkVehicleData {
    /** false: máy chủ chưa kết nối Thống kê → giao diện dùng sản lượng của Điều phối */
    configured?: boolean;
    date: string;
    fetchedAt: string;
    vehicles: Record<string, TkVehicleOutput>; // khoá = mã xe viết hoa
}

const normCode = (v: string) => v.trim().toUpperCase();
/** Tìm sản lượng của thiết bị trong dữ liệu Thống kê: theo mã thiết bị, không có thì theo biển số. */
export const tkOutputOf = (tk: TkVehicleData | undefined, d: TwinDevice): TkVehicleOutput | undefined =>
    tk ? tk.vehicles[normCode(d.code)] ?? (d.vehicleNumber ? tk.vehicles[normCode(d.vehicleNumber)] : undefined) : undefined;

/** Vật liệu / bãi của máy xúc theo lệnh trong ngày (backend: services/twinBoard.js, trường `work`). null = máy chưa có lệnh. */
export interface TwinWork {
    /** trạng thái lệnh được chọn (in_progress | pending | warning | completed); backend cũ chưa trả → coi như đang xúc */
    status?: string;
    materials: string[];
    /** bãi (lệnh ghi bãi nào; lệnh không ghi thì nơi đổ trong báo chuyến) */
    locations: string[];
    /** điểm xúc / tầng máy xúc đang làm (fromLocation của báo chuyến); backend cũ chưa trả → undefined */
    fromLocations?: string[];
}

const gon = (list: string[], max = 2) => (list.length > max ? `${list.slice(0, max).join(', ')} +${list.length - max}` : list.join(', '));

/** Động từ theo trạng thái lệnh: lệnh đã hoàn thành → "Đã xúc xong", chưa chạy → "Chờ xúc", còn lại "Đang xúc". */
export const workVerb = (work: TwinWork | null | undefined): string => (work?.status === 'completed' ? 'Đã xúc xong' : work?.status === 'pending' ? 'Chờ xúc' : 'Đang xúc');

/** Chữ hiện trên thẻ máy xúc: "Đang xúc - <vật liệu>" và "Bãi: <bãi>" (bỏ dòng bãi nếu lệnh không ghi). Máy chưa có lệnh → "Chưa có lệnh". */
export function workLines(work: TwinWork | null | undefined): { xuc: string; tang: string | null; bai: string | null } {
    if (!work) return { xuc: 'Chưa có lệnh', tang: null, bai: null };
    const vl = gon(work.materials);
    const from = work.fromLocations ?? [];
    return {
        xuc: `${workVerb(work)} - ${vl || 'chưa chọn vật liệu'}`,
        tang: from.length ? `Tầng: ${gon(from)}` : null,
        bai: work.locations.length ? `Bãi: ${gon(work.locations)}` : null,
    };
}

const vnNum = (v: number, digits = 1) => v.toLocaleString('vi-VN', { maximumFractionDigits: digits });

/** Sản lượng gọn trên bản đồ: "12 chuyến · 340 m³" (không có m³ thì lấy tấn). Chưa có số nào → "Chưa có sản lượng". */
export function outputShort(o: { trips?: number; m3?: number; ton?: number }): string {
    const parts = [o.trips ? `${vnNum(o.trips, 0)} chuyến` : '', o.m3 ? `${vnNum(o.m3)} m³` : o.ton ? `${vnNum(o.ton)} tấn` : ''].filter(Boolean);
    return parts.length ? parts.join(' · ') : 'Chưa có sản lượng';
}

/** Sản lượng của thiết bị để ghi trên bản đồ: xe tải lấy từ Thống kê khi có kết nối, còn lại theo báo chuyến của Điều phối. */
export function deviceOutputShort(tk: TkVehicleData | undefined, d: TwinDevice): string {
    if (d.group === 'truck' && tk) {
        const o = tkOutputOf(tk, d);
        return o ? outputShort(o) : outputShort({});
    }
    return outputShort({ trips: d.trips, m3: d.cubicMeter, ton: d.ton });
}
