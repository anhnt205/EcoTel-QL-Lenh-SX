// Vị trí thiết bị trên ảnh Digital Twin. CHƯA CÓ GPS nên vị trí chỉ là xếp tạm, nhưng ổn định (cùng một thiết bị luôn ở cùng một chỗ):
//  - xe tải chạy trên MẠNG ĐƯỜNG trong mỏ (twinNet: vòng ngoài O + vòng giữa M + các nhánh nối, bám đúng đường trong ảnh);
//  - máy xúc đứng cạnh đường tại các "điểm xúc" (STATIONS) rải đều trên các tầng đường khác nhau; xe vào xúc đỗ NGAY TRÊN đường cạnh máy xúc,
//    xe chờ xếp hàng trên đường phía trước điểm xúc; xe đầy đi tới BÃI THẢI (DUMP_POS), đổ rồi quay về;
//  - máy khoan / máy gạt đứng ở khu làm việc của nhóm mình.
// Khi có GPS: thay hàm placeDevice bằng đổi (kinh độ, vĩ độ) → (x, y) của ảnh — phần còn lại của màn hình không phải sửa.
// Toạ độ là px "cơ sở" của bản đồ (TWIN_W × TWIN_H, xem twinTiles.ts): nền là ảnh vệ tinh Esri của moong Cao Sơn, đường vẽ trong twinRoadData.ts.
import { hash01, makePoly, P, Poly, polyAt, Pt } from './twinGeom';
import { DUMP_POS, isRing, LANE, NODES, RINGS, ROAD_OFFSET, ROAD_PATH, ROAD_PTS, RoadId, tripFor } from './twinNet';

export { hash01, makePoly, polyAt };
export type { Poly, Pt };
export { DUMP_POS, LANE, ROAD_PATH };


export const TWIN_W = 1324;
export const TWIN_H = 721;

export type TwinGroup = 'truck' | 'excavator' | 'drill' | 'dozer';

const EXCAVATOR_OFFSET = 21; // px ảnh: máy xúc cách tim đường, về phía lòng moong
const CENTER = P(615, 400); // tâm moong (đáy moong, phía tây hồ nước)

export interface Station {
    id: string; // ổn định theo vị trí: "O:123"
    node: number; // đỉnh trên mạng đường (chỗ xe đỗ xúc)
    pos: Pt; // điểm trên tim đường
    ex: Pt; // chỗ đặt máy xúc (lệch vào lòng moong)
}

/** Điểm xúc ở đỉnh thứ `idx` của đường `road` (vòng khép kín hoặc tầng hở): máy xúc lệch vào phía lòng moong. */
export function stationAt(road: RoadId, idx: number): Station {
    const pts = ROAD_PTS[road];
    const n = pts.length;
    const closed = isRing(road);
    const i = closed ? ((idx % n) + n) % n : Math.min(n - 1, Math.max(0, idx));
    const at = (j: number) => pts[closed ? ((j % n) + n) % n : Math.min(n - 1, Math.max(0, j))];
    const a = at(i - 2);
    const b = at(i + 2);
    const r = pts[i];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    let nx = -(b.y - a.y) / l;
    let ny = (b.x - a.x) / l;
    if ((CENTER.x - r.x) * nx + (CENTER.y - r.y) * ny < 0) {
        nx = -nx;
        ny = -ny;
    }
    return { id: `${road}:${i}`, node: ROAD_OFFSET[road] + i, pos: r, ex: P(r.x + nx * EXCAVATOR_OFFSET, r.y + ny * EXCAVATOR_OFFSET) };
}

/** Chỗ làm việc của máy gạt (khu bãi thải phía đông). */
const DOZER_SPOTS: Pt[] = [P(1190, 560), P(1150, 612), P(1212, 520), P(1240, 602)];

/**
 * Các điểm xúc rải ĐỀU quanh moong: lấy ứng viên dọc mọi tuyến đường (vòng O, M và bốn tầng trên) rồi chọn lần lượt điểm XA NHẤT so với các điểm đã
 * chọn (farthest-point), nên máy xúc thứ k luôn nằm ở chỗ còn thưa nhất — bao nhiêu máy xúc cũng không dồn cục, vài máy đầu tiên đã trải khắp
 * các tầng và các phía. Tránh khu bãi thải (xe đổ + máy gạt). Dừng khi các điểm cách nhau chưa tới STATION_GAP px.
 */
