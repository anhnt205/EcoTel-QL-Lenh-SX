import { assignStations, hash01, laneAt, LANE, makePoly, placeDevice, pointOnRoute, polyAt, projectToRoute, ROUTE, ROUTE_LEN, routeAt, routeRun, SLOT_DX, slotPos, STATIONS, TWIN_H, TWIN_W } from './twinLayout';

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
/** khoảng cách từ điểm tới đường moong (tim đường) */
const offRoad = (p: { x: number; y: number }) => dist(p, routeAt(projectToRoute(p)));

describe('hash01', () => {
    it('ổn định và nằm trong [0,1)', () => {
        for (let i = 0; i < 200; i++) {
            const v = hash01(`id-${i}`, i % 7);
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThan(1);
            expect(hash01(`id-${i}`, i % 7)).toBe(v);
        }
    });
});

describe('makePoly / polyAt', () => {
    const poly = makePoly([
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
    ]);
    it('độ dài và điểm giữa đoạn', () => {
        expect(poly.len).toBe(20);
        const a = polyAt(poly, 5);
        expect([a.x, a.y, a.dx, a.dy]).toEqual([5, 0, 1, 0]);
        const b = polyAt(poly, 15);
        expect([b.x, b.y, b.dx, b.dy]).toEqual([10, 5, 0, 1]);
    });
    it('kẹp ngoài đầu/cuối', () => {
        expect(polyAt(poly, -5).x).toBe(0);
        expect(polyAt(poly, 99).y).toBe(10);
    });
});

describe('đường moong (ROUTE)', () => {
    it('khép kín, đủ dày, không có bước nhảy', () => {
        expect(ROUTE.length).toBeGreaterThan(150);
        expect(ROUTE_LEN).toBeGreaterThan(1500);
        expect(ROUTE_LEN).toBeLessThan(2400);
        ROUTE.forEach((p, i) => {
            const q = ROUTE[(i + 1) % ROUTE.length];
            expect(dist(p, q)).toBeLessThan(16); // kể cả đoạn nối đỉnh cuối → đỉnh đầu
            expect(p.x).toBeGreaterThan(0);
            expect(p.x).toBeLessThan(TWIN_W);
            expect(p.y).toBeGreaterThan(0);
            expect(p.y).toBeLessThan(TWIN_H);
        });
    });

    it('routeAt quấn vòng, hướng là vector đơn vị', () => {
        expect(dist(routeAt(0), routeAt(ROUTE_LEN))).toBeLessThan(0.01);
        expect(dist(routeAt(-50), routeAt(ROUTE_LEN - 50))).toBeLessThan(0.01);
        for (let s = 0; s < ROUTE_LEN; s += 37) {
            const r = routeAt(s);
            expect(Math.hypot(r.dx, r.dy)).toBeCloseTo(1, 3);
        }
    });

    it('pointOnRoute(t) = routeAt(t · chiều dài)', () => {
        expect(dist(pointOnRoute(0.25), routeAt(0.25 * ROUTE_LEN))).toBeLessThan(0.01);
    });

    it('projectToRoute là nghịch đảo của routeAt', () => {
        for (let s = 5; s < ROUTE_LEN - 5; s += 53) expect(Math.abs(projectToRoute(routeAt(s)) - s)).toBeLessThan(1.5);
    });
});

describe('làn xe và đường chạy', () => {
    it('laneAt lệch đúng LANE px sang bên phải chiều chạy', () => {
        for (let s = 0; s < ROUTE_LEN; s += 61) {
            const r = routeAt(s);
            const l = laneAt(s);
            expect(dist(r, l)).toBeCloseTo(LANE, 3);
            // phải của (dx,dy) trong toạ độ màn hình (y xuống) = (-dy, dx)
            expect((l.x - r.x) * -r.dy + (l.y - r.y) * r.dx).toBeCloseTo(LANE, 3);
        }
    });

    it('routeRun bắt đầu ở s0, dài đúng dist và luôn bám làn', () => {
        const run = routeRun(300, 500);
        expect(Math.abs(run.len - 500)).toBeLessThan(8); // làn lệch nên dài ngắn hơn tim đường chút ít
        expect(dist(run.pts[0], laneAt(300))).toBeLessThan(0.01);
        expect(dist(run.pts[run.pts.length - 1], laneAt(800))).toBeLessThan(0.01);
        run.pts.forEach((p) => expect(offRoad(p)).toBeLessThan(LANE + 1.5));
    });

    it('slotPos: chỗ 0 ngay tại điểm xúc, chỗ p lùi p·SLOT_DX·k trên đường', () => {
        const s0 = STATIONS[0].s;
        const k = 1.3;
        expect(dist(slotPos(s0, 0, k), laneAt(s0))).toBeLessThan(0.01);
        const p3 = slotPos(s0, 3, k);
        expect(dist(p3, laneAt(s0 - 3 * SLOT_DX * k))).toBeLessThan(0.01);
        expect(offRoad(p3)).toBeLessThan(LANE + 1.5);
    });
});

describe('điểm xúc và máy xúc', () => {
    it('máy xúc đứng cạnh đường, lệch về phía lòng moong; điểm xúc cách nhau đủ xa', () => {
        const center = { x: 640, y: 450 };
        STATIONS.forEach((st) => {
            const r = routeAt(st.s);
            expect(dist(st.ex, r)).toBeGreaterThan(18);
            expect(dist(st.ex, r)).toBeLessThan(24);
            expect(dist(st.ex, center)).toBeLessThan(dist(r, center)); // gần tâm moong hơn điểm trên đường
        });
        for (let i = 0; i < STATIONS.length; i++)
            for (let j = i + 1; j < STATIONS.length; j++) {
                const d = Math.abs(STATIONS[i].s - STATIONS[j].s);
                expect(Math.min(d, ROUTE_LEN - d)).toBeGreaterThan(80);
            }
    });

    it('assignStations: mỗi máy một điểm, ổn định, không phụ thuộc thứ tự đầu vào', () => {
        const ids = ['e1', 'e2', 'e3', 'e4', 'e5'];
        const a = assignStations(ids);
        const b = assignStations([...ids].reverse());
        const pos = new Set<string>();
        ids.forEach((id) => {
            expect(a.get(id)).toEqual(b.get(id));
            pos.add(`${a.get(id)!.s.toFixed(1)}`);
        });
        expect(pos.size).toBe(5);
    });

    it('nhiều máy hơn số điểm xúc: vẫn không có hai máy trùng chỗ', () => {
        const ids = Array.from({ length: 14 }, (_, i) => `ex${i}`);
        const m = assignStations(ids);
        const seen = new Set(ids.map((id) => `${m.get(id)!.ex.x.toFixed(0)},${m.get(id)!.ex.y.toFixed(0)}`));
        expect(seen.size).toBe(14);
    });
});

describe('placeDevice', () => {
    it('xe tải nằm trên đường moong', () => {
        for (let i = 0; i < 60; i++) expect(offRoad(placeDevice(`t${i}`, 'truck'))).toBeLessThan(1.5);
    });
    it('máy khoan / máy gạt: ổn định, ở khu làm việc của nhóm', () => {
        const a = placeDevice('d1', 'drill');
        expect(placeDevice('d1', 'drill')).toEqual(a);
        expect(a.y).toBeLessThan(300);
        expect(placeDevice('z1', 'dozer').x).toBeGreaterThan(1000);
    });
});
