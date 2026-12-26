// MẠNG ĐƯỜNG trong mỏ: hai vòng (vòng ngoài O, vòng giữa M — chạy chiều kim đồng hồ) nối với nhau bằng các nhánh đi được cả hai chiều.
// Xe tìm đường NGẮN NHẤT theo chiều cho phép trên mạng này: từ bãi thải tới máy xúc rồi từ máy xúc về bãi thải; xe đi làn phải.
import { makePoly, P, Poly, Pt, mod } from './twinGeom';
import { ROAD_M, ROAD_O, SPUR_E, SPUR_H, SPUR_W } from './twinRoadData';

/** Lệch ngang của làn xe (px ảnh, sang phải theo chiều chạy). */
export const LANE = 4;

const toPts = (a: [number, number][]): Pt[] => a.map(([x, y]) => P(x, y));
export type RingId = 'O' | 'M';
export const RINGS: Record<RingId, Pt[]> = { O: toPts(ROAD_O), M: toPts(ROAD_M) };
const SPURS: Pt[][] = [SPUR_E, SPUR_W, SPUR_H].map(toPts);

// ---- Đồ thị: đỉnh = điểm đường; cạnh có hướng (vòng: theo chiều kim đồng hồ; nhánh: hai chiều)
export const NODES: Pt[] = [...RINGS.O, ...RINGS.M];
export const RING_OFFSET: Record<RingId, number> = { O: 0, M: RINGS.O.length };
const adj: { to: number; w: number }[][] = [];
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const edge = (a: number, b: number, both = false) => {
    const w = dist(NODES[a], NODES[b]);
    adj[a].push({ to: b, w });
    if (both) adj[b].push({ to: a, w });
};
const nearestNode = (p: Pt, upTo = NODES.length): number => {
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < upTo; i++) {
        const d = dist(NODES[i], p);
        if (d < bd) {
            bd = d;
            best = i;
        }
    }
    return best;
};
const RING_NODES = NODES.length;
NODES.forEach(() => adj.push([]));
(['O', 'M'] as RingId[]).forEach((r) => RINGS[r].forEach((_, i) => edge(RING_OFFSET[r] + i, RING_OFFSET[r] + ((i + 1) % RINGS[r].length))));
SPURS.forEach((sp) => {
    const first = NODES.length;
    sp.forEach((p) => {
        NODES.push(p);
        adj.push([]);
    });
    for (let i = 0; i < sp.length - 1; i++) edge(first + i, first + i + 1, true);
    edge(nearestNode(sp[0], RING_NODES), first, true);
    edge(first + sp.length - 1, nearestNode(sp[sp.length - 1], RING_NODES), true);
});

/** Đường đi ngắn nhất (dãy chỉ số đỉnh) từ a tới b theo chiều cho phép (Dijkstra). */
export function shortestPath(a: number, b: number): number[] {
    const n = NODES.length;
    const d = new Array<number>(n).fill(Infinity);
    const prev = new Array<number>(n).fill(-1);
    const done = new Array<boolean>(n).fill(false);
    d[a] = 0;
    for (;;) {
        let u = -1;
        for (let i = 0; i < n; i++) if (!done[i] && d[i] < Infinity && (u < 0 || d[i] < d[u])) u = i;
        if (u < 0 || u === b) break;
        done[u] = true;
        for (const e of adj[u]) if (d[u] + e.w < d[e.to]) {
            d[e.to] = d[u] + e.w;
            prev[e.to] = u;
        }
    }
    if (d[b] === Infinity) return [a];
    const out: number[] = [];
    for (let v = b; v >= 0; v = prev[v]) out.push(v);
    return out.reverse();
}

/** Dời đường sang bên phải theo chiều chạy `lane` px (hướng tại mỗi điểm lấy từ các điểm lân cận để đường trơn). `closed`: đường khép kín. */
export function offsetRight(pts: Pt[], lane: number, closed = false): Pt[] {
    const n = pts.length;
    const at = (i: number) => pts[closed ? mod(i, n) : Math.min(n - 1, Math.max(0, i))];
    return pts.map((p, i) => {
        const a = at(i - 2);
        const b = at(i + 2);
        const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        return P(p.x - ((b.y - a.y) / l) * lane, p.y + ((b.x - a.x) / l) * lane);
    });
}

/** Vòng khép kín làn phải: để xe chạy liên tục đi theo quãng đường s. */
const ringPolys = new Map<string, Poly>();
export function ringPoly(r: RingId, lane = LANE): Poly {
    const key = `${r}:${lane}`;
    const hit = ringPolys.get(key);
    if (hit) return hit;
    const pts = offsetRight(RINGS[r], lane, true);
    const poly = makePoly([...pts, pts[0]]);
    ringPolys.set(key, poly);
    return poly;
}

/** Điểm đường gần `pt` nhất (đỉnh gần nhất) + hướng đi tại đó. */
export function nearestRoad(pt: Pt): Pt & { dx: number; dy: number } {
    const i = nearestNode(pt);
    const a = NODES[i];
    const b = NODES[(adj[i][0] ?? { to: i }).to];
    const l = dist(a, b) || 1;
    return { x: a.x, y: a.y, dx: (b.x - a.x) / l, dy: (b.y - a.y) / l };
}
export const nodeNear = (pt: Pt, ring?: RingId): number => {
    if (!ring) return nearestNode(pt);
    let best = RING_OFFSET[ring];
    let bd = Infinity;
    RINGS[ring].forEach((p, i) => {
        const d = dist(p, pt);
        if (d < bd) {
            bd = d;
            best = RING_OFFSET[ring] + i;
        }
    });
    return best;
};

/** Bãi thải: điểm trên vòng ngoài, phía đông (BÃI THẢI nằm ngay cạnh). */
export const DUMP_NODE = nodeNear(P(1150, 440), 'O');
export const DUMP_POS = NODES[DUMP_NODE];

/** Chuyến đi của xe phục vụ một điểm xúc: bắt đầu ở điểm xúc → bãi thải (đường đi, xe đầy) → về lại điểm xúc (đường về, xe rỗng). Làn phải. */
export interface Trip {
    poly: Poly; // đường đi + về, kết thúc đúng chỗ xe đỗ xúc
    dump: number; // quãng đường (từ đầu) tới bãi thải
    len: number;
}
const trips = new Map<number, Trip>();
export function tripFor(stNode: number): Trip {
    const hit = trips.get(stNode);
    if (hit) return hit;
    const out = shortestPath(stNode, DUMP_NODE);
    const back = shortestPath(DUMP_NODE, stNode);
    const idx = [...out, ...back.slice(1)];
    const pts = offsetRight(idx.map((i) => NODES[i]), LANE);
    pts[pts.length - 1] = pts[0]; // chỗ đỗ xúc cuối chuyến trùng khít chỗ đỗ đầu chuyến (không giật khi xe chuyển từ chờ sang xúc)
    const poly = makePoly(pts);
    const trip = { poly, dump: poly.cum[out.length - 1], len: poly.len };
    trips.set(stNode, trip);
    return trip;
}

/** Path SVG để vẽ toàn bộ đường (hai vòng + các nhánh) bằng nét đứt. */
export const ROAD_PATH = [`M ${RINGS.O.map((p) => `${p.x} ${p.y}`).join(' L ')} Z`, `M ${RINGS.M.map((p) => `${p.x} ${p.y}`).join(' L ')} Z`, ...SPURS.map((s) => `M ${s.map((p) => `${p.x} ${p.y}`).join(' L ')}`)].join(' ');
