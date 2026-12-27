import { DEMO_ASSIGNMENTS, DEMO_CYCLES, DEMO_EQUIPMENT, DEMO_ROADS, DEMO_WORKPOINTS, IMG_H_PX, IMG_W_PX, PX_PER_M_X, PX_PER_M_Z, lonLatToWorld, nodeById, validateDemoData } from './demoModel';
import { buildRoute, pointAt, rerouteFrom, route, segAt, shortestPath } from './demoGraph';
import { advanceSim, createDemoSim, recallToDepot, resumeShift, serviceOrder, setRoadDisabled, STEP, trucksOf } from './demoSim';

describe('dữ liệu gói demo v2', () => {
    it('hợp lệ: ID không trùng, đầu mút đường khớp nút, mọi tham chiếu resolve được', () => {
        expect(validateDemoData()).toEqual([]);
    });
    it('đủ số lượng theo gói: 12 máy xúc, 28 xe, 24 xe được phân công (2 xe / máy xúc), 12 chu trình', () => {
        expect(DEMO_EQUIPMENT.filter((e) => e.type === 'excavator')).toHaveLength(12);
        expect(DEMO_EQUIPMENT.filter((e) => e.type === 'haul_truck')).toHaveLength(28);
        expect(DEMO_ASSIGNMENTS).toHaveLength(24);
        expect(DEMO_CYCLES).toHaveLength(12);
        expect(DEMO_WORKPOINTS.filter((w) => w.type === 'loading')).toHaveLength(12);
        const per = new Map<string, number>();
        DEMO_ASSIGNMENTS.forEach((a) => per.set(a.excavatorId, (per.get(a.excavatorId) ?? 0) + 1));
        expect([...per.values()].every((n) => n === 2)).toBe(true);
    });
    it('phép chiếu WGS84 → UTM → ảnh: nút kho nằm đúng pixel (650, 280) của ảnh vệ tinh 1200×950', () => {
        const yard = nodeById.get('yard')!;
        expect(yard.x * PX_PER_M_X).toBeCloseTo(650, 0);
        expect(yard.z * PX_PER_M_Z).toBeCloseTo(280, 0);
        const [x, z] = lonLatToWorld(107.3131136, 21.0477339);
        expect(x).toBeCloseTo(yard.x, 3);
        expect(z).toBeCloseTo(yard.z, 3);
        expect(IMG_W_PX).toBe(1200);
        expect(IMG_H_PX).toBe(950);
    });
});

