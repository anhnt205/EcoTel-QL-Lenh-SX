// Tính toán thuần cho màn "Tổng hợp các tháng" của báo cáo năng suất PXVT (không phụ thuộc giao diện, dễ kiểm thử).
//
// Quy tắc cộng dồn: CỘNG các số gốc cộng được (ca xe, Tkm, lít) rồi TÍNH LẠI các tỉ lệ từ tổng — không bao giờ cộng
// hay lấy trung bình các tỉ lệ. Hai loại số không tính lại được từ số gốc thì quy đổi như sau:
//  - Năng suất ca (Tkm/ca) của sheet KHÔNG bằng Tkm/ca xe (mẫu số khác) nên lấy bình quân gia quyền theo ca xe TH;
//  - Cung độ bình quân (km) = Tkm / tấn nên cộng dồn bằng bình quân điều hoà gia quyền theo Tkm (Σ Tkm / Σ (Tkm ÷ km)).

type Num = number | null;

/** Các số gốc đủ để suy ra mọi chỉ tiêu tổng hợp của một dòng. */
export interface Base {
    caPlan: Num; // ca xe kế hoạch
    caAct: Num; // ca xe thực hiện
    planTotal: Num; // sản lượng kế hoạch (Tkm)
    actTotal: Num; // sản lượng thực hiện (Tkm)
    fuelAct: Num; // nhiên liệu thực hiện (lít)
    prodNum: Num; // Σ (năng suất ca TH × ca xe TH) — để lấy bình quân gia quyền
    prodDen: Num; // Σ ca xe TH của các dòng có năng suất
}

export type MetricKey = 'actTotal' | 'planTotal' | 'outPct' | 'caAct' | 'caPct' | 'prod' | 'fuelAct' | 'fuelRate';

export interface MetricDef {
    key: MetricKey;
    label: string; // nhãn nút chọn
    unit: string;
    d: number; // số chữ số thập phân khi hiển thị
    pct?: boolean; // tỉ lệ hoàn thành kế hoạch: ≥100% tốt
}

export const METRICS: MetricDef[] = [
    { key: 'actTotal', label: 'Sản lượng TH', unit: 'Tkm', d: 0 },
    { key: 'outPct', label: '% TH/KH sản lượng', unit: '%', d: 1, pct: true },
    { key: 'caAct', label: 'Ca xe TH', unit: 'ca', d: 0 },
    { key: 'caPct', label: '% TH/KH ca xe', unit: '%', d: 1, pct: true },
    { key: 'prod', label: 'Năng suất ca', unit: 'Tkm/ca', d: 0 },
    { key: 'fuelAct', label: 'Nhiên liệu TH', unit: 'lít', d: 0 },
    { key: 'fuelRate', label: 'Suất tiêu hao', unit: 'L/1000Tkm', d: 1 },
];

/** Một dòng của báo cáo (cùng hình dạng với dòng backend trả về). */
export interface RowFull {
    level: string; // 'total' | 'group' | 'item'
    tt: string;
    name: string;
    cls: string;
    note: string;
    survey: string;
    staff: Num;
    caPlan: Num; caAct: Num; caPct: Num;
    planCoal: Num; planSoil: Num; planTotal: Num;
    actCoal: Num; actSoil: Num; actTotal: Num; outPct: Num;
    prodNorm: Num; prodAct: Num; prodPct: Num;
    distPlan: Num; distAct: Num;
    fuelNorm: Num; fuelAct: Num; fuelDiff: Num; fuelRate: Num;
    fuelRateNorm: Num; fuelDiffPct: Num;
}

type RowLike = Pick<RowFull, 'level' | 'name'> & Partial<Omit<RowFull, 'level' | 'name'>>;

export interface MonthLike {
    key: string; // "2026-11" — sắp xếp theo khoá này
    rows: RowLike[];
}

const n = (v: number | null | undefined): Num => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export const baseOf = (r: RowLike | null | undefined): Base | null => {
    if (!r) return null;
    const caAct = n(r.caAct);
    const prodAct = n(r.prodAct);
    const hasProd = caAct != null && caAct > 0 && prodAct != null;
    return {
        caPlan: n(r.caPlan),
        caAct,
        planTotal: n(r.planTotal),
        actTotal: n(r.actTotal),
        fuelAct: n(r.fuelAct),
        prodNum: hasProd ? prodAct! * caAct! : null,
        prodDen: hasProd ? caAct : null,
    };
};

