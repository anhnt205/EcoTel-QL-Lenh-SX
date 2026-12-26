// Mô phỏng theo THỜI GIAN cho màn Digital Twin (chưa có GPS nên chuyển động mang tính tượng trưng, nhưng đúng với dữ liệu điều hành):
//  - tập hợp xe và máy xúc phục vụ lấy từ lệnh trong ngày; ai đang xúc / ai chờ / ai đã rời điểm xúc là kết quả của chu kỳ dưới đây,
//    nên bảng thông tin trên bản đồ và vị trí xe luôn khớp nhau (cùng một hàm thời gian);
//  - MỌI xe chỉ chạy TRÊN MẠNG ĐƯỜNG trong mỏ (twinNet, làn phải). Xe của một máy xúc lần lượt: từ bãi thải chạy tới điểm xúc của máy xúc đó
//    (đường ngắn nhất qua các vòng và nhánh nối), xếp hàng vào xúc, đầy tải thì chạy ra BÃI THẢI, dừng đổ tải rồi quay lại — các xe lệch pha nhau
//    nên rải đều dọc đường chứ không dồn cục quanh máy xúc;
//  - chuyển động như xe thật: tăng tốc từ lúc rời điểm xúc / bãi thải, giảm tốc vào điểm dừng, dừng hẳn khi đổ tải, khi xúc, khi xếp hàng; xe quay theo hướng đường;
//  - xe hoạt động không thuộc máy xúc nào chạy liên tục một vòng quanh moong (mỗi xe một tốc độ riêng).
// Thời gian là giây kể từ lúc mở màn hình (simTime); hàm thuần theo T nên kiểm thử được.
import { hash01, Poly, polyAt, Pt, SLOT_DX, Station } from './twinLayout';
import { mod } from './twinGeom';
import { ringPoly, RingId, tripFor } from './twinNet';

export const LOAD_S = 12; // một xe được xúc (giây)
export const HANDOFF_S = 4; // thời gian xe tiếp theo nhích vào chỗ xúc sau khi xe trước đi
export const WAIT_TRUCKS = 2; // số xe chờ trong hàng khi đủ xe
export const SPEED = 8; // px ảnh / giây — tốc độ TRUNG BÌNH khi chạy trên đường (lúc chạy giữa đoạn nhanh hơn ~1,8 lần). Chủ dự án 2026-12-26: xe chạy chậm, nhích từng chút (trước đây 30 px/s ≈ 230 km/h theo tỉ lệ bản đồ)
export const DUMP_S = 6; // dừng đổ tải (giây)
const SPACING = LOAD_S + HANDOFF_S;

export type Phase = 'loading' | 'waiting' | 'hauling' | 'running';
export interface Placed {
    x: number;
    y: number;
    /** true: hình xe quay mặt sang trái */
    flip: boolean;
    /** độ nghiêng (độ, theo chiều kim đồng hồ) của hình xe so với phương ngang — để xe quay theo hướng đường */
    ang: number;
    phase: Phase;
    /** mức tải trong thùng xe 0..1 (đang được xúc: đầy dần; chạy tới bãi đổ: đầy; đổ xong: rỗng) */
    load: number;
}

/** Thời gian chạy một vòng quanh vòng ngoài của xe chạy liên tục (giây). */
export const LAP_S = Math.round(ringPoly('O').len / SPEED);

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth01 = (x: number) => {
    const t = clamp01(x);
    return t * t * (3 - 2 * t);
};

/** Hướng đi (dx, dy) → hình xe quay mặt trái/phải + góc nghiêng theo đường (kẹp ±70° để hình không bị lật ngược). */
export function facing(dx: number, dy: number): { flip: boolean; ang: number } {
    const flip = dx < 0;
    const ang = (flip ? Math.atan2(-dy, -dx) : Math.atan2(dy, dx)) * (180 / Math.PI);
    return { flip, ang: Math.min(70, Math.max(-70, ang)) };
}

/** Phần thời gian (không phụ thuộc cỡ màn hình) của chu kỳ một máy xúc. */
export interface ExcavatorCycle {
    exId: string;
    at: Pt; // vị trí máy xúc trên ảnh
    stNode: number; // đỉnh đường của điểm xúc (xác định chuyến đi: điểm xúc → bãi thải → điểm xúc)
    truckIds: string[]; // thứ tự cố định; xe thứ i lệch pha i·period/n
    period: number;
    haul: number;
    wait: number;
    /** toạ độ hàng chờ (p) lúc bắt đầu chờ, = 0 nếu không phải chờ */
    wait0: number;
    /** quãng đường từ điểm xúc tới bãi thải (px) và cả chuyến đi+về (px) */
    out: number;
    len: number;
}

/** Toạ độ hàng chờ theo thời gian còn lại tới lượt xúc τ (giây): [0, HANDOFF_S] nhích từ chỗ 1 vào chỗ 0 (êm đầu êm cuối); sau đó đỗ yên, mỗi SPACING giây nhích lên đúng một chỗ. */
export function queuePos(tau: number): number {
    if (tau <= HANDOFF_S) return smooth01(Math.max(tau, 0) / HANDOFF_S);
    const j = (tau - HANDOFF_S) / SPACING;
    const n = Math.floor(j);
    const f = j - n;
    return 1 + n + (f < 0.6 ? 0 : smooth01((f - 0.6) / 0.4)); // 60% thời gian đỗ yên, 40% nhích lên
}

