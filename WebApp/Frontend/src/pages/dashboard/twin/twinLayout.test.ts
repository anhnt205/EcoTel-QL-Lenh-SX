import { hash01, makePoly, nearestRouteIndex, parkingLayout, placeDevice, pointOnRoute, polyAt, ROUTE, ROUTE_LEN, ROUTE_PATH, routeStretch, SLOT_DX, slotPos, TWIN_H, TWIN_W, TwinGroup } from './twinLayout';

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

describe('placeDevice (thiết bị đang hoạt động)', () => {
    const groups: TwinGroup[] = ['truck', 'excavator', 'drill', 'dozer'];
    it('cùng thiết bị luôn cùng chỗ; luôn nằm trong ảnh', () => {
        for (const g of groups) {
            for (let i = 0; i < 60; i++) {
                const id = `${g}-${i}`;
                const a = placeDevice(id, g);
                expect(placeDevice(id, g)).toEqual(a);
                expect(a.x).toBeGreaterThan(0);
                expect(a.x).toBeLessThan(TWIN_W);
                expect(a.y).toBeGreaterThan(0);
                expect(a.y).toBeLessThan(TWIN_H);
            }
        }
    });
    it('xe đang chạy rải khắp đường', () => {
        const xs = Array.from({ length: 80 }, (_, i) => placeDevice(`t${i}`, 'truck').x);
        expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(500);
    });
});

describe('đường chạy', () => {
    it('ROUTE_PATH khép kín và có đủ đỉnh', () => {
        expect(ROUTE_PATH.startsWith(`M ${ROUTE[0].x} ${ROUTE[0].y} L `)).toBe(true);
        expect(ROUTE_PATH.endsWith(' Z')).toBe(true);
        expect(ROUTE_PATH.split(' L ').length).toBe(ROUTE.length);
    });
    it('nearestRouteIndex trả đúng đỉnh gần nhất', () => {
        expect(nearestRouteIndex({ x: ROUTE[5].x + 3, y: ROUTE[5].y - 2 })).toBe(5);
    });
});

describe('polyline', () => {
    const poly = makePoly([
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 20 },
    ]);
    it('độ dài và điểm theo quãng đường, hướng đi theo đoạn, kẹp ở hai đầu', () => {
        expect(poly.len).toBe(30);
        expect(polyAt(poly, 0)).toMatchObject({ x: 0, y: 0, dx: 1, dy: 0 });
        expect(polyAt(poly, 5)).toMatchObject({ x: 5, y: 0, dx: 1 });
        expect(polyAt(poly, 10)).toMatchObject({ x: 10, y: 0 });
        expect(polyAt(poly, 20)).toMatchObject({ x: 10, y: 10, dx: 0, dy: 1 });
        expect(polyAt(poly, 99)).toMatchObject({ x: 10, y: 20 });
        expect(polyAt(poly, -5)).toMatchObject({ x: 0, y: 0 });
    });
    it('một điểm duy nhất không lỗi', () => {
        expect(polyAt(makePoly([{ x: 3, y: 4 }]), 7)).toMatchObject({ x: 3, y: 4, dx: 0, dy: 0 });
    });
});

describe('routeStretch', () => {
    it('đi dọc đường từ đỉnh đã cho, đủ đúng quãng, cả hai chiều', () => {
        for (const dir of [1, -1] as const) {
            const pts = routeStretch(7, dir, 400);
            expect(pts[0]).toEqual(ROUTE[7]);
            expect(makePoly(pts).len).toBeCloseTo(400, 3);
        }
    });
    it('quãng quá dài bị kẹp bằng một vòng', () => {
        expect(makePoly(routeStretch(0, 1, ROUTE_LEN * 5)).len).toBeCloseTo(ROUTE_LEN, 3);
    });
});

describe('slotPos', () => {
    it('p = 0 sát máy xúc, mỗi chỗ cách nhau theo px màn hình × k, xa dần sang phải', () => {
        const at = { x: 500, y: 350 };
        const a = slotPos(at, 0, 1.5);
        const b = slotPos(at, 1, 1.5);
        expect(a.x).toBeGreaterThan(at.x);
        expect(b.x - a.x).toBeCloseTo(SLOT_DX * 1.5, 5);
        expect(b.y).toBe(a.y);
    });
});

describe('parkingLayout', () => {
    it('ít thiết bị: hình lớn, đủ chỗ, mọi ô nằm trong khung', () => {
        const r = parkingLayout(6, 200, 90);
        expect(r.hidden).toBe(0);
        expect(r.shown).toBe(6);
        expect(r.s).toBeCloseTo(0.85, 5);
        r.pts.forEach((p) => {
            expect(p.x).toBeGreaterThan(0);
            expect(p.x).toBeLessThan(200);
            expect(p.y).toBeGreaterThan(0);
            expect(p.y).toBeLessThan(90);
        });
    });
    it('nhiều thiết bị: thu nhỏ hình cho vừa; các ô không trùng nhau', () => {
        const r = parkingLayout(40, 200, 90);
        expect(r.hidden).toBe(0);
        expect(r.s).toBeLessThan(0.85);
        expect(new Set(r.pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)).size).toBe(40);
    });
    it('quá nhiều: hết cỡ nhỏ nhất vẫn không đủ thì chỉ xếp phần đầu và báo số còn lại', () => {
        const r = parkingLayout(500, 200, 90);
        expect(r.s).toBeCloseTo(0.4, 5);
        expect(r.shown + r.hidden).toBe(500);
        expect(r.hidden).toBeGreaterThan(0);
        expect(r.pts).toHaveLength(r.shown);
    });
    it('không có thiết bị: không lỗi', () => {
        expect(parkingLayout(0, 100, 50)).toMatchObject({ shown: 0, hidden: 0, pts: [] });
    });
});
