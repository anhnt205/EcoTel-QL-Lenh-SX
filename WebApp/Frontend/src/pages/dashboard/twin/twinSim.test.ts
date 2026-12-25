import { buildCycle, cyclePath, cycleQueueAt, cycleTruckAt, HANDOFF_S, HAUL_MIN_S, LAP_S, LOAD_S, queuePos, runTruckAt, SPEED } from './twinSim';
import { ROUTE_LEN, SLOT_DX, slotPos } from './twinLayout';

const AT = { x: 515, y: 351 };
const ids = (n: number) => Array.from({ length: n }, (_, i) => `t${i}`);
const K = 1.4;

describe('buildCycle', () => {
    it('đủ xe: máy xúc xúc liên tục (chu kỳ = n × (xúc + nhích)), mỗi xe chờ tối đa 2 lượt', () => {
        const c = buildCycle('e1', AT, ids(9));
        expect(c.period).toBeCloseTo(9 * (LOAD_S + HANDOFF_S), 5);
        expect(c.wait).toBeCloseTo(2 * (LOAD_S + HANDOFF_S), 5);
        expect(c.haul).toBeCloseTo(c.period - LOAD_S - c.wait, 5);
    });
    it('ít xe: đi một đoạn tối thiểu rồi quay lại, máy xúc có lúc chờ xe (chu kỳ dài hơn n × lượt)', () => {
        const c = buildCycle('e1', AT, ids(2));
        expect(c.haul).toBeGreaterThanOrEqual(HAUL_MIN_S);
        expect(c.period).toBeGreaterThan(2 * (LOAD_S + HANDOFF_S));
        expect(c.wait).toBeGreaterThanOrEqual(0);
        expect(c.period).toBeCloseTo(LOAD_S + c.haul + c.wait, 5);
    });
    it('một xe: không có hàng chờ', () => {
        const c = buildCycle('e1', AT, ids(1));
        expect(c.wait).toBe(0);
        expect(c.wait0).toBe(0);
    });
});

describe('queuePos', () => {
    it('liên tục: 0 khi tới lượt, 1 khi hết thời gian nhích, rồi tăng 1 cho mỗi lượt chờ', () => {
        expect(queuePos(0)).toBe(0);
        expect(queuePos(HANDOFF_S)).toBeCloseTo(1, 5);
        expect(queuePos(HANDOFF_S + (LOAD_S + HANDOFF_S))).toBeCloseTo(2, 5);
        expect(queuePos(HANDOFF_S / 2)).toBeCloseTo(0.5, 5);
    });
});

