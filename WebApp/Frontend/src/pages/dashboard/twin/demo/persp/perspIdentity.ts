// Gắn thiết bị của cảnh phối cảnh (TRK-001, EX-01…) với thiết bị THẬT của Điều phối (biển số, mã, chủng loại, đơn vị, sản lượng Thống kê…)
// để thẻ thông tin hiện số liệu thật. Vị trí / trạng thái chạy vẫn là mô phỏng; chỉ "danh tính + số liệu ngày" là thật.
// Quy tắc gắn (ổn định, không ngẫu nhiên): trong từng nhóm, thiết bị thật xếp "đang dùng" → "có lệnh" → "sẵn sàng" → còn lại, rồi theo mã;
// mã mô phỏng xếp theo thứ tự → ghép cặp theo chỉ số. Mô phỏng nhiều hơn thiết bị thật thì phần dư giữ mã mô phỏng.
import type { TkVehicleData, TwinDevice } from '../../twinTypes';
import { deviceTitle, tkOutputOf } from '../../twinTypes';

export type IdentKind = 'truck' | 'excavator' | 'drill' | 'dozer';

const rank = (d: TwinDevice): number => (d.deviceStatus === 'in_use' ? 0 : d.orderStatus ? 1 : d.deviceStatus === 'available' ? 2 : 3);
const byRank = (a: TwinDevice, b: TwinDevice): number => rank(a) - rank(b) || a.code.localeCompare(b.code, 'vi', { numeric: true });

/** demoIds: mã mô phỏng theo nhóm. devices: thiết bị thật (mọi nhóm). Trả về: mã mô phỏng → thiết bị thật. */
export function bindIdentities(demoIds: Record<IdentKind, string[]>, devices: TwinDevice[]): Map<string, TwinDevice> {
    const out = new Map<string, TwinDevice>();
    (Object.keys(demoIds) as IdentKind[]).forEach((kind) => {
        const real = devices.filter((d) => d.group === kind && d.deviceStatus !== 'retired').sort(byRank);
        const ids = [...demoIds[kind]].sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
        ids.forEach((id, i) => {
            if (real[i]) out.set(id, real[i]);
        });
    });
    return out;
}

/** Tên hiện trên nhãn / thẻ: biển số (hoặc mã) của thiết bị thật; chưa gắn được thì mã mô phỏng rút gọn. */
export const titleOf = (ident: Map<string, TwinDevice>, id: string): string => {
    const d = ident.get(id);
    return d ? deviceTitle(d) : id.replace('TRK-', 'T');
};

export interface InfoRow {
    label: string;
    value: string;
    sub?: string;
    color?: string;
    /** bấm vào giá trị để chọn thiết bị khác */
    pick?: { kind: 'truck' | 'excavator'; id: string };
}

export interface InfoInput {
    kind: IdentKind;
    id: string;
    dev?: TwinDevice;
    tk?: TkVehicleData;
    /** trạng thái chạy trong mô phỏng ngay lúc này */
    now?: { label: string; color: string };
    /** xe tải: máy xúc phụ trách */
    exc?: { id: string; title: string };
    /** xe tải: thứ tự phục vụ tại máy xúc (nếu đang chờ) */
    queuePos?: number;
    /** máy xúc: xe đang nạp / chờ / phục vụ */
    loading?: { id: string; title: string };
    waiting?: string[];
    served?: string[];
}

const STATUS_LABEL: Record<string, string> = { available: 'Sẵn sàng', in_use: 'Đang sử dụng', maintenance: 'Bảo dưỡng', retired: 'Niêm cất' };
const ORDER_LABEL: Record<string, string> = { in_progress: 'Đang chạy', pending: 'Chờ chạy', warning: 'Cảnh báo', completed: 'Đã hoàn thành' };

const vn = (v: number, digits = 1) => v.toLocaleString('vi-VN', { maximumFractionDigits: digits });
const gon = (list: string[], max = 3) => (list.length === 0 ? '—' : list.slice(0, max).join(', ') + (list.length > max ? ` +${list.length - max}` : ''));

