import { TWIN_H, TWIN_W } from './twinLayout';
import { clampView, clientToImage, FULL, MAX_ZOOM, spriteBoost, viewForBox, viewH, zoomAt, zoomOf } from './twinView';

describe('twinView', () => {
    it('khung đầy đủ = toàn ảnh, zoom 1', () => {
        expect(zoomOf(FULL)).toBe(1);
        expect(viewH(FULL)).toBeCloseTo(TWIN_H, 5);
    });

    it('clampView giữ khung trong ảnh và trong giới hạn phóng', () => {
        const a = clampView({ x: -50, y: -50, w: TWIN_W * 2 });
        expect(a).toEqual({ x: 0, y: 0, w: TWIN_W });
        const b = clampView({ x: TWIN_W, y: TWIN_H, w: 10 });
        expect(zoomOf(b)).toBeCloseTo(MAX_ZOOM, 5);
        expect(b.x + b.w).toBeLessThanOrEqual(TWIN_W + 1e-6);
        expect(b.y + viewH(b)).toBeLessThanOrEqual(TWIN_H + 1e-6);
    });

    it('zoomAt giữ nguyên điểm dưới con trỏ', () => {
        const px = 600;
        const py = 300;
        const v = zoomAt(FULL, px, py, 2);
        expect(zoomOf(v)).toBeCloseTo(2, 5);
        // điểm (px,py) nằm cùng vị trí tương đối trong khung trước và sau khi phóng
        expect((px - v.x) / v.w).toBeCloseTo((px - FULL.x) / FULL.w, 5);
        expect((py - v.y) / viewH(v)).toBeCloseTo((py - FULL.y) / viewH(FULL), 5);
    });

    it('thu nhỏ quá mức thì về toàn cảnh, phóng quá mức thì dừng ở MAX_ZOOM', () => {
        expect(zoomAt(FULL, 100, 100, 0.1)).toEqual(FULL);
        let v = FULL;
        for (let i = 0; i < 30; i++) v = zoomAt(v, 700, 400, 1.5);
        expect(zoomOf(v)).toBeCloseTo(MAX_ZOOM, 5);
    });

    it('viewForBox: ô vuông vẽ xong thì khung nhìn chứa trọn ô và đúng tâm', () => {
        const v = viewForBox(400, 300, 600, 380);
        expect(v.w).toBeGreaterThanOrEqual(200 - 1e-6);
        expect(viewH(v)).toBeGreaterThanOrEqual(80 - 1e-6);
        expect(v.x + v.w / 2).toBeCloseTo(500, 3);
        expect(v.y + viewH(v) / 2).toBeCloseTo(340, 3);
    });

    it('viewForBox: ô cao hẹp lấy chiều cao làm chuẩn; ô ngược chiều kéo vẫn đúng', () => {
        const tall = viewForBox(500, 100, 540, 500);
        expect(viewH(tall)).toBeGreaterThanOrEqual(400 - 1e-6);
        const rev = viewForBox(600, 380, 400, 300);
        const fwd = viewForBox(400, 300, 600, 380);
        expect(rev).toEqual(fwd);
    });

    it('viewForBox sát mép ảnh vẫn nằm trong ảnh', () => {
        const v = viewForBox(0, 0, 50, 30);
        expect(v.x).toBeGreaterThanOrEqual(0);
        expect(v.y).toBeGreaterThanOrEqual(0);
    });

    it('clientToImage tính đúng cả khi có lề (khung chứa rộng hơn ảnh)', () => {
        // khung 2648×721: ảnh 1324×721 → s=1, lề trái 662
        const p = clientToImage(FULL, 2648, 721, 662 + 100, 50);
        expect(p.s).toBeCloseTo(1, 5);
        expect(p.x).toBeCloseTo(100, 5);
        expect(p.y).toBeCloseTo(50, 5);
        const z = zoomAt(FULL, 662 / 2, 100, 2);
        const q = clientToImage(z, 1324, 721, 0, 0);
        expect(q.x).toBeCloseTo(z.x, 5);
    });

    it('spriteBoost tăng chậm hơn mức phóng và có trần', () => {
        expect(spriteBoost(1)).toBe(1);
        expect(spriteBoost(2)).toBeLessThan(2);
        expect(spriteBoost(8)).toBeCloseTo(spriteBoost(2), 8);
    });
});
