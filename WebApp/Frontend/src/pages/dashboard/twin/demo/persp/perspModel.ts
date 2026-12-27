// Mô hình dữ liệu của cảnh PHỐI CẢNH (ảnh nền Cao_Son_3D_Background 1910×823, gói v3 do chủ dự án cung cấp 2026-12-27, xem data/GOI_V3_CLAUDE.md).
// TOÀN BỘ là dữ liệu DEMO / SIMULATED trong hệ pixel của ảnh (gốc trên-trái, x sang phải, y xuống dưới). KHÔNG phải toạ độ địa lý, không có tỉ lệ mét, không dùng để điều độ.
//  - Mạng đường là bản phác của gói đã được hiệu chỉnh bám tim đường nhìn thấy trên ảnh (dò mặt đường + kiểm tra bằng mắt); các chu trình xe lấy theo excavator_id từ layout.json (không dùng edge_id của mạng GIS).
//  - Không trộn hệ toạ độ: cảnh này KHÔNG đọc kinh/vĩ độ; cảnh 3D (demo v2) vẫn dùng GeoJSON riêng.
import layoutJson from './layout.json';
import { DEMO_ASSIGNMENTS, DEMO_EQUIPMENT, DEMO_PARAMS, DEMO_TIERS, DemoEquipment, TierId } from '../demoModel';

export const IMG_W = layoutJson.image_width_px;
export const IMG_H = layoutJson.image_height_px;
export const BG_URL = '/image/twin-v3/background.jpg';

export interface PNode {
    id: string;
    x: number;
    y: number;
}
export interface PEdge {
    id: string;
    from: string;
    to: string;
    /** nhóm tầng chỉ để NHÌN (không phải cao độ đo): 'L0' | 'L1' | 'L2' | 'L0-L1' ... */
    tier: string;
    pts: [number, number][];
    length: number;
}
export interface PRoute {
    x: number[];
    y: number[];
    /** khoảng cách tích luỹ (px ảnh) tại từng đỉnh */
    cum: number[];
    total: number;
    edgeIds: string[];
    nodeIds: string[];
}
export interface PLegRef {
    edge_id: string;
    reverse: boolean;
}
export interface PCycle {
    excId: string;
    loadNode: string;
    tier: TierId;
    toLoad: PRoute; // kho → điểm xúc
    haul: PRoute; // điểm xúc → điểm đổ
    ret: PRoute; // điểm đổ → điểm xúc
    toDepot: PRoute; // điểm xúc → kho
    /** nhóm cạnh để hiển thị tuyến: đi + về */
    edgeIds: string[];
}

export const PNODES: PNode[] = layoutJson.nodes.map((n) => ({ id: n.id, x: n.xy_px[0], y: n.xy_px[1] }));
export const pnodeById = new Map(PNODES.map((n) => [n.id, n]));
export const PEDGES: PEdge[] = layoutJson.edges.map((e) => ({
    id: e.id,
    from: e.from,
    to: e.to,
    tier: e.tier_demo,
    pts: e.points_px as [number, number][],
    length: e.length_px,
}));
export const pedgeById = new Map(PEDGES.map((e) => [e.id, e]));

/** Nối các cạnh theo danh sách {edge_id, reverse} (đảo đỉnh khi reverse, bỏ đỉnh trùng ở nút chung) thành một tuyến liên tục theo polyline. */
export function buildRoute(legs: PLegRef[], startNode: string): PRoute {
    const x: number[] = [];
    const y: number[] = [];
    const edgeIds: string[] = [];
    const nodeIds: string[] = [startNode];
    let cur = startNode;
    legs.forEach((l) => {
        const e = pedgeById.get(l.edge_id);
        if (!e) throw new Error(`cạnh ${l.edge_id} không có`);
        const u = l.reverse ? e.to : e.from;
        const v = l.reverse ? e.from : e.to;
        if (u !== cur) throw new Error(`tuyến đứt tại ${l.edge_id}: đang ở ${cur}, cạnh bắt đầu ${u}`);
        const pts = l.reverse ? [...e.pts].reverse() : e.pts;
        pts.forEach((p, i) => {
            if (x.length && i === 0) return;
            x.push(p[0]);
            y.push(p[1]);
        });
        edgeIds.push(e.id);
        nodeIds.push(v);
        cur = v;
    });
    if (!x.length) {
        const n = pnodeById.get(startNode)!;
        x.push(n.x);
        y.push(n.y);
    }
    const cum = [0];
    for (let i = 1; i < x.length; i++) cum.push(cum[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]));
    return { x, y, cum, total: cum[cum.length - 1], edgeIds, nodeIds };
}