const add = (a: Num, b: Num): Num => (a == null && b == null ? null : (a ?? 0) + (b ?? 0));

/** Cộng hai bộ số gốc; thiếu cả hai -> null, thiếu một bên coi là 0. */
export const addBase = (a: Base | null, b: Base | null): Base | null => {
    if (!a) return b;
    if (!b) return a;
    return {
        caPlan: add(a.caPlan, b.caPlan),
        caAct: add(a.caAct, b.caAct),
        planTotal: add(a.planTotal, b.planTotal),
        actTotal: add(a.actTotal, b.actTotal),
        fuelAct: add(a.fuelAct, b.fuelAct),
        prodNum: add(a.prodNum, b.prodNum),
        prodDen: add(a.prodDen, b.prodDen),
    };
};

const ratio = (num: Num, den: Num, k = 1): Num => (num == null || den == null || den <= 0 ? null : (num / den) * k);

export const metricValue = (b: Base | null, key: MetricKey): Num => {
    if (!b) return null;
    switch (key) {
        case 'actTotal': return b.actTotal;
        case 'planTotal': return b.planTotal;
        case 'caAct': return b.caAct;
        case 'fuelAct': return b.fuelAct;
        case 'outPct': return ratio(b.actTotal, b.planTotal, 100);
        case 'caPct': return ratio(b.caAct, b.caPlan, 100);
        case 'prod': return ratio(b.prodNum, b.prodDen); // bình quân gia quyền theo ca xe (xem đầu file)
        case 'fuelRate': return ratio(b.fuelAct, b.actTotal, 1000);
        default: return null;
    }
};

/** Các tháng theo thứ tự thời gian tăng dần (cũ -> mới). */
export const monthsAsc = <T extends MonthLike>(months: T[]): T[] => [...months].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

/** Số gốc dòng "Tổng" (toàn công ty) của một tháng. */
export const totalBase = (m: MonthLike): Base | null => baseOf(m.rows.find((r) => r.level === 'total'));

/** Số gốc của một phân xưởng (dòng nhóm có tên `name`) trong một tháng. */
export const unitBase = (m: MonthLike, name: string): Base | null =>
    baseOf(m.rows.find((r) => r.level === 'group' && r.name === name));

/** Tên các phân xưởng: theo thứ tự của tháng MỚI nhất, rồi thêm các phân xưởng chỉ có ở tháng cũ. */
export const unitNames = (months: MonthLike[]): string[] => {
    const out: string[] = [];
    [...monthsAsc(months)].reverse().forEach((m) =>
        m.rows.forEach((r) => {
            if (r.level === 'group' && !out.includes(r.name)) out.push(r.name);
        }),
    );
    return out;
};

/** Cộng dồn qua các tháng của một dòng (toàn công ty hoặc một phân xưởng). */
export const cumulative = <T extends MonthLike>(months: T[], pick: (m: T) => Base | null): Base | null =>
    months.reduce<Base | null>((acc, m) => addBase(acc, pick(m)), null);

// ───────────────────────── Bảng tổng hợp CÙNG ĐỊNH DẠNG sheet ─────────────────────────
const ADD_KEYS = ['caPlan', 'caAct', 'planCoal', 'planSoil', 'planTotal', 'actCoal', 'actSoil', 'actTotal', 'fuelNorm', 'fuelAct'] as const;

interface Acc {
    latest: RowLike; // dòng ở tháng mới nhất có dòng này (lấy tên, phân loại, biên chế)
    sum: Record<(typeof ADD_KEYS)[number], Num>;
    prodNum: number; prodDen: number; normNum: number; normDen: number;
    planTkm: number; planTons: number; actTkm: number; actTons: number;
}

const newAcc = (latest: RowLike): Acc => ({
    latest,
    sum: { caPlan: null, caAct: null, planCoal: null, planSoil: null, planTotal: null, actCoal: null, actSoil: null, actTotal: null, fuelNorm: null, fuelAct: null },
    prodNum: 0, prodDen: 0, normNum: 0, normDen: 0, planTkm: 0, planTons: 0, actTkm: 0, actTons: 0,
});

