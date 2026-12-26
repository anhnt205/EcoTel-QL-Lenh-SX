// Dữ liệu ĐƯỜNG trong moong than Cao Sơn, vẽ tay theo ảnh vệ tinh Esri World Imagery (2026-12-26). CHƯA có khảo sát/GPS nên đường chỉ bám tương đối theo
// đường thật trên ảnh (sai lệch vài chục mét): sửa các điểm điều khiển bên dưới là đường, điểm xúc và xe chạy theo ngay.
// Toạ độ là px "cơ sở" của bản đồ (xem twinTiles.ts: bản đồ gốc rộng 1324 × 721 px, 1 px = 1 px gạch zoom 16 ≈ 2,1 m). Mỗi đường là dãy điểm điều khiển, được
// làm trơn bằng đường cong Catmull-Rom rồi chia đều ~8 px để xe chạy mượt.
// ROAD_O: vòng ngoài (quanh miệng moong), ROAD_M: vòng giữa (quanh đáy moong); cả hai khép kín, chạy theo chiều kim đồng hồ.
// ROAD_U1…U4: các bậc thang hở nằm giữa hai vòng (đi được hai chiều); SPUR_*: nhánh nối hai vòng; RAMPS: dốc nối các bậc thang vào vòng.

type Ctl = [number, number][];

/** Làm trơn (Catmull-Rom đều) rồi chia đều ~`step` px. `closed`: đường khép kín (điểm cuối không lặp lại điểm đầu). */
export function smoothRoad(ctl: Ctl, closed: boolean, step = 8): [number, number][] {
    const n = ctl.length;
    const at = (i: number) => (closed ? ctl[((i % n) + n) % n] : ctl[Math.min(n - 1, Math.max(0, i))]);
    const out: [number, number][] = [];
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
        const p0 = at(i - 1);
        const p1 = at(i);
        const p2 = at(i + 1);
        const p3 = at(i + 2);
        const m = Math.max(2, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
        for (let k = 0; k < m; k++) {
            const t = k / m;
            const t2 = t * t;
            const t3 = t2 * t;
            const c = (j: 0 | 1) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3);
            out.push([Math.round(c(0) * 10) / 10, Math.round(c(1) * 10) / 10]);
        }
    }
    if (!closed) out.push([ctl[n - 1][0], ctl[n - 1][1]]);
    return out;
}

export const ROAD_O: [number, number][] = smoothRoad(
    [[330, 112], [400, 45], [520, 46], [640, 58], [720, 98], [800, 150], [880, 180], [960, 215], [1020, 265], [1050, 345], [1100, 420], [1160, 455], [1235, 470], [1215, 560], [1150, 640], [1060, 650], [960, 660], [860, 685], [760, 700], [660, 690], [560, 650], [460, 600], [370, 540], [300, 470], [290, 420], [272, 340], [262, 260], [290, 215], [250, 165], [280, 128]],
    true,
);
export const ROAD_M: [number, number][] = smoothRoad([[420, 200], [540, 170], [660, 200], [740, 260], [800, 350], [830, 450], [800, 540], [720, 600], [600, 590], [500, 540], [430, 470], [400, 380], [395, 290]], true);
/** Nhánh nối M ↔ O phía đông */
export const SPUR_E: [number, number][] = smoothRoad([[830, 450], [900, 440], [980, 432], [1100, 420]], false);
/** Nhánh nối O ↔ M phía tây */
export const SPUR_W: [number, number][] = smoothRoad([[395, 290], [360, 300], [320, 320], [272, 340]], false);
/** Nhánh nối O ↔ M phía dưới */
export const SPUR_H: [number, number][] = smoothRoad([[600, 590], [620, 630], [650, 665], [660, 690]], false);
// Các bậc thang hở giữa hai vòng (U1 gần vòng giữa nhất … U3 sát vòng ngoài phía bắc; U4 ở phía đông) + các dốc nối.
export const ROAD_U1: [number, number][] = smoothRoad([[410, 170], [480, 175], [560, 170], [640, 180], [700, 205], [740, 245]], false);
export const ROAD_U2: [number, number][] = smoothRoad([[430, 130], [520, 128], [610, 135], [690, 155], [760, 195], [800, 240]], false);
export const ROAD_U3: [number, number][] = smoothRoad([[480, 95], [560, 95], [640, 105], [720, 130], [790, 170], [850, 215]], false);
export const ROAD_U4: [number, number][] = smoothRoad([[880, 270], [915, 340], [940, 410], [950, 480], [935, 550]], false);
/** Dốc nối các bậc thang vào vòng giữa / vòng ngoài và nối các bậc với nhau. */
export const RAMPS: [number, number][][] = [
    smoothRoad([[410, 170], [400, 185], [395, 200], [420, 200]], false), // U1 → M (phía tây)
    smoothRoad([[740, 245], [740, 252], [740, 260]], false), // U1 → M (phía đông)
    smoothRoad([[430, 130], [420, 150], [410, 170]], false), // U2 → U1 (tây)
    smoothRoad([[800, 240], [770, 245], [740, 245]], false), // U2 → U1 (đông)
    smoothRoad([[480, 95], [455, 112], [430, 130]], false), // U3 → U2 (tây)
    smoothRoad([[850, 215], [825, 228], [800, 240]], false), // U3 → U2 (đông)
    smoothRoad([[850, 215], [862, 240], [880, 270]], false), // U3 → U4
    smoothRoad([[935, 550], [900, 580], [830, 590], [800, 540]], false), // U4 → M (phía nam)
    smoothRoad([[480, 95], [470, 70], [450, 48]], false), // U3 → O (phía bắc)
];
