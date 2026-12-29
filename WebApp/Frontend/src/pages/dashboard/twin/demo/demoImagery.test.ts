import { lonLatToUtm48, lonLatToWorld, utm48ToLonLat, worldToLonLat, DEMO_NODES, IMG_H_M, IMG_W_M, nodeById } from './demoModel';
import { mercatorPx, mosaicUV, planMosaic } from './demoImagery';

describe('ảnh nền Esri cho cảnh demo v2', () => {
    it('UTM 48N ↔ kinh/vĩ độ khớp nhau (sai số dưới 1 cm)', () => {
        for (const [lon, lat] of [[107.308, 21.038], [107.29, 21.02], [107.33, 21.05]]) {
            const [e, n] = lonLatToUtm48(lon, lat);
            const [lo2, la2] = utm48ToLonLat(e, n);
            expect(Math.abs(lo2 - lon) * 111000).toBeLessThan(0.01);
            expect(Math.abs(la2 - lat) * 111000).toBeLessThan(0.01);
        }
    });
    it('mét trong cảnh → kinh/vĩ độ → mét trở lại đúng điểm cũ', () => {
        DEMO_NODES.forEach((n) => {
            const [lon, lat] = worldToLonLat(n.x, n.z);
            const [x, z] = lonLatToWorld(lon, lat);
            expect(Math.abs(x - n.x)).toBeLessThan(0.05);
            expect(Math.abs(z - n.z)).toBeLessThan(0.05);
        });
    });
    it('kích thước gạch ở zoom 17 quanh 21°N ≈ 1,1 m/px', () => {
        const [lon, lat] = worldToLonLat(IMG_W_M / 2, IMG_H_M / 2);
        const [a] = mercatorPx(lon, lat, 17);
        const [b] = mercatorPx(lon + 0.001, lat, 17);
        const mPerPx = (0.001 * 111320 * Math.cos((lat * Math.PI) / 180)) / (b - a);
        expect(mPerPx).toBeGreaterThan(1.0);
        expect(mPerPx).toBeLessThan(1.2);
    });
    it('tấm ghép phủ trọn vùng: mọi nút nằm trong UV 0..1, số gạch hợp lý', () => {
        const yard = nodeById.get('yard')!;
        const r = { x0: yard.x - 1800, z0: yard.z - 1500, x1: yard.x + 1800, z1: yard.z + 1500 };
        const p = planMosaic(r);
        expect(p.cols * p.rows).toBeLessThan(400);
        DEMO_NODES.forEach((n) => {
            const [u, v] = mosaicUV(p, n.x, n.z);
            expect(u).toBeGreaterThan(0);
            expect(u).toBeLessThan(1);
            expect(v).toBeGreaterThan(0);
            expect(v).toBeLessThan(1);
        });
        // phía Bắc (z nhỏ) ở trên: v lớn hơn phía Nam
        expect(mosaicUV(p, yard.x, yard.z - 500)[1]).toBeGreaterThan(mosaicUV(p, yard.x, yard.z + 500)[1]);
        // phía Đông (x lớn) bên phải
        expect(mosaicUV(p, yard.x + 500, yard.z)[0]).toBeGreaterThan(mosaicUV(p, yard.x - 500, yard.z)[0]);
    });
});
