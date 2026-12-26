// Vị trí thiết bị trên ảnh Digital Twin. CHƯA CÓ GPS nên vị trí chỉ là xếp tạm, nhưng ổn định (cùng một thiết bị luôn ở cùng một chỗ):
//  - xe tải chạy trên MẠNG ĐƯỜNG trong mỏ (twinNet: vòng ngoài O + vòng giữa M + các nhánh nối, bám đúng đường trong ảnh);
//  - máy xúc đứng cạnh đường tại các "điểm xúc" (STATIONS) rải đều trên các tầng đường khác nhau; xe vào xúc đỗ NGAY TRÊN đường cạnh máy xúc,
//    xe chờ xếp hàng trên đường phía trước điểm xúc; xe đầy đi tới BÃI THẢI (DUMP_POS), đổ rồi quay về;
//  - máy khoan / máy gạt đứng ở khu làm việc của nhóm mình.
// Khi có GPS: thay hàm placeDevice bằng đổi (kinh độ, vĩ độ) → (x, y) của ảnh — phần còn lại của màn hình không phải sửa.
// Toạ độ theo pixel của public/image/twin/mine-clean.jpg (TWIN_W × TWIN_H); ảnh này là ảnh mỏ đã xoá xe/máy và đường chạy vẽ sẵn.
import { hash01, makePoly, P, Poly, polyAt, Pt } from './twinGeom';
import { DUMP_POS, isRing, LANE, nodeNear, NODES, ROAD_OFFSET, ROAD_PATH, ROAD_PTS, RoadId } from './twinNet';

export { hash01, makePoly, polyAt };
export type { Poly, Pt };
export { DUMP_POS, LANE, ROAD_PATH };

export const TWIN_IMG = '/image/twin/mine-clean.jpg';
export const TWIN_W = 1324;
export const TWIN_H = 721;

export type TwinGroup = 'truck' | 'excavator' | 'drill' | 'dozer';

const EXCAVATOR_OFFSET = 21; // px ảnh: máy xúc cách tim đường, về phía lòng moong
const CENTER = P(640, 450); // tâm moong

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

/**
 * Các điểm xúc theo thứ tự ưu tiên: xen kẽ vòng ngoài / vòng giữa / bốn tầng trên (U1…U4) và rải đều quanh moong, để vài máy xúc đầu tiên đã
 * nằm ở các tầng và các phía khác nhau. Điểm xúc ở vòng giữa chọn trên các đoạn xe ra được bãi thải không phải đi vòng quá xa; tầng trên tránh
 * chỗ đặt máy khoan (x≈447, 557, 672).
 */
const STATION_HINTS: [RoadId, number, number][] = [
    ['M', 400, 482],
    ['U2', 380, 215],
    ['O', 560, 622],
    ['U4', 700, 148],
    ['M', 655, 371],
    ['U1', 300, 249],
    ['O', 850, 322],
    ['U3', 610, 181],
    ['M', 995, 406],
    ['U1', 700, 252],
    ['O', 250, 306],
    ['U2', 780, 214],
    ['M', 533, 503],
    ['U4', 820, 144],
    ['O', 380, 585],
    ['U3', 900, 187],
    ['M', 895, 386],
    ['U1', 480, 246],
    ['O', 650, 305],
    ['U4', 330, 161],
    ['M', 515, 357],
    ['U3', 260, 186],
    ['O', 1000, 342],
    ['U2', 960, 246],
];
export const STATIONS: Station[] = STATION_HINTS.map(([r, x, y]) => stationAt(r, nodeNear(P(x, y), r) - ROAD_OFFSET[r]));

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

interface Spot {
    at: Pt;
    r: number; // bán kính rải
}
const spot = (x: number, y: number, r: number): Spot => ({ at: P(x, y), r });
/** Chỗ làm việc của máy khoan / máy gạt. */
const WORK: Record<'drill' | 'dozer', Spot[]> = {
    drill: [spot(447, 222, 20), spot(557, 226, 20), spot(672, 222, 20)],
    dozer: [spot(1205, 518, 38), spot(1095, 568, 34), spot(1175, 468, 30), spot(1235, 560, 20)],
};

/** Vị trí tạm của một thiết bị ĐANG HOẠT ĐỘNG khác máy xúc (máy xúc xem assignStations): xe tải đứng trên đường, khoan/gạt ở khu làm việc. */
export function placeDevice(id: string, group: Exclude<TwinGroup, 'excavator'>): Pt {
    if (group === 'truck') {
        const i = Math.floor(hash01(id, 2) * NODES.length);
        return NODES[Math.min(i, NODES.length - 1)];
    }
    const spots = WORK[group];
    const sp = spots[Math.floor(hash01(id, 1) * spots.length)];
    const ang = hash01(id, 3) * Math.PI * 2;
    const r = sp.r * Math.sqrt(hash01(id, 4));
    return P(sp.at.x + Math.cos(ang) * r, sp.at.y + Math.sin(ang) * r);
}

/** Khoảng cách các chỗ trong hàng chờ trước điểm xúc (px MÀN HÌNH — hình xe vẽ theo px màn hình nên nhân `k` = px ảnh / px màn hình). */
export const SLOT_DX = 34;
