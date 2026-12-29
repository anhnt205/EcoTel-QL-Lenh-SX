// Mô hình dữ liệu của cảnh "Cao Sơn Digital Twin v2" (gói demo do chủ dự án cung cấp 2026-12-27, xem data/GOI_V2_CLAUDE.md).
// TOÀN BỘ là dữ liệu DEMO / SIMULATED: đường, điểm xúc, số xe, tên máy đều là phác thảo, không phải danh sách thật và không dùng để điều độ.
//  - Toạ độ GeoJSON là WGS84 [kinh độ, vĩ độ] (không đảo thứ tự) → UTM 48N (EPSG:32648) → mét trong cảnh: x = Đông − gốc ảnh, z = gốc ảnh − Bắc (z tăng về phía Nam, như hàng ảnh).
//  - Cạnh đường có hướng logic from → to; bidirectional_demo=true cho phép đi ngược (đảo thứ tự đỉnh). Không coi hai đường cắt nhau về hình học là nối nhau nếu khác ID nút.
import roadsJson from './data/roads.json';
import nodesJson from './data/nodes.json';
import workpointsJson from './data/workpoints.json';
import equipmentJson from './data/equipment.json';
import simulationJson from './data/simulation.json';
import geoJson from './data/satellite_georeference.json';

export type TierId = 'L0' | 'L1' | 'L2';
export type EquipType = 'excavator' | 'haul_truck' | 'drill' | 'bulldozer';

export interface DemoTier {
    id: TierId;
    name: string;
    /** độ lệch cao độ CHỈ để trình diễn tách tầng (m) — không phải cao độ khai trường */
    offset: number;
    color: string;
}
export interface DemoNode {
    id: string;
    kind: string;
    label: string;
    tier: TierId;
    x: number;
    z: number;
}
export interface DemoRoad {
    id: string;
    from: string;
    to: string;
    fromTier: TierId;
    toTier: TierId;
    enabled: boolean;
    bidirectional: boolean;
    speedKmh: number;
    /** chiều dài ước lượng trong gói (m) — dùng làm trọng số đồ thị */
    lengthEst: number;
    /** các đỉnh tim đường: [x, z] mét */
    pts: [number, number][];
    /** chiều dài hình học (m) tính từ các đỉnh */
    length: number;
}
export interface DemoWorkpoint {
    id: string;
    type: 'loading' | 'dumping' | 'parking' | 'drilling' | 'grading';
    tier: TierId;
    nodeId: string;
    equipmentId?: string;
    loadingBays: number;
    serviceSeconds: number;
}
export interface DemoEquipment {
    id: string;
    type: EquipType;
    model?: string;
    nodeId: string;
    tier?: TierId;
    status: string;
}
export interface DemoLeg {
    state: string;
    from: string;
    to: string;
    nodeIds: string[];
    travelSeconds: number;
}
export interface DemoCycle {
    id: string;
    excavatorId: string;
    loadingNode: string;
    dumpNode: string;
    legs: DemoLeg[];
}
export interface DemoAssignment {
    truckId: string;
    excavatorId: string;
    cycleId: string;
    startDelay: number;
    priority: number;
}

// ---- Chiếu toạ độ ----
const AFFINE = geoJson.affine_gdal; // [x0, px, 0, y0, 0, -py] theo GDAL: E = x0 + px*col, N = y0 + py*row (py âm)
export const IMG_W_PX = geoJson.width_px;
export const IMG_H_PX = geoJson.height_px;
const X0 = AFFINE[0];
const PX_M = AFFINE[1];
const Y0 = AFFINE[3];
const PY_M = -AFFINE[5];
/** px ảnh trên mỗi mét (x: sang phải, z: xuống dưới) — đổi mét trong cảnh ↔ pixel của ảnh vệ tinh */
export const PX_PER_M_X = 1 / PX_M;
export const PX_PER_M_Z = 1 / PY_M;
/** kích thước vùng ảnh vệ tinh trong cảnh (m) */
export const IMG_W_M = IMG_W_PX * PX_M;
export const IMG_H_M = IMG_H_PX * PY_M;

