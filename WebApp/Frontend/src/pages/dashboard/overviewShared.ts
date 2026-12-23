// Hằng số, hàm và hook dùng chung cho bản đồ phân bố (OverviewMap) và hàng bảng bên dưới (OverviewPanels).
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useProductionDay } from './productionDay';
import api from '../../config/api.config';
import { StatusDeviceEnum } from '../../enums';
import { filter as EXCLUDED_DEPARTMENT_NAMES } from './DeviceAnalysis';
import { productions } from './ProductionAnalysic';

// Tên MONO giữ lại cho khỏi đổi nhiều nơi, nhưng nay là phông Arial của menu bên trái (SideNav.tsx) — KHÔNG còn monospace.
// Arial chỉ có đậm 400/700: đừng dùng fontWeight 800/900 (Windows chọn sang "Arial Black", thiếu glyph tiếng Việt có dấu).
export const MONO = 'Arial, Helvetica, sans-serif';

export const STATUS = [
    { key: StatusDeviceEnum.AVAILABLE, label: 'Chờ điều động', short: 'Chờ' },
    { key: StatusDeviceEnum.IN_USE, label: 'Đang hoạt động', short: 'Hoạt động' },
    { key: StatusDeviceEnum.MAINTENANCE, label: 'SC; BD', short: 'SC;BD' },
    { key: StatusDeviceEnum.RETIRED, label: 'Niêm cất', short: 'Niêm cất' },
];

export type StatusTotals = Record<string, number>;

export const emptyTotals = (): StatusTotals => ({
    [StatusDeviceEnum.AVAILABLE]: 0,
    [StatusDeviceEnum.IN_USE]: 0,
    [StatusDeviceEnum.MAINTENANCE]: 0,
    [StatusDeviceEnum.RETIRED]: 0,
});

export const sumStatus = (group: any): StatusTotals => {
    const acc = emptyTotals();
    (group?.deviceTypes ?? []).forEach((t: any) => {
        STATUS.forEach((s) => {
            acc[s.key] += t.statusCounts?.[s.key] || 0;
        });
    });
    return acc;
};

/** Đếm theo trạng thái từ danh sách từng thiết bị. */
export const countByStatus = (devices: any[]): StatusTotals => {
    const acc = emptyTotals();
    devices.forEach((d) => {
        if (d?.status in acc) acc[d.status] += 1;
    });
    return acc;
};

export const totalOf = (t: StatusTotals) => STATUS.reduce((n, s) => n + (t[s.key] || 0), 0);

// Màu đèn LED của đơn vị: cùng quy tắc với bảng "Thiết bị theo đơn vị".
export const ledOf = (t: StatusTotals, colors: readonly string[]) =>
    t[StatusDeviceEnum.MAINTENANCE] > 0
        ? colors[2]
        : t[StatusDeviceEnum.IN_USE] > 0
            ? colors[1]
            : t[StatusDeviceEnum.AVAILABLE] > 0
                ? colors[0]
                : colors[3];

export const fmt = (n: number) => Number(Number(n || 0).toFixed(1)).toLocaleString();


export interface DeptCardData {
    name: string;
    totals: StatusTotals;
    total: number;
    /** Số thiết bị theo loại (tên danh mục), nhiều nhất trước — dùng cho nhãn bản đồ phân bố. */
    types: { name: string; n: number }[];
}

/** Gộp theo tên loại (một tên có thể có nhiều typeId) → danh sách giảm dần theo số lượng. */
export const typeCountsOf = (group: any): { name: string; n: number }[] => {
    const m = new Map<string, number>();
    (group?.deviceTypes ?? []).forEach((t: any) => {
        const n = STATUS.reduce((s, st) => s + (t.statusCounts?.[st.key] || 0), 0);
        if (n > 0) m.set(String(t.typeName ?? ''), (m.get(String(t.typeName ?? '')) || 0) + n);
    });
    return Array.from(m, ([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n);
};

/**
 * Thiết bị theo đơn vị (mặc định cùng queryKey/URL với bảng "Thiết bị theo đơn vị" nên dùng chung cache).
 * all: true → gọi với all=1 để máy chủ không cắt ở 15 đơn vị đầu (bản đồ phân bố cần đủ mọi đơn vị); máy chủ cũ bỏ qua tham số này.
 */
export function useDeptCards({ all = false }: { all?: boolean } = {}) {
    const { data: deviceCount = [] } = useQuery({
        queryKey: all ? ['deviceCountAll', ''] : ['deviceCount', ''],
        queryFn: () => api.get(`/devices/count/status?department=${all ? '&all=1' : ''}`).then((res) => res.data.data),
    });

    const groups = useMemo(
        () => (deviceCount as any[]).filter((g) => !EXCLUDED_DEPARTMENT_NAMES.includes(g?.departmentName)),
        [deviceCount],
    );

    const cards: DeptCardData[] = useMemo(
        () =>
            groups
                .map((g) => {
                    const totals = sumStatus(g);
                    return { name: String(g.departmentName ?? ''), totals, total: totalOf(totals), types: typeCountsOf(g) };
                })
                .filter((c) => c.name && c.total > 0)
                .sort((a, b) => b.total - a.total),
        [groups],
    );

    const grand = useMemo(() => {
        const acc = emptyTotals();
        groups.forEach((g) => {
            const t = sumStatus(g);
            STATUS.forEach((s) => (acc[s.key] += t[s.key]));
        });
        return acc;
    }, [groups]);

    return { cards, grand, grandTotal: totalOf(grand) };
}

export interface ProductionMetric {
    key: string;
    name: string;
    day: number;
    cumulative: number;
    shifts: number[];
}

/** Sản lượng NGÀY SẢN XUẤT hiện tại (trước 07:00 = ngày hôm trước, xem productionDay.ts), tất cả đơn vị (dùng chung queryKey với bảng "Sản lượng"). */
export function useProductionMetrics() {
    const today = useProductionDay();
    const dayKey = today.format('YYYY-MM-DD');
    const fetchAnalysis = (path: string) => async () => {
        const res = await api.get(`/analysics/${path}?date=${today.toISOString()}&department=`);
        return res.data.data || [];
    };
    const { data: vhk = [] } = useQuery({
        queryKey: ['analysicsVHK', '', dayKey],
        queryFn: fetchAnalysis('vhk'),
        refetchInterval: 2 * 60 * 1000,
    });
    const { data: vhx = [] } = useQuery({
        queryKey: ['analysicsVHX', '', dayKey],
        queryFn: fetchAnalysis('vhx'),
        refetchInterval: 2 * 60 * 1000,
    });
    const { data: tkm = [] } = useQuery({
        queryKey: ['analysicsVHXE', '', dayKey],
        queryFn: fetchAnalysis('tkm'),
        refetchInterval: 2 * 60 * 1000,
    });

    const metrics: ProductionMetric[] = useMemo(() => {
        const all = [vhk, vhx, tkm].flatMap((d: any) => (Array.isArray(d) ? d : []));
        return productions.map((p) => {
            const row = all.find((r: any) => r.jobType === p.key);
            const shift = (n: number) => row?.selectedDay?.shifts?.find((s: any) => s.shift === n)?.production || 0;
            return {
                key: p.key,
                name: p.name,
                day: row?.selectedDay?.dayTotal || 0,
                cumulative: row?.cumulativeTotal || 0,
                shifts: [shift(1), shift(2), shift(3)],
            };
        });
    }, [vhk, vhx, tkm]);

    return { today, metrics };
}
