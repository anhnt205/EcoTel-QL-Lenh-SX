// "Bảng điều hành" của Tổng quan (bố cục theo ảnh vẽ tay của chủ dự án, 2026-12-09): trên cùng bảng Máy xúc (sản lượng, số
// xe, điểm đổ) và bảng Xe vận tải (chủng loại: số lượng – sản lượng); bên dưới mỗi đơn vị một bảng liệt kê máy xúc + trạng
// thái, rê chuột vào một máy thì hiện THẺ CHI TIẾT của máy đó (danh sách xe, chuyến, m³, tấn). Căn cứ theo LỆNH SẢN XUẤT +
// báo chuyến. Dữ liệu: GET /api/dispatch-board/excavators. Phần tính gom nhóm nằm ở boardSummary.ts (có test).
import React, { useMemo, useState } from 'react';
import { Box, IconButton, InputBase, MenuItem, Select, Tooltip, Typography } from '@mui/material';
import { ChevronLeft, ChevronRight, Refresh } from '@mui/icons-material';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import api from '../../config/api.config';
// Cùng phông với menu bên trái (SideNav.tsx) để giao diện đồng bộ
const SANS = 'Arial, Helvetica, sans-serif';
import { hudPanelSx, useOverviewTheme } from './overviewTheme';
import { productionDay } from './productionDay';
import { excavatorState, groupByUnit, UnitGroup, VehicleTypeRow, vehicleTypeRows } from './boardSummary';

export interface BoardVehicle {
    id: string;
    code: string;
    vehicleNumber: string;
    model: string;
    department: { code: string; name: string } | null;
    status: string | null; // in_progress | pending | warning | completed
    trips: number;
    cubicMeter: number;
    ton: number;
}

export interface BoardExcavator {
    id: string;
    code: string;
    name: string;
    model: string;
    department: { code: string; name: string } | null;
    locations: string[];
    vehicleCount: number;
    activeCount: number;
    trips: number;
    cubicMeter: number;
    ton: number;
    vehicles: BoardVehicle[];
}

export interface BoardData {
    date: string;
    generatedAt: string;
    orders: number;
    excavators: BoardExcavator[];
    totals: { excavators: number; vehicles: number; trips: number; cubicMeter: number; ton: number };
}

const REFRESH_MS = 60 * 1000;
const fmt = (n: number, d = 1) => (n || 0).toLocaleString('vi-VN', { maximumFractionDigits: d });

/** Chuỗi để tìm kiếm trên một thẻ: máy xúc, đơn vị, điểm đổ, mã/kiểu/đơn vị của các xe. */
const searchText = (e: BoardExcavator) =>
    [e.code, e.name, e.model, e.department?.code, e.department?.name, ...e.locations, ...e.vehicles.flatMap((v) => [v.code, v.vehicleNumber, v.model, v.department?.code])]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

function useBoard(date: string) {
    return useQuery<BoardData>({
        queryKey: ['dispatch-board', date],
        queryFn: () => api.get('/dispatch-board/excavators', { params: { date } }).then((res) => res.data.data),
        refetchInterval: REFRESH_MS,
        refetchIntervalInBackground: false,
        retry: 1,
    });
}

function StatusDot({ status }: { status: string | null }) {
    const { p } = useOverviewTheme();
    const color = status === 'in_progress' ? p.order[1] : status === 'pending' ? p.order[2] : status === 'warning' ? p.order[3] : p.order[0];
    const label = status === 'in_progress' ? 'Đang chạy' : status === 'pending' ? 'Chưa nhận lệnh' : status === 'warning' ? 'Lỗi' : status === 'completed' ? 'Đã hoàn thành' : '';
    return <Box title={label} sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: color, flex: 'none' }} />;
}

