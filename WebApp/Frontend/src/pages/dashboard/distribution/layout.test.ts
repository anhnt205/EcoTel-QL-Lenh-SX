import { DeptCardData, emptyTotals } from '../overviewShared';
import { groupZones, layoutSide, placeChips, typeLine, zoneOfDept } from './layout';
import { IMG_H, ZONES } from './zones';

const card = (name: string, n: number, types: { name: string; n: number }[] = [], inUse = 0): DeptCardData => ({
    name,
    total: n,
    totals: { ...emptyTotals(), available: n - inUse, in_use: inUse },
    types,
});

describe('zoneOfDept', () => {
    it('đơn vị thật của mỏ vào đúng khu', () => {
        expect(zoneOfDept('CTK')).toBe('khoan');
        expect(zoneOfDept('CTKT1')).toBe('kt1');
        expect(zoneOfDept('CTKT2')).toBe('kt2');
        expect(zoneOfDept('Công trường Khai thác  3')).toBe('kt3');
        expect(zoneOfDept('STTT')).toBe('sangtuyen');
        expect(zoneOfDept('PXVT6')).toBe('vantai');
        expect(zoneOfDept('PXVT10')).toBe('vantai');
        expect(zoneOfDept('CKCĐ')).toBe('cokhi');
        expect(zoneOfDept('PXSC3')).toBe('suachua');
    });
    it('đơn vị lạ rơi vào Kho · khác, không mất', () => {
        expect(zoneOfDept('VPGD')).toBe('khac');
        expect(zoneOfDept('Thanh Lý Xe Máy')).toBe('khac');
        expect(zoneOfDept('Đơn vị mới')).toBe('khac');
    });
});

describe('groupZones', () => {
    it('cộng tổng, trạng thái, loại theo khu; luôn đủ mọi khu', () => {
        const z = groupZones([
            card('PXVT1', 40, [{ name: 'Vận tải', n: 40 }], 3),
            card('PXVT6', 70, [{ name: 'Vận tải', n: 70 }], 26),
            card('CKCĐ', 35, [{ name: 'Máy gạt', n: 32 }, { name: 'Máy xúc', n: 3 }]),
        ]);
        expect(z).toHaveLength(9);
        const vt = z.find((x) => x.def.id === 'vantai')!;
        expect(vt.total).toBe(110);
        expect(vt.totals.in_use).toBe(29);
        expect(vt.depts.map((d) => d.name)).toEqual(['PXVT6', 'PXVT1']);
        expect(typeLine(vt)).toBe('110 xe vận tải');
        expect(typeLine(z.find((x) => x.def.id === 'cokhi')!)).toBe('32 máy gạt · 3 máy xúc');
        expect(typeLine(z.find((x) => x.def.id === 'khoan')!)).toBe('0 đơn vị');
    });
    it('đơn vị khai thác mới (không có moong riêng) chia vào moong ít đơn vị nhất', () => {
        const z = groupZones([card('CTKT1', 10), card('CTKT2', 9), card('CTKT3', 14), card('CTKT4', 5), card('CTKT5', 6)]);
        const n = (id: string) => z.find((x) => x.def.id === id)!.depts.map((d) => d.name);
        expect(n('kt1')).toEqual(['CTKT1', 'CTKT4']);
        expect(n('kt2')).toEqual(['CTKT2', 'CTKT5']);
        expect(n('kt3')).toEqual(['CTKT3']);
    });
});

describe('placeChips', () => {
    it('xếp lưới theo cột rồi xuống hàng; đơn vị thừa tự kéo dài lưới', () => {
        const vt = ZONES.find((z) => z.id === 'vantai')!;
        const chips = placeChips(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((n) => card(n, 1)), vt.cho);
        expect(chips[0].y).toBe(vt.cho.y);
        expect(chips[2].x).toBe(vt.cho.x + 2 * vt.cho.dx);
        expect(chips[3]).toMatchObject({ x: vt.cho.x, y: vt.cho.y + vt.cho.dy });
        expect(chips[6].y).toBe(vt.cho.y + 2 * vt.cho.dy);
    });
});

describe('layoutSide', () => {
    it('chỉ vẽ ô cho khu phụ có đơn vị; cao theo số hàng chip', () => {
        expect(layoutSide(groupZones([card('PXVT1', 3)]))).toEqual({ tiles: [], extraH: 0 });
        const few = layoutSide(groupZones([card('PXSC2', 4), card('PXSC3', 13), card('VPGD', 7)]));
        expect(few.tiles.map((t) => t.zone.def.id)).toEqual(['suachua', 'khac']);
        expect(few.tiles[0].y).toBeGreaterThan(IMG_H);
        const many = layoutSide(groupZones(Array.from({ length: 20 }, (_, i) => card(`PXSC${i + 1}`, 1))));
        expect(many.extraH).toBeGreaterThan(few.extraH);
        expect(many.tiles[0].chips).toHaveLength(20);
    });
});
