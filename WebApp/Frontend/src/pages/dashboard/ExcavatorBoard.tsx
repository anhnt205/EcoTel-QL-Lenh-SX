// "Bảng điều hành" của Tổng quan — màn hình cho PHÒNG ĐIỀU KHIỂN, thiết kế 3D trong một trang (chủ dự án, 2026-12-09):
//  1. Khối Máy xúc: có bao nhiêu máy xúc; mỗi máy xúc ở đâu, phục vụ bao nhiêu xe vận tải (Số xe VT), sản lượng Đất / Than.
//  2. Khối Xe vận tải: tổng số xe; mỗi chủng loại bao nhiêu con, chở bao nhiêu Đất / Than.
//  3. Hàng đơn vị phân xưởng (Khai thác, STTT, Khoan…): mỗi đơn vị bao nhiêu máy; rê chuột vào máy → thẻ chi tiết máy đó đang
//     xúc cho những xe vận tải nào, sản lượng.
// Căn cứ theo LỆNH SẢN XUẤT + báo chuyến. Dữ liệu: GET /api/dispatch-board/excavators. Số liệu gom nhóm ở boardSummary.ts (có
// test); các khối 3D ở BoardPanels.tsx; thẻ chi tiết ở BoardCard.tsx; ảnh ở public/image/board.
import React, { useMemo, useState } from 'react';
import { Box, IconButton, InputBase, MenuItem, Select, Typography } from '@mui/material';
import { ChevronLeft, ChevronRight, Refresh } from '@mui/icons-material';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import api from '../../config/api.config';
import { hudPanelSx, useOverviewTheme } from './overviewTheme';
import { productionDay } from './productionDay';
import { fleetTypeRows, groupByUnit, sumKinds, vehicleTypeRows } from './boardSummary';
import { BoardData, coalText, fmt, kindColors, landText, SANS, searchText } from './boardTypes';
import { Backdrop, ExcavatorPanel, UnitPanel, VehiclePanel } from './BoardPanels';

export type { BoardData, BoardExcavator, BoardVehicle } from './boardTypes';

const REFRESH_MS = 60 * 1000;

function useBoard(date: string) {
    return useQuery<BoardData>({
        queryKey: ['dispatch-board', date],
        queryFn: () => api.get('/dispatch-board/excavators', { params: { date } }).then((res) => res.data.data),
        refetchInterval: REFRESH_MS,
        refetchIntervalInBackground: false,
        retry: 1,
    });
}