/** WGS84 → UTM zone 48N (Krüger), đủ chính xác cho vài km. */
export function lonLatToUtm48(lon: number, lat: number): [number, number] {
    const a = 6378137;
    const f = 1 / 298.257223563;
    const k0 = 0.9996;
    const e2 = f * (2 - f);
    const ep2 = e2 / (1 - e2);
    const lon0 = ((48 * 6 - 183) * Math.PI) / 180;
    const phi = (lat * Math.PI) / 180;
    const l = (lon * Math.PI) / 180 - lon0;
    const N = a / Math.sqrt(1 - e2 * Math.sin(phi) ** 2);
    const T = Math.tan(phi) ** 2;
    const C = ep2 * Math.cos(phi) ** 2;
    const A = Math.cos(phi) * l;
    const M =
        a *
        ((1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * e2 ** 3) / 256) * phi -
            ((3 * e2) / 8 + (3 * e2 * e2) / 32 + (45 * e2 ** 3) / 1024) * Math.sin(2 * phi) +
            ((15 * e2 * e2) / 256 + (45 * e2 ** 3) / 1024) * Math.sin(4 * phi) -
            ((35 * e2 ** 3) / 3072) * Math.sin(6 * phi));
    const E = k0 * N * (A + ((1 - T + C) * A ** 3) / 6 + ((5 - 18 * T + T * T + 72 * C - 58 * ep2) * A ** 5) / 120) + 500000;
    const Nn = k0 * (M + N * Math.tan(phi) * ((A * A) / 2 + ((5 - T + 9 * C + 4 * C * C) * A ** 4) / 24 + ((61 - 58 * T + T * T + 600 * C - 330 * ep2) * A ** 6) / 720));
    return [E, Nn];
}
/** [kinh độ, vĩ độ] → [x, z] mét trong cảnh (gốc = góc trên-trái ảnh vệ tinh). */
export function lonLatToWorld(lon: number, lat: number): [number, number] {
    const [e, n] = lonLatToUtm48(lon, lat);
    return [e - X0, Y0 - n];
}

