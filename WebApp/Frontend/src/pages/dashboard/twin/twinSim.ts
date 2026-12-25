// Mô phỏng theo THỜI GIAN cho màn Digital Twin (chưa có GPS nên chuyển động mang tính tượng trưng, nhưng đúng với dữ liệu điều hành):
//  - tập hợp xe và máy xúc phục vụ lấy từ lệnh trong ngày; ai đang xúc / ai chờ / ai đã rời điểm xúc là kết quả của chu kỳ dưới đây,
//    nên bảng thông tin trên bản đồ và vị trí xe luôn khớp nhau (cùng một hàm thời gian);
//  - mỗi máy xúc có một chu kỳ cho các xe của nó: vào xúc (LOAD_S) → chạy đi một đoạn trên đường vận chuyển rồi quay về (haul) → xếp hàng chờ → vào xúc.
//    Các xe lệch pha đều nhau nên máy xúc xúc lần lượt từng xe, không có hai xe cùng được xúc;
//  - xe hoạt động không thuộc máy xúc nào chạy liên tục một vòng quanh moong.
// Thời gian là giây kể từ lúc mở màn hình (simTime); hàm thuần theo T nên kiểm thử được.
import { hash01, makePoly, nearestRouteIndex, Poly, polyAt, pointOnRoute, Pt, ROUTE, ROUTE_LEN, routeStretch, slotPos } from './twinLayout';

export const LOAD_S = 12; // một xe được xúc (giây)
export const HANDOFF_S = 4; // thời gian xe tiếp theo nhích vào chỗ xúc sau khi xe trước đi
export const HAUL_MIN_S = 28; // đi một đoạn rồi quay lại tối thiểu
export const WAIT_TRUCKS = 2; // số xe chờ trong hàng khi đủ xe
export const SPEED = 40; // px ảnh / giây khi chạy trên đường
const SPACING = LOAD_S + HANDOFF_S;

export type Phase = 'loading' | 'waiting' | 'hauling' | 'running';
export interface Placed {
    x: number;
    y: number;
    /** true: hình xe quay mặt sang trái */
    flip: boolean;
    phase: Phase;
    /** mức tải trong thùng xe 0..1 (đang được xúc: đầy dần; chạy đi: đầy; quay về: rỗng) */
    load: number;
}

/** Thời gian chạy một vòng quanh moong của xe chạy liên tục (giây). */
export const LAP_S = Math.round(ROUTE_LEN / SPEED);

/** Phần thời gian (không phụ thuộc cỡ màn hình) của chu kỳ một máy xúc. */
export interface ExcavatorCycle {
    exId: string;
    at: Pt; // vị trí máy xúc trên ảnh
    truckIds: string[]; // thứ tự cố định; xe thứ i lệch pha i·period/n
    period: number;
    haul: number;
    wait: number;
    /** toạ độ hàng chờ (p) lúc bắt đầu chờ, = 0 nếu không phải chờ */
    wait0: number;
}

/** Toạ độ hàng chờ theo thời gian còn lại tới lượt xúc τ (giây): [0, HANDOFF_S] nhích từ chỗ 1 vào chỗ 0, sau đó mỗi SPACING giây lùi thêm một chỗ. */
export function queuePos(tau: number): number {
    return tau <= HANDOFF_S ? Math.max(tau, 0) / HANDOFF_S : 1 + (tau - HANDOFF_S) / SPACING;
}

export function buildCycle(exId: string, at: Pt, truckIds: string[]): ExcavatorCycle {
    const n = Math.max(truckIds.length, 1);
    const base = n * SPACING; // đủ xe: máy xúc xúc liên tục
    const waitTarget = Math.min(n - 1, WAIT_TRUCKS) * SPACING;
    const haul = Math.max(HAUL_MIN_S, base - LOAD_S - waitTarget);
    const period = Math.max(base, LOAD_S + haul); // ít xe: máy xúc có lúc chờ xe
    const wait = period - LOAD_S - haul;
    return { exId, at, truckIds, period, haul, wait, wait0: wait > 0 ? queuePos(wait) : 0 };
}