const accumulate = (acc: Acc, r: RowLike) => {
    ADD_KEYS.forEach((k) => {
        acc.sum[k] = add(acc.sum[k], n(r[k]));
    });
    const ca = n(r.caAct);
    const pa = n(r.prodAct);
    const pn = n(r.prodNorm);
    if (ca != null && ca > 0) {
        if (pa != null) { acc.prodNum += pa * ca; acc.prodDen += ca; }
        if (pn != null) { acc.normNum += pn * ca; acc.normDen += ca; }
    }
    const dp = n(r.distPlan);
    const pt = n(r.planTotal);
    if (dp != null && dp > 0 && pt != null) { acc.planTkm += pt; acc.planTons += pt / dp; }
    const da = n(r.distAct);
    const at = n(r.actTotal);
    if (da != null && da > 0 && at != null) { acc.actTkm += at; acc.actTons += at / da; }
};

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX'];
const roman = (i: number) => ROMAN[i] ?? String(i);

const toRow = (level: string, tt: string, acc: Acc): RowFull => {
    const s = acc.sum;
    const prodAct = acc.prodDen > 0 ? acc.prodNum / acc.prodDen : null;
    const prodNorm = acc.normDen > 0 ? acc.normNum / acc.normDen : null;
    const fuelDiff = s.fuelAct != null && s.fuelNorm != null ? s.fuelAct - s.fuelNorm : null;
    return {
        level, tt, name: String(acc.latest.name), cls: level === 'item' ? String(acc.latest.cls ?? '') : '', note: '', survey: '',
        staff: n(acc.latest.staff),
        caPlan: s.caPlan, caAct: s.caAct, caPct: ratio(s.caAct, s.caPlan, 100),
        planCoal: s.planCoal, planSoil: s.planSoil, planTotal: s.planTotal,
        actCoal: s.actCoal, actSoil: s.actSoil, actTotal: s.actTotal, outPct: ratio(s.actTotal, s.planTotal, 100),
        prodNorm, prodAct, prodPct: ratio(prodAct, prodNorm, 100),
        distPlan: acc.planTons > 0 ? acc.planTkm / acc.planTons : null,
        distAct: acc.actTons > 0 ? acc.actTkm / acc.actTons : null,
        fuelNorm: s.fuelNorm, fuelAct: s.fuelAct, fuelDiff,
        fuelRate: ratio(s.fuelAct, s.actTotal, 1000),
        fuelRateNorm: ratio(s.fuelNorm, s.actTotal, 1000),
        fuelDiffPct: ratio(fuelDiff, s.fuelNorm, 100),
    };
};

/**
 * Gộp các tháng thành MỘT bảng cùng định dạng sheet (Tổng -> từng phân xưởng -> từng chủng loại xe), mỗi dòng cộng
 * dồn qua các tháng có dòng đó. Thứ tự dòng theo tháng mới nhất; dòng chỉ có ở tháng cũ được thêm vào cuối nhóm.
 * Đánh số lại: nhóm I, II, III…, dòng chi tiết 1, 2, 3… trong từng nhóm. Biên chế/phân loại lấy của tháng mới nhất.
 */
export const aggregateMonths = (months: MonthLike[]): RowFull[] => {
    const desc = [...monthsAsc(months)].reverse();
    const total = new Map<string, Acc>();
    const groups = new Map<string, { acc: Acc; items: Map<string, Acc> }>();
    const itemKey = (r: RowLike) => `${r.name}|${r.cls ?? ''}`;

    desc.forEach((m) => {
        let cur: { acc: Acc; items: Map<string, Acc> } | null = null;
        m.rows.forEach((r) => {
            if (r.level === 'total') {
                if (!total.has('T')) total.set('T', newAcc(r));
                accumulate(total.get('T')!, r);
            } else if (r.level === 'group') {
                if (!groups.has(r.name)) groups.set(r.name, { acc: newAcc(r), items: new Map() });
                cur = groups.get(r.name)!;
                accumulate(cur.acc, r);
            } else if (r.level === 'item' && cur) {
                const k = itemKey(r);
                if (!cur.items.has(k)) cur.items.set(k, newAcc(r));
                accumulate(cur.items.get(k)!, r);
            }
        });
    });

    const out: RowFull[] = [];
    if (total.has('T')) out.push(toRow('total', '', total.get('T')!));
    let gi = 0;
    groups.forEach((g) => {
        gi += 1;
        out.push(toRow('group', roman(gi), g.acc));
        let ii = 0;
        g.items.forEach((acc) => {
            ii += 1;
            out.push(toRow('item', String(ii), acc));
        });
    });
    return out;
};