export default function ExcavatorBoard() {
    const { p } = useOverviewTheme();
    const k = kindColors(p);
    const [date, setDate] = useState(() => productionDay().format('YYYY-MM-DD')); // ngày sản xuất: trước 07:00 = hôm trước (ca 3)
    const [q, setQ] = useState('');
    const [dept, setDept] = useState('');
    const board = useBoard(date);
    const data = board.data;

    const depts = useMemo(
        () => [...new Set((data?.excavators ?? []).map((e) => e.department?.code).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, 'vi', { numeric: true })),
        [data],
    );
    const shown = useMemo(() => {
        const needle = q.trim().toLowerCase();
        return (data?.excavators ?? []).filter((e) => (!dept || e.department?.code === dept) && (!needle || searchText(e).includes(needle)));
    }, [data, q, dept]);
    const isToday = date === productionDay().format('YYYY-MM-DD');
    // Số xe vận tải = TỔNG xe vận tải/khai thác đang ở trạng thái "Đang hoạt động" (đã nhập lệnh), kể cả xe không gắn máy xúc — cùng nguồn
    // với bảng đơn vị ở Tổng quan. Là trạng thái hiện tại nên chỉ dùng cho ngày sản xuất hôm nay; ngày khác / máy chủ cũ: đếm xe gắn máy xúc.
    // Đang lọc đơn vị / tìm kiếm: chỉ tính xe thuộc các máy xúc đang hiện.
    const fleet = isToday ? data?.fleet : undefined;
    const fleetShown = useMemo(() => {
        if (!fleet) return undefined;
        if (!dept && !q.trim()) return fleet.vehicles;
        const ids = new Set(shown.flatMap((e) => e.vehicles.map((v) => v.id)));
        return fleet.vehicles.filter((v) => ids.has(v.id));
    }, [fleet, shown, dept, q]);
    const sums = useMemo(() => {
        const vehicles = new Map<string, boolean>(); // mã xe -> có đang chạy lệnh không
        shown.forEach((e) => e.vehicles.forEach((v) => vehicles.set(v.id, vehicles.get(v.id) || v.status === 'in_progress')));
        return {
            vehicles: fleetShown ? fleetShown.length : vehicles.size,
            activeVehicles: fleetShown ? fleetShown.length : [...vehicles.values()].filter(Boolean).length, // xe đang hoạt động = xe đã nhập lệnh
            trips: shown.reduce((s, e) => s + e.trips, 0),
            m3: shown.reduce((s, e) => s + e.cubicMeter, 0),
            ton: shown.reduce((s, e) => s + e.ton, 0),
            ...sumKinds(shown),
        };
    }, [shown, fleetShown]);
    const eligible = useMemo(() => (fleet ? new Set(fleet.eligibleIds) : undefined), [fleet]);
    const vehicleRows = useMemo(() => (fleetShown ? fleetTypeRows(shown, fleetShown, eligible) : vehicleTypeRows(shown)), [shown, fleetShown, eligible]);
    const groups = useMemo(() => groupByUnit(shown), [shown]);
    const hasKinds = sums.land.cubicMeter + sums.coal.cubicMeter > 0;
    const shiftDay = (n: number) => setDate((d) => dayjs(d).add(n, 'day').format('YYYY-MM-DD'));

    const chip = (label: string, value: string, color?: string) => (
        <Box sx={{ ...hudPanelSx(p), bgcolor: p.panelBg, px: 1.25, py: 0.5, display: 'flex', alignItems: 'baseline', gap: 0.75, borderRadius: '10px', boxShadow: p.mode === 'dark' ? '0 2px 0 rgba(130,66,12,.5), 0 8px 14px rgba(0,0,0,.45)' : '0 2px 0 rgba(200,100,20,.25), 0 6px 12px rgba(15,23,42,.12)' }}>
            <Typography sx={{ fontFamily: SANS, fontSize: 11, color: color ?? p.muted, fontWeight: color ? 700 : 400 }}>{label}</Typography>
            <Typography sx={{ fontFamily: SANS, fontWeight: 800, fontSize: 15, color: p.ink }}>{value}</Typography>
        </Box>
    );

    return (
        <Box sx={{ position: 'relative', isolation: 'isolate', display: 'flex', flexDirection: 'column', gap: 1, height: '100%', minHeight: 0, p: 0.75 }}>
            <Backdrop />

            {/* Thanh điều khiển */}
            <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1, flex: 'none' }}>
                <Box sx={{ ...hudPanelSx(p), bgcolor: p.panelBg, display: 'flex', alignItems: 'center', px: 0.5 }}>
                    <IconButton size="small" onClick={() => shiftDay(-1)} aria-label="Ngày trước" sx={{ color: p.ink }}><ChevronLeft fontSize="small" /></IconButton>
                    <InputBase
                        type="date"
                        value={date}
                        onChange={(ev) => ev.target.value && setDate(ev.target.value)}
                        inputProps={{ 'aria-label': 'Ngày làm việc' }}
                        sx={{ fontFamily: SANS, fontSize: 13, color: p.ink, width: 140, '& input': { colorScheme: p.mode } }}
                    />
                    <IconButton size="small" onClick={() => shiftDay(1)} aria-label="Ngày sau" sx={{ color: p.ink }}><ChevronRight fontSize="small" /></IconButton>
                </Box>
                {!isToday && (
                    <Typography onClick={() => setDate(productionDay().format('YYYY-MM-DD'))} sx={{ fontFamily: SANS, fontSize: 12, color: p.accent, cursor: 'pointer', textDecoration: 'underline' }}>Hôm nay</Typography>
                )}
                <Select
                    size="small"
                    displayEmpty
                    value={dept}
                    onChange={(ev) => setDept(String(ev.target.value))}
                    sx={{ fontFamily: SANS, fontSize: 13, color: p.ink, bgcolor: p.panelBg, minWidth: 150, '& .MuiOutlinedInput-notchedOutline': { borderColor: p.hudBorder } }}
                >
                    <MenuItem value="" sx={{ fontFamily: SANS, fontSize: 13 }}>Tất cả đơn vị</MenuItem>
                    {depts.map((d) => <MenuItem key={d} value={d} sx={{ fontFamily: SANS, fontSize: 13 }}>{d}</MenuItem>)}
                </Select>
                <InputBase
                    placeholder="Tìm máy xúc, xe, điểm xúc, điểm đổ…"
                    value={q}
                    onChange={(ev) => setQ(ev.target.value)}
                    sx={{ ...hudPanelSx(p), bgcolor: p.panelBg, px: 1.25, fontFamily: SANS, fontSize: 13, color: p.ink, minWidth: 220, flex: '0 1 300px' }}
                />
                <Box sx={{ flex: 1 }} />
                {chip('Máy xúc', String(shown.length))}
                {chip('Xe VT', String(sums.vehicles))}
                {chip('Chuyến', fmt(sums.trips, 0))}
                {hasKinds ? (
                    <>
                        {chip('Đất', landText(sums.land), k.land)}
                        {chip('Than', coalText(sums.coal), k.coal)}
                    </>
                ) : (
                    chip('Sản lượng', `${fmt(sums.m3, 0)} m³${sums.ton > 0 ? ` · ${fmt(sums.ton, 0)} tấn` : ''}`)
                )}
                <IconButton size="small" onClick={() => board.refetch()} disabled={board.isFetching} aria-label="Làm mới" title={data ? `Cập nhật ${dayjs(data.generatedAt).format('HH:mm:ss')} · tự làm mới mỗi phút` : 'Làm mới'} sx={{ color: p.accent }}>
                    <Refresh fontSize="small" />
                </IconButton>
            </Box>

            {/* Sàn 3D: cả trang vừa một màn hình, không cuộn trang (từng khối cuộn trong khung) */}
            <Box sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 1.25 }}>
                {board.isLoading && <Typography sx={{ fontFamily: SANS, fontSize: 13, color: p.muted, p: 2 }}>Đang tải bảng điều hành…</Typography>}
                {board.isError && !data && (
                    <Typography sx={{ fontFamily: SANS, fontSize: 13, color: p.order[3], p: 2 }}>
                        Không tải được bảng điều hành: {(board.error as any)?.response?.data?.message || (board.error as any)?.message}
                    </Typography>
                )}
                {data && shown.length === 0 && (
                    <Typography sx={{ fontFamily: SANS, fontSize: 13, color: p.muted, p: 2 }}>
                        {data.excavators.length === 0
                            ? `Ngày ${dayjs(date).format('DD/MM/YYYY')} chưa có lệnh xe nào gắn máy xúc.`
                            : 'Không có máy xúc khớp bộ lọc.'}
                    </Typography>
                )}
                {data && shown.length > 0 && (
                    <>
                        {/* Hàng trên: Máy xúc | Xe vận tải — cùng rộng, cùng cao */}
                        <Box sx={{ flex: '1.45 1 0', minHeight: 250, display: 'grid', gap: 1.5, gridTemplateColumns: 'repeat(2, minmax(0, 1fr))'}}>
                            <ExcavatorPanel rows={shown} land={sums.land} coal={sums.coal} />
                            <VehiclePanel rows={vehicleRows} allActive={!!fleetShown} total={sums.vehicles} active={sums.activeVehicles} trips={sums.trips} />
                        </Box>
                        {/* Hàng dưới: mỗi đơn vị phân xưởng một khối, từ trái qua phải (Khai thác, STTT, Khoan…) */}
                        <Box
                            sx={{
                                flex: '1 1 0',
                                minHeight: 190,
                                display: 'grid',
                                gap: 1.5,
                                gridTemplateColumns:
                                    groups.length <= 2
                                        ? 'repeat(2, minmax(0, 1fr))' // thẳng cột với hàng trên (cùng chiều ngang)
                                        : groups.length <= 4
                                          ? groups.map((g) => `minmax(0, ${1 + Math.min(1, g.excavators.length / 12)}fr)`).join(' ')
                                          : 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
                            }}
                        >
                            {groups.map((g) => <UnitPanel key={g.key || 'none'} group={g} />)}
                        </Box>
                    </>
                )}
            </Box>
        </Box>
    );
}