function ExcavatorCard({ e }: { e: BoardExcavator }) {
    const { p } = useOverviewTheme();
    const locs = e.locations.length > 2 ? `${e.locations.slice(0, 2).join(', ')} +${e.locations.length - 2}` : e.locations.join(', ');
    return (
        <Box sx={{ ...hudPanelSx(p), bgcolor: p.panelBg, overflow: 'hidden', display: 'flex', flexDirection: 'column', minWidth: 0, maxHeight: 330 }}>
            {/* Đầu thẻ: đơn vị – mã máy xúc → điểm đổ ⇒ tổng số xe */}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1.25, py: 0.75, borderBottom: `2px solid ${p.accent}`, bgcolor: p.cardSolid, flex: 'none' }}>
                <Typography sx={{ fontFamily: SANS, fontWeight: 700, fontSize: 14, color: p.ink, whiteSpace: 'nowrap' }}>
                    {e.department?.code ? `${e.department.code} – ` : ''}{e.code}
                </Typography>
                {locs && (
                    <Typography noWrap title={e.locations.join(', ')} sx={{ fontFamily: SANS, fontSize: 12, color: p.soft, flex: 1, minWidth: 0 }}>
                        → {locs}
                    </Typography>
                )}
                {!locs && <Box sx={{ flex: 1 }} />}
                <Typography sx={{ fontFamily: SANS, fontWeight: 700, fontSize: 13, color: p.accent, whiteSpace: 'nowrap' }}>
                    ⇒ tổng {e.vehicleCount} xe
                </Typography>
            </Box>
            <Box sx={{ display: 'flex', minHeight: 0, flex: 1 }}>
                {/* Danh sách xe đang phục vụ */}
                <Box sx={{ flex: 1, minWidth: 0, overflowY: 'auto', py: 0.5 }}>
                    {e.vehicles.map((v) => (
                        <Box key={v.id} sx={{ display: 'flex', alignItems: 'center', gap: 0.75, px: 1.25, py: 0.25, fontFamily: SANS, fontSize: 12.5, color: p.ink }}>
                            <StatusDot status={v.status} />
                            <Box component="span" sx={{ fontWeight: 700, minWidth: 44 }}>{v.code}</Box>
                            <Typography noWrap component="span" sx={{ fontFamily: 'inherit', fontSize: 'inherit', color: p.soft, flex: 1, minWidth: 0 }} title={v.vehicleNumber || undefined}>
                                {v.model}{v.department?.code ? ` – ${v.department.code}` : ''}
                            </Typography>
                            {v.trips > 0 && (
                                <Box component="span" sx={{ color: p.muted, fontSize: 11, whiteSpace: 'nowrap' }}>
                                    {v.trips} ch · {fmt(v.cubicMeter, 0)} m³
                                </Box>
                            )}
                        </Box>
                    ))}
                </Box>
                {/* Sản lượng */}
                <Box sx={{ flex: 'none', minWidth: 130, borderLeft: `1px solid ${p.hudBorder}`, px: 1.25, py: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'flex-end', gap: 0.25 }}>
                    <Typography sx={{ fontFamily: SANS, fontWeight: 700, fontSize: 24, lineHeight: 1.1, color: p.ink }}>
                        {fmt(e.cubicMeter, 0)}
                        <Box component="span" sx={{ fontSize: 13, ml: 0.5, color: p.muted }}>m³</Box>
                    </Typography>
                    {e.ton > 0 && (
                        <Typography sx={{ fontFamily: SANS, fontWeight: 700, fontSize: 14, color: p.ink }}>
                            {fmt(e.ton, 0)} <Box component="span" sx={{ fontSize: 11, color: p.muted }}>tấn</Box>
                        </Typography>
                    )}
                    <Typography sx={{ fontFamily: SANS, fontSize: 11.5, color: p.muted }}>{e.trips} chuyến</Typography>
                    <Typography sx={{ fontFamily: SANS, fontSize: 11, color: p.muted }}>{e.activeCount}/{e.vehicleCount} xe đang chạy</Typography>
                </Box>
            </Box>
        </Box>
    );
}

