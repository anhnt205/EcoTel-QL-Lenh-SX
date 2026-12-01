// Báo cáo năng suất ca xe – sản lượng các PXVT: dữ liệu từ Google Sheet (tab TỔNG HỢP) qua backend
// (/api/sheet-reports/productivity). Tự làm mới mỗi 3 phút; nút "Đồng bộ" tải lại ngay từ Google Sheet.
import React from 'react';
import { Alert, Box, Button, CircularProgress, Link, Typography } from '@mui/material';
import { OpenInNew, Sync } from '@mui/icons-material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import api from '../../config/api.config';
import { MONO } from './overviewShared';
import { Palette, useOverviewTheme } from './overviewTheme';

export const REFRESH_MS = 3 * 60 * 1000;
const QUERY_KEY = ['sheet-productivity'];

export interface SheetRow {
    level: 'total' | 'group' | 'item';
    tt: string;
    name: string;
    cls: string;
    note: string;
    survey: string;
    staff: number | null;
    caPlan: number | null;
    caAct: number | null;
    caPct: number | null;
    planCoal: number | null;
    planSoil: number | null;
    planTotal: number | null;
    actCoal: number | null;
    actSoil: number | null;
    actTotal: number | null;
    outPct: number | null;
    prodNorm: number | null;
    prodAct: number | null;
    prodPct: number | null;
    distPlan: number | null;
    distAct: number | null;
    fuelNorm: number | null;
    fuelAct: number | null;
    fuelDiff: number | null;
    fuelRate: number | null;
    fuelRateNorm: number | null;
    fuelDiffPct: number | null;
}

export interface ProductivityData {
    title: string;
    rows: SheetRow[];
    fetchedAt: string;
    ttlSeconds: number;
    sheetUrl: string;
    stale: boolean;
    error: string | null;
    throttled?: boolean;
}

/** Một hook cho cả bảng nhỏ và hộp chi tiết: truy vấn tự làm mới 3 phút + đồng bộ thủ công. */
export function useProductivityReport() {
    const qc = useQueryClient();
    const query = useQuery<ProductivityData>({
        queryKey: QUERY_KEY,
        queryFn: () => api.get('/sheet-reports/productivity').then((res) => res.data.data),
        refetchInterval: REFRESH_MS,
        refetchIntervalInBackground: false,
        retry: 1,
    });
    const sync = useMutation({
        mutationFn: (): Promise<ProductivityData> => api.post('/sheet-reports/productivity/sync').then((res) => res.data.data),
        onSuccess: (data) => qc.setQueryData(QUERY_KEY, data),
    });
    return { query, sync };
}

export const errorMessage = (err: any): string =>
    err?.response?.data?.message || err?.message || 'Không đọc được Google Sheet';

/** Màu theo tỉ lệ hoàn thành kế hoạch: ≥100% xanh, ≥90% vàng, thấp hơn đỏ. */
export const pctColor = (v: number | null | undefined, p: Palette) =>
    v == null ? p.muted : v >= 100 ? p.order[1] : v >= 90 ? p.order[2] : p.order[3];

// ───────────────────────── Bảng chi tiết ─────────────────────────
type NumKey = Exclude<{ [K in keyof SheetRow]: SheetRow[K] extends number | null ? K : never }[keyof SheetRow], undefined>;

interface Col {
    key: NumKey;
    label: string;
    d?: number; // số chữ số thập phân
    kind?: 'pct' | 'over'; // pct: càng cao càng tốt; over: dương (vượt/hao) là xấu
}

interface Group {
    label: string;
    cols: Col[];
}

const GROUPS: Group[] = [
    { label: 'Ca xe', cols: [{ key: 'caPlan', label: 'KH' }, { key: 'caAct', label: 'TH' }, { key: 'caPct', label: '%', d: 1, kind: 'pct' }] },
    { label: 'Sản lượng kế hoạch (Tkm)', cols: [{ key: 'planCoal', label: 'Than' }, { key: 'planSoil', label: 'Đất' }, { key: 'planTotal', label: 'Tổng' }] },
    { label: 'Sản lượng thực hiện (Tkm)', cols: [{ key: 'actCoal', label: 'Than' }, { key: 'actSoil', label: 'Đất' }, { key: 'actTotal', label: 'Tổng' }, { key: 'outPct', label: '% TH/KH', d: 1, kind: 'pct' }] },
    { label: 'Năng suất ca (Tkm/ca)', cols: [{ key: 'prodNorm', label: 'Định mức' }, { key: 'prodAct', label: 'TH' }, { key: 'prodPct', label: '%', d: 1, kind: 'pct' }] },
    { label: 'Cung độ BQ (km)', cols: [{ key: 'distPlan', label: 'KH', d: 2 }, { key: 'distAct', label: 'TH', d: 2 }] },
    {
        label: 'Nhiên liệu (lít)',
        cols: [
            { key: 'fuelNorm', label: 'Định mức' }, { key: 'fuelAct', label: 'TH' }, { key: 'fuelDiff', label: 'Chênh lệch', kind: 'over' },
            { key: 'fuelRate', label: 'Suất tiêu hao TH (L/1000Tkm)', d: 1 }, { key: 'fuelRateNorm', label: 'Suất tiêu hao ĐM (L/1000Tkm)', d: 1 },
            { key: 'fuelDiffPct', label: 'Tỷ lệ chênh lệch', d: 1, kind: 'over' },
        ],
    },
];

const fmtNum = (v: number | null, d = 0) =>
    v == null ? '–' : v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });

