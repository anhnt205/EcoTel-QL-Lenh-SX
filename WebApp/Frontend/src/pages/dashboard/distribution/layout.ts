// MODULE 2/5 — LOGIC THUẦN (không React): gom đơn vị vào khu, xếp chip đơn vị vào ô của khu, bố cục dải khu phụ.
import { DeptCardData, emptyTotals, STATUS, StatusTotals } from '../overviewShared';
import { CHIP_GAP, CHIP_H, CHIP_W, IMG_H, IMG_W, SIDE_ZONES, SlotGrid, ZONES } from './zones';

export const stripAccents = (s: string) =>
    s
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/đ/gi, 'd')
        .toLowerCase()
        .trim();

/** Khai thác chưa có moong riêng (CTKT4, "Khai thác" không số...) — groupZones chia vào moong đang ít đơn vị nhất. */
const KT_OVERFLOW = 'kt?';

/** Id khu của một đơn vị theo mã/tên: Khai thác theo số (CTKT1→moong 1...), còn lại theo `khop`; không khớp → "khac". */
export const zoneOfDept = (name: string): string => {
    const b = stripAccents(name);
    const kt = b.match(/^ctkt\s*(\d+)|khai thac\s*(\d+)/);
    if (kt) {
        const n = Number(kt[1] ?? kt[2]);
        return n >= 1 && n <= 3 ? `kt${n}` : KT_OVERFLOW;
    }
    if (/^ctkt|khai thac/.test(b)) return KT_OVERFLOW;
    return (
        ZONES.find((z) => z.khop.test(b))?.id ??
        SIDE_ZONES.find((z) => z.id !== 'khac' && z.khop.test(b))?.id ??
        'khac'
    );
};

export interface ZoneStat {
    def: { id: string; ten: string; mau: string };
    depts: DeptCardData[];
    total: number;
    totals: StatusTotals;
    types: { name: string; n: number }[];
}

/** Gộp thẻ đơn vị theo khu. Luôn trả đủ mọi khu (kể cả khu 0 thiết bị): khu trên ảnh rồi các khu phụ. */
export function groupZones(cards: DeptCardData[]): ZoneStat[] {
    const zones: ZoneStat[] = [...ZONES, ...SIDE_ZONES].map((def) => ({
        def,
        depts: [],
        total: 0,
        totals: emptyTotals(),
        types: [],
    }));
    const byId = new Map(zones.map((z) => [z.def.id, z]));
    const moong = ['kt1', 'kt2', 'kt3'].map((id) => byId.get(id)!);
    // Đơn vị có số moong khớp xếp trước, đơn vị tràn xếp sau để chia đều theo số đơn vị đã có.
    const placed = cards.map((c) => ({ c, id: zoneOfDept(c.name) }));
    [...placed.filter((x) => x.id !== KT_OVERFLOW), ...placed.filter((x) => x.id === KT_OVERFLOW)].forEach(({ c, id }) => {
        const z =
            id === KT_OVERFLOW
                ? moong.reduce((a, b) => (b.depts.length < a.depts.length ? b : a))
                : byId.get(id)!;
        z.depts.push(c);
    });
    zones.forEach((z) => {
        const m = new Map<string, number>();
        z.depts.forEach((c) => {
            z.total += c.total;
            STATUS.forEach((s) => (z.totals[s.key] += c.totals[s.key] || 0));
            c.types.forEach((t) => m.set(t.name, (m.get(t.name) || 0) + t.n));
        });
        z.depts.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'vi'));
        z.types = Array.from(m, ([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n);
    });
    return zones;
}

/** Dòng "32 máy gạt · 3 máy xúc" của nhãn: hai loại nhiều nhất ("Vận tải" của danh mục → "xe vận tải"). */
export const typeLine = (z: ZoneStat): string => {
    const named = (n: string) => {
        const l = n.trim().toLowerCase();
        return l === 'vận tải' ? 'xe vận tải' : l;
    };
    const parts = z.types.slice(0, 2).map((t) => `${t.n.toLocaleString('vi-VN')} ${named(t.name)}`);
    return parts.length ? parts.join(' · ') : `${z.depts.length} đơn vị`;
};

export interface PlacedChip {
    dept: DeptCardData;
    /** Tâm chip (toạ độ ảnh). */
    x: number;
    y: number;
}

/** Xếp các đơn vị của khu lên lưới ô của khu (đơn vị lớn trước). Nhiều đơn vị hơn số ô dự kiến → lưới tự kéo dài thêm hàng. */
export function placeChips(depts: DeptCardData[], grid: SlotGrid): PlacedChip[] {
    return depts.map((dept, i) => ({
        dept,
        x: grid.x + (i % grid.cols) * grid.dx,
        y: grid.y + Math.floor(i / grid.cols) * grid.dy,
    }));
}

export interface SideTile {
    zone: ZoneStat;
    x: number;
    y: number;
    w: number;
    h: number;
    chips: PlacedChip[];
}

const TILE_HEAD = 46;
const TILE_PAD = 12;
const TILE_MARGIN = 16;
const TILE_GAP = 16;

/**
 * Bố cục dải khu phụ dưới ảnh: các khu có thiết bị chia đều bề ngang, chip xếp theo hàng trong ô, ô cao theo số hàng.
 * extraH = chiều cao thêm vào viewBox (0 nếu không có khu phụ nào).
 */
export function layoutSide(zones: ZoneStat[]): { tiles: SideTile[]; extraH: number } {
    const active = zones.filter((z) => SIDE_ZONES.some((s) => s.id === z.def.id) && z.depts.length > 0);
    if (!active.length) return { tiles: [], extraH: 0 };
    const w = (IMG_W - 2 * TILE_MARGIN - (active.length - 1) * TILE_GAP) / active.length;
    const cols = Math.max(1, Math.floor((w - 2 * TILE_PAD + CHIP_GAP) / (CHIP_W + CHIP_GAP)));
    const y0 = IMG_H + 14;
    const tiles = active.map((zone, i) => {
        const rows = Math.ceil(zone.depts.length / cols);
        const h = TILE_HEAD + TILE_PAD + rows * (CHIP_H + CHIP_GAP);
        const x = TILE_MARGIN + i * (w + TILE_GAP);
        const chips = zone.depts.map((dept, k) => ({
            dept,
            x: x + TILE_PAD + CHIP_W / 2 + (k % cols) * (CHIP_W + CHIP_GAP),
            y: y0 + TILE_HEAD + CHIP_H / 2 + Math.floor(k / cols) * (CHIP_H + CHIP_GAP),
        }));
        return { zone, x, y: y0, w, h, chips };
    });
    return { tiles, extraH: 14 + Math.max(...tiles.map((t) => t.h)) + 14 };
}

/** Tên đơn vị rút gọn cho vừa chip. */
export const chipName = (name: string, max = 9) => (name.length > max ? `${name.slice(0, max - 1)}…` : name);
