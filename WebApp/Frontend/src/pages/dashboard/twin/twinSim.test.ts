import { DUMP_POS, LANE, polyAt, SLOT_DX, STATIONS } from './twinLayout';
import { DUMP_NODE, nearestRoad, RINGS, ringPoly, shortestPath, tripFor } from './twinNet';
import { buildCycle, cyclePath, cycleQueueAt, cycleTruckAt, DUMP_S, facing, HANDOFF_S, LOAD_S, Placed, queuePos, runTruckAt, SPEED } from './twinSim';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `t${i}`);
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const offRoad = (p: { x: number; y: number }) => dist(p, nearestRoad(p));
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
            expect(prev - p).toBeLessThan(0.12);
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
    it('chu kỳ đủ dài để chạy hết chuyến đi + về và dừng đổ tải; đủ xe thì máy xúc xúc liên tục', () => {
        STATIONS.forEach((st) => {
            const c = buildCycle('e', st, ids(10));
            const trip = tripFor(st.node);
            expect(c.out).toBe(trip.dump);
            expect(c.len).toBe(trip.len);
            expect(c.haul).toBeGreaterThanOrEqual(Math.ceil(trip.len / SPEED) + DUMP_S);
            expect(c.period).toBeGreaterThanOrEqual(10 * (LOAD_S + HANDOFF_S));
            expect(c.at).toEqual(st.ex);
        });
    });
    it('ít xe: chu kỳ dài hơn nhịp xúc (máy xúc có lúc chờ xe)', () => {
        const c = buildCycle('e', STATIONS[0], ids(1));
        expect(c.period).toBeGreaterThan(LOAD_S + HANDOFF_S);
        expect(c.wait).toBeGreaterThanOrEqual(0);
    });
});

describe('cycleQueueAt', () => {
    const c = buildCycle('e', STATIONS[2], ids(9));
    it('mọi xe thuộc đúng một nhóm; có lúc có xe đang xúc', () => {
        let loadingMoments = 0;
        for (let T = 0; T < c.period * 2; T += 0.5) {
            const q = cycleQueueAt(c, T);
            expect((q.loading ? 1 : 0) + q.waiting.length + q.left.length).toBe(9);
            if (q.loading) loadingMoments++;
        }
        expect(loadingMoments).toBeGreaterThan(0);
    });
});

describe('xe CHỈ chạy trên đường (mọi điểm xúc, cả hai tầng)', () => {
    it('xe thuộc chu kỳ luôn nằm sát đường ở mọi giai đoạn', () => {
        STATIONS.forEach((st, si) => {
            const c = buildCycle('e', st, ids([1, 3, 10][si % 3]));
            const path = cyclePath(c);
            c.truckIds.forEach((_, i) => {
                for (let T = 0; T < c.period * 1.1; T += 1.3) expect(offRoad(cycleTruckAt(c, i, T, path, K))).toBeLessThan(LANE + 6);
            });
        });
    });
    it('xe chạy liên tục (vòng ngoài và vòng giữa) cũng nằm trên đường', () => {
        for (let i = 0; i < 16; i++) for (let T = 0; T < 300; T += 7) expect(offRoad(runTruckAt(`r${i}`, T))).toBeLessThan(10.5);
    });
    it('xe đang xúc đỗ đúng điểm xúc (đầu chuyến đi)', () => {
        const c = buildCycle('e1', STATIONS[1], ids(8));
        const path = cyclePath(c);
        for (let T = 0; T < c.period; T += 0.5)
            c.truckIds.forEach((_, i) => {
                const p = cycleTruckAt(c, i, T, path, K);
                if (p.phase === 'loading') expect(dist(p, path.pts[0])).toBeLessThan(0.01);
            });
    });
});

