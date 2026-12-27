// Đồ thị đường của cảnh demo v2: Dijkstra theo thời gian đi (length_m_estimated / tốc độ), nối các LineString theo edge_traversals.
// Không có đường → trả null (xe chuyển NO_ROUTE), TUYỆT ĐỐI không nối tắt bằng đường thẳng / bay xuyên địa hình.
import { DEMO_NODES, DEMO_ROADS, DemoRoad, roadById } from './demoModel';

export interface Traversal {
    edgeId: string;
    reverse: boolean;
}
export interface PathResult {
    nodeIds: string[];
    traversals: Traversal[];
    /** tổng thời gian đi ước tính theo đồ thị (s) */
    seconds: number;
}
export interface Route {
    nodeIds: string[];
    traversals: Traversal[];
    x: number[];
    z: number[];
    /** khoảng cách tích luỹ tại từng đỉnh (m); cum[0] = 0 */
    cum: number[];
    total: number;
    /** đường (id) và tốc độ (m/s) của đoạn i (từ đỉnh i tới i+1) */
    segRoad: string[];
    segSpeed: number[];
    /** khoảng cách tích luỹ tại từng nút của đường đi (song song nodeIds) */
    nodeS: number[];
}

interface Edge {
    road: DemoRoad;
    to: string;
    reverse: boolean;
    cost: number;
}

const edgeCost = (r: DemoRoad) => r.lengthEst / (Math.max(1, r.speedKmh) / 3.6);

function adjacency(disabled?: ReadonlySet<string>): Map<string, Edge[]> {
    const adj = new Map<string, Edge[]>();
    DEMO_NODES.forEach((n) => adj.set(n.id, []));
    DEMO_ROADS.forEach((r) => {
        if (!r.enabled || disabled?.has(r.id)) return; // cấm đi qua cạnh disabled
        adj.get(r.from)?.push({ road: r, to: r.to, reverse: false, cost: edgeCost(r) });
        if (r.bidirectional) adj.get(r.to)?.push({ road: r, to: r.from, reverse: true, cost: edgeCost(r) });
    });
    return adj;
}

/** Dijkstra từ nút nguồn tới nút đích. null nếu không có đường (NO_ROUTE). */
export function shortestPath(from: string, to: string, disabled?: ReadonlySet<string>): PathResult | null {
    if (!DEMO_NODES.some((n) => n.id === from) || !DEMO_NODES.some((n) => n.id === to)) return null;
    if (from === to) return { nodeIds: [from], traversals: [], seconds: 0 };
    const adj = adjacency(disabled);
    const dist = new Map<string, number>([[from, 0]]);
    const prev = new Map<string, { node: string; edge: Edge }>();
    const done = new Set<string>();
    for (;;) {
        let u: string | null = null;
        let best = Infinity;
        dist.forEach((d, k) => {
            if (!done.has(k) && d < best) {
                best = d;
                u = k;
            }
        });
        if (u === null) return null;
        if (u === to) break;
        done.add(u);
        (adj.get(u) ?? []).forEach((e) => {
            const nd = best + e.cost;
            if (nd < (dist.get(e.to) ?? Infinity)) {
                dist.set(e.to, nd);
                prev.set(e.to, { node: u as string, edge: e });
            }
        });
    }
    const nodeIds = [to];
    const traversals: Traversal[] = [];
    for (let cur = to; cur !== from; ) {
        const p = prev.get(cur)!;
        traversals.unshift({ edgeId: p.edge.road.id, reverse: p.edge.reverse });
        nodeIds.unshift(p.node);
        cur = p.node;
    }
    return { nodeIds, traversals, seconds: dist.get(to)! };
}

/** Nối các LineString theo edge_traversals (đảo đỉnh khi reverse, bỏ đỉnh trùng ở nút chung) thành một tuyến liên tục. */
export function buildRoute(nodeIds: string[], traversals: Traversal[]): Route {
    const x: number[] = [];
    const z: number[] = [];
    const segRoad: string[] = [];
    const segSpeed: number[] = [];
    const nodeVertex: number[] = [0]; // chỉ số đỉnh của từng nút
    traversals.forEach((t) => {
        const r = roadById.get(t.edgeId)!;
        const pts = t.reverse ? [...r.pts].reverse() : r.pts;
        pts.forEach((p, i) => {
            if (x.length && i === 0) return; // đỉnh đầu trùng nút chung với đoạn trước
            if (x.length) {
                segRoad.push(r.id);
                segSpeed.push(r.speedKmh / 3.6);
            }
            x.push(p[0]);
            z.push(p[1]);
        });
        nodeVertex.push(x.length - 1);
    });
    if (!x.length) {
        // tuyến rỗng (nguồn = đích): một đỉnh tại nút
        const n = DEMO_NODES.find((q) => q.id === nodeIds[0]);
        if (n) {
            x.push(n.x);
            z.push(n.z);
        }
    }
    const cum = [0];
    for (let i = 1; i < x.length; i++) cum.push(cum[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]));
    return { nodeIds, traversals, x, z, cum, total: cum[cum.length - 1], segRoad, segSpeed, nodeS: nodeVertex.map((v) => cum[v]) };
}

export function route(from: string, to: string, disabled?: ReadonlySet<string>): Route | null {
    const p = shortestPath(from, to, disabled);
    return p ? buildRoute(p.nodeIds, p.traversals) : null;
}

/** Chỉ số đoạn chứa khoảng cách s (0..n-2). */
export function segAt(r: Route, s: number): number {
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

/** Vị trí + hướng tiếp tuyến (vector đơn vị) tại khoảng cách s trên tuyến. */
export function pointAt(r: Route, s: number): { x: number; z: number; hx: number; hz: number } {
    if (r.cum.length < 2) return { x: r.x[0] ?? 0, z: r.z[0] ?? 0, hx: 1, hz: 0 };
    const i = segAt(r, s);
    const c = Math.min(Math.max(s, 0), r.total);
    const len = r.cum[i + 1] - r.cum[i] || 1;
    const t = (c - r.cum[i]) / len;
    const dx = r.x[i + 1] - r.x[i];
    const dz = r.z[i + 1] - r.z[i];
    const l = Math.hypot(dx, dz) || 1;
    return { x: r.x[i] + dx * t, z: r.z[i] + dz * t, hx: dx / l, hz: dz / l };
}

/** Tuyến từ khoảng cách s tới hết tuyến, tính từ NÚT KẾ TIẾP (dùng khi đổi lệnh/cấm đường: giữ phần đã đi tới nút kế tiếp rồi tìm lại). */
export function nextNodeIndex(r: Route, s: number): number {
    for (let i = 0; i < r.nodeS.length; i++) if (r.nodeS[i] >= s - 1e-6) return i;
    return r.nodeS.length - 1;
}

/** Tuyến mới: giữ phần tuyến cũ tới nút kế tiếp hợp lệ rồi đi tiếp tới đích theo đường tìm lại (tránh các cạnh bị cấm). null nếu không còn đường. */
export function rerouteFrom(r: Route, s: number, dest: string, disabled: ReadonlySet<string>): Route | null {
    const i = nextNodeIndex(r, s);
    const head = r.traversals.slice(0, i);
    // phần đã/đang đi (tới nút i) mà chứa cạnh bị cấm ở phía trước vị trí hiện tại: không hợp lệ → thử từ nút trước đó không khả thi, bỏ
    const tail = shortestPath(r.nodeIds[i], dest, disabled);
    if (!tail) return null;
    const trav = [...head, ...tail.traversals];
    const nodes = [...r.nodeIds.slice(0, i), ...tail.nodeIds];
    return buildRoute(nodes, trav);
}