describe('đồ thị đường và định tuyến', () => {
    it('Dijkstra trùng các tuyến đã tính sẵn trong simulation.json (TO_LOAD / HAUL_LOADED / RETURN_EMPTY của cả 12 chu trình)', () => {
        DEMO_CYCLES.forEach((c) => {
            c.legs
                .filter((l) => l.state !== 'RETURN_DEPOT' || true)
                .forEach((l) => {
                    const p = shortestPath(l.from, l.to);
                    expect(p).not.toBeNull();
                    expect(p!.nodeIds).toEqual(l.nodeIds);
                });
        });
    });
    it('đi ngược chiều: đảo thứ tự đỉnh, cùng độ dài, đỉnh đầu/cuối đổi chỗ', () => {
        const a = route('yard', 'LP-EX-03')!;
        const b = route('LP-EX-03', 'yard')!;
        expect(b.total).toBeCloseTo(a.total, 3);
        expect(b.x[0]).toBeCloseTo(a.x[a.x.length - 1], 3);
        expect(b.z[b.z.length - 1]).toBeCloseTo(a.z[0], 3);
        expect(b.traversals.map((t) => t.edgeId)).toEqual([...a.traversals.map((t) => t.edgeId)].reverse());
        expect(b.traversals.every((t, i) => t.reverse !== a.traversals[a.traversals.length - 1 - i].reverse)).toBe(true);
    });
    it('nối các LineString: bỏ đỉnh trùng ở nút chung, chiều dài tuyến = tổng chiều dài các đường', () => {
        const p = shortestPath('yard', 'LP-EX-02')!;
        const r = buildRoute(p.nodeIds, p.traversals);
        const sum = p.traversals.reduce((s, t) => s + DEMO_ROADS.find((q) => q.id === t.edgeId)!.length, 0);
        expect(r.total).toBeCloseTo(sum, 3);
        const vertices = p.traversals.reduce((s, t) => s + DEMO_ROADS.find((q) => q.id === t.edgeId)!.pts.length, 0) - (p.traversals.length - 1);
        expect(r.x.length).toBe(vertices);
        // tuyến liên tục: không có bước nhảy lớn giữa hai đỉnh liền nhau
        for (let i = 1; i < r.x.length; i++) expect(Math.hypot(r.x[i] - r.x[i - 1], r.z[i] - r.z[i - 1])).toBeLessThan(400);
    });
    it('cạnh bị cấm: tìm đường vòng nếu có, không có thì null (NO_ROUTE) — không nối tắt', () => {
        // R14 là đường duy nhất tới điểm đổ "dump"
        expect(shortestPath('LP-EX-01', 'dump', new Set(['R14']))).toBeNull();
        // R09 (ne→north) bị cấm: yard→LP-EX-03 phải vòng qua đường khác nếu có, hoặc null; không bao giờ đi qua R09
        const p = shortestPath('yard', 'LP-EX-03', new Set(['R09']));
        if (p) expect(p.traversals.some((t) => t.edgeId === 'R09')).toBe(false);
    });
    it('pointAt: nội suy giữa các đỉnh, hướng là tiếp tuyến đơn vị', () => {
        const r = route('yard', 'north')!;
        const a = pointAt(r, 0);
        const m = pointAt(r, r.total / 2);
        const e = pointAt(r, r.total);
        expect(a.x).toBeCloseTo(r.x[0], 6);
        expect(e.z).toBeCloseTo(r.z[r.z.length - 1], 6);
        expect(Math.hypot(m.hx, m.hz)).toBeCloseTo(1, 6);
    });
    it('đổi tuyến từ nút kế tiếp hợp lệ khi một đường phía trước bị cấm', () => {
        const r = route('yard', 'LP-EX-03')!;
        const nr = rerouteFrom(r, 10, 'LP-EX-03', new Set(['R09']));
        if (nr) {
            expect(nr.traversals.some((t) => t.edgeId === 'R09')).toBe(false);
            expect(nr.x[0]).toBeCloseTo(r.x[0], 6); // phần đã đi giữ nguyên
        }
    });
});

const run = (secs: number, setup?: (s: ReturnType<typeof createDemoSim>) => void) => {
    const sim = createDemoSim();
    setup?.(sim);
    advanceSim(sim, secs);
    return sim;
};