describe('chu kỳ máy xúc', () => {
    for (const n of [1, 2, 3, 5, 9, 14]) {
        it(`${n} xe: mỗi lúc tối đa một xe được xúc, đủ xe thì luôn có xe được xúc; mọi xe lần lượt được xúc`, () => {
            const c = buildCycle('e1', AT, ids(n));
            const seen = new Set<string>();
            let emptyAt = 0;
            for (let T = 0; T < c.period * 2; T += 0.5) {
                const q = cycleQueueAt(c, T);
                const phases = c.truckIds.map((id, i) => cycleTruckAt(c, i, T, cyclePath(c, K), K).phase);
                expect(phases.filter((p) => p === 'loading').length).toBeLessThanOrEqual(1);
                expect(phases.filter((p) => p === 'loading').length).toBe(q.loading ? 1 : 0);
                expect(phases.filter((p) => p === 'waiting').length).toBe(q.waiting.length);
                expect(phases.filter((p) => p === 'hauling').length).toBe(q.left.length);
                expect((q.loading ? 1 : 0) + q.waiting.length + q.left.length).toBe(n); // mọi xe thuộc đúng một nhóm
                if (q.loading) seen.add(q.loading);
                else emptyAt++;
            }
            expect(seen.size).toBe(n);
            if (n >= 9) expect(emptyAt * 0.5).toBeLessThan(c.period * 2 * 0.3); // đủ xe: chỉ trống lúc nhích xe (HANDOFF_S / lượt ≈ 25%)
        });
    }

    it('hàng chờ theo đúng thứ tự lượt xúc, xe chờ không đè lên xe đang được xúc', () => {
        const c = buildCycle('e1', AT, ids(9));
        const path = cyclePath(c, K);
        for (let T = 0; T < c.period; T += 1) {
            const q = cycleQueueAt(c, T);
            const loadPos = slotPos(AT, 0, K);
            q.waiting.forEach((id, r) => {
                const i = c.truckIds.indexOf(id);
                const p = cycleTruckAt(c, i, T, path, K);
                if (q.loading) expect(Math.hypot(p.x - loadPos.x, p.y - loadPos.y)).toBeGreaterThanOrEqual(SLOT_DX * K * 0.99 - 1e-6);
                if (r > 0) {
                    const prev = cycleTruckAt(c, c.truckIds.indexOf(q.waiting[r - 1]), T, path, K);
                    expect(p.x).toBeGreaterThanOrEqual(prev.x - 1e-6); // xe sau đứng xa máy xúc hơn xe trước
                }
            });
        }
    });

    it('chuyển động liên tục: không xe nào nhảy cóc giữa hai khung hình (kể cả chuyển pha), tốc độ hợp lý', () => {
        const c = buildCycle('e1', AT, ids(9));
        const path = cyclePath(c, K);
        const dt = 0.1;
        let maxStep = 0;
        c.truckIds.forEach((_, i) => {
            let prev = cycleTruckAt(c, i, 0, path, K);
            for (let T = dt; T < c.period * 2; T += dt) {
                const p = cycleTruckAt(c, i, T, path, K);
                maxStep = Math.max(maxStep, Math.hypot(p.x - prev.x, p.y - prev.y));
                prev = p;
            }
        });
        // 0.1 giây: tối đa vài px ảnh (đoạn đường dài nhất đi trong HAUL_MIN_S hoặc dài hơn, tốc độ ≤ ~2×SPEED)
        expect(maxStep).toBeLessThan(2 * SPEED * dt + 5 * K);
    });

    it('xe đi ra đường rồi quay đúng về cuối hàng chờ (điểm cuối đường = chỗ bắt đầu chờ)', () => {
        const c = buildCycle('e1', AT, ids(9));
        const path = cyclePath(c, K);
        const end = slotPos(AT, c.wait0, K);
        const last = path.pts[path.pts.length - 1];
        expect(last.x).toBeCloseTo(end.x, 5);
        expect(last.y).toBeCloseTo(end.y, 5);
        const start = slotPos(AT, 0, K);
        expect(path.pts[0].x).toBeCloseTo(start.x, 5);
    });

    it('hình xe quay mặt: chờ / được xúc đứng bên phải máy xúc, đuôi thùng hướng về gầu (không lật); đang chạy theo hướng đi', () => {
        const c = buildCycle('e1', AT, ids(3));
        const path = cyclePath(c, K);
        for (let T = 0; T < c.period; T += 0.5) {
            c.truckIds.forEach((_, i) => {
                const p = cycleTruckAt(c, i, T, path, K);
                if (p.phase === 'loading' || p.phase === 'waiting') expect(p.flip).toBe(false);
            });
        }
    });
});

describe('xe chạy liên tục', () => {
    it('chạy trọn một vòng quanh moong, bám đường, ổn định theo thời gian', () => {
        expect(LAP_S).toBeGreaterThan(30);
        expect(LAP_S).toBeLessThan(ROUTE_LEN); // sanity
        const a = runTruckAt('xe-1', 0);
        const b = runTruckAt('xe-1', 0);
        expect(a).toEqual(b);
        expect(a.phase).toBe('running');
        const c = runTruckAt('xe-1', 5);
        expect(Math.hypot(c.x - a.x, c.y - a.y)).toBeGreaterThan(20);
        expect(Math.hypot(c.x - a.x, c.y - a.y)).toBeLessThan(5 * SPEED * 1.3);
    });
    it('các xe khác nhau không chồng lên nhau và có cả hai chiều', () => {
        const flips = new Set<boolean>();
        const pos = new Set<string>();
        for (let i = 0; i < 40; i++) {
            const p = runTruckAt(`x${i}`, 12);
            flips.add(p.flip);
            pos.add(`${Math.round(p.x / 5)},${Math.round(p.y / 5)}`);
        }
        expect(flips.size).toBe(2);
        expect(pos.size).toBeGreaterThan(30);
    });
});
