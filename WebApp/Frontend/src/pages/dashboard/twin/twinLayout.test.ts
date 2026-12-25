import { hash01, placeDevice, pointOnRoute, ROUTE, ROUTE_LEN, TWIN_H, TWIN_W, TwinGroup } from './twinLayout';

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