/** UTM zone 48N → [kinh độ, vĩ độ] (nghịch đảo của lonLatToUtm48; sai số dưới 1 cm ở vài km). */
export function utm48ToLonLat(e: number, n: number): [number, number] {
    const a = 6378137;
    const f = 1 / 298.257223563;
    const k0 = 0.9996;
    const e2 = f * (2 - f);
    const ep2 = e2 / (1 - e2);
    const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
    const lon0 = ((48 * 6 - 183) * Math.PI) / 180;
    const x = e - 500000;
    const mu = n / k0 / (a * (1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * e2 ** 3) / 256));
    const phi1 = mu + ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) + ((21 * e1 * e1) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) + ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) + ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);
    const N1 = a / Math.sqrt(1 - e2 * Math.sin(phi1) ** 2);
    const T1 = Math.tan(phi1) ** 2;
    const C1 = ep2 * Math.cos(phi1) ** 2;
    const R1 = (a * (1 - e2)) / (1 - e2 * Math.sin(phi1) ** 2) ** 1.5;
    const D = x / (N1 * k0);
    const phi = phi1 - ((N1 * Math.tan(phi1)) / R1) * ((D * D) / 2 - ((5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * D ** 4) / 24 + ((61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * D ** 6) / 720);
    const lam = lon0 + (D - ((1 + 2 * T1 + C1) * D ** 3) / 6 + ((5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * D ** 5) / 120) / Math.cos(phi1);
    return [(lam * 180) / Math.PI, (phi * 180) / Math.PI];
}
/** [x, z] mét trong cảnh → [kinh độ, vĩ độ]. */
export function worldToLonLat(x: number, z: number): [number, number] {
    return utm48ToLonLat(x + X0, Y0 - z);
}

// ---- Đọc dữ liệu ----
type Props = Record<string, unknown>;
const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);
const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const tierOf = (v: unknown): TierId => (v === 'L1' || v === 'L2' ? v : 'L0');

export const DEMO_TIERS: DemoTier[] = (simulationJson.tiers as { id: string; name: string; visual_offset_m_demo: number; color: string }[]).map((t) => ({
    id: tierOf(t.id),
    name: t.name,
    offset: t.visual_offset_m_demo,
    color: t.color,
}));
export const tierOffset = (t: TierId): number => DEMO_TIERS.find((x) => x.id === t)?.offset ?? 0;

export const DEMO_NODES: DemoNode[] = (nodesJson.features as { properties: Props; geometry: { coordinates: number[] } }[]).map((f) => {
    const [x, z] = lonLatToWorld(f.geometry.coordinates[0], f.geometry.coordinates[1]);
    return { id: str(f.properties.id), kind: str(f.properties.kind), label: str(f.properties.label), tier: tierOf(f.properties.tier_id), x, z };
});

export const DEMO_ROADS: DemoRoad[] = (roadsJson.features as { properties: Props; geometry: { coordinates: number[][] } }[]).map((f) => {
    const pts = f.geometry.coordinates.map((c) => lonLatToWorld(c[0], c[1]));
    let length = 0;
    for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    return {
        id: str(f.properties.id),
        from: str(f.properties.from),
        to: str(f.properties.to),
        fromTier: tierOf(f.properties.from_tier),
        toTier: tierOf(f.properties.to_tier),
        enabled: f.properties.enabled !== false,
        bidirectional: f.properties.bidirectional_demo !== false,
        speedKmh: num(f.properties.speed_kmh_demo, 15),
        lengthEst: num(f.properties.length_m_estimated, length),
        pts,
        length,
    };
});

export const DEMO_WORKPOINTS: DemoWorkpoint[] = (workpointsJson.features as { properties: Props }[]).map((f) => ({
    id: str(f.properties.id),
    type: str(f.properties.type) as DemoWorkpoint['type'],
    tier: tierOf(f.properties.tier_id),
    nodeId: str(f.properties.node_id),
    equipmentId: typeof f.properties.equipment_id === 'string' ? f.properties.equipment_id : undefined,
    loadingBays: num(f.properties.loading_bays_demo, 1),
    serviceSeconds: num(f.properties.service_seconds_demo, simulationJson.loading_seconds_demo),
}));

export const DEMO_EQUIPMENT: DemoEquipment[] = (equipmentJson.equipment as Props[]).map((e) => ({
    id: str(e.id),
    type: str(e.type) as EquipType,
    model: typeof e.model_demo === 'string' ? e.model_demo : undefined,
    nodeId: str(e.node_id),
    tier: e.tier_id ? tierOf(e.tier_id) : undefined,
    status: str(e.status_demo),
}));

export const DEMO_CYCLES: DemoCycle[] = (simulationJson.cycles as unknown as Props[]).map((c) => ({
    id: str(c.id),
    excavatorId: str(c.excavator_id),
    loadingNode: str(c.loading_node_id),
    dumpNode: str(c.dump_node_id),
    legs: (c.legs as Props[]).map((l) => ({
        state: str(l.state),
        from: str(l.from_node),
        to: str(l.to_node),
        nodeIds: l.node_ids as string[],
        travelSeconds: num(l.travel_seconds_demo),
    })),
}));

export const DEMO_ASSIGNMENTS: DemoAssignment[] = (simulationJson.assignments as Props[]).map((a) => ({
    truckId: str(a.truck_id),
    excavatorId: str(a.excavator_id),
    cycleId: str(a.cycle_id),
    startDelay: num(a.start_delay_seconds_demo),
    priority: num(a.priority_demo, 1),
}));

export const DEMO_PARAMS = {
    depotNode: simulationJson.default_depot_node,
    loadingSeconds: simulationJson.loading_seconds_demo,
    dumpingSeconds: simulationJson.dumping_seconds_demo,
    minGap: simulationJson.minimum_gap_m_demo,
    dumpCapacity: simulationJson.dump_service_capacity_demo,
};

export const nodeById = new Map(DEMO_NODES.map((n) => [n.id, n]));
export const roadById = new Map(DEMO_ROADS.map((r) => [r.id, r]));

/** Kiểm tra dữ liệu gói: ID không trùng, đầu mút đường khớp nút, mọi tham chiếu resolve được. Trả về danh sách lỗi (rỗng = hợp lệ). */
export function validateDemoData(): string[] {
    const err: string[] = [];
    const dup = (label: string, ids: string[]) => {
        const seen = new Set<string>();
        ids.forEach((i) => {
            if (seen.has(i)) err.push(`${label}: trùng ID ${i}`);
            seen.add(i);
        });
    };
    dup('node', DEMO_NODES.map((n) => n.id));
    dup('road', DEMO_ROADS.map((r) => r.id));
    dup('equipment', DEMO_EQUIPMENT.map((e) => e.id));
    dup('workpoint', DEMO_WORKPOINTS.map((w) => w.id));
    DEMO_ROADS.forEach((r) => {
        const a = nodeById.get(r.from);
        const b = nodeById.get(r.to);
        if (!a) err.push(`road ${r.id}: không có nút from ${r.from}`);
        if (!b) err.push(`road ${r.id}: không có nút to ${r.to}`);
        if (r.pts.length < 2) err.push(`road ${r.id}: ít hơn 2 đỉnh`);
        if (a && r.pts.length) {
            const d = Math.hypot(r.pts[0][0] - a.x, r.pts[0][1] - a.z);
            if (d > 2) err.push(`road ${r.id}: đỉnh đầu lệch nút ${r.from} ${d.toFixed(1)} m`);
        }
        if (b && r.pts.length) {
            const p = r.pts[r.pts.length - 1];
            const d = Math.hypot(p[0] - b.x, p[1] - b.z);
            if (d > 2) err.push(`road ${r.id}: đỉnh cuối lệch nút ${r.to} ${d.toFixed(1)} m`);
        }
    });
    DEMO_WORKPOINTS.forEach((w) => {
        if (!nodeById.has(w.nodeId)) err.push(`workpoint ${w.id}: node ${w.nodeId} không có`);
    });
    const eqIds = new Set(DEMO_EQUIPMENT.map((e) => e.id));
    DEMO_EQUIPMENT.forEach((e) => {
        if (!nodeById.has(e.nodeId)) err.push(`equipment ${e.id}: node ${e.nodeId} không có`);
    });
    const cycleIds = new Set(DEMO_CYCLES.map((c) => c.id));
    DEMO_CYCLES.forEach((c) => {
        if (!eqIds.has(c.excavatorId)) err.push(`cycle ${c.id}: máy xúc ${c.excavatorId} không có`);
        if (!nodeById.has(c.loadingNode)) err.push(`cycle ${c.id}: nút xúc ${c.loadingNode} không có`);
        if (!nodeById.has(c.dumpNode)) err.push(`cycle ${c.id}: nút đổ ${c.dumpNode} không có`);
        c.legs.forEach((l) => l.nodeIds.forEach((n) => !nodeById.has(n) && err.push(`cycle ${c.id}: leg ${l.state} nút ${n} không có`)));
    });
    DEMO_ASSIGNMENTS.forEach((a) => {
        if (!eqIds.has(a.truckId)) err.push(`assignment: xe ${a.truckId} không có`);
        if (!eqIds.has(a.excavatorId)) err.push(`assignment: máy xúc ${a.excavatorId} không có`);
        if (!cycleIds.has(a.cycleId)) err.push(`assignment: chu trình ${a.cycleId} không có`);
    });
    return err;
}
