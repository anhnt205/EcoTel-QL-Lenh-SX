import { TWIN_H, TWIN_W } from './twinLayout';
import { clampView, clientToImage, FULL, fullView, MAX_ZOOM, spriteBoost, viewForBox, viewH, zoomAt, zoomOf } from './twinView';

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

    it('clientToImage: khung nhìn cùng tỉ lệ khung nên không có lề', () => {
        const p = clientToImage(FULL, 1324, 721, 100, 50);
        expect(p.s).toBeCloseTo(1, 5);
        expect(p.x).toBeCloseTo(100, 5);
        expect(p.y).toBeCloseTo(50, 5);
        const z = zoomAt(FULL, 331, 100, 2);
        const q = clientToImage(z, 1324, 721, 0, 0);
        expect(q.x).toBeCloseTo(z.x, 5);
        expect(q.s).toBeCloseTo(2, 5);
    });

    describe('tràn khung (khung rộng hơn ảnh, như màn máy tính)', () => {
        const fa = 2.4;
        it('toàn cảnh phủ cả bề ngang ảnh, bề cao thấp hơn ảnh, không lề', () => {
            const v = fullView(fa);
            expect(v.w).toBeCloseTo(TWIN_W, 5);
            expect(v.x).toBeCloseTo(0, 5);
            expect(viewH(v, fa)).toBeLessThan(TWIN_H);
            expect(v.y).toBeGreaterThanOrEqual(0);
            expect(v.y + viewH(v, fa)).toBeLessThanOrEqual(TWIN_H + 1e-6);
            expect(zoomOf(v, fa)).toBeCloseTo(1, 5);
        });
        it('kéo lên/xuống được tới mép ảnh nhưng không ra ngoài', () => {
            const v = fullView(fa);
            const top = clampView({ ...v, y: -500 }, fa);
            const bot = clampView({ ...v, y: 5000 }, fa);
            expect(top.y).toBe(0);
            expect(bot.y + viewH(bot, fa)).toBeCloseTo(TWIN_H, 5);
        });
        it('thu nhỏ quá mức vẫn phủ kín khung (về toàn cảnh)', () => {
            const v = zoomAt(fullView(fa), 600, 400, 0.1, fa);
            expect(v.w).toBeCloseTo(TWIN_W, 5);
        });
        it('khung hẹp (điện thoại dọc) phủ cả bề cao ảnh', () => {
            const f = 0.6;
            const v = fullView(f);
            expect(viewH(v, f)).toBeCloseTo(TWIN_H, 5);
            expect(v.w).toBeLessThan(TWIN_W);
            expect(v.x).toBeGreaterThanOrEqual(0);
            expect(v.x + v.w).toBeLessThanOrEqual(TWIN_W + 1e-6);
        });
        it('phóng giữ điểm dưới con trỏ', () => {
            const v0 = fullView(fa);
            const px = 700;
            const py = 380;
            const v = zoomAt(v0, px, py, 3, fa);
            expect((px - v.x) / v.w).toBeCloseTo((px - v0.x) / v0.w, 5);
            expect((py - v.y) / viewH(v, fa)).toBeCloseTo((py - v0.y) / viewH(v0, fa), 5);
        });
    });

    it('spriteBoost tăng chậm hơn mức phóng và có trần', () => {
        expect(spriteBoost(1)).toBe(1);
        expect(spriteBoost(2)).toBeLessThan(2);
        expect(spriteBoost(8)).toBeCloseTo(spriteBoost(2), 8);
    });
});
