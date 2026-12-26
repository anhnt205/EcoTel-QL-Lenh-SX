// MẠNG ĐƯỜNG trong mỏ: hai vòng (vòng ngoài O, vòng giữa M — chạy chiều kim đồng hồ) nối với nhau bằng các nhánh đi được cả hai chiều.
// Xe tìm đường NGẮN NHẤT theo chiều cho phép trên mạng này: từ bãi thải tới máy xúc rồi từ máy xúc về bãi thải; xe đi làn phải.
import { makePoly, P, Poly, Pt, mod } from './twinGeom';
import { RAMPS, ROAD_M, ROAD_O, ROAD_U1, ROAD_U2, ROAD_U3, ROAD_U4, SPUR_E, SPUR_H, SPUR_W } from './twinRoadData';

/** Lệch ngang của làn xe (px ảnh, sang phải theo chiều chạy). */
export const LANE = 4;

const toPts = (a: [number, number][]): Pt[] => a.map(([x, y]) => P(x, y));
export type RingId = 'O' | 'M';
export const RINGS: Record<RingId, Pt[]> = { O: toPts(ROAD_O), M: toPts(ROAD_M) };
/** Các tầng bậc thang phía trên vòng ngoài (U1 thấp nhất … U4 cao nhất): đường hở, đi được cả hai chiều, nối nhau và nối xuống vòng ngoài bằng RAMPS. */
export type TierId = 'U1' | 'U2' | 'U3' | 'U4';
export const TIER_IDS: TierId[] = ['U1', 'U2', 'U3', 'U4'];
export const TIERS: Record<TierId, Pt[]> = { U1: toPts(ROAD_U1), U2: toPts(ROAD_U2), U3: toPts(ROAD_U3), U4: toPts(ROAD_U4) };
export type RoadId = RingId | TierId;
const SPURS: Pt[][] = [SPUR_E, SPUR_W, SPUR_H].map(toPts);
const RAMP_PTS: Pt[][] = RAMPS.map(toPts);

// ---- Đồ thị: đỉnh = điểm đường; cạnh có hướng (vòng: theo chiều kim đồng hồ; tầng trên và nhánh: hai chiều)
export const NODES: Pt[] = [...RINGS.O, ...RINGS.M, ...TIER_IDS.flatMap((t) => TIERS[t])];
export const RING_OFFSET: Record<RingId, number> = { O: 0, M: RINGS.O.length };
const tierStart = RINGS.O.length + RINGS.M.length;
export const ROAD_OFFSET: Record<RoadId, number> = {
    ...RING_OFFSET,
    U1: tierStart,
    U2: tierStart + TIERS.U1.length,
    U3: tierStart + TIERS.U1.length + TIERS.U2.length,
    U4: tierStart + TIERS.U1.length + TIERS.U2.length + TIERS.U3.length,
};
export const ROAD_PTS: Record<RoadId, Pt[]> = { ...RINGS, ...TIERS };
export const isRing = (r: RoadId): r is RingId => r === 'O' || r === 'M';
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
const RING_NODES = RINGS.O.length + RINGS.M.length;
const ROAD_NODES = NODES.length; // vòng + các tầng trên
NODES.forEach(() => adj.push([]));
(['O', 'M'] as RingId[]).forEach((r) => RINGS[r].forEach((_, i) => edge(RING_OFFSET[r] + i, RING_OFFSET[r] + ((i + 1) % RINGS[r].length))));
TIER_IDS.forEach((t) => {
    for (let i = 0; i < TIERS[t].length - 1; i++) edge(ROAD_OFFSET[t] + i, ROAD_OFFSET[t] + i + 1, true);
});
// Nhánh nối giữa các đường: hai đầu nối vào đỉnh gần nhất (nhánh vòng–vòng chỉ nối vào các vòng; nhánh giữa các tầng nối vào vòng + tầng)
const addSpur = (sp: Pt[], upTo: number) => {
    const first = NODES.length;
    sp.forEach((p) => {
        NODES.push(p);
        adj.push([]);
    });
    for (let i = 0; i < sp.length - 1; i++) edge(first + i, first + i + 1, true);
    edge(nearestNode(sp[0], upTo), first, true);
    edge(first + sp.length - 1, nearestNode(sp[sp.length - 1], upTo), true);
};
SPURS.forEach((sp) => addSpur(sp, RING_NODES));
RAMP_PTS.forEach((sp) => addSpur(sp, ROAD_NODES));

/** Các cạnh (không hướng, mỗi cạnh một lần) của mạng đường — để nắn địa hình cho xe chạy trên mặt đường (twinTerrain). */
export const ROAD_EDGES: [number, number][] = (() => {
    const seen = new Set<string>();
    const out: [number, number][] = [];
    adj.forEach((list, a) =>
        list.forEach((e) => {
            const k = a < e.to ? `${a}-${e.to}` : `${e.to}-${a}`;
            if (!seen.has(k)) {
                seen.add(k);
                out.push([a, e.to]);
            }
        }),
    );
    return out;
})();

/** Các đường (đa tuyến tim đường) để vẽ mặt đường 3D: hai vòng khép kín, các tầng, nhánh nối và dốc. */
export const ROAD_LINES: { pts: Pt[]; closed: boolean }[] = [
    { pts: RINGS.O, closed: true },
    { pts: RINGS.M, closed: true },
    ...TIER_IDS.map((t) => ({ pts: TIERS[t], closed: false })),
    ...SPURS.map((pts) => ({ pts, closed: false })),
    ...RAMP_PTS.map((pts) => ({ pts, closed: false })),
];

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
export const nodeNear = (pt: Pt, road?: RoadId): number => {
    if (!road) return nearestNode(pt);
    let best = ROAD_OFFSET[road];
    let bd = Infinity;
    ROAD_PTS[road].forEach((p, i) => {
        const d = dist(p, pt);
        if (d < bd) {
            bd = d;
            best = ROAD_OFFSET[road] + i;
        }
    });
    return best;
};

/** Bãi thải: điểm trên vòng ngoài, phía đông moong (bãi thải đất đá thật nằm ngay cạnh, xem ảnh vệ tinh). */
export const DUMP_NODE = nodeNear(P(1235, 470), 'O');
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

/** Path SVG để vẽ toàn bộ đường (hai vòng, các tầng trên và các nhánh) bằng nét đứt. */
export const ROAD_PATH = [`M ${RINGS.O.map((p) => `${p.x} ${p.y}`).join(' L ')} Z`, `M ${RINGS.M.map((p) => `${p.x} ${p.y}`).join(' L ')} Z`, ...SPURS.map((s) => `M ${s.map((p) => `${p.x} ${p.y}`).join(' L ')}`), ...TIER_IDS.map((t) => `M ${TIERS[t].map((p) => `${p.x} ${p.y}`).join(' L ')}`), ...RAMP_PTS.map((s) => `M ${s.map((p) => `${p.x} ${p.y}`).join(' L ')}`)].join(' ');
