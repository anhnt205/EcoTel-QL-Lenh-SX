import { layoutLabels, layoutLabelsBump } from './demoLabels';

const B = { w: 1000, h: 600 };
describe('bố trí nhãn không chồng chéo', () => {
    it('nhãn rời nhau đều hiện', () => {
        const s = layoutLabels([{ key: 'a', x: 100, y: 100, w: 60, h: 20, prio: 1 }, { key: 'b', x: 400, y: 100, w: 60, h: 20, prio: 1 }], B);
        expect([...s].sort()).toEqual(['a', 'b']);
    });
    it('hai nhãn đè nhau: giữ nhãn ưu tiên cao, ẩn nhãn kia', () => {
        const s = layoutLabels([{ key: 'low', x: 100, y: 100, w: 60, h: 20, prio: 1 }, { key: 'high', x: 110, y: 105, w: 60, h: 20, prio: 9 }], B);
        expect([...s]).toEqual(['high']);
    });
    it('không có hai nhãn nào được giữ mà chồng lên nhau (chuỗi nhãn dày)', () => {
        const c = Array.from({ length: 40 }, (_, i) => ({ key: 'k' + i, x: 100 + i * 9, y: 200, w: 50, h: 18, prio: i % 7 }));
        const keep = layoutLabels(c, B);
        const r = c.filter((x) => keep.has(x.key));
        for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) expect(Math.abs(r[i].x - r[j].x) >= 50 || Math.abs(r[i].y - r[j].y) >= 18).toBe(true);
        expect(keep.size).toBeGreaterThan(2);
    });
    it('nhãn ngoài màn hình bị bỏ; nhãn đang hiện được ưu tiên nhẹ khi bằng điểm (chống nhấp nháy)', () => {
        expect(layoutLabels([{ key: 'o', x: -500, y: 100, w: 60, h: 20, prio: 5 }], B).size).toBe(0);
        const two = [{ key: 'a', x: 100, y: 100, w: 60, h: 20, prio: 3 }, { key: 'b', x: 105, y: 100, w: 60, h: 20, prio: 3 }];
        expect([...layoutLabels(two, B, new Set(['b']))]).toEqual(['b']);
        expect([...layoutLabels(two, B, new Set(['a']))]).toEqual(['a']);
    });
});

describe('layoutLabelsBump', () => {
    it('nhãn xe bị đè thì đẩy lên thay vì ẩn; nhãn không bump vẫn ẩn như cũ', () => {
        const a = { key: 'a', x: 100, y: 100, w: 40, h: 15, prio: 5 };
        const b = { key: 'b', x: 105, y: 100, w: 40, h: 15, prio: 1, bump: 3 };
        const c = { key: 'c', x: 105, y: 100, w: 40, h: 15, prio: 1 };
        const out = layoutLabelsBump([a, b, c], { w: 800, h: 600 });
        expect(out.get('a')).toBe(0);
        expect(out.get('b')).toBeLessThan(0); // đẩy lên
        expect(out.has('c')).toBe(false); // không bump → ẩn
    });
    it('đẩy lên mà vẫn đè hết nấc thì ẩn', () => {
        const base = { x: 100, y: 100, w: 40, h: 15, prio: 1 };
        const cands = Array.from({ length: 6 }, (_, i) => ({ ...base, key: `k${i}`, bump: 2 }));
        expect(layoutLabelsBump(cands, { w: 800, h: 600 }).size).toBe(3);
    });
});
