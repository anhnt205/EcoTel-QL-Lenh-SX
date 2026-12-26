import { DUMP_POS, RINGS } from './twinNet';
import { BENCH_M, buildTerrain, demAt, heightAt, PIT_MAX_DEPTH_M, pitDepth, TERRAIN_H, TERRAIN_W } from './twinTerrain';

const g = buildTerrain(111, 61);

describe('độ cao nền SRTM', () => {
    it('giải mã ra độ cao hợp lý (0–500 m) trên toàn bản đồ', () => {
        for (let y = 0; y <= TERRAIN_H; y += 60) for (let x = 0; x <= TERRAIN_W; x += 60) expect(demAt(x, y)).toBeGreaterThan(-5), expect(demAt(x, y)).toBeLessThan(500);
    });
});

describe('độ sâu bậc thang của moong', () => {
    it('0 ở mép, tăng không giảm khi vào sâu, dừng ở đáy', () => {
        expect(pitDepth(0)).toBe(0);
        expect(pitDepth(-5)).toBe(0);
        let prev = 0;
        for (let a = 0; a < 400; a += 1) {
            const d = pitDepth(a);
            expect(d).toBeGreaterThanOrEqual(prev - 1e-9);
            prev = d;
        }
        expect(pitDepth(1000)).toBe(PIT_MAX_DEPTH_M);
    });
    it('có mặt tầng phẳng: trong một đoạn đầu mỗi tầng độ sâu gần như không đổi', () => {
        expect(Math.abs(pitDepth(30) - pitDepth(36))).toBeLessThan(0.5); // nửa đầu tầng 2
        expect(pitDepth(26 * 3) - pitDepth(26 * 2)).toBeGreaterThan(BENCH_M * 0.5);
    });
});

describe('lưới địa hình', () => {
    it('có độ cao hữu hạn khắp nơi', () => {
        expect(g.h.length).toBe(g.nx * g.ny);
        g.h.forEach((v) => expect(Number.isFinite(v)).toBe(true));
    });
    it('lòng moong thấp hơn rõ so với mép; ngoài mép giữ nguyên SRTM', () => {
        const cx = 590;
        const cy = 400;
        const rimNear = RINGS.O.reduce((s, p) => s + heightAt(g, p.x, p.y), 0) / RINGS.O.length; // cao độ mép trung bình
        expect(heightAt(g, cx, cy)).toBeLessThan(rimNear - 30);
        expect(heightAt(g, 20, 20)).toBeCloseTo(demAt(20, 20), 0);
    });
    it('liên tục tại mép moong (không có vách nhảy bậc)', () => {
        RINGS.O.filter((_, i) => i % 5 === 0).forEach((p) => {
            const e = 3; // px
            [[e, 0], [-e, 0], [0, e], [0, -e]].forEach(([dx, dy]) => expect(Math.abs(heightAt(g, p.x + dx, p.y + dy) - heightAt(g, p.x, p.y))).toBeLessThan(25));
        });
    });
    it('bãi thải nhô cao hơn vùng quanh nó', () => {
        const base = demAt(DUMP_POS.x, DUMP_POS.y);
        expect(heightAt(g, DUMP_POS.x, DUMP_POS.y)).toBeGreaterThan(base + 10);
    });
});
