// Tính toán cho Bảng điều hành (ExcavatorBoard): bảng Máy xúc, bảng Chủng loại xe và các bảng theo đơn vị.
// Thuần (không React, không gọi API) để kiểm thử. Dữ liệu vào là kết quả GET /api/dispatch-board/excavators.

/** Sản lượng một loại vật liệu (backend tách Đất / Than theo Material.acceptedProduct). */
export interface Output {
    trips: number;
    cubicMeter: number;
    ton: number;
}
export const ZERO_OUTPUT: Output = { trips: 0, cubicMeter: 0, ton: 0 };

export interface SumVehicle {
    id: string;
    model: string;
    trips: number;
    cubicMeter: number;
    ton: number;
    land?: Output; // máy chủ cũ chưa tách Đất / Than thì thiếu — coi như 0
    coal?: Output;
}

export interface SumExcavator {
    id: string;
    code: string;
    department: { code: string; name: string } | null;
    vehicleCount: number;
    activeCount: number;
    /** máy tự làm việc (không phục vụ xe vận tải nào) — vd. máy của Cơ khí Cầu đường */
    selfActive?: boolean;
    vehicles: SumVehicle[];
}

export interface VehicleTypeRow {
    model: string;
    count: number; // số xe (mỗi xe tính một lần dù phục vụ nhiều máy xúc)
    trips: number;
    cubicMeter: number;
    ton: number;
    land: Output;
    coal: Output;
}

const addOut = (a: Output, b?: Output): Output => ({ trips: a.trips + (b?.trips || 0), cubicMeter: a.cubicMeter + (b?.cubicMeter || 0), ton: a.ton + (b?.ton || 0) });

/** Cộng sản lượng Đất / Than của một danh sách (máy xúc hoặc xe). */
export function sumKinds(items: { land?: Output; coal?: Output }[]): { land: Output; coal: Output } {
    return items.reduce<{ land: Output; coal: Output }>((s, it) => ({ land: addOut(s.land, it.land), coal: addOut(s.coal, it.coal) }), { land: ZERO_OUTPUT, coal: ZERO_OUTPUT });
}