export function buildCycle(exId: string, st: Station, truckIds: string[]): ExcavatorCycle {
    const trip = tripFor(st.node);
    const n = Math.max(truckIds.length, 1);
    const base = n * SPACING; // đủ xe: máy xúc xúc liên tục
    const waitTarget = Math.min(n - 1, WAIT_TRUCKS) * SPACING;
    const haulMin = Math.ceil(trip.len / SPEED) + DUMP_S; // chạy hết chuyến đi + về ở tốc độ trung bình, cộng dừng đổ tải
    const haul = Math.max(haulMin, base - LOAD_S - waitTarget);
    const period = Math.max(base, LOAD_S + haul); // ít xe: máy xúc có lúc chờ xe
    const wait = period - LOAD_S - haul;
    return { exId, at: st.ex, stNode: st.node, truckIds, period, haul, wait, wait0: wait > 0 ? queuePos(wait) : 0, out: trip.dump, len: trip.len };
}

/** Chuyến đi + về của xe phục vụ máy xúc này (bắt đầu và kết thúc đúng chỗ đỗ xúc; k chỉ ảnh hưởng đoạn hàng chờ ở cuối). */
export function cyclePath(c: ExcavatorCycle, _k?: number): Poly {
    return tripFor(c.stNode).poly;
}

/** Đường cong tốc độ: y ∈ [0,1] → quãng đường đã đi (0..1), vận tốc bằng 0 ở hai đầu và lớn nhất giữa chặng. */
const ease = (y: number) => {
    const t = clamp01(y);
    return t - (0.8 * Math.sin(2 * Math.PI * t)) / (2 * Math.PI);
};

/** Thời điểm trong chu kỳ u ∈ [0, period) của xe thứ i. */
function phaseTime(c: ExcavatorCycle, i: number, T: number): number {
    return mod(T - (i * c.period) / Math.max(c.truckIds.length, 1), c.period);
}

/** Hướng đi trơn của xe ở quãng d trên đường đi: lấy hai điểm trước/sau ~10 px. */
function pathHeading(path: Poly, d: number): { dx: number; dy: number } {
    const a = polyAt(path, d - 10);
    const b = polyAt(path, d + 10);
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { dx: (b.x - a.x) / l, dy: (b.y - a.y) / l };
}

export function cycleTruckAt(c: ExcavatorCycle, i: number, T: number, path: Poly, k = 1): Placed {
    const u = phaseTime(c, i, T);
    const at = (d: number, phase: Phase, load: number): Placed => {
        const a = polyAt(path, d);
        const hd = pathHeading(path, d);
        return { x: a.x, y: a.y, ...facing(hd.dx, hd.dy), phase, load };
    };
    if (u < LOAD_S) return at(0, 'loading', u / LOAD_S);
    if (u < LOAD_S + c.haul) {
        const h = u - LOAD_S;
        const tail = c.wait0 * SLOT_DX * k;
        const a = c.out;
        const b = Math.max(path.len - tail - c.out, 1);
        const travel = Math.max(c.haul - DUMP_S, 1);
        const ta = (travel * a) / (a + b); // thời gian chạy tới bãi thải; phần còn lại là chạy về — tốc độ như nhau, dư giờ thì chạy chậm lại chứ không đứng đợi ở bãi thải
        const tb = travel - ta;
        if (h < ta) return at(a * ease(h / Math.max(ta, 1e-6)), 'hauling', 1);
        if (h < ta + DUMP_S) return at(a, 'hauling', 1 - smooth01((h - ta) / DUMP_S)); // dừng đổ tải: thùng vơi dần
        return at(a + b * ease((h - ta - DUMP_S) / Math.max(tb, 1e-6)), 'hauling', 0);
    }
    return at(path.len - queuePos(c.period - u) * SLOT_DX * k, 'waiting', 0);
}

export interface ExcavatorQueue {
    loading: string | null; // xe đang được xúc
    waiting: string[]; // xe chờ nhận tải, theo thứ tự lượt
    left: string[]; // xe đã rời điểm xúc (đang chạy ra bãi thải / quay về)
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

/** Xe chạy liên tục một vòng quanh moong (không thuộc máy xúc nào): vòng ngoài hoặc vòng giữa, cùng chiều, tốc độ và làn hơi khác nhau theo từng xe. */
export function runTruckAt(id: string, T: number): Placed {
    const ring: RingId = hash01(id, 5) < 0.5 ? 'O' : 'M';
    const poly = ringPoly(ring, 4 + (hash01(id, 13) < 0.5 ? 0 : 5));
    const v = SPEED * (0.85 + 0.3 * hash01(id, 12));
    const s = mod(hash01(id, 2) * poly.len + v * T, poly.len);
    const p = polyAt(poly, s);
    const hd = pathHeading({ ...poly, len: poly.len }, s);
    const t = s / poly.len;
    const load = t < 0.45 ? 1 : t > 0.55 ? 0 : 1 - (t - 0.45) / 0.1;
    return { x: p.x, y: p.y, ...facing(hd.dx, hd.dy), phase: 'running', load };
}

/** Đồng hồ mô phỏng: giây kể từ lúc nạp trang. Người dùng tắt hiệu ứng động của hệ điều hành → đứng yên (luôn là 0). */
const T0 = typeof performance !== 'undefined' ? performance.now() : 0;
export function simTime(): number {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return 0;
    return (performance.now() - T0) / 1000;
}