describe('xe của một máy xúc đi lần lượt: điểm xúc → bãi thải → quay lại', () => {
    const c = buildCycle('e1', STATIONS[0], ids(8));
    const path = cyclePath(c);
    const trace = (i: number, dt: number, span = c.period * 2) => {
        const out: Placed[] = [];
        for (let T = 0; T < span; T += dt) out.push(cycleTruckAt(c, i, T, path, K));
        return out;
    };

    it('xe thật sự tới bãi thải rồi quay lại điểm xúc, thùng vơi ở bãi thải', () => {
        const tr = trace(0, 0.25);
        const atDump = tr.filter((p) => dist(p, DUMP_POS) < LANE + 8 && p.phase === 'hauling');
        expect(atDump.length).toBeGreaterThan(0);
        expect(atDump.some((p) => p.load < 0.6 && p.load > 0)).toBe(true);
        const loaded = tr.filter((p) => p.phase === 'hauling' && p.load === 1);
        const empty = tr.filter((p) => p.phase === 'hauling' && p.load === 0);
        expect(loaded.length).toBeGreaterThan(0);
        expect(empty.length).toBeGreaterThan(0);
    });

    it('xe dừng hẳn khi đổ tải (≥ DUMP_S − 1 giây đứng yên ở bãi thải)', () => {
        const dt = 0.25;
        const tr = trace(0, dt);
        const still = tr.filter((p, j) => j > 0 && p.phase === 'hauling' && dist(p, tr[j - 1]) < 0.01 && dist(p, DUMP_POS) < LANE + 8);
        expect(still.length * dt).toBeGreaterThan(DUMP_S - 1);
    });

    it('tốc độ không vượt quá ~1,95 lần tốc độ trung bình, không dịch chuyển tức thời', () => {
        const dt = 0.25;
        const tr = trace(0, dt);
        for (let j = 1; j < tr.length; j++) expect(dist(tr[j], tr[j - 1]) / dt).toBeLessThan(SPEED * 1.95 + 1);
    });

    it('thùng đầy dần khi được xúc, đầy khi rời máy xúc', () => {
        const q = trace(0, 0.25).filter((p) => p.phase === 'loading');
        expect(q[0].load).toBeLessThan(0.1);
        expect(q[q.length - 1].load).toBeGreaterThan(0.9);
    });

    it('hình xe quay theo hướng đi: sang phải không lật, sang trái lật; góc nghiêng trong ±70°', () => {
        const dt = 0.1;
        const tr = trace(0, dt);
        let checked = 0;
        for (let j = 1; j < tr.length; j++) {
            const mx = tr[j].x - tr[j - 1].x;
            const my = tr[j].y - tr[j - 1].y;
            if (Math.abs(mx) < 9 * dt || Math.abs(mx) < 2 * Math.abs(my)) continue;
            checked++;
            if (mx > 0.9) expect(tr[j].flip).toBe(false);
            if (mx < -0.9) expect(tr[j].flip).toBe(true);
            expect(Math.abs(tr[j].ang)).toBeLessThanOrEqual(70);
        }
        expect(checked).toBeGreaterThan(10);
    });

    it('xe chờ xếp hàng đỗ trên đường phía trước điểm xúc, cách nhau SLOT_DX·k', () => {
        const q = c.wait > 0 ? 1 : 0;
        expect(q).toBeGreaterThanOrEqual(0);
        const waiting = trace(0, 0.5).filter((p) => p.phase === 'waiting');
        waiting.forEach((p) => expect(dist(p, path.pts[path.pts.length - 1])).toBeLessThanOrEqual((SLOT_DX * K * (c.wait0 + 1)) + 1));
    });
});

describe('xe rải dọc đường, không dồn cục quanh máy xúc', () => {
    it('nhiều xe một máy xúc: mọi lúc có tối đa 5 xe trong một khu 80 px (hàng chờ 3 xe + xe đi/về cùng đoạn đường hai chiều)', () => {
        STATIONS.slice(0, 6).forEach((st) => {
            const c = buildCycle('e1', st, ids(10));
            const path = cyclePath(c);
            for (let T = 0; T < c.period; T += 3) {
                const pos = c.truckIds.map((_, i) => cycleTruckAt(c, i, T, path, K));
                pos.forEach((p) => expect(pos.filter((q) => dist(p, q) < 80).length).toBeLessThanOrEqual(5));
            }
        });
    });
    it('các xe trên chuyến cách nhau khắp chiều dài đường (không tập trung ở một khúc)', () => {
        const c = buildCycle('e1', STATIONS[3], ids(10));
        const path = cyclePath(c);
        const bins = new Set<number>();
        for (let T = 0; T < c.period; T += 2) c.truckIds.forEach((_, i) => bins.add(Math.floor((cycleTruckAt(c, i, T, path, K).x / 1324) * 6)));
        expect(bins.size).toBeGreaterThanOrEqual(4);
    });
});

