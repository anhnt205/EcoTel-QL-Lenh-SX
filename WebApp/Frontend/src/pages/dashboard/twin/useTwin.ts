// Dữ liệu + trạng thái chọn của màn Digital Twin: tải thiết bị của ngày sản xuất, lọc theo nhóm / trạng thái / ô tìm kiếm, nhớ thiết bị đang chọn.
import { useCallback, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../../config/api.config';
import { LEGACY_BACKEND } from '../../../config/features';
import { StatusDeviceEnum } from '../../../enums';
import { useProductionDay } from '../productionDay';
import type { TwinGroup } from './twinLayout';
import { TkVehicleData, TwinData, TwinDevice, twinSearchText } from './twinTypes';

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

/**
 * Sản lượng từng xe của ngày sản xuất lấy từ Thống kê. Chỉ có ở bản có phần mềm Thống kê (dev / gdata); bản thật (build LEGACY) bỏ qua
 * và dùng sản lượng của Điều phối. Lỗi (chưa cấu hình, không có quyền Thống kê…) không chặn màn hình: giao diện hiện lý do và dùng số của Điều phối.
 */
export function useTwinThongke(enabled: boolean) {
    const date = useProductionDay().format('YYYY-MM-DD');
    return useQuery<TkVehicleData>({
        queryKey: ['dispatch-twin-thongke', date],
        queryFn: () => api.get('/dispatch-board/twin-thongke', { params: { date } }).then((res) => res.data.data),
        enabled: enabled && !LEGACY_BACKEND,
        refetchInterval: REFRESH_MS,
        refetchIntervalInBackground: false,
        retry: 0,
    });
}

/** Mặc định ẩn thiết bị niêm cất cho đỡ rối; bật lại bằng thanh trạng thái dưới bản đồ. */
const DEFAULT_STATUSES: string[] = [StatusDeviceEnum.AVAILABLE, StatusDeviceEnum.IN_USE, StatusDeviceEnum.MAINTENANCE];

export function useTwinState(enabled: boolean) {
    const board = useTwinBoard(enabled);
    const tkQuery = useTwinThongke(enabled);
    const [group, setGroupRaw] = useState<TwinGroup>('truck');
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [statuses, setStatuses] = useState<string[]>(DEFAULT_STATUSES);
    const [query, setQuery] = useState('');

    const all: TwinDevice[] = useMemo(() => board.data?.devices ?? [], [board.data]);
    const ofGroup = useMemo(() => all.filter((d) => d.group === group), [all, group]);

    /** Số thiết bị mỗi trạng thái trong nhóm đang xem (cho thanh trạng thái). */
    const statusCounts = useMemo(() => {
        const m: Record<string, number> = {};
        ofGroup.forEach((d) => (m[d.deviceStatus] = (m[d.deviceStatus] || 0) + 1));
        return m;
    }, [ofGroup]);

    /** Danh sách bên trái: nhóm đang chọn, lọc theo trạng thái + ô tìm kiếm. */
    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        return ofGroup.filter((d) => statuses.includes(d.deviceStatus) && (!q || twinSearchText(d).includes(q)));
    }, [ofGroup, statuses, query]);

    /** Chấm trên bản đồ: MỌI nhóm (để thấy máy xúc cùng xe của nó), chỉ lọc theo trạng thái. */
    const onMap = useMemo(() => all.filter((d) => statuses.includes(d.deviceStatus)), [all, statuses]);

    /** Máy xúc → các xe tải được máy đó phục vụ trong ngày (theo lệnh điều hành). */
    const trucksByExcavator = useMemo(() => {
        const m: Record<string, TwinDevice[]> = {};
        all.forEach((d) => {
            if (d.group === 'truck' && d.excavatorId) (m[d.excavatorId] ||= []).push(d);
        });
        return m;
    }, [all]);

    // Chưa chọn (hoặc thiết bị đã biến mất khỏi dữ liệu) → lấy thiết bị đang hoạt động đầu tiên trong danh sách đang hiện.
    const selected = useMemo(
        () => all.find((d) => d.id === selectedId) ?? visible.find((d) => d.deviceStatus === StatusDeviceEnum.IN_USE) ?? visible[0] ?? null,
        [all, selectedId, visible],
    );

    const setGroup = useCallback((g: TwinGroup) => {
        setGroupRaw(g);
        setSelectedId(null);
        setQuery('');
    }, []);
    const toggleStatus = useCallback((s: string) => setStatuses((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s])), []);
    /** Bấm chấm trên bản đồ: nhảy sang đúng nhóm của thiết bị đó để danh sách và bảng thông tin khớp. */
    const select = useCallback(
        (id: string) => {
            const d = all.find((x) => x.id === id);
            if (d && d.group !== group) setGroupRaw(d.group);
            setSelectedId(id);
        },
        [all, group],
    );

    return {
        isLoading: board.isLoading,
        isError: board.isError,
        counts: board.data?.counts ?? {},
        all,
        group,
        setGroup,
        selected,
        select,
        statuses,
        toggleStatus,
        statusCounts,
        query,
        setQuery,
        visible,
        onMap,
        trucksByExcavator,
        tk: tkQuery.data,
        tkError: tkQuery.isError ? String((tkQuery.error as any)?.response?.data?.message || (tkQuery.error as Error)?.message || 'lỗi không rõ') : null,
    };
}

export type TwinState = ReturnType<typeof useTwinState>;
