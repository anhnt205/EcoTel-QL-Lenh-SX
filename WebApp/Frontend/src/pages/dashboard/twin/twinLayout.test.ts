import { P } from './twinGeom';
import { assignStations, DUMP_POS, hash01, makePoly, placeDevice, polyAt, STATIONS, TWIN_H, TWIN_W } from './twinLayout';
import { nearestRoad, RINGS, ringPoly } from './twinNet';

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('hash01', () => {
    it('ổn định và nằm trong [0,1)', () => {
        for (let i = 0; i < 200; i++) {
            const v = hash01(`id-${i}`, i % 7);
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThan(1);
            expect(hash01(`id-${i}`, i % 7)).toBe(v);
        }
    });
});

describe('makePoly / polyAt', () => {
    const poly = makePoly([
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
    ]);
    it('độ dài và điểm giữa đoạn', () => {
        expect(poly.len).toBe(20);
        const a = polyAt(poly, 5);
        expect([a.x, a.y, a.dx, a.dy]).toEqual([5, 0, 1, 0]);
        const b = polyAt(poly, 15);
        expect([b.x, b.y, b.dx, b.dy]).toEqual([10, 5, 0, 1]);
    });
    it('kẹp ngoài đầu/cuối', () => {
        expect(polyAt(poly, -5).x).toBe(0);
        expect(polyAt(poly, 99).y).toBe(10);
    });
});

describe('điểm xúc và máy xúc', () => {
    const center = { x: 640, y: 450 };
    it('máy xúc đứng cạnh đường, lệch về phía lòng moong', () => {
        STATIONS.forEach((st) => {
            expect(dist(st.ex, st.pos)).toBeGreaterThan(18);
            expect(dist(st.ex, st.pos)).toBeLessThan(24);
            expect(dist(st.ex, center)).toBeLessThan(dist(st.pos, center));
            expect(dist(st.pos, nearestRoad(st.pos))).toBeLessThan(1);
        });
    });
    it('điểm xúc có ở cả hai vòng (O, M) và bốn tầng trên (U1…U4), cách nhau đủ xa', () => {
        expect(STATIONS.filter((s) => s.id.startsWith('O')).length).toBeGreaterThanOrEqual(4);
        expect(STATIONS.filter((s) => s.id.startsWith('M')).length).toBeGreaterThanOrEqual(4);
        for (const t of ['U1', 'U2', 'U3', 'U4']) expect(STATIONS.filter((s) => s.id.startsWith(t)).length).toBeGreaterThanOrEqual(2);
        for (let i = 0; i < STATIONS.length; i++) for (let j = i + 1; j < STATIONS.length; j++) expect(dist(STATIONS[i].ex, STATIONS[j].ex)).toBeGreaterThan(60);
    });
    it('4 máy xúc đầu tiên rải đều: nhiều tầng, trải rộng khắp moong (không tụ một khu)', () => {
        const first = STATIONS.slice(0, 4);
        expect(new Set(first.map((s) => s.id.split(':')[0])).size).toBeGreaterThanOrEqual(3);
        const xs = first.map((s) => s.pos.x);
        const ys = first.map((s) => s.pos.y);
        expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(250);
        expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(150);
    });
    it('máy xúc ở tầng trên không đè lên chỗ đặt máy khoan', () => {
        const drills = [P(447, 222), P(557, 226), P(672, 222)];
        STATIONS.filter((s) => s.id.startsWith('U')).forEach((s) => drills.forEach((d) => expect(dist(s.ex, d)).toBeGreaterThan(40)));
    });

    it('assignStations: mỗi máy một điểm, ổn định, không phụ thuộc thứ tự đầu vào', () => {
        const ids = ['e1', 'e2', 'e3', 'e4', 'e5'];
        const a = assignStations(ids);
        const b = assignStations([...ids].reverse());
        ids.forEach((id) => expect(a.get(id)).toEqual(b.get(id)));
        expect(new Set(ids.map((id) => a.get(id)!.id)).size).toBe(5);
    });
    it('nhiều máy hơn số điểm xúc: vẫn không có hai máy trùng chỗ', () => {
        const ids = Array.from({ length: 30 }, (_, i) => `ex${i}`);
        const m = assignStations(ids);
        expect(new Set(ids.map((id) => `${m.get(id)!.ex.x.toFixed(0)},${m.get(id)!.ex.y.toFixed(0)}`)).size).toBe(30);
    });
});

describe('bãi thải và placeDevice', () => {
    it('bãi thải ở phía đông, trong ảnh, trên vòng ngoài', () => {
        expect(DUMP_POS.x).toBeGreaterThan(1000);
        expect(DUMP_POS.x).toBeLessThan(TWIN_W);
        expect(DUMP_POS.y).toBeLessThan(TWIN_H);
        expect(Math.min(...RINGS.O.map((p) => dist(p, DUMP_POS)))).toBeLessThan(1);
    });
    it('xe tải nằm trên đường', () => {
        for (let i = 0; i < 60; i++) expect(dist(placeDevice(`t${i}`, 'truck'), nearestRoad(placeDevice(`t${i}`, 'truck')))).toBeLessThan(1);
    });
    it('máy khoan / máy gạt: ổn định, ở khu làm việc của nhóm', () => {
        const a = placeDevice('d1', 'drill');
        expect(placeDevice('d1', 'drill')).toEqual(a);
        expect(a.y).toBeLessThan(300);
        expect(placeDevice('z1', 'dozer').x).toBeGreaterThan(1000);
        expect(ringPoly('O').len).toBeGreaterThan(0);
    });
});