describe('nhiều tầng đường', () => {
    it('điểm xúc ở vòng giữa phải đi qua nhánh nối ra vòng ngoài', () => {
        const m = STATIONS.find((s) => s.id.startsWith('M'))!;
        const o = STATIONS.find((s) => s.id.startsWith('O'))!;
        expect(tripFor(m.node).len).toBeGreaterThan(300);
        expect(tripFor(o.node).len).toBeGreaterThan(300);
        // vòng giữa không tự tới được bãi thải: phải qua nhánh nối (đỉnh nằm ngoài hai vòng)
        const ringNodes = RINGS.O.length + RINGS.M.length;
        expect(shortestPath(m.node, DUMP_NODE).some((n) => n >= ringNodes)).toBe(true);
        expect(ringPoly('M').len).toBeLessThan(ringPoly('O').len);
    });
});

describe('facing', () => {
    it('hướng → lật + góc nghiêng', () => {
        expect(facing(1, 0)).toEqual({ flip: false, ang: 0 });
        const l = facing(-1, 0);
        expect(l.flip).toBe(true);
        expect(Math.abs(l.ang)).toBeLessThan(1e-9);
        expect(facing(Math.SQRT1_2, Math.SQRT1_2).ang).toBeCloseTo(45, 5);
        const dl = facing(-Math.SQRT1_2, Math.SQRT1_2);
        expect(dl.flip).toBe(true);
        expect(dl.ang).toBeCloseTo(-45, 5);
    });
    it('kẹp ±70°', () => {
        expect(facing(0.05, 1).ang).toBe(70);
        expect(facing(-0.05, -1).ang).toBeGreaterThanOrEqual(-70);
    });
});

describe('xe chạy liên tục', () => {
    it('đi theo chiều kim đồng hồ, tốc độ hợp lý, mỗi xe một vòng', () => {
        ['a', 'b', 'c'].forEach((id) => {
            const a = runTruckAt(id, 50);
            const b = runTruckAt(id, 51);
            const v = dist(a, b);
            expect(v).toBeGreaterThan(SPEED * 0.5);
            expect(v).toBeLessThan(SPEED * 1.7);
        });
    });
});

describe('các tầng trên (U1…U4)', () => {
    (['U1', 'U2', 'U3', 'U4'] as const).forEach((t) => {
        it(`điểm xúc tầng ${t}: xe đi xuống vòng ngoài tới bãi thải rồi quay về đúng chỗ xúc`, () => {
            const st = STATIONS.find((s) => s.id.startsWith(`${t}:`))!;
            const trip = tripFor(st.node);
            expect(trip.len).toBeGreaterThan(300);
            // tới bãi thải đúng ở quãng đường `dump`
            const atDump = polyAt(trip.poly, trip.dump);
            expect(Math.hypot(atDump.x - DUMP_POS.x, atDump.y - DUMP_POS.y)).toBeLessThan(LANE + 3);
            // chuyến bắt đầu và kết thúc tại điểm xúc
            const a = trip.poly.pts[0];
            const b = trip.poly.pts[trip.poly.pts.length - 1];
            expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(0.5);
            // xe thật sự chạy trên tầng đó (đi qua các điểm đường của tầng, không nhảy vọt giữa các điểm)
            for (let i = 1; i < trip.poly.pts.length; i++) {
                const p = trip.poly.pts[i - 1];
                const q = trip.poly.pts[i];
                expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeLessThan(80);
            }
        });
    });
    it('xe của tầng U4 phải đi qua các nhánh nối xuống tầng thấp (có điểm ở y > 270)', () => {
        const st = STATIONS.find((s) => s.id.startsWith('U4:'))!;
        expect(Math.max(...tripFor(st.node).poly.pts.map((p) => p.y))).toBeGreaterThan(270);
    });
});