const STATION_GAP = 66;
// Thứ tự luân phiên các tuyến cho những điểm xúc đầu tiên: máy xúc đầu tiên đã nằm ở nhiều tầng khác nhau (tầng trên ngắn nên nếu chỉ chọn theo khoảng cách sẽ ít khi tới lượt)
const ROAD_ROTATION: RoadId[] = ['M', 'U2', 'O', 'U4', 'M', 'U1', 'O', 'U3', 'M', 'U2', 'O', 'U4'];
function pickStations(): Station[] {
    const cands: Station[] = [];
    (Object.keys(ROAD_PTS) as RoadId[]).forEach((r) => {
        const n = ROAD_PTS[r].length;
        for (let i = 0; i < n; i += 3) {
            const st = stationAt(r, i);
            const ok =
                Math.hypot(st.pos.x - DUMP_POS.x, st.pos.y - DUMP_POS.y) > 130 &&
                DOZER_SPOTS.every((d) => Math.hypot(st.ex.x - d.x, st.ex.y - d.y) > 70) &&
                st.ex.x > 30 && st.ex.x < TWIN_W - 30 && st.ex.y > 30 && st.ex.y < TWIN_H - 30;
            if (!ok) continue;
            const t = tripFor(st.node); // đường về trước điểm xúc phải đủ dài để xe xếp hàng chờ
            if (t.len - t.dump > 330) cands.push(st);
        }
    });
    const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
    const seed = P(430, 470); // điểm xúc đầu tiên: vòng giữa, phía tây nam (đường ra bãi thải không quá xa)
    const first = cands.filter((s) => s.id.startsWith('M')).reduce((a, b) => (dist(a.ex, seed) <= dist(b.ex, seed) ? a : b));
    const chosen: Station[] = [first];
    const gap = cands.map((c) => dist(c.ex, first.ex)); // khoảng cách từ mỗi ứng viên tới điểm đã chọn gần nhất
    const take = (i: number) => {
        const c = cands[i];
        chosen.push(c);
        cands.forEach((o, k) => (gap[k] = Math.min(gap[k], dist(o.ex, c.ex))));
    };
    const farthest = (onlyRoad?: RoadId): number => {
        let bi = -1;
        let bd = STATION_GAP;
        gap.forEach((d, i) => {
            if (d > bd && (!onlyRoad || cands[i].id.startsWith(`${onlyRoad}:`))) {
                bd = d;
                bi = i;
            }
        });
        return bi;
    };
    ROAD_ROTATION.slice(1).forEach((r) => {
        const i = farthest(r);
        if (i >= 0) take(i);
    });
    while (chosen.length < 60) {
        const i = farthest();
        if (i < 0) break;
        take(i);
    }
    return chosen;
}
export const STATIONS: Station[] = pickStations();

/**
 * Gán điểm xúc cho các máy xúc đang hoạt động: ổn định theo mã (sắp theo băm), mỗi máy một điểm riêng theo thứ tự rải đều ở trên;
 * nhiều máy hơn số điểm thì các vòng sau dịch dọc đường 14 đỉnh (~120 px) để không đè nhau.
 */
export function assignStations(ids: string[]): Map<string, Station> {
    const out = new Map<string, Station>();
    [...ids]
        .sort((a, b) => hash01(a, 1) - hash01(b, 1) || a.localeCompare(b))
        .forEach((id, i) => {
            const base = STATIONS[i % STATIONS.length];
            const round = Math.floor(i / STATIONS.length);
            if (!round) return void out.set(id, base);
            const road = base.id.split(':')[0] as RoadId;
            const baseIdx = base.node - ROAD_OFFSET[road];
            const len = ROAD_PTS[road].length;
            // Vòng: dịch tiếp về phía trước (vòng quanh được); tầng hở: dịch về phía trước, hết đường thì phản chiếu lại về phía sau
            const idxAt = (off: number) => {
                if (isRing(road)) return baseIdx + off;
                const j = baseIdx + off;
                const period = 2 * (len - 1);
                const m = ((j % period) + period) % period;
                return m < len ? m : period - m;
            };
            const taken: Pt[] = [...STATIONS.map((s) => s.ex), ...[...out.values()].map((s) => s.ex)];
            let st = stationAt(road, idxAt(round * 14));
            for (let shift = 1; shift < 60 && taken.some((p) => Math.hypot(p.x - st.ex.x, p.y - st.ex.y) < 45); shift++) st = stationAt(road, idxAt(round * 14 + shift * 5));
            out.set(id, st);
        });
    return out;
}