export function concatRoutes(a: PRoute, b: PRoute): PRoute {
    const x = [...a.x, ...b.x.slice(1)];
    const y = [...a.y, ...b.y.slice(1)];
    const cum = [0];
    for (let i = 1; i < x.length; i++) cum.push(cum[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]));
    return { x, y, cum, total: cum[cum.length - 1], edgeIds: [...a.edgeIds, ...b.edgeIds], nodeIds: [...a.nodeIds, ...b.nodeIds.slice(1)] };
}

export function segAt(r: PRoute, s: number): number {
    const n = r.cum.length;
    if (n < 2) return 0;
    let lo = 0;
    let hi = n - 2;
    const c = Math.min(Math.max(s, 0), r.total);
    while (lo < hi) {
        const m = (lo + hi + 1) >> 1;
        if (r.cum[m] <= c) lo = m;
        else hi = m - 1;
    }
    return lo;
}

/** Vị trí + hướng tiếp tuyến tại khoảng cách s (px) trên tuyến. */
export function pointAt(r: PRoute, s: number): { x: number; y: number; hx: number; hy: number } {
    if (r.cum.length < 2) return { x: r.x[0] ?? 0, y: r.y[0] ?? 0, hx: 1, hy: 0 };
    const i = segAt(r, s);
    const c = Math.min(Math.max(s, 0), r.total);
    const len = r.cum[i + 1] - r.cum[i] || 1;
    const t = (c - r.cum[i]) / len;
    const dx = r.x[i + 1] - r.x[i];
    const dy = r.y[i + 1] - r.y[i];
    const l = Math.hypot(dx, dy) || 1;
    return { x: r.x[i] + dx * t, y: r.y[i] + dy * t, hx: dx / l, hy: dy / l };
}

/** Khoảng cách từ điểm tới polyline của tuyến (px). */
export function distToRoute(r: PRoute, px: number, py: number): number {
    let best = Infinity;
    for (let i = 0; i + 1 < r.x.length; i++) {
        const ax = r.x[i];
        const ay = r.y[i];
        const bx = r.x[i + 1];
        const by = r.y[i + 1];
        const dx = bx - ax;
        const dy = by - ay;
        const l2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
        best = Math.min(best, Math.hypot(px - (ax + t * dx), py - (ay + t * dy)));
    }
    return best;
}

type CycleJson = {
    excavator_id: string;
    load_node: string;
    tier_demo: string;
    depot_to_load: PLegRef[];
    load_to_dump: PLegRef[];
    dump_to_load: PLegRef[];
    load_to_depot: PLegRef[];
};
const tierOf = (v: string): TierId => (v === 'L1' || v === 'L2' ? v : 'L0');

export const DEPOT = layoutJson.workpoints.depot;
export const DUMP = layoutJson.workpoints.dump;
export const DRILL_NODE = layoutJson.workpoints.drill;
export const DOZER_NODE = layoutJson.workpoints.bulldozer;

export const PCYCLES: PCycle[] = (layoutJson.cycles as unknown as CycleJson[]).map((c) => {
    const toLoad = buildRoute(c.depot_to_load, DEPOT);
    const haul = buildRoute(c.load_to_dump, c.load_node);
    const ret = buildRoute(c.dump_to_load, DUMP);
    const toDepot = buildRoute(c.load_to_depot, c.load_node);
    return { excId: c.excavator_id, loadNode: c.load_node, tier: tierOf(c.tier_demo), toLoad, haul, ret, toDepot, edgeIds: [...new Set([...toLoad.edgeIds, ...haul.edgeIds, ...ret.edgeIds])] };
});
export const cycleOf = (excId: string): PCycle | undefined => PCYCLES.find((c) => c.excId === excId);

