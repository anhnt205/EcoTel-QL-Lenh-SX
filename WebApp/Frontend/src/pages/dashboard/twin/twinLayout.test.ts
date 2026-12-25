import { hash01, loadingSlot, nearestRouteIndex, nearestRoutePoint, placeDevice, pointOnRoute, ROUTE, ROUTE_LEN, ROUTE_PATH, shuttlePath, TWIN_H, TWIN_W, TwinGroup } from './twinLayout';

describe('hash01', () => {
    it('ổn định và nằm trong [0,1)', () => {
        expect(hash01('abc')).toBe(hash01('abc'));
        for (const s of ['', 'a', '14C-001.23', 'xe 99']) {
            const v = hash01(s);
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThan(1);
        }
    });
    it('đổi salt hoặc mã cho số khác nhau', () => {
        expect(hash01('abc', 1)).not.toBe(hash01('abc', 2));
        expect(hash01('abc')).not.toBe(hash01('abd'));
    });
});

describe('pointOnRoute', () => {
    it('t = 0 là điểm đầu, vòng lặp khép kín, mọi điểm nằm trong ảnh', () => {
        expect(pointOnRoute(0)).toEqual(ROUTE[0]);
        expect(pointOnRoute(1).x).toBeCloseTo(ROUTE[0].x, 5);
        expect(pointOnRoute(-0.25)).toEqual(pointOnRoute(0.75));
        expect(ROUTE_LEN).toBeGreaterThan(1000);
        for (let t = 0; t < 1; t += 0.01) {
            const p = pointOnRoute(t);
            expect(p.x).toBeGreaterThan(0);
            expect(p.x).toBeLessThan(TWIN_W);
            expect(p.y).toBeGreaterThan(0);
            expect(p.y).toBeLessThan(TWIN_H);
        }
    });
});

describe('placeDevice', () => {
    const groups: TwinGroup[] = ['truck', 'excavator', 'drill', 'dozer'];
    it('cùng thiết bị luôn cùng chỗ; luôn nằm trong ảnh', () => {
        for (const g of groups) {
            for (const active of [true, false]) {
                for (let i = 0; i < 60; i++) {
                    const id = `${g}-${i}`;
                    const a = placeDevice(id, g, active);
                    expect(placeDevice(id, g, active)).toEqual(a);
                    expect(a.x).toBeGreaterThan(0);
                    expect(a.x).toBeLessThan(TWIN_W);
                    expect(a.y).toBeGreaterThan(0);
                    expect(a.y).toBeLessThan(TWIN_H);
                }
            }
        }
    });
    it('thiết bị không hoạt động ở bãi đỗ góc dưới trái; xe đang chạy rải khắp đường', () => {
        for (let i = 0; i < 40; i++) {
            const p = placeDevice(`x${i}`, 'excavator', false);
            expect(p.x).toBeLessThan(320);
            expect(p.y).toBeGreaterThan(540);
        }
        const xs = Array.from({ length: 80 }, (_, i) => placeDevice(`t${i}`, 'truck', true).x);
        expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(500);
    });
});

describe('đường chạy và chỗ đứng quanh máy xúc', () => {
    it('ROUTE_PATH khép kín và có đủ đỉnh', () => {
        expect(ROUTE_PATH.startsWith(`M ${ROUTE[0].x} ${ROUTE[0].y} L `)).toBe(true);
        expect(ROUTE_PATH.endsWith(' Z')).toBe(true);
        expect(ROUTE_PATH.split(' L ').length).toBe(ROUTE.length);
    });
    it('nearestRoutePoint trả đúng đỉnh gần nhất', () => {
        expect(nearestRoutePoint({ x: ROUTE[5].x + 3, y: ROUTE[5].y - 2 })).toEqual(ROUTE[5]);
    });
    it('loadingSlot: mỗi chỗ một vị trí riêng, cách máy xúc 20–40px, vòng ngoài xa hơn vòng trong', () => {
        const at = { x: 500, y: 350 };
        const pts = Array.from({ length: 12 }, (_, i) => loadingSlot(at, i));
        expect(new Set(pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)).size).toBe(12);
        pts.forEach((p) => {
            const d = Math.hypot(p.x - at.x, p.y - at.y);
            expect(d).toBeGreaterThanOrEqual(19.9);
            expect(d).toBeLessThanOrEqual(34.1);
        });
        expect(Math.hypot(pts[6].x - at.x, pts[6].y - at.y)).toBeGreaterThan(Math.hypot(pts[0].x - at.x, pts[0].y - at.y));
    });
});

describe('shuttlePath', () => {
    it('đi từ chỗ đứng, qua trọn một vòng (ROUTE.length + 1 đỉnh), về lại chỗ đứng', () => {
        const slot = { x: 500, y: 350 };
        const k = nearestRouteIndex(slot);
        const p = shuttlePath(slot, k);
        const pts = p.replace('M ', '').split(' L ');
        expect(pts).toHaveLength(1 + (ROUTE.length + 1) + 1);
        expect(pts[0]).toBe(pts[pts.length - 1]);
        expect(pts[1]).toBe(`${ROUTE[k].x} ${ROUTE[k].y}`);
        expect(pts[pts.length - 2]).toBe(`${ROUTE[k].x} ${ROUTE[k].y}`);
    });
});
