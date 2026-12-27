import { DEMO_ASSIGNMENTS, DEMO_EQUIPMENT, DUMP, IMG_H, IMG_W, PCYCLES, PEDGES, PNODES, buildRoute, distToRoute, pedgeById, validatePersp } from './perspModel';
import { DUMP_BAYS, LANE, MIN_GAP, PSim, SPEED_EMPTY, SPEED_LOADED, advanceSim, createPerspSim, parkingSlots, recallToDepot, resumeShift, serviceOrder } from './perspSim';

describe('mạng đường phối cảnh (gói v3)', () => {
    it('dữ liệu hợp lệ: nút/cạnh/chu trình/phân công', () => {
        expect(validatePersp()).toEqual([]);
        expect(IMG_W / IMG_H).toBeCloseTo(1910 / 823, 5);
        expect(PNODES.length).toBe(35);
        expect(PEDGES.length).toBe(39);
        expect(PCYCLES.length).toBe(12);
    });
    it('12 máy xúc: 4 điểm mỗi nhóm L0/L1/L2; 24 xe được phân công + 4 xe đỗ kho', () => {
        const ex = DEMO_EQUIPMENT.filter((e) => e.type === 'excavator');
        expect(ex.length).toBe(12);
        (['L0', 'L1', 'L2'] as const).forEach((t) => expect(PCYCLES.filter((c) => c.tier === t).length).toBe(4));
        expect(DEMO_EQUIPMENT.filter((e) => e.type === 'haul_truck').length).toBe(28);
        expect(DEMO_ASSIGNMENTS.length).toBe(24);
    });
    it('tuyến đi/chở/về nối liền theo polyline, độ dài là tổng các đoạn', () => {
        PCYCLES.forEach((c) => {
            [c.toLoad, c.haul, c.ret, c.toDepot].forEach((r) => {
                for (let i = 1; i < r.x.length; i++) expect(r.cum[i]).toBeGreaterThan(r.cum[i - 1]);
                expect(r.total).toBeGreaterThan(40);
            });
            // chở = đảo chiều của về (cùng các cạnh)
            expect([...c.haul.edgeIds].reverse().join()).toBe(c.ret.edgeIds.join());
        });
    });
    it('buildRoute báo lỗi khi tuyến đứt', () => {
        expect(() => buildRoute([{ edge_id: 'P02', reverse: false }], 'yard')).toThrow();
        expect(pedgeById.get('P01')).toBeDefined();
    });
    it('bãi kho: 28 ô đỗ không trùng nhau', () => {
        const s = parkingSlots(28);
        const keys = new Set(s.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`));
        expect(keys.size).toBe(28);
    });
});

function run(sim: PSim, seconds: number, onStep?: () => void) {
    for (let i = 0; i < seconds / 0.5; i++) {
        advanceSim(sim, 0.5);
        onStep?.();
    }
}

describe('mô phỏng xe trên ảnh phối cảnh', () => {
    it('xe được phân công xuất phát, nhận tải, đổ tải; 4 xe không phân công đứng yên ở kho', () => {
        const sim = createPerspSim();
        const parked0 = sim.trucks.filter((t) => !t.excId).map((t) => [t.id, t.x, t.y]);
        expect(parked0.length).toBe(4);
        const seen = new Set<string>();
        run(sim, 900, () => sim.trucks.forEach((t) => seen.add(t.state)));
        ['TO_LOAD', 'LOADING', 'HAUL_LOADED', 'DUMPING', 'RETURN_EMPTY'].forEach((s) => expect(seen.has(s)).toBe(true));
        expect(sim.dump.dumps).toBeGreaterThan(3);
        expect(sim.excs.reduce((a, e) => a + e.loads, 0)).toBeGreaterThan(8);
        sim.trucks.filter((t) => !t.excId).forEach((t, i) => {
            expect(t.state).toBe('PARKED');
            expect(t.x).toBe(parked0[i][1]);
            expect(t.y).toBe(parked0[i][2]);
        });
    });
    it('xe luôn nằm trên tim đường (lệch tối đa một làn), không nối tắt xuyên vách', () => {
        const sim = createPerspSim();
        let worst = 0;
        run(sim, 700, () =>
            sim.trucks.forEach((t) => {
                if (!t.route || t.state === 'PARKED') return;
                // đoạn dẫn trong bãi kho nằm ngoài mạng đường: bỏ qua khi còn trong đoạn dẫn
                if (t.s < t.leadLen || t.state === 'DUMPING') return; // vị trí đổ nằm trên bãi đổ, lệch khỏi tim đường theo thiết kế
                worst = Math.max(worst, distToRoute(t.route, t.x, t.y));
            }),
        );
        expect(worst).toBeLessThan(LANE + 0.6);
    });
    it('mỗi điểm xúc chỉ nạp một xe một lúc; mỗi vị trí đổ một xe; hàng chờ FIFO', () => {
        const sim = createPerspSim();
        run(sim, 1200, () => {
            sim.excs.forEach((e) => expect(sim.trucks.filter((t) => t.state === 'LOADING' && t.excId === e.id).length).toBeLessThanOrEqual(1));
            expect(sim.trucks.filter((t) => t.state === 'DUMPING').length).toBeLessThanOrEqual(DUMP_BAYS);
            expect(new Set(sim.trucks.filter((t) => t.state === 'DUMPING').map((t) => t.bay)).size).toBe(sim.trucks.filter((t) => t.state === 'DUMPING').length); // mỗi vị trí đổ một xe
        });
        // thứ tự phục vụ: xe đang nạp đứng đầu
        sim.excs.forEach((e) => {
            const order = serviceOrder(sim, e.id);
            if (order.some((t) => t.state === 'LOADING')) expect(order[0].state).toBe('LOADING');
        });
    });
    it('xe cùng làn giữ giãn cách: chồng lên nhau (dưới 4 px) chỉ thoáng qua ở ngã ba nhập đường', () => {
        const sim = createPerspSim();
        let steps = 0;
        let overlap = 0;
        let tooClose = 0;
        run(sim, 1800, () => {
            steps++;
            const mv = sim.trucks.filter((t) => t.state !== 'PARKED' && t.state !== 'LOADING' && t.state !== 'DUMPING');
            let ov = false;
            for (let i = 0; i < mv.length; i++)
                for (let j = i + 1; j < mv.length; j++) {
                    const a = mv[i];
                    const b = mv[j];
                    if (a.hx * b.hx + a.hy * b.hy < 0.2) continue;
                    const d = Math.hypot(b.x - a.x, b.y - a.y);
                    if (d < 4) ov = true;
                    if (d < MIN_GAP * 0.6) tooClose++;
                }
            if (ov) overlap++;
        });
        expect(overlap / steps).toBeLessThan(0.02);
        expect(tooClose / steps).toBeLessThan(3); // trung bình dưới 3 cặp xe quá sát nhau mỗi bước
    });
    it('hết ca: xe về kho và đỗ; ca mới: xe xuất phát lại', () => {
        const sim = createPerspSim();
        run(sim, 400);
        recallToDepot(sim);
        run(sim, 1500);
        expect(sim.trucks.every((t) => t.state === 'PARKED')).toBe(true);
        resumeShift(sim);
        let went = false;
        run(sim, 300, () => sim.trucks.forEach((t) => (went = went || t.state === 'TO_LOAD')));
        expect(went).toBe(true);
    });
    it('xe chạy rất chậm (mắt theo dõi được): tốc độ nền <= 15 px/s', () => {
        expect(SPEED_EMPTY).toBeLessThanOrEqual(15);
        expect(SPEED_LOADED).toBeLessThanOrEqual(SPEED_EMPTY);
    });
    it('điểm đổ là một điểm chung: mọi tuyến chở kết thúc tại đó', () => {
        PCYCLES.forEach((c) => expect(c.haul.nodeIds[c.haul.nodeIds.length - 1]).toBe(DUMP));
    });
});