/** Phần hình học (phụ thuộc cỡ màn hình k = px ảnh / px màn hình) của chu kỳ: đường đi từ chỗ xúc ra đường vận chuyển, đi một đoạn, quay về cuối hàng chờ. */
export function cyclePath(c: ExcavatorCycle, k: number): Poly {
    const near = nearestRouteIndex(c.at);
    const dir: 1 | -1 = hash01(c.exId, 9) < 0.5 ? 1 : -1;
    const start = slotPos(c.at, 0, k);
    const end = slotPos(c.at, c.wait0, k);
    const r0 = ROUTE[near];
    const approach = Math.hypot(r0.x - start.x, r0.y - start.y) + Math.hypot(end.x - r0.x, end.y - r0.y);
    const out = Math.min(Math.max((SPEED * c.haul - approach) / 2, 40), ROUTE_LEN * 0.48);
    const fwd = routeStretch(near, dir, out);
    const back = [...fwd].reverse().slice(1);
    return makePoly([start, ...fwd, ...back, end]);
}

const mod = (a: number, m: number) => ((a % m) + m) % m;

/** Thời điểm trong chu kỳ u ∈ [0, period) của xe thứ i. */
function phaseTime(c: ExcavatorCycle, i: number, T: number): number {
    return mod(T - (i * c.period) / Math.max(c.truckIds.length, 1), c.period);
}

export function cycleTruckAt(c: ExcavatorCycle, i: number, T: number, path: Poly, k: number): Placed {
    const u = phaseTime(c, i, T);
    if (u < LOAD_S) {
        const p = slotPos(c.at, 0, k);
        return { x: p.x, y: p.y, flip: false, phase: 'loading', load: u / LOAD_S };
    }
    if (u < LOAD_S + c.haul) {
        const a = polyAt(path, ((u - LOAD_S) / c.haul) * path.len);
        return { x: a.x, y: a.y, flip: a.dx < -0.05, phase: 'hauling', load: (u - LOAD_S) / c.haul < 0.5 ? 1 : 0 };
    }
    const p = slotPos(c.at, queuePos(c.period - u), k);
    return { x: p.x, y: p.y, flip: false, phase: 'waiting', load: 0 };
}

export interface ExcavatorQueue {
    loading: string | null; // xe đang được xúc
    waiting: string[]; // xe chờ nhận tải, theo thứ tự lượt
    left: string[]; // xe đã rời điểm xúc (đang chạy đi / về)
}

export function cycleQueueAt(c: ExcavatorCycle, T: number): ExcavatorQueue {
    const q: ExcavatorQueue = { loading: null, waiting: [], left: [] };
    const wait: { id: string; tau: number }[] = [];
    c.truckIds.forEach((id, i) => {
        const u = phaseTime(c, i, T);
        if (u < LOAD_S) q.loading = id;
        else if (u < LOAD_S + c.haul) q.left.push(id);
        else wait.push({ id, tau: c.period - u });
    });
    q.waiting = wait.sort((a, b) => a.tau - b.tau).map((w) => w.id);
    return q;
}

/** Xe chạy liên tục một vòng quanh moong (không thuộc máy xúc nào): chiều và tốc độ hơi khác nhau theo từng xe. */
export function runTruckAt(id: string, T: number): Placed {
    const dir = hash01(id, 11) < 0.5 ? 1 : -1;
    const lap = LAP_S * (0.9 + 0.2 * hash01(id, 12));
    const t = mod(hash01(id, 2) + (dir * T) / lap, 1);
    const p = pointOnRoute(t);
    const q = pointOnRoute(t + dir * 0.004);
    return { x: p.x, y: p.y, flip: q.x < p.x - 0.01, phase: 'running', load: t < 0.5 ? 1 : 0 };
}

/** Đồng hồ mô phỏng: giây kể từ lúc nạp trang. Người dùng tắt hiệu ứng động của hệ điều hành → đứng yên (luôn là 0). */
const T0 = typeof performance !== 'undefined' ? performance.now() : 0;
export function simTime(): number {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return 0;
    return (performance.now() - T0) / 1000;
}