const DRILL_GAP = 42;
/**
 * Chỗ khoan nổ mìn: rải đều trên mặt các tầng trong lòng moong (ngoài mặt đường, ngoài hồ nước, xa điểm xúc và bãi thải). Cũng chọn kiểu
 * điểm-xa-nhất như điểm xúc nên bao nhiêu máy khoan cũng trải khắp moong, không dồn thành một cục.
 */
function pickDrillSpots(): Pt[] {
    const rim = RINGS.O;
    const inRim = (x: number, y: number) => {
        let inside = false;
        for (let i = 0, j = rim.length - 1; i < rim.length; j = i++) {
            const a = rim[j];
            const b = rim[i];
            if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
        }
        return inside;
    };
    const d2 = (a: Pt, x: number, y: number) => (a.x - x) ** 2 + (a.y - y) ** 2;
    const cands: Pt[] = [];
    for (let y = 40; y < TWIN_H - 40; y += 14) {
        for (let x = 40; x < TWIN_W - 40; x += 14) {
            if (!inRim(x, y)) continue;
            if (Math.hypot(x - 575, y - 320) < 80) continue; // hồ nước đáy moong
            if (Math.hypot(x - DUMP_POS.x, y - DUMP_POS.y) < 140) continue;
            if (NODES.some((n) => d2(n, x, y) < 22 * 22)) continue; // trên mặt đường
            if (STATIONS.some((s) => d2(s.ex, x, y) < 42 * 42)) continue; // sát máy xúc
            if (DOZER_SPOTS.some((s) => d2(s, x, y) < 70 * 70)) continue;
            cands.push(P(x, y));
        }
    }
    if (!cands.length) return [P(450, 230)];
    const seed = P(380, 235);
    const first = cands.reduce((a, b) => (d2(seed, a.x, a.y) <= d2(seed, b.x, b.y) ? a : b));
    const chosen = [first];
    const gap = cands.map((c) => Math.sqrt(d2(first, c.x, c.y)));
    while (chosen.length < 60) {
        let bi = -1;
        let bd = DRILL_GAP;
        gap.forEach((d, i) => {
            if (d > bd) {
                bd = d;
                bi = i;
            }
        });
        if (bi < 0) break;
        const c = cands[bi];
        chosen.push(c);
        cands.forEach((o, i) => (gap[i] = Math.min(gap[i], Math.hypot(o.x - c.x, o.y - c.y))));
    }
    return chosen;
}
export const DRILL_SPOTS: Pt[] = pickDrillSpots();

/**
 * Gán chỗ làm việc cho các máy khoan / máy gạt ĐANG HOẠT ĐỘNG: ổn định theo mã (sắp theo băm), mỗi máy một chỗ riêng theo thứ tự rải đều; nhiều máy
 * hơn số chỗ thì các vòng sau lệch khỏi chỗ cũ ~22 px (xoay theo góc vàng) để không chồng lên nhau.
 */
export function assignWorkSpots(ids: string[], group: 'drill' | 'dozer'): Map<string, Pt> {
    const spots = group === 'drill' ? DRILL_SPOTS : DOZER_SPOTS;
    const out = new Map<string, Pt>();
    [...ids]
        .sort((a, b) => hash01(a, 1) - hash01(b, 1) || a.localeCompare(b))
        .forEach((id, i) => {
            const base = spots[i % spots.length];
            const round = Math.floor(i / spots.length);
            const ang = round * 2.399963;
            const r = round ? 22 * Math.sqrt(round) : 0;
            out.set(id, P(base.x + Math.cos(ang) * r, base.y + Math.sin(ang) * r));
        });
    return out;
}

/** Vị trí tạm của một XE TẢI đang hoạt động: đứng trên đường (máy xúc xem assignStations; máy khoan / gạt xem assignWorkSpots). */
export function placeDevice(id: string, _group: 'truck'): Pt {
    const i = Math.floor(hash01(id, 2) * NODES.length);
    return NODES[Math.min(i, NODES.length - 1)];
}

/** Khoảng cách các chỗ trong hàng chờ trước điểm xúc (px MÀN HÌNH — hình xe vẽ theo px màn hình nên nhân `k` = px ảnh / px màn hình). */
export const SLOT_DX = 34;
