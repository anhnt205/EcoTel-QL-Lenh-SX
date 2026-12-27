// Bố trí nhãn thiết bị trên màn hình sao cho KHÔNG chồng nhau: duyệt theo độ ưu tiên (đang chọn > đang rê > máy xúc > khác), nhãn nào đè lên nhãn đã nhận thì ẩn.
// Nhãn đang hiện ở khung trước được cộng nhẹ ưu tiên để không nhấp nháy khi hai nhãn gần chạm nhau.
export interface LabelCand {
    key: string;
    /** điểm neo trên màn hình (giữa đáy nhãn), px */
    x: number;
    y: number;
    w: number;
    h: number;
    prio: number;
}

export function layoutLabels(cands: LabelCand[], bounds: { w: number; h: number }, shownBefore: ReadonlySet<string> = new Set(), margin = 3): Set<string> {
    const order = [...cands].sort((a, b) => b.prio + (shownBefore.has(b.key) ? 0.5 : 0) - (a.prio + (shownBefore.has(a.key) ? 0.5 : 0)) || a.key.localeCompare(b.key));
    const placed: { l: number; t: number; r: number; b: number }[] = [];
    const out = new Set<string>();
    for (const c of order) {
        const l = c.x - c.w / 2 - margin;
        const r = c.x + c.w / 2 + margin;
        const t = c.y - c.h - margin;
        const b = c.y + margin;
        if (r < 0 || l > bounds.w || b < 0 || t > bounds.h) continue; // ngoài màn hình
        if (placed.some((p) => l < p.r && r > p.l && t < p.b && b > p.t)) continue;
        placed.push({ l, t, r, b });
        out.add(c.key);
    }
    return out;
}

/**
 * Như layoutLabels nhưng nhãn có `bump` > 0 (xe) nếu bị đè thì được ĐẨY LÊN từng nấc (cao một nhãn) tối đa `bump` lần thay vì bị ẩn.
 * Trả về: khoá nhãn được hiện → độ dịch dọc dy (≤ 0, px màn hình). Nhãn không có `bump` xử lý y hệt layoutLabels.
 */
export function layoutLabelsBump(cands: (LabelCand & { bump?: number })[], bounds: { w: number; h: number }, shownBefore: ReadonlySet<string> = new Set(), margin = 3): Map<string, number> {
    const order = [...cands].sort((a, b) => b.prio + (shownBefore.has(b.key) ? 0.5 : 0) - (a.prio + (shownBefore.has(a.key) ? 0.5 : 0)) || a.key.localeCompare(b.key));
    const placed: { l: number; t: number; r: number; b: number }[] = [];
    const out = new Map<string, number>();
    for (const c of order) {
        for (let k = 0; k <= (c.bump ?? 0); k++) {
            const dy = k === 0 ? 0 : -k * (c.h + 2 * margin);
            const l = c.x - c.w / 2 - margin;
            const r = c.x + c.w / 2 + margin;
            const t = c.y + dy - c.h - margin;
            const b = c.y + dy + margin;
            if (r < 0 || l > bounds.w || b < 0 || t > bounds.h) break; // ngoài màn hình
            if (placed.some((p) => l < p.r && r > p.l && t < p.b && b > p.t)) continue;
            placed.push({ l, t, r, b });
            out.set(c.key, dy);
            break;
        }
    }
    return out;
}
