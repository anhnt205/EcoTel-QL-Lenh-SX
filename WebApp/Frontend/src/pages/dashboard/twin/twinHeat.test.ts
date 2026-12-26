import { buildHeat, HEAT_FULL, HEAT_GH, HEAT_GW, HEAT_STEP, heatPixels } from './twinHeat';

describe('twinHeat', () => {
    it('không có thiết bị → toàn bộ trong suốt', () => {
        const px = heatPixels(buildHeat([]));
        expect(px.every((v) => v === 0)).toBe(true);
    });

    it('nóng nhất đúng chỗ thiết bị và giảm dần ra xa', () => {
        const g = buildHeat([{ x: 400, y: 300, w: 3 }]);
        const at = (x: number, y: number) => g[Math.round(y / HEAT_STEP) * HEAT_GW + Math.round(x / HEAT_STEP)];
        expect(at(400, 300)).toBeGreaterThan(at(420, 300));
        expect(at(420, 300)).toBeGreaterThan(at(440, 300));
        expect(at(600, 300)).toBe(0);
        // bán kính hiệu ứng dẹt theo chiều dọc (mặt đất nhìn chéo)
        expect(at(400, 300 + 30)).toBeLessThan(at(400 + 30, 300));
    });

    it('nhiều thiết bị dồn một chỗ nóng hơn một thiết bị; màu chuyển từ lam sang đỏ', () => {
        const one = buildHeat([{ x: 500, y: 300, w: 1 }]);
        const many = buildHeat(Array.from({ length: 6 }, () => ({ x: 500, y: 300, w: 1 })));
        const i = Math.round(300 / HEAT_STEP) * HEAT_GW + Math.round(500 / HEAT_STEP);
        expect(many[i]).toBeGreaterThan(one[i] * 5);
        const lo = heatPixels(one).slice(i * 4, i * 4 + 4);
        const hi = heatPixels(many).slice(i * 4, i * 4 + 4);
        expect(lo[2]).toBeGreaterThan(lo[0]); // thưa: xanh lam
        expect(hi[0]).toBeGreaterThan(hi[2]); // dày: đỏ / vàng
        expect(hi[3]).toBeGreaterThan(lo[3]);
        expect(many[i]).toBeGreaterThanOrEqual(HEAT_FULL);
    });

    it('điểm sát mép / ngoài ảnh không làm hỏng lưới', () => {
        const g = buildHeat([{ x: -5, y: -5, w: 3 }, { x: 99999, y: 99999, w: 3 }, { x: 0, y: 720, w: 1 }]);
        expect(g.length).toBe(HEAT_GW * HEAT_GH);
        expect(Number.isFinite(g.reduce((a, b) => a + b, 0))).toBe(true);
    });
});