describe('mô phỏng vận chuyển', () => {
    it('lúc đầu mọi xe đỗ kho; sau khi chạy 24 xe được phân công rời kho, 4 xe không nhận lệnh vẫn đỗ kho', () => {
        const s0 = createDemoSim();
        expect(s0.trucks.every((t) => t.state === 'PARKED')).toBe(true);
        const s = run(1500);
        const assigned = s.trucks.filter((t) => t.excId);
        expect(assigned).toHaveLength(24);
        expect(assigned.every((t) => t.state !== 'PARKED')).toBe(true);
        const idle = s.trucks.filter((t) => !t.excId);
        expect(idle).toHaveLength(4);
        expect(idle.every((t) => t.state === 'PARKED' && t.route === null)).toBe(true);
    });

    it('mỗi xe chỉ phục vụ máy xúc được phân công; chu trình nạp → chở → đổ → quay lại lặp lại (mỗi xe ≥ 2 chuyến sau 2 giờ mô phỏng)', () => {
        const s = run(7200);
        s.trucks.filter((t) => t.excId).forEach((t) => {
            expect(t.trips).toBeGreaterThanOrEqual(2);
            expect(DEMO_ASSIGNMENTS.find((a) => a.truckId === t.id)!.excavatorId).toBe(t.excId);
        });
        s.excs.forEach((e) => expect(e.loads).toBeGreaterThanOrEqual(2));
    });

    it('khoá cặp máy xúc + xe: tối đa 1 xe nạp / máy xúc, đúng xe được phân công; 1 slot đổ / điểm đổ; không xe nào bị kẹt hàng chờ vĩnh viễn', () => {
        const s = createDemoSim();
        const lastProgress = new Map<string, number>();
        for (let k = 0; k < 7200 / 5; k++) {
            advanceSim(s, 5);
            s.excs.forEach((e) => {
                const loading = s.trucks.filter((t) => t.state === 'LOADING' && t.excId === e.id);
                expect(loading.length).toBeLessThanOrEqual(1);
                expect(e.truckId).toBe(loading[0]?.id ?? null);
            });
            s.dumps.forEach((d) => {
                const dumping = s.trucks.filter((t) => t.state === 'DUMPING' && t.cycle?.dumpNode === d.node);
                expect(dumping.length).toBeLessThanOrEqual(1);
            });
            s.trucks.forEach((t) => {
                if (t.excId) lastProgress.set(t.id, Math.max(lastProgress.get(t.id) ?? 0, t.trips));
            });
        }
        expect([...lastProgress.values()].every((n) => n >= 2)).toBe(true);
    });

    it('hàng chờ FIFO tại máy xúc: thứ tự phục vụ = thứ tự tới (đang nạp trước, rồi xe gần nhất), xe chờ không chồng lên máy xúc', () => {
        const s = run(3000);
        s.excs.forEach((e) => {
            const order = serviceOrder(s, e.id);
            order.forEach((t, i) => {
                if (t.state === 'QUEUED_LOAD') {
                    const d = Math.hypot(t.x - e.x, t.z - e.z);
                    expect(d).toBeGreaterThan(15);
                    if (i > 0 && order[i - 1].state === 'QUEUED_LOAD') expect(order[i - 1].route!.total - order[i - 1].s).toBeLessThanOrEqual(t.route!.total - t.s + 0.5);
                }
            });
        });
    });

    it('giãn cách: xe cùng đoạn đường, cùng làn, cùng chiều hầu như luôn giữ ≥ ngưỡng demo (chỉ hụt thoáng qua khi nhập làn tại ngã ba); không chồng lên nhau; không nhảy vị trí', () => {
        const s = createDemoSim();
        const prev = new Map<string, [number, number]>();
        let minGap = Infinity;
        let maxJump = 0;
        let pairs = 0;
        let near = 0;
        for (let k = 0; k < 6000; k++) {
            advanceSim(s, STEP);
            s.trucks.forEach((a) => {
                const p = prev.get(a.id);
                if (p) maxJump = Math.max(maxJump, Math.hypot(a.x - p[0], a.z - p[1]));
                prev.set(a.id, [a.x, a.z]);
                if (a.state === 'PARKED') return;
                s.trucks.forEach((b) => {
                    if (a === b || b.state === 'PARKED') return;
                    if (a.hx * b.hx + a.hz * b.hz < 0.3) return;
                    if (!a.route || !b.route) return;
                    if (a.route.segRoad[segAt(a.route, a.s)] !== b.route.segRoad[segAt(b.route, b.s)]) return; // chỉ xét cùng một đoạn đường (nơi giao nhau xe cắt ngang không tính)
                    const dx = b.x - a.x;
                    const dz = b.z - a.z;
                    if (Math.abs(-dx * a.hz + dz * a.hx) > 9) return;
                    const ahead = dx * a.hx + dz * a.hz;
                    if (ahead > 0 && ahead < 60) {
                        pairs++;
                        if (ahead < 15) near++;
                        minGap = Math.min(minGap, ahead);
                    }
                });
            });
        }
        expect(minGap).toBeGreaterThan(1.5); // không chồng lên nhau
        expect(near / Math.max(1, pairs)).toBeLessThan(0.03);
        expect(maxJump).toBeLessThan(20); // quay đầu ở cuối nhánh = đổi làn ≈ 12 m, còn lại < vài m
    });

    it('giờ mô phỏng: tạm dừng (0 giây) không đổi gì; hai lần chạy cùng tham số cho cùng kết quả (xác định)', () => {
        const a = run(900);
        const snapshot = JSON.stringify(a.trucks.map((t) => [t.id, t.state, +t.x.toFixed(3), +t.z.toFixed(3)]));
        advanceSim(a, 0);
        expect(JSON.stringify(a.trucks.map((t) => [t.id, t.state, +t.x.toFixed(3), +t.z.toFixed(3)]))).toBe(snapshot);
        const b = run(900);
        expect(JSON.stringify(b.trucks.map((t) => [t.id, t.state, +t.x.toFixed(3), +t.z.toFixed(3)]))).toBe(snapshot);
    });

    it('mất đường tới điểm đổ: xe chở tải chuyển NO_ROUTE và đứng yên (không dịch chuyển), mở lại đường thì chạy tiếp', () => {
        const s = run(1500);
        setRoadDisabled(s, 'R14', true);
        advanceSim(s, 1200);
        const stuck = s.trucks.filter((t) => t.state === 'NO_ROUTE');
        expect(stuck.length).toBeGreaterThan(0);
        const pos = stuck.map((t) => [t.x, t.z]);
        advanceSim(s, 60);
        stuck.forEach((t, i) => {
            expect(t.state).toBe('NO_ROUTE');
            expect(t.x).toBeCloseTo(pos[i][0], 6);
            expect(t.z).toBeCloseTo(pos[i][1], 6);
        });
        setRoadDisabled(s, 'R14', false);
        advanceSim(s, 1500);
        expect(s.trucks.filter((t) => t.state === 'NO_ROUTE')).toHaveLength(0);
        s.trucks.filter((t) => t.excId).forEach((t) => expect(t.state).not.toBe('PARKED'));
    });

    it('hết ca: xe về kho đỗ lại (PARKED, hết tuyến); ca mới: chạy lại', () => {
        const s = run(1800);
        recallToDepot(s);
        advanceSim(s, 4000);
        s.trucks.forEach((t) => {
            expect(t.state).toBe('PARKED');
            expect(t.route).toBeNull();
        });
        resumeShift(s);
        advanceSim(s, 900);
        expect(s.trucks.filter((t) => t.excId && t.state !== 'PARKED').length).toBeGreaterThan(10);
    });

    it('chọn máy xúc: danh sách xe phục vụ gồm đúng các xe được phân công', () => {
        const s = run(1000);
        const ex = s.excs[0];
        expect(trucksOf(s, ex.id).map((t) => t.id).sort()).toEqual(DEMO_ASSIGNMENTS.filter((a) => a.excavatorId === ex.id).map((a) => a.truckId).sort());
    });

    it('máy khoan đứng yên tại điểm khoan; máy gạt chỉ đi lại trong vùng làm việc ngắn quanh nút của nó (không chạy như xe tải)', () => {
        const s = createDemoSim();
        const drill = nodeById.get('drill')!;
        const dozer = nodeById.get('dozer')!;
        let far = 0;
        for (let k = 0; k < 400; k++) {
            advanceSim(s, 5);
            expect(Math.hypot(s.drill.x - drill.x, s.drill.z - drill.z)).toBeLessThan(1);
            far = Math.max(far, Math.hypot(s.dozer.x - dozer.x, s.dozer.z - dozer.z));
        }
        expect(far).toBeLessThan(80);
        expect(far).toBeGreaterThan(5);
    });
});
