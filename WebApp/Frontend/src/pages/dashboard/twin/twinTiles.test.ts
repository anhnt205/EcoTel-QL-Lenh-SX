import { TILE_BASE_Z, TILE_MAX_Z, TILE_OX, TILE_OY, TILE_PX, tileUrl, tileZoomFor, tilesCovering } from './twinTiles';
import { TWIN_H, TWIN_W } from './twinLayout';

describe('tileZoomFor — mức zoom gạch theo mức phóng', () => {
    it('tăng dần theo mức phóng, kẹp trong [nền, tối đa]', () => {
        let prev = 0;
        [0.05, 0.3, 0.6, 0.9, 1.5, 3, 6, 40].forEach((sz) => {
            const z = tileZoomFor(sz);
            expect(z).toBeGreaterThanOrEqual(TILE_BASE_Z);
            expect(z).toBeLessThanOrEqual(TILE_MAX_Z);
            expect(z).toBeGreaterThanOrEqual(prev);
            prev = z;
        });
        expect(tileZoomFor(0.01)).toBe(TILE_BASE_Z);
        expect(tileZoomFor(1000)).toBe(TILE_MAX_Z);
    });
    it('1 px cơ sở ≈ 1 px màn hình thì dùng gạch zoom 16 (đúng độ phân giải gốc)', () => {
        expect(tileZoomFor(1)).toBe(16);
    });
});

describe('tilesCovering — gạch phủ vùng nhìn', () => {
    it('phủ kín toàn vùng hiển thị ở mọi mức zoom gạch, gạch liền kề khít nhau, không trùng', () => {
        [15, 16, 17, 18].forEach((z) => {
            const tiles = tilesCovering(z, 0, 0, TWIN_W, TWIN_H, 400);
            const minX = Math.min(...tiles.map((t) => t.bx));
            const minY = Math.min(...tiles.map((t) => t.by));
            const maxX = Math.max(...tiles.map((t) => t.bx + t.size));
            const maxY = Math.max(...tiles.map((t) => t.by + t.size));
            expect(minX).toBeLessThanOrEqual(0.001);
            expect(minY).toBeLessThanOrEqual(0.001);
            expect(maxX).toBeGreaterThanOrEqual(TWIN_W - 0.001);
            expect(maxY).toBeGreaterThanOrEqual(TWIN_H - 0.001);
            expect(new Set(tiles.map((t) => t.key)).size).toBe(tiles.length);
            const area = tiles.reduce((s, t) => s + t.size * t.size, 0);
            expect(area).toBeCloseTo((maxX - minX) * (maxY - minY), 3); // lưới liền, không hở
        });
    });
    it('cạnh gạch zoom 16 là 256 px cơ sở, zoom 17 là 128 và vị trí khớp gốc toạ độ', () => {
        const t16 = tilesCovering(16, 0, 0, 1, 1)[0];
        expect(t16.size).toBe(TILE_PX);
        expect(t16.x).toBe(Math.floor(TILE_OX));
        expect(t16.bx).toBeCloseTo((Math.floor(TILE_OX) - TILE_OX) * 256, 6);
        expect(t16.by).toBeCloseTo((Math.floor(TILE_OY) - TILE_OY) * 256, 6);
        expect(tilesCovering(17, 0, 0, 1, 1)[0].size).toBe(128);
    });
    it('vùng nhìn nhỏ thì chỉ cần ít gạch; có giới hạn cứng số gạch', () => {
        expect(tilesCovering(18, 600, 300, 700, 380).length).toBeLessThanOrEqual(9);
        expect(tilesCovering(18, 0, 0, TWIN_W, TWIN_H, 30).length).toBe(30);
    });
});

describe('tileUrl', () => {
    it('đúng khuôn Esri World Imagery: z/y/x', () => {
        expect(tileUrl(16, 52303, 28849)).toBe('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/16/28849/52303');
    });
});
