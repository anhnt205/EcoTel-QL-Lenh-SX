// Dữ liệu + trạng thái chọn của màn Digital Twin: tải thiết bị của ngày sản xuất, lọc theo nhóm / trạng thái / ô tìm kiếm, nhớ thiết bị đang chọn.
import { useCallback, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../../config/api.config';
import { StatusDeviceEnum } from '../../../enums';
import { useProductionDay } from '../productionDay';
import type { TwinGroup } from './twinLayout';
import { TwinData, TwinDevice, twinSearchText } from './twinTypes';

const REFRESH_MS = 2 * 60 * 1000;

export function useTwinBoard(enabled: boolean) {
    const date = useProductionDay().format('YYYY-MM-DD');
    return useQuery<TwinData>({
        queryKey: ['dispatch-twin', date],
        queryFn: () => api.get('/dispatch-board/twin', { params: { date } }).then((res) => res.data.data),
        enabled,
        refetchInterval: REFRESH_MS,
        refetchIntervalInBackground: false,
        retry: 1,
    });
}

/** Mặc định ẩn thiết bị niêm cất cho đỡ rối; bật lại bằng thanh trạng thái dưới bản đồ. */
const DEFAULT_STATUSES: string[] = [StatusDeviceEnum.AVAILABLE, StatusDeviceEnum.IN_USE, StatusDeviceEnum.MAINTENANCE];

export function useTwinState(enabled: boolean) {
    const board = useTwinBoard(enabled);
    const [group, setGroupRaw] = useState<TwinGroup>('truck');
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [statuses, setStatuses] = useState<string[]>(DEFAULT_STATUSES);
    const [query, setQuery] = useState('');

    const all: TwinDevice[] = board.data?.devices ?? [];
    const ofGroup = useMemo(() => all.filter((d) => d.group === group), [all, group]);

    /** Số thiết bị mỗi trạng thái trong nhóm đang xem (cho thanh trạng thái). */
    const statusCounts = useMemo(() => {
        const m: Record<string, number> = {};
        ofGroup.forEach((d) => (m[d.deviceStatus] = (m[d.deviceStatus] || 0) + 1));
        return m;
    }, [ofGroup]);

    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        return ofGroup.filter((d) => statuses.includes(d.deviceStatus) && (!q || twinSearchText(d).includes(q)));
    }, [ofGroup, statuses, query]);

    // Chưa chọn (hoặc thiết bị đã biến mất khỏi dữ liệu) → lấy thiết bị đang hoạt động đầu tiên trong danh sách đang hiện.
    const selected = useMemo(
        () => all.find((d) => d.id === selectedId && d.group === group) ?? visible.find((d) => d.deviceStatus === StatusDeviceEnum.IN_USE) ?? visible[0] ?? null,
        [all, selectedId, group, visible],
    );

    const setGroup = useCallback((g: TwinGroup) => {
        setGroupRaw(g);
        setSelectedId(null);
        setQuery('');
    }, []);
    const toggleStatus = useCallback((s: string) => setStatuses((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s])), []);

    return {
        isLoading: board.isLoading,
        isError: board.isError,
        counts: board.data?.counts ?? {},
        group,
        setGroup,
        selected,
        select: setSelectedId,
        statuses,
        toggleStatus,
        statusCounts,
        query,
        setQuery,
        visible,
    };
}

export type TwinState = ReturnType<typeof useTwinState>;
