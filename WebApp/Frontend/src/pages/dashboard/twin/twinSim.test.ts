import { LANE, projectToRoute, ROUTE_LEN, routeAt, slotPos, STATIONS } from './twinLayout';
import { buildCycle, cyclePath, cycleQueueAt, cycleTruckAt, DUMP_S, facing, HANDOFF_S, HAUL_MIN_S, LAP_S, LOAD_S, Placed, queuePos, runTruckAt, SPEED } from './twinSim';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `t${i}`);
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const offRoad = (p: { x: number; y: number }) => dist(p, routeAt(projectToRoute(p)));
const K = 1.2;

describe('queuePos (xếp hàng dừng-nhích)', () => {
    it('chỗ 0 khi tới lượt, chỗ 1 khi còn HANDOFF_S', () => {
        expect(queuePos(0)).toBe(0);
        expect(queuePos(HANDOFF_S)).toBeCloseTo(1, 6);
    });
    it('liên tục và không bao giờ tiến lùi: tau giảm → chỗ không tăng', () => {
        let prev = queuePos(200);
        for (let tau = 199.9; tau >= 0; tau -= 0.1) {
            const p = queuePos(tau);
            expect(p).toBeLessThanOrEqual(prev + 1e-9);
            expect(prev - p).toBeLessThan(0.12); // không nhảy cóc
            prev = p;
        }
    });
    it('phần lớn thời gian đỗ yên ở chỗ nguyên (xe không bò liên tục)', () => {
        let still = 0;
        let n = 0;
        for (let tau = 30; tau < 80; tau += 0.2) {
            n++;
            if (Math.abs(queuePos(tau) - Math.round(queuePos(tau))) < 1e-6) still++;
        }
        expect(still / n).toBeGreaterThan(0.5);
    });
});

describe('buildCycle', () => {
    it('đủ xe: máy xúc xúc liên tục (có hàng chờ); ít xe: chu kỳ dài hơn nhịp xúc, máy xúc có lúc chờ xe', () => {
        const many = buildCycle('e', STATIONS[0], ids(12));
        expect(many.period).toBe(12 * (LOAD_S + HANDOFF_S));
        expect(many.wait).toBeGreaterThan(0); // có xe xếp hàng
        expect(many.wait0).toBeGreaterThanOrEqual(2);
        expect(many.haul).toBeGreaterThanOrEqual(HAUL_MIN_S);
        const few = buildCycle('e', STATIONS[0], ids(1));
        expect(few.period).toBeGreaterThan(LOAD_S + HANDOFF_S); // máy xúc có lúc rỗi
        expect(few.period).toBeGreaterThanOrEqual(LOAD_S + few.haul);
        expect(few.at).toEqual(STATIONS[0].ex);
        expect(few.s0).toBe(STATIONS[0].s);
    });
    it('chu kỳ đủ dài để chạy hết một vòng và dừng đổ tải', () => {
        expect(HAUL_MIN_S).toBeGreaterThanOrEqual(Math.ceil(ROUTE_LEN / SPEED) + DUMP_S);
    });
});

describe('cycleQueueAt', () => {
    const c = buildCycle('e', STATIONS[1], ids(9));
    it('mọi xe thuộc đúng một nhóm (đang xúc / chờ / đã rời), có lúc có xe đang xúc', () => {
        let loadingMoments = 0;
        for (let T = 0; T < c.period * 2; T += 0.5) {
            const q = cycleQueueAt(c, T);
            expect((q.loading ? 1 : 0) + q.waiting.length + q.left.length).toBe(9);
            if (q.loading) loadingMoments++;
        }
        expect(loadingMoments).toBeGreaterThan(0);
    });
});

describe('xe CHỈ chạy trên đường moong', () => {
    const cycles = [buildCycle('e1', STATIONS[0], ids(10)), buildCycle('e2', STATIONS[1], ids(3)), buildCycle('e3', STATIONS[2], ids(1))];
    it('mọi giai đoạn của xe thuộc chu kỳ đều nằm sát tim đường (≤ làn + dung sai)', () => {
        cycles.forEach((c) => {
            const path = cyclePath(c, K);
            c.truckIds.forEach((_, i) => {
                for (let T = 0; T < c.period * 1.2; T += 0.7) {
                    const p = cycleTruckAt(c, i, T, path, K);
                    expect(offRoad(p)).toBeLessThan(LANE + 1.8);
                }
            });
        });
    });
    it('xe chạy liên tục cũng nằm trên đường', () => {
        for (let i = 0; i < 12; i++) for (let T = 0; T < 300; T += 7) expect(offRoad(runTruckAt(`r${i}`, T))).toBeLessThan(10.5);
    });
    it('xe vào xúc đỗ đúng chỗ xúc ngang máy xúc', () => {
        const c = cycles[0];
        const path = cyclePath(c, K);
        for (let T = 0; T < c.period; T += 0.5) {
            c.truckIds.forEach((_, i) => {
                const p = cycleTruckAt(c, i, T, path, K);
                if (p.phase === 'loading') expect(dist(p, slotPos(c.s0, 0, K))).toBeLessThan(0.01);
            });
        }
    });
});