/** Sản lượng: xe tải lấy ở Thống kê khi đã liên thông; còn lại theo báo chuyến của Điều phối. */
export function outputText(kind: IdentKind, dev: TwinDevice | undefined, tk: TkVehicleData | undefined): string {
    if (!dev) return '—';
    if (kind === 'truck' && tk && tk.configured !== false) {
        const o = tkOutputOf(tk, dev);
        if (!o) return 'Chưa có chuyến trong Thống kê';
        return [o.m3 ? `${vn(o.m3)} m³` : '', o.ton ? `${vn(o.ton)} tấn` : '', o.tkm ? `${vn(o.tkm)} Tkm` : '', o.trips ? `${vn(o.trips, 0)} chuyến` : ''].filter(Boolean).join(' · ') || '—';
    }
    return [dev.cubicMeter ? `${vn(dev.cubicMeter)} m³` : '', dev.ton ? `${vn(dev.ton)} tấn` : '', dev.trips ? `${vn(dev.trips, 0)} chuyến` : ''].filter(Boolean).join(' · ') || '—';
}

/** Các dòng của thẻ thông tin — chỉ những dòng có ý nghĩa với loại thiết bị đó. */
export function buildInfoRows(i: InfoInput): InfoRow[] {
    const d = i.dev;
    const rows: InfoRow[] = [];
    if (d?.vehicleNumber) rows.push({ label: 'Biển số', value: d.vehicleNumber });
    rows.push({ label: 'Mã thiết bị', value: d ? d.code : i.id });
    if (d?.model) rows.push({ label: 'Chủng loại', value: d.model });
    if (d) rows.push({ label: 'Đơn vị', value: d.department?.name || d.department?.code || '—' });
    if (d) rows.push({ label: 'Trạng thái', value: STATUS_LABEL[d.deviceStatus] ?? d.deviceStatus });
    if (d) rows.push({ label: 'Lệnh hôm nay', value: d.orderStatus ? ORDER_LABEL[d.orderStatus] ?? d.orderStatus : 'Chưa có lệnh' });
    if (i.now) rows.push({ label: 'Hiện đang', value: i.now.label, color: i.now.color });

    if (i.kind === 'truck') {
        if (i.exc) rows.push({ label: 'Máy xúc phục vụ', value: i.exc.title, pick: { kind: 'excavator', id: i.exc.id } });
        else rows.push({ label: 'Máy xúc phục vụ', value: '—' });
        if (i.queuePos && i.queuePos > 0) rows.push({ label: 'Thứ tự chờ nạp', value: `#${i.queuePos}` });
        rows.push({ label: 'Sản lượng', value: outputText('truck', d, i.tk) });
    } else if (i.kind === 'excavator') {
        const w = d?.work;
        if (d) {
            rows.push({
                label: w?.status === 'completed' ? 'Đã xúc xong' : w?.status === 'pending' ? 'Chờ xúc' : 'Đang xúc',
                value: w ? (w.materials.length ? w.materials.join(', ') : 'Chưa chọn vật liệu') : 'Chưa có lệnh',
                sub: [w && (w.fromLocations?.length ?? 0) > 0 ? `Tầng: ${w.fromLocations!.join(', ')}` : '', w && w.locations.length > 0 ? `Bãi: ${w.locations.join(', ')}` : ''].filter(Boolean).join(' · ') || undefined,
            });
        }
        rows.push({ label: 'Đang nhận tải', value: i.loading ? i.loading.title : '—', pick: i.loading ? { kind: 'truck', id: i.loading.id } : undefined });
        rows.push({ label: 'Xe chờ', value: gon(i.waiting ?? []) });
        rows.push({ label: 'Xe phục vụ', value: `${(i.served ?? []).length} xe`, sub: (i.served ?? []).length ? gon(i.served ?? [], 6) : undefined });
        rows.push({ label: 'Sản lượng', value: outputText('excavator', d, i.tk) });
    } else if (d && (d.cubicMeter || d.ton || d.trips)) {
        rows.push({ label: 'Sản lượng', value: outputText(i.kind, d, i.tk) });
    }
    if (d) rows.push({ label: 'Nhiên liệu tiêu thụ', value: d.fuelUsed === null ? '—' : `${vn(d.fuelUsed)} lít` });
    return rows;
}