export { DEMO_ASSIGNMENTS, DEMO_EQUIPMENT, DEMO_PARAMS, DEMO_TIERS };
export type { DemoEquipment };
export const TIER_COLOR: Record<string, string> = Object.fromEntries(DEMO_TIERS.map((t) => [t.id, t.color]));
export const TIER_NAME: Record<string, string> = Object.fromEntries(DEMO_TIERS.map((t) => [t.id, t.name]));

/** Hệ số kích thước theo chiều sâu minh hoạ: gần camera (y lớn) vẽ to hơn. */
export const depthScale = (y: number): number => 0.62 + (0.75 * y) / IMG_H;

/** Kiểm tra dữ liệu: nút/cạnh không trùng, đầu mút khớp, mọi chu trình liền mạch và nằm trong ảnh. Trả về danh sách lỗi (rỗng = hợp lệ). */
export function validatePersp(): string[] {
    const err: string[] = [];
    const seen = new Set<string>();
    PNODES.forEach((n) => {
        if (seen.has(n.id)) err.push(`nút trùng ${n.id}`);
        seen.add(n.id);
        if (n.x < 0 || n.y < 0 || n.x >= IMG_W || n.y >= IMG_H) err.push(`nút ${n.id} ngoài ảnh`);
    });
    const eseen = new Set<string>();
    PEDGES.forEach((e) => {
        if (eseen.has(e.id)) err.push(`cạnh trùng ${e.id}`);
        eseen.add(e.id);
        const a = pnodeById.get(e.from);
        const b = pnodeById.get(e.to);
        if (!a || !b) {
            err.push(`cạnh ${e.id}: thiếu nút`);
            return;
        }
        const p0 = e.pts[0];
        const p1 = e.pts[e.pts.length - 1];
        if (Math.hypot(p0[0] - a.x, p0[1] - a.y) > 2) err.push(`cạnh ${e.id}: đầu lệch nút ${e.from}`);
        if (Math.hypot(p1[0] - b.x, p1[1] - b.y) > 2) err.push(`cạnh ${e.id}: cuối lệch nút ${e.to}`);
        if (e.pts.some((p) => p[0] < 0 || p[1] < 0 || p[0] >= IMG_W || p[1] >= IMG_H)) err.push(`cạnh ${e.id}: đỉnh ngoài ảnh`);
    });
    const stations = layoutJson.stations;
    if (stations.length !== 12) err.push(`điểm xúc: ${stations.length} ≠ 12`);
    PCYCLES.forEach((c) => {
        if (c.toLoad.nodeIds[c.toLoad.nodeIds.length - 1] !== c.loadNode) err.push(`${c.excId}: tuyến tới điểm xúc không kết thúc ở ${c.loadNode}`);
        if (c.haul.nodeIds[c.haul.nodeIds.length - 1] !== DUMP) err.push(`${c.excId}: tuyến chở không kết thúc ở điểm đổ`);
        if (c.ret.nodeIds[c.ret.nodeIds.length - 1] !== c.loadNode) err.push(`${c.excId}: tuyến về không kết thúc ở điểm xúc`);
        if (c.toDepot.nodeIds[c.toDepot.nodeIds.length - 1] !== DEPOT) err.push(`${c.excId}: tuyến về kho không kết thúc ở kho`);
    });
    const eq = new Set(DEMO_EQUIPMENT.map((e) => e.id));
    DEMO_ASSIGNMENTS.forEach((a) => {
        if (!eq.has(a.truckId) || !eq.has(a.excavatorId)) err.push(`phân công ${a.truckId}→${a.excavatorId} tham chiếu thiết bị không có`);
        if (!cycleOf(a.excavatorId)) err.push(`phân công ${a.truckId}: máy xúc ${a.excavatorId} chưa có chu trình`);
    });
    return err;
}