/** Bảng "Xe vận tải": theo chủng loại xe → số lượng và sản lượng chạy được. Nhiều xe nhất trước. */
export function vehicleTypeRows(excavators: SumExcavator[]): VehicleTypeRow[] {
    const byModel = new Map<string, VehicleTypeRow & { ids: Set<string> }>();
    excavators.forEach((e) =>
        e.vehicles.forEach((v) => {
            const model = (v.model || '').trim() || 'Chưa rõ loại';
            let row = byModel.get(model);
            if (!row) byModel.set(model, (row = { model, count: 0, trips: 0, cubicMeter: 0, ton: 0, land: ZERO_OUTPUT, coal: ZERO_OUTPUT, ids: new Set() }));
            row.ids.add(v.id);
            row.land = addOut(row.land, v.land);
            row.coal = addOut(row.coal, v.coal);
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

/** Một nhánh của cây trong bảng đơn vị: một công trường / phân xưởng (CTKT1, CTKT2, ...) và các máy xúc của nó. */
export interface DeptNode<E extends SumExcavator = SumExcavator> {
    key: string;
    code: string;
    name: string;
    excavators: E[];
}

/** Chia máy xúc của một bảng đơn vị theo công trường / phân xưởng (dạng cây), xếp theo mã; máy chưa có đơn vị xuống cuối. */
export function subgroupByDepartment<E extends SumExcavator>(excavators: E[]): DeptNode<E>[] {
    const nodes = new Map<string, DeptNode<E>>();
    excavators.forEach((e) => {
        const code = e.department?.code || '';
        const name = e.department?.name || '';
        const key = code || name;
        let n = nodes.get(key);
        if (!n) nodes.set(key, (n = { key, code: code || name || 'Chưa rõ', name: code ? name : '', excavators: [] }));
        n.excavators.push(e);
    });
    return [...nodes.values()].sort((a, c) => (a.key === '' ? 1 : 0) - (c.key === '' ? 1 : 0) || byCode(a.code, c.code));
}

export type ExcavatorState = 'running' | 'idle';

/** Máy xúc đang chạy khi còn ít nhất một xe của nó đang chạy lệnh, hoặc máy đang tự làm việc theo lệnh. */
export const excavatorState = (e: Pick<SumExcavator, 'activeCount' | 'selfActive'>): ExcavatorState => (e.activeCount > 0 || e.selfActive ? 'running' : 'idle');

export interface FleetVehicle {
    id: string;
    model: string;
}

export interface FleetInfo {
    vehicles: FleetVehicle[]; // xe đang hoạt động (trạng thái HIỆN TẠI, không theo ngày)
    all?: FleetVehicle[]; // TỔNG xe vận tải / khai thác trong danh mục (máy chủ cũ chưa gửi thì thiếu)
    eligibleIds: string[];
}

export interface FleetView {
    total?: FleetVehicle[]; // xe được đếm vào ô "Xe vận tải" (tổng)
    active?: FleetVehicle[]; // xe đang hoạt động — chỉ có cho ngày sản xuất hôm nay
    eligible?: Set<string>;
}

/**
 * Chọn danh sách xe cho ô "Xe vận tải". Ô này đếm TỔNG xe vận tải / khai thác trong danh mục (`all`, không đổi theo ngày); số xe đang
 * hoạt động (`vehicles`) chỉ phản ánh hiện tại nên chỉ dùng cho hôm nay. Máy chủ cũ chưa gửi `all`: hôm nay đếm xe đang hoạt động như
 * trước, ngày khác không có (giao diện quay về đếm xe gắn máy xúc).
 * @param attached khi đang lọc đơn vị / tìm kiếm: id các xe thuộc máy xúc đang hiện (chỉ tính những xe đó); undefined = không lọc
 */
export function fleetView(fleet: FleetInfo | undefined, isToday: boolean, attached?: Set<string>): FleetView {
    if (!fleet) return {};
    const keep = (list?: FleetVehicle[]) => (list && attached ? list.filter((v) => attached.has(v.id)) : list);
    const active = isToday ? keep(fleet.vehicles) : undefined;
    return { total: keep(fleet.all) ?? active, active, eligible: new Set(fleet.eligibleIds) };
}

/**
 * Bảng "Xe vận tải" khi đã có danh sách xe (fleet — tổng xe trong danh mục, hoặc xe đang hoạt động ở máy chủ cũ): số lượng mỗi chủng loại = số xe thuộc chủng loại đó
 * (mọi xe, kể cả xe chưa gắn máy xúc); Đất / Than / chuyến vẫn cộng từ các xe gắn máy xúc (vehicleTypeRows). Chủng loại có sản lượng
 * nhưng không có xe nào trong danh sách (vd. máy xúc / xe ngoài danh mục) hiện số lượng 0. Nhiều xe nhất trước.
 */
export function fleetTypeRows(excavators: SumExcavator[], fleet: FleetVehicle[], eligible?: Set<string>): VehicleTypeRow[] {
    const rows = new Map<string, VehicleTypeRow>();
    // eligible: chỉ xe vận tải / khai thác — máy xúc (KMS, Hitachi...) nằm lẫn trong ô xe của lệnh không phải xe vận tải
    const onlyVehicles = eligible ? excavators.map((e) => ({ ...e, vehicles: e.vehicles.filter((v) => eligible.has(v.id)) })) : excavators;
    vehicleTypeRows(onlyVehicles).forEach((r) => rows.set(r.model, { ...r, count: 0 }));
    fleet.forEach((v) => {
        const model = (v.model || '').trim() || 'Chưa rõ loại';
        let row = rows.get(model);
        if (!row) rows.set(model, (row = { model, count: 0, trips: 0, cubicMeter: 0, ton: 0, land: ZERO_OUTPUT, coal: ZERO_OUTPUT }));
        row.count += 1;
    });
    return [...rows.values()].sort((a, b) => b.count - a.count || b.cubicMeter - a.cubicMeter || a.model.localeCompare(b.model, 'vi', { numeric: true }));
}