/** Khung một bảng: đầu bảng (tên + số liệu tóm tắt) và phần thân. */
function BoardPanel({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
    const { p } = useOverviewTheme();
    return (
        <Box sx={{ ...hudPanelSx(p), bgcolor: p.panelBg, overflow: 'hidden', display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, px: 1.25, py: 0.75, borderBottom: `2px solid ${p.accent}`, bgcolor: p.cardSolid, flex: 'none' }}>
                <Typography sx={{ fontFamily: SANS, fontWeight: 700, fontSize: 14, color: p.ink, flex: 1, minWidth: 0 }} noWrap>{title}</Typography>
                {right && <Typography sx={{ fontFamily: SANS, fontSize: 12, color: p.soft, whiteSpace: 'nowrap' }}>{right}</Typography>}
            </Box>
            {/* thân bảng chiếm hết chỗ còn lại của khung, dài hơn thì cuộn trong khung → các bảng cùng hàng luôn bằng nhau */}
            <Box sx={{ overflowY: 'auto', flex: 1, minHeight: 0, py: 0.5 }}>{children}</Box>
        </Box>
    );
}

const TABLE_ROW = { display: 'grid', alignItems: 'center', columnGap: 1.5, px: 1.25, py: 0.35, fontFamily: SANS, fontSize: 12.5 } as const;

/** Thanh tỉ lệ nhỏ (so với giá trị lớn nhất trong bảng) — lấp chỗ trống giữa các cột, giúp so nhanh bằng mắt. */
function ShareBar({ value, max }: { value: number; max: number }) {
    const { p } = useOverviewTheme();
    const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
    return (
        <Box sx={{ height: 6, borderRadius: 3, bgcolor: p.track, overflow: 'hidden' }}>
            <Box sx={{ width: `${pct}%`, height: '100%', bgcolor: p.accent, opacity: 0.75 }} />
        </Box>
    );
}

/** Bảng "Máy xúc": máy xúc (sản lượng) : số lượng xe (điểm đổ). */
function ExcavatorTable({ rows }: { rows: BoardExcavator[] }) {
    const { p } = useOverviewTheme();
    const cols = 'minmax(110px, 0.9fr) minmax(60px, 1fr) 84px 52px minmax(0, 1.5fr)';
    const max = Math.max(0, ...rows.map((e) => e.cubicMeter));
    return (
        <BoardPanel title="Máy xúc" right={`${rows.length} máy`}>
            <Box sx={{ ...TABLE_ROW, gridTemplateColumns: cols, color: p.muted, fontSize: 11 }}>
                <span>Máy xúc</span><span /><Box component="span" sx={{ textAlign: 'right' }}>Sản lượng</Box><Box component="span" sx={{ textAlign: 'right' }}>Số xe</Box><span>Điểm đổ</span>
            </Box>
            {rows.map((e) => (
                <Box key={e.id} sx={{ ...TABLE_ROW, gridTemplateColumns: cols, color: p.ink }}>
                    <Typography noWrap component="span" sx={{ fontFamily: 'inherit', fontSize: 'inherit', fontWeight: 700 }} title={e.model || undefined}>
                        {e.code}{e.model && <Box component="span" sx={{ fontWeight: 400, color: p.muted, ml: 0.75 }}>{e.model}</Box>}
                    </Typography>
                    <ShareBar value={e.cubicMeter} max={max} />
                    <Box component="span" sx={{ textAlign: 'right', fontWeight: 700 }}>{fmt(e.cubicMeter, 0)} <Box component="span" sx={{ fontWeight: 400, color: p.muted, fontSize: 11 }}>m³</Box></Box>
                    <Box component="span" sx={{ textAlign: 'right' }}>{e.vehicleCount}</Box>
                    <Typography noWrap component="span" sx={{ fontFamily: 'inherit', fontSize: 'inherit', color: p.soft }} title={e.locations.join(', ') || undefined}>
                        {e.locations.length ? e.locations.join(', ') : '—'}
                    </Typography>
                </Box>
            ))}
        </BoardPanel>
    );
}

/** Bảng "Xe vận tải": chủng loại xe : số lượng – sản lượng chạy được. */
function VehicleTypeTable({ rows }: { rows: VehicleTypeRow[] }) {
    const { p } = useOverviewTheme();
    const cols = 'minmax(110px, 0.9fr) minmax(60px, 1fr) 64px 84px';
    const total = rows.reduce((s, r) => s + r.count, 0);
    const max = Math.max(0, ...rows.map((r) => r.cubicMeter));
    return (
        <BoardPanel title="Xe vận tải" right={`${total} xe`}>
            <Box sx={{ ...TABLE_ROW, gridTemplateColumns: cols, color: p.muted, fontSize: 11 }}>
                <span>Chủng loại xe</span><span /><Box component="span" sx={{ textAlign: 'right' }}>Số lượng</Box><Box component="span" sx={{ textAlign: 'right' }}>Sản lượng</Box>
            </Box>
            {rows.map((r) => (
                <Box key={r.model} sx={{ ...TABLE_ROW, gridTemplateColumns: cols, color: p.ink }}>
                    <Typography noWrap component="span" sx={{ fontFamily: 'inherit', fontSize: 'inherit', fontWeight: 700 }}>{r.model}</Typography>
                    <ShareBar value={r.cubicMeter} max={max} />
                    <Box component="span" sx={{ textAlign: 'right' }}>{r.count}</Box>
                    <Box component="span" sx={{ textAlign: 'right', fontWeight: 700 }}>
                        {fmt(r.cubicMeter, 0)} <Box component="span" sx={{ fontWeight: 400, color: p.muted, fontSize: 11 }}>m³</Box>
                    </Box>
                </Box>
            ))}
        </BoardPanel>
    );
}

/** Bảng một đơn vị: liệt kê máy xúc của đơn vị + trạng thái; rê chuột vào một máy thì hiện thẻ chi tiết của máy đó. */
function UnitPanel({ group }: { group: UnitGroup<BoardExcavator> }) {
    const { p } = useOverviewTheme();
    const vehicles = new Set(group.excavators.flatMap((e) => e.vehicles.map((v) => v.id))).size;
    const m3 = group.excavators.reduce((s, e) => s + e.cubicMeter, 0);
    return (
        <BoardPanel title={group.label} right={`${group.excavators.length} máy xúc · ${vehicles} xe · ${fmt(m3, 0)} m³`}>
            {group.excavators.map((e) => {
                const running = excavatorState(e) === 'running';
                return (
                    <Tooltip
                        key={e.id}
                        placement="right-start"
                        enterDelay={120}
                        enterTouchDelay={0}
                        leaveTouchDelay={6000}
                        componentsProps={{ tooltip: { sx: { bgcolor: 'transparent', p: 0, m: 0, maxWidth: 'none' } } }}
                        title={<Box sx={{ width: 460, maxWidth: '92vw' }}><ExcavatorCard e={e} /></Box>}
                    >
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, px: 1.25, py: 0.4, fontFamily: SANS, fontSize: 12.5, color: p.ink, cursor: 'default', '&:hover': { bgcolor: p.track } }}>
                            <Box title={running ? 'Đang chạy' : 'Chưa chạy'} sx={{ width: 8, height: 8, borderRadius: '50%', flex: 'none', bgcolor: running ? p.order[1] : p.order[0] }} />
                            <Box component="span" sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{e.department?.code ? `${e.department.code} – ` : ''}{e.code}</Box>
                            <Typography noWrap component="span" sx={{ fontFamily: 'inherit', fontSize: 'inherit', color: p.soft, flex: 1, minWidth: 0 }}>{e.model}</Typography>
                            <Box component="span" sx={{ color: p.muted, fontSize: 11.5, whiteSpace: 'nowrap' }}>{e.activeCount}/{e.vehicleCount} xe</Box>
                            <Box component="span" sx={{ fontWeight: 700, minWidth: 64, textAlign: 'right', whiteSpace: 'nowrap' }}>{fmt(e.cubicMeter, 0)} m³</Box>
                        </Box>
                    </Tooltip>
                );
            })}
        </BoardPanel>
    );
}