function cellColor(col: Col, v: number | null, p: Palette): string | undefined {
    if (v == null) return p.muted;
    if (col.kind === 'pct') return pctColor(v, p);
    if (col.kind === 'over') return v > 0 ? p.order[3] : v < 0 ? p.order[1] : undefined;
    return undefined;
}

export function ProductivityDetail({ data, onSync, syncing }: { data: ProductivityData; onSync: () => void; syncing: boolean }) {
    const { p } = useOverviewTheme();
    const border = `1px solid ${p.hudBorder}`;
    const head = { fontFamily: MONO, fontSize: 11.5, fontWeight: 800, color: p.ink, bgcolor: p.cardSolid, border, textAlign: 'center', px: 0.75, py: 0.5, position: 'sticky' } as const;

    return (
        <Box>
            <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1.5, mb: 1 }}>
                <Box sx={{ flex: 1, minWidth: 260 }}>
                    <Typography sx={{ fontFamily: MONO, fontWeight: 800, fontSize: 13, color: p.ink }}>{data.title || 'Báo cáo năng suất PXVT'}</Typography>
                    <Typography sx={{ fontFamily: MONO, fontSize: 11, color: p.muted }}>
                        Cập nhật lúc {dayjs(data.fetchedAt).format('HH:mm:ss DD/MM/YYYY')} · tự làm mới mỗi {Math.round(REFRESH_MS / 60000)} phút · nguồn: Google Sheet (tab TỔNG HỢP)
                    </Typography>
                </Box>
                <Link href={data.sheetUrl} target="_blank" rel="noopener noreferrer" underline="hover" sx={{ fontFamily: MONO, fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 0.5, color: p.accent }}>
                    Mở Google Sheet <OpenInNew sx={{ fontSize: 14 }} />
                </Link>
                <Button
                    size="small"
                    variant="contained"
                    onClick={onSync}
                    disabled={syncing}
                    startIcon={syncing ? <CircularProgress size={14} color="inherit" /> : <Sync />}
                    sx={{ textTransform: 'none', fontWeight: 700, bgcolor: p.accent, '&:hover': { bgcolor: p.accent, filter: 'brightness(0.92)' } }}
                >
                    {syncing ? 'Đang đồng bộ…' : 'Đồng bộ'}
                </Button>
            </Box>

            {data.stale && (
                <Alert severity="warning" sx={{ mb: 1, py: 0 }}>
                    Chưa tải được dữ liệu mới ({data.error}); đang hiển thị số liệu lần cập nhật trước.
                </Alert>
            )}

            <Box sx={{ overflow: 'auto', maxHeight: 'calc(92vh - 190px)', border, borderRadius: 1, bgcolor: p.panelBg }}>
                <Box component="table" sx={{ borderCollapse: 'separate', borderSpacing: 0, width: '100%', fontFamily: MONO, fontSize: 12 }}>
                    <thead>
                        <tr>
                            <Box component="th" rowSpan={2} sx={{ ...head, top: 0, left: 0, zIndex: 3, minWidth: 44 }}>TT</Box>
                            <Box component="th" rowSpan={2} sx={{ ...head, top: 0, left: 44, zIndex: 3, minWidth: 130, textAlign: 'left' }}>Đơn vị / chủng loại</Box>
                            <Box component="th" rowSpan={2} sx={{ ...head, top: 0, zIndex: 2 }}>Biên chế</Box>
                            <Box component="th" rowSpan={2} sx={{ ...head, top: 0, zIndex: 2 }}>Phân loại</Box>
                            {GROUPS.map((g) => (
                                <Box component="th" key={g.label} colSpan={g.cols.length} sx={{ ...head, top: 0, zIndex: 2 }}>{g.label}</Box>
                            ))}
                        </tr>
                        <tr>
                            {GROUPS.flatMap((g) => g.cols).map((c) => (
                                <Box component="th" key={c.key} sx={{ ...head, top: 30, zIndex: 2, fontWeight: 700, minWidth: 74, maxWidth: 110 }}>{c.label}</Box>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {data.rows.map((r, i) => {
                            const bold = r.level !== 'item';
                            const bg = r.level === 'total' ? p.cardSolid : r.level === 'group' ? p.track : 'transparent';
                            const cell = { borderBottom: border, borderRight: border, px: 0.75, py: 0.4, fontWeight: bold ? 800 : 500, color: p.ink, bgcolor: bg, whiteSpace: 'nowrap' } as const;
                            return (
                                <tr key={`${r.tt}-${r.name}-${i}`}>
                                    <Box component="td" sx={{ ...cell, position: 'sticky', left: 0, zIndex: 1, textAlign: 'center', bgcolor: bg === 'transparent' ? p.panelBg : bg }}>{r.tt}</Box>
                                    <Box component="td" sx={{ ...cell, position: 'sticky', left: 44, zIndex: 1, pl: r.level === 'item' ? 2 : 0.75, bgcolor: bg === 'transparent' ? p.panelBg : bg }}>{r.name}</Box>
                                    <Box component="td" sx={{ ...cell, textAlign: 'right' }}>{fmtNum(r.staff)}</Box>
                                    <Box component="td" sx={{ ...cell, textAlign: 'center' }}>{r.level === 'total' ? '' : r.cls}</Box>
                                    {GROUPS.flatMap((g) => g.cols).map((c) => (
                                        <Box component="td" key={c.key} sx={{ ...cell, textAlign: 'right', color: cellColor(c, r[c.key], p) ?? p.ink }}>
                                            {fmtNum(r[c.key], c.d)}
                                        </Box>
                                    ))}
                                </tr>
                            );
                        })}
                    </tbody>
                </Box>
            </Box>
        </Box>
    );
}
