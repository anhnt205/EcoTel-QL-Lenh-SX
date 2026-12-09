// Tính toán cho Bảng điều hành (ExcavatorBoard): bảng Máy xúc, bảng Chủng loại xe và các bảng theo đơn vị.
// Thuần (không React, không gọi API) để kiểm thử. Dữ liệu vào là kết quả GET /api/dispatch-board/excavators.

export interface SumVehicle {
    id: string;
    model: string;
    trips: number;
    cubicMeter: number;
    ton: number;
}

export interface SumExcavator {
    id: string;
    code: string;
    department: { code: string; name: string } | null;
    vehicleCount: number;
    activeCount: number;
    vehicles: SumVehicle[];
}

export interface VehicleTypeRow {
    model: string;
    count: number; // số xe (mỗi xe tính một lần dù phục vụ nhiều máy xúc)
    trips: number;
    cubicMeter: number;
    ton: number;
}

/** Bảng "Xe vận tải": theo chủng loại xe → số lượng và sản lượng chạy được. Nhiều xe nhất trước. */
export function vehicleTypeRows(excavators: SumExcavator[]): VehicleTypeRow[] {
    const byModel = new Map<string, VehicleTypeRow & { ids: Set<string> }>();
    excavators.forEach((e) =>
        e.vehicles.forEach((v) => {
            const model = (v.model || '').trim() || 'Chưa rõ loại';
            let row = byModel.get(model);
            if (!row) byModel.set(model, (row = { model, count: 0, trips: 0, cubicMeter: 0, ton: 0, ids: new Set() }));
            row.ids.add(v.id);
            // sản lượng ghi theo cặp (máy xúc, xe) nên cộng thẳng không bị trùng
            row.trips += v.trips;
            row.cubicMeter += v.cubicMeter;
            row.ton += v.ton;
        }),
    );
    return [...byModel.values()]
        .map(({ ids, ...r }) => ({ ...r, count: ids.size }))
        .sort((a, b) => b.count - a.count || b.cubicMeter - a.cubicMeter || a.model.localeCompare(b.model, 'vi', { numeric: true }));
}

export interface UnitGroup<E extends SumExcavator = SumExcavator> {
    key: string;
    label: string;
    rank: number;
    excavators: E[];
}

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();

/** Đơn vị của máy xúc → nhóm hiển thị. Các công trường khai thác (CTKT1, CTKT2…) gộp chung một bảng "Khai thác". */
export function unitOf(dept: SumExcavator['department']): { key: string; label: string; rank: number } {
    if (!dept || (!dept.code && !dept.name)) return { key: '', label: 'Chưa rõ đơn vị', rank: 9 };
    const text = plain(`${dept.code} ${dept.name}`);
    if (/^ctkt/.test(plain(dept.code)) || text.includes('khai thac')) return { key: 'KT', label: 'Khai thác', rank: 0 };
    if (text.includes('sttt')) return { key: 'STTT', label: dept.name || dept.code, rank: 1 };
    if (text.includes('khoan')) return { key: 'KHOAN', label: dept.name || dept.code, rank: 2 };
    return { key: dept.code || dept.name, label: dept.name || dept.code, rank: 3 };
}

const byCode = (a: string, b: string) => a.localeCompare(b, 'vi', { numeric: true });

/** Các bảng đơn vị, xếp từ trái qua phải: Khai thác, STTT, Khoan, rồi các đơn vị còn lại theo mã. */
export function groupByUnit<E extends SumExcavator>(excavators: E[]): UnitGroup<E>[] {
    const groups = new Map<string, UnitGroup<E>>();
    excavators.forEach((e) => {
        const u = unitOf(e.department);
        let g = groups.get(u.key);
        if (!g) groups.set(u.key, (g = { ...u, excavators: [] }));
        g.excavators.push(e);
    });
    groups.forEach((g) =>
        g.excavators.sort((a, b) => byCode(a.department?.code || '', b.department?.code || '') || b.vehicleCount - a.vehicleCount || byCode(a.code, b.code)),
    );
    return [...groups.values()].sort((a, b) => a.rank - b.rank || byCode(a.label, b.label));
}

export type ExcavatorState = 'running' | 'idle';

/** Máy xúc đang chạy khi còn ít nhất một xe của nó đang chạy lệnh. */
export const excavatorState = (e: Pick<SumExcavator, 'activeCount'>): ExcavatorState => (e.activeCount > 0 ? 'running' : 'idle');
