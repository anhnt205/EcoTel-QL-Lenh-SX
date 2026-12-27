import { DEMO_ROADS, IMG_H_M, IMG_W_M, nodeById, roadById } from './demoModel';
import { buildDemoTerrain, roadElevation } from './demoTerrain';

const T = buildDemoTerrain();

describe('địa hình demo v2 (ước lượng)', () => {
    it('lưới phủ trọn ảnh vệ tinh, không có giá trị lỗi', () => {
        expect(T.nx).toBeGreaterThan(100);
        expect(T.nz).toBeGreaterThan(100);
        expect(T.h.every((v) => Number.isFinite(v))).toBe(true);
        expect((T.nx - 1) * T.step).toBeLessThanOrEqual(IMG_W_M);
        expect((T.nz - 1) * T.step).toBeLessThanOrEqual(IMG_H_M);
    });
    it('mặt đất bám tầng: nút tầng L0 ≈ 0 m, L1 ≈ −35 m, L2 ≈ −70 m (độ lệch demo, không phải cao độ thật)', () => {
        const at = (id: string) => {
            const n = nodeById.get(id)!;
            return T.heightAt(n.x, n.z);
        };
        expect(Math.abs(at('yard') - 0)).toBeLessThan(8);
        expect(Math.abs(at('LP-EX-01') - 0)).toBeLessThan(8);
        expect(Math.abs(at('south') + 35)).toBeLessThan(8);
        expect(Math.abs(at('LP-EX-10') + 70)).toBeLessThan(8);
        expect(at('LP-EX-10')).toBeLessThan(at('south'));
        expect(at('south')).toBeLessThan(at('yard'));
    });
    it('đường nối tầng đi xuống đều, không có bậc nhảy: độ dốc dọc R10 (L0→L2) hợp lý', () => {
        const r = roadById.get('R10')!;
        let prev = Infinity;
        let maxGrade = 0;
        for (let s = 0; s <= r.length; s += 10) {
            const e = roadElevation(r, s);
            expect(e).toBeLessThanOrEqual(prev + 1e-9);
            if (prev !== Infinity) maxGrade = Math.max(maxGrade, Math.abs(prev - e) / 10);
            prev = e;
        }
        expect(maxGrade).toBeLessThan(0.35);
        expect(roadElevation(r, 0)).toBe(0);
        expect(roadElevation(r, r.length)).toBe(-70);
    });
    it('dọc mọi đường địa hình không nhảy bậc (chênh giữa hai điểm cách 15 m nhỏ hơn 12 m)', () => {
        DEMO_ROADS.forEach((r) => {
            for (let i = 0; i + 1 < r.pts.length; i++) {
                const a = T.heightAt(r.pts[i][0], r.pts[i][1]);
                const b = T.heightAt(r.pts[i + 1][0], r.pts[i + 1][1]);
                const l = Math.hypot(r.pts[i + 1][0] - r.pts[i][0], r.pts[i + 1][1] - r.pts[i][1]);
                if (l > 1) expect(Math.abs(a - b) / l).toBeLessThan(0.5);
            }
        });
    });
    it('xa khai trường là đồi cao hơn tầng trên; lòng moong thấp hơn mép', () => {
        expect(T.heightAt(50, 50)).toBeGreaterThan(30);
        expect(T.heightAt(IMG_W_M - 50, IMG_H_M - 50)).toBeGreaterThan(30);
        expect(T.min).toBeLessThan(-55);
    });
});