describe('chuyển động như xe thật', () => {
    const c = buildCycle('e1', STATIONS[0], ids(8));
    const path = cyclePath(c, K);
    const trace = (i: number, dt: number) => {
        const out: Placed[] = [];
        for (let T = 0; T < c.period * 2; T += dt) out.push(cycleTruckAt(c, i, T, path, K));
        return out;
    };

    it('tốc độ không vượt quá ~1,9 lần tốc độ trung bình, không dịch chuyển tức thời', () => {
        const dt = 0.25;
        const tr = trace(0, dt);
        for (let j = 1; j < tr.length; j++) expect(dist(tr[j], tr[j - 1]) / dt).toBeLessThan(SPEED * 1.95 + 1);
    });

    it('xe dừng hẳn khi đổ tải: có lúc đứng yên giữa chặng, thùng vơi dần', () => {
        const dt = 0.25;
        const hauling = trace(0, dt).filter((p) => p.phase === 'hauling');
        const still = hauling.filter((p, j) => j > 0 && dist(p, hauling[j - 1]) < 0.01);
        expect(still.length * dt).toBeGreaterThan(DUMP_S - 1);
        const loads = hauling.map((p) => p.load);
        expect(Math.max(...loads)).toBe(1);
        expect(Math.min(...loads)).toBe(0);
    });

    it('thùng đầy dần khi được xúc, đầy khi rời máy xúc', () => {
        const q = trace(0, 0.25).filter((p) => p.phase === 'loading');
        expect(q[0].load).toBeLessThan(0.1);
        expect(q[q.length - 1].load).toBeGreaterThan(0.9);
    });

    it('hình xe quay theo hướng đi: sang phải không lật, sang trái lật; góc nghiêng trong ±70°', () => {
        const dt = 0.5;
        const tr = trace(0, dt);
        let checked = 0;
        for (let j = 1; j < tr.length; j++) {
            const mx = tr[j].x - tr[j - 1].x;
            if (Math.abs(mx) < 6 * dt) continue; // chỉ xét lúc đang chạy rõ
            checked++;
            if (mx > 4) expect(tr[j].flip).toBe(false);
            if (mx < -4) expect(tr[j].flip).toBe(true);
            expect(Math.abs(tr[j].ang)).toBeLessThanOrEqual(70);
        }
        expect(checked).toBeGreaterThan(20);
    });

    it('xe đang được xúc quay đúng hướng đường', () => {
        const loading = trace(0, 0.5).find((p) => p.phase === 'loading')!;
        const r = routeAt(c.s0);
        expect(loading.flip).toBe(facing(r.dx, r.dy).flip);
    });

    it('chạy hết vòng rồi vào hàng chờ: điểm cuối đường đi trùng chỗ chờ cuối', () => {
        const last = path.pts[path.pts.length - 1];
        expect(dist(last, slotPos(c.s0, c.wait0, K))).toBeLessThan(0.5);
    });
});

describe('facing', () => {
    it('hướng → lật + góc nghiêng', () => {
        expect(facing(1, 0)).toEqual({ flip: false, ang: 0 });
        const l = facing(-1, 0);
        expect(l.flip).toBe(true);
        expect(Math.abs(l.ang)).toBeLessThan(1e-9);
        expect(facing(Math.SQRT1_2, Math.SQRT1_2).ang).toBeCloseTo(45, 5);
        const dl = facing(-Math.SQRT1_2, Math.SQRT1_2); // đi xuống-trái: hình quay mặt trái, chúi đầu xuống → quay ngược chiều kim đồng hồ
        expect(dl.flip).toBe(true);
        expect(dl.ang).toBeCloseTo(-45, 5);
    });
    it('kẹp ±70° để hình không bị dựng đứng', () => {
        expect(facing(0.05, 1).ang).toBe(70);
        expect(facing(-0.05, -1).ang).toBeGreaterThanOrEqual(-70);
    });
});

describe('xe chạy liên tục', () => {
    it('đi theo chiều kim đồng hồ (quãng đường trên đường tăng), tốc độ hợp lý', () => {
        const adv = (id: string) => {
            const a = projectToRoute(runTruckAt(id, 50));
            const b = projectToRoute(runTruckAt(id, 51));
            return (((b - a) % ROUTE_LEN) + ROUTE_LEN) % ROUTE_LEN;
        };
        ['a', 'b', 'c'].forEach((id) => {
            expect(adv(id)).toBeGreaterThan(15);
            expect(adv(id)).toBeLessThan(50);
        });
        expect(LAP_S).toBeGreaterThan(30);
    });
});
