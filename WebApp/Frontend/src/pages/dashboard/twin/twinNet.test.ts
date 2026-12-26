import { DUMP_NODE, DUMP_POS, LANE, NODES, nearestRoad, nodeNear, offsetRight, RINGS, ringPoly, shortestPath, tripFor } from './twinNet';
import { makePoly, polyAt } from './twinGeom';
import { STATIONS } from './twinLayout';

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const offRoad = (p: { x: number; y: number }) => dist(p, nearestRoad(p));

describe('mạng đường: hai vòng khép kín', () => {
    it('mỗi vòng đủ dày, không có bước nhảy (kể cả nối đỉnh cuối → đầu), nằm trong ảnh', () => {
        (['O', 'M'] as const).forEach((r) => {
            const pts = RINGS[r];
            expect(pts.length).toBeGreaterThan(150);
            pts.forEach((p, i) => {
                expect(dist(p, pts[(i + 1) % pts.length])).toBeLessThan(16);
                expect(p.x).toBeGreaterThan(0);
                expect(p.x).toBeLessThan(1324);
                expect(p.y).toBeGreaterThan(0);
                expect(p.y).toBeLessThan(721);
            });
            expect(ringPoly(r).len).toBeGreaterThan(1500);
        });
        expect(ringPoly('O').len).toBeGreaterThan(ringPoly('M').len); // vòng ngoài dài hơn vòng giữa
    });
    it('vòng chạy theo chiều kim đồng hồ (diện tích có dấu dương trong toạ độ màn hình)', () => {
        (['O', 'M'] as const).forEach((r) => {
            const pts = RINGS[r];
            let a = 0;
            pts.forEach((p, i) => {
                const q = pts[(i + 1) % pts.length];
                a += p.x * q.y - q.x * p.y;
            });
            expect(a).toBeGreaterThan(0);
        });
    });
});

describe('tìm đường ngắn nhất', () => {
    it('đi theo cạnh có hướng: các đỉnh liên tiếp sát nhau, đầu/cuối đúng', () => {
        const a = nodeNear({ x: 400, y: 482 }, 'M');
        const p = shortestPath(a, DUMP_NODE);
        expect(p[0]).toBe(a);
        expect(p[p.length - 1]).toBe(DUMP_NODE);
        for (let i = 1; i < p.length; i++) expect(dist(NODES[p[i]], NODES[p[i - 1]])).toBeLessThan(40);
    });
    it('từ vòng giữa ra bãi thải phải qua nhánh nối (vòng này không tự tới được bãi thải)', () => {
        const mNode = nodeNear({ x: 655, y: 371 }, 'M');
        const p = shortestPath(mNode, DUMP_NODE);
        expect(p.some((n) => n >= RINGS.O.length + RINGS.M.length)).toBe(true);
    });
    it('đường đi tới chính nó là một đỉnh', () => {
        expect(shortestPath(5, 5)).toEqual([5]);
    });
});

describe('chuyến đi điểm xúc → bãi thải → điểm xúc', () => {
    it('mọi điểm xúc: chuyến đi dài hợp lý, bãi thải ở giữa chuyến, hai đầu là chỗ đỗ xúc', () => {
        STATIONS.forEach((st) => {
            const t = tripFor(st.node);
            expect(t.len).toBeGreaterThan(300);
            expect(t.len).toBeLessThan(7000);
            expect(t.dump).toBeGreaterThan(30);
            expect(t.dump).toBeLessThan(t.len - 30);
            const start = polyAt(t.poly, 0);
            const end = polyAt(t.poly, t.len);
            expect(dist(start, end)).toBeLessThan(1);
            expect(dist(polyAt(t.poly, t.dump), DUMP_POS)).toBeLessThan(LANE + 2);
            expect(dist(start, st.pos)).toBeLessThan(LANE + 2);
        });
    });
    it('đường về của xe luôn đủ dài trước điểm xúc để xếp hàng chờ (≥ 300 px)', () => {
        STATIONS.forEach((st) => {
            const t = tripFor(st.node);
            expect(t.len - t.dump).toBeGreaterThan(300);
        });
    });
    it('mọi điểm trên chuyến đi nằm sát đường', () => {
        STATIONS.forEach((st) => {
            const t = tripFor(st.node);
            for (let d = 0; d <= t.len; d += 25) expect(offRoad(polyAt(t.poly, d))).toBeLessThan(LANE + 6);
        });
    });
    it('chuyến đi được lưu tạm (cùng một đối tượng)', () => {
        expect(tripFor(STATIONS[0].node)).toBe(tripFor(STATIONS[0].node));
    });
});

describe('offsetRight', () => {
    it('dời đúng lane px sang bên phải theo chiều chạy (toạ độ màn hình y xuống)', () => {
        const pts = Array.from({ length: 12 }, (_, i) => ({ x: i * 10, y: 0 })); // đi sang phải
        const o = offsetRight(pts, 4);
        o.forEach((p, i) => {
            expect(p.x).toBeCloseTo(pts[i].x, 6);
            expect(p.y).toBeCloseTo(4, 6); // bên phải của hướng +x là +y
        });
        expect(makePoly(o).len).toBeCloseTo(110, 3);
    });
});
