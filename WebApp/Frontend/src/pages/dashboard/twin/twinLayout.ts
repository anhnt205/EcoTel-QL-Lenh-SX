// Vị trí thiết bị trên ảnh Digital Twin. CHƯA CÓ GPS nên vị trí chỉ là xếp tạm, nhưng ổn định (cùng một thiết bị luôn ở cùng một chỗ):
//  - xe tải chạy trên MẠNG ĐƯỜNG trong mỏ (twinNet: vòng ngoài O + vòng giữa M + các nhánh nối, bám đúng đường trong ảnh);
//  - máy xúc đứng cạnh đường tại các "điểm xúc" (STATIONS) rải đều trên các tầng đường khác nhau; xe vào xúc đỗ NGAY TRÊN đường cạnh máy xúc,
//    xe chờ xếp hàng trên đường phía trước điểm xúc; xe đầy đi tới BÃI THẢI (DUMP_POS), đổ rồi quay về;
//  - máy khoan / máy gạt đứng ở khu làm việc của nhóm mình.
// Khi có GPS: thay hàm placeDevice bằng đổi (kinh độ, vĩ độ) → (x, y) của ảnh — phần còn lại của màn hình không phải sửa.
// Toạ độ theo pixel của public/image/twin/mine-clean.jpg (TWIN_W × TWIN_H); ảnh này là ảnh mỏ đã xoá xe/máy và đường chạy vẽ sẵn.
import { hash01, makePoly, P, Poly, polyAt, Pt } from './twinGeom';
import { DUMP_POS, LANE, nodeNear, NODES, RING_OFFSET, RINGS, RingId, ROAD_PATH } from './twinNet';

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

/** Điểm xúc ở đỉnh thứ `idx` của vòng `ring`: máy xúc lệch vào phía lòng moong. */
export function stationAt(ring: RingId, idx: number): Station {
    const n = RINGS[ring].length;
    const i = ((idx % n) + n) % n;
    const a = RINGS[ring][(i + n - 2) % n];
    const b = RINGS[ring][(i + 2) % n];
    const r = RINGS[ring][i];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    let nx = -(b.y - a.y) / l;
    let ny = (b.x - a.x) / l;
    if ((CENTER.x - r.x) * nx + (CENTER.y - r.y) * ny < 0) {
        nx = -nx;
        ny = -ny;
    }
    return { id: `${ring}:${i}`, node: RING_OFFSET[ring] + i, pos: r, ex: P(r.x + nx * EXCAVATOR_OFFSET, r.y + ny * EXCAVATOR_OFFSET) };
}

/**
 * Các điểm xúc theo thứ tự ưu tiên: xen kẽ vòng ngoài / vòng giữa và rải đều quanh moong (bắc, nam, đông, tây…), để vài máy xúc đầu tiên đã
 * nằm ở các tầng và các phía khác nhau. Điểm xúc ở vòng giữa chọn trên các đoạn xe ra được bãi thải không phải đi vòng quá xa.
 */
const STATION_HINTS: [RingId, number, number][] = [
    ['M', 400, 482],
    ['O', 850, 322],
    ['M', 655, 371],
    ['O', 560, 622],
    ['M', 995, 406],
    ['O', 250, 306],
    ['M', 533, 503],
    ['O', 380, 585],
    ['M', 895, 386],
    ['O', 650, 305],
    ['M', 515, 357],
    ['O', 1000, 342],
];
export const STATIONS: Station[] = STATION_HINTS.map(([r, x, y]) => stationAt(r, nodeNear(P(x, y), r) - RING_OFFSET[r]));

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
            const ring = base.id[0] as RingId;
            const taken: Pt[] = [...STATIONS.map((s) => s.ex), ...[...out.values()].map((s) => s.ex)];
            let st = stationAt(ring, base.node - RING_OFFSET[ring] + round * 14);
            for (let shift = 1; shift < 40 && taken.some((p) => Math.hypot(p.x - st.ex.x, p.y - st.ex.y) < 45); shift++) st = stationAt(ring, base.node - RING_OFFSET[ring] + round * 14 + shift * 5);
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