export default function ExcavatorBoard() {
    const { p } = useOverviewTheme();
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
    const sums = useMemo(
        () => ({
            vehicles: new Set(shown.flatMap((e) => e.vehicles.map((v) => v.id))).size,
            trips: shown.reduce((s, e) => s + e.trips, 0),
            m3: shown.reduce((s, e) => s + e.cubicMeter, 0),
            ton: shown.reduce((s, e) => s + e.ton, 0),
        }),
        [shown],
    );
    const vehicleRows = useMemo(() => vehicleTypeRows(shown), [shown]);
    const groups = useMemo(() => groupByUnit(shown), [shown]);
    const shiftDay = (n: number) => setDate((d) => dayjs(d).add(n, 'day').format('YYYY-MM-DD'));
    const isToday = date === productionDay().format('YYYY-MM-DD');

    const chip = (label: string, value: string) => (
        <Box sx={{ ...hudPanelSx(p), bgcolor: p.panelBg, px: 1.25, py: 0.5, display: 'flex', alignItems: 'baseline', gap: 0.75 }}>
            <Typography sx={{ fontFamily: SANS, fontSize: 11, color: p.muted }}>{label}</Typography>
            <Typography sx={{ fontFamily: SANS, fontWeight: 700, fontSize: 15, color: p.ink }}>{value}</Typography>
        </Box>
    );

    return (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, height: '100%', minHeight: 0 }}>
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
                    <MenuItem value="">Tất cả đơn vị</MenuItem>
                    {depts.map((d) => <MenuItem key={d} value={d}>{d}</MenuItem>)}
                </Select>
                <InputBase
                    placeholder="Tìm máy xúc, xe, điểm đổ…"
                    value={q}
                    onChange={(ev) => setQ(ev.target.value)}
                    sx={{ ...hudPanelSx(p), bgcolor: p.panelBg, px: 1.25, fontFamily: SANS, fontSize: 13, color: p.ink, minWidth: 220, flex: '0 1 280px' }}
                />
                <Box sx={{ flex: 1 }} />
                {chip('Máy xúc', String(shown.length))}
                {chip('Xe', String(sums.vehicles))}
                {chip('Chuyến', fmt(sums.trips, 0))}
                {chip('Sản lượng', `${fmt(sums.m3, 0)} m³${sums.ton > 0 ? ` · ${fmt(sums.ton, 0)} tấn` : ''}`)}
                <IconButton size="small" onClick={() => board.refetch()} disabled={board.isFetching} aria-label="Làm mới" title={data ? `Cập nhật ${dayjs(data.generatedAt).format('HH:mm:ss')} · tự làm mới mỗi phút` : 'Làm mới'} sx={{ color: p.accent }}>
                    <Refresh fontSize="small" />
                </IconButton>
            </Box>

            {/* Lưới thẻ máy xúc */}
            <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', pr: 0.5, display: 'flex', flexDirection: 'column' }}>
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
                    <Box sx={{ flex: '1 0 auto', display: 'flex', flexDirection: 'column', gap: 1 }}>
                        {/* Trên cùng: bảng Máy xúc và bảng Xe vận tải — hai bảng cùng rộng, cùng cao */}
                        <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'repeat(2, minmax(0,1fr))' }, height: { xs: 'auto', md: 'clamp(210px, 30vh, 300px)' }, flex: 'none' }}>
                            <ExcavatorTable rows={shown} />
                            <VehicleTypeTable rows={vehicleRows} />
                        </Box>
                        {/* Bên dưới: mỗi đơn vị một bảng, xếp từ trái qua phải (Khai thác, STTT, Khoan…); cùng cao, chiếm hết chỗ còn lại.
                            Bảng nhiều máy hơn thì rộng hơn một chút để các cột nhìn cân. */}
                        <Box
                            sx={{
                                display: 'grid',
                                gap: 1,
                                flex: '1 1 auto',
                                minHeight: 260,
                                gridTemplateColumns: {
                                    xs: 'minmax(0,1fr)',
                                    md: groups.length <= 4 ? groups.map((g) => `minmax(0, ${1 + Math.min(1, g.excavators.length / 12)}fr)`).join(' ') : 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
                                },
                            }}
                        >
                            {groups.map((g) => <UnitPanel key={g.key || 'none'} group={g} />)}
                        </Box>
                    </Box>
                )}
            </Box>
        </Box>
    );
}
