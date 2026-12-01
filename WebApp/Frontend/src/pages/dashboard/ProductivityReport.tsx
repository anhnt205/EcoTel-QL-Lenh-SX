// Báo cáo năng suất ca xe – sản lượng các PXVT: dữ liệu từ Google Sheet (tab TỔNG HỢP) qua backend
// (/api/sheet-reports/productivity). Tự làm mới mỗi 3 phút; nút "Đồng bộ" tải lại ngay từ Google Sheet.
import React, { useEffect, useRef, useState } from 'react';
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

const FLAT_COLS = GROUPS.flatMap((g) => g.cols);
const FIXED_COLS = 4; // TT, Đơn vị, Biên chế, Phân loại
const LAST_COL = FIXED_COLS + FLAT_COLS.length - 1;
const W_TT = 46; // độ rộng cột TT và Đơn vị phải CỐ ĐỊNH để cột Đơn vị đứng đúng sau cột TT khi cuộn ngang
const W_NAME = 150;
const H_HEAD = 34; // chiều cao cố định từng hàng tiêu đề để hàng tiêu đề thứ 2 không đè lên dòng dữ liệu

/** Chữ hiển thị của ô (hàng r, cột c) — dùng cho sao chép. */
const textOf = (r: SheetRow, c: number): string => {
    if (c === 0) return r.tt;
    if (c === 1) return r.name;
    if (c === 2) return fmtNum(r.staff);
    if (c === 3) return r.level === 'total' ? '' : r.cls;
    const col = FLAT_COLS[c - FIXED_COLS];
    return fmtNum(r[col.key], col.d);
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function ProductivityDetail({
    data,
    onSync,
    syncing,
    fullScreen = false,
}: {
    data: ProductivityData;
    onSync: () => void;
    syncing: boolean;
    fullScreen?: boolean;
}) {
    const { p } = useOverviewTheme();
    const border = `1px solid ${p.hudBorder}`;
    const [sel, setSel] = useState<{ r: number; c: number } | null>(null);
    const [copied, setCopied] = useState('');
    const wrapRef = useRef<HTMLDivElement>(null);
    const rows = data.rows;

    // Ô đang chọn luôn nằm trong vùng nhìn thấy (không bị cột/tiêu đề cố định che).
    useEffect(() => {
        if (!sel) return;
        wrapRef.current?.querySelector(`[data-rc="${sel.r}-${sel.c}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }, [sel]);

    // Giống bảng tính: chọn ô bằng chuột / phím mũi tên / Tab; Ctrl+C chép giá trị ô.
    const onKeyDown = (e: React.KeyboardEvent) => {
        if (!sel) return;
        const go = (dr: number, dc: number) => {
            e.preventDefault();
            setSel({ r: clamp(sel.r + dr, 0, rows.length - 1), c: clamp(sel.c + dc, 0, LAST_COL) });
        };
        if (e.key === 'ArrowDown') go(1, 0);
        else if (e.key === 'ArrowUp') go(-1, 0);
        else if (e.key === 'ArrowRight') go(0, 1);
        else if (e.key === 'ArrowLeft') go(0, -1);
        else if (e.key === 'Tab') go(0, e.shiftKey ? -1 : 1);
        else if (e.key === 'Home') {
            e.preventDefault();
            setSel({ r: sel.r, c: 0 });
        } else if (e.key === 'End') {
            e.preventDefault();
            setSel({ r: sel.r, c: LAST_COL });
        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
            const text = rows[sel.r] ? textOf(rows[sel.r], sel.c) : '';
            e.preventDefault();
            Promise.resolve(navigator.clipboard?.writeText(text))
                .then(() => setCopied(text))
                .catch(() => setCopied(''));
        }
    };

    const head = {
        fontFamily: MONO, fontSize: 11.5, fontWeight: 800, color: p.ink, bgcolor: p.cardSolid, border,
        textAlign: 'center', px: 0.75, py: 0, height: H_HEAD, boxSizing: 'border-box', lineHeight: 1.15,
        position: 'sticky', whiteSpace: 'normal',
    } as const;
    const fixedTT = { width: W_TT, minWidth: W_TT, maxWidth: W_TT } as const;
    const fixedName = { width: W_NAME, minWidth: W_NAME, maxWidth: W_NAME } as const;
    const tableMaxHeight = fullScreen ? 'calc(100vh - 170px)' : 'calc(92vh - 190px)';

    return (
        <Box>
            <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1.5, mb: 1 }}>
                <Box sx={{ flex: 1, minWidth: 260 }}>
                    <Typography sx={{ fontFamily: MONO, fontWeight: 800, fontSize: 13, color: p.ink }}>{data.title || 'Báo cáo năng suất PXVT'}</Typography>
                    <Typography sx={{ fontFamily: MONO, fontSize: 11, color: p.muted }}>
                        Cập nhật lúc {dayjs(data.fetchedAt).format('HH:mm:ss DD/MM/YYYY')} · tự làm mới mỗi {Math.round(REFRESH_MS / 60000)} phút · nguồn: Google Sheet (tab TỔNG HỢP)
                    </Typography>
                    <Typography sx={{ fontFamily: MONO, fontSize: 10.5, color: p.muted }}>
                        Bấm vào ô để chọn · phím mũi tên / Tab di chuyển · Ctrl+C chép giá trị ô{copied ? ` · đã chép "${copied}"` : ''}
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

            <Box
                ref={wrapRef}
                tabIndex={0}
                onKeyDown={onKeyDown}
                sx={{ overflow: 'auto', maxHeight: tableMaxHeight, border, borderRadius: 1, bgcolor: p.cardSolid, outline: 'none', '&:focus-visible': { borderColor: p.accent } }}
            >
                <Box component="table" sx={{ borderCollapse: 'separate', borderSpacing: 0, width: '100%', fontFamily: MONO, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                    <thead>
                        <tr>
                            <Box component="th" rowSpan={2} sx={{ ...head, ...fixedTT, top: 0, left: 0, zIndex: 4 }}>TT</Box>
                            <Box component="th" rowSpan={2} sx={{ ...head, ...fixedName, top: 0, left: W_TT, zIndex: 4, textAlign: 'left' }}>Đơn vị / chủng loại</Box>
                            <Box component="th" rowSpan={2} sx={{ ...head, top: 0, zIndex: 2, minWidth: 74 }}>Biên chế</Box>
                            <Box component="th" rowSpan={2} sx={{ ...head, top: 0, zIndex: 2, minWidth: 70 }}>Phân loại</Box>
                            {GROUPS.map((g) => (
                                <Box component="th" key={g.label} colSpan={g.cols.length} sx={{ ...head, top: 0, zIndex: 3 }}>{g.label}</Box>
                            ))}
                        </tr>
                        <tr>
                            {FLAT_COLS.map((c) => (
                                <Box component="th" key={c.key} sx={{ ...head, top: H_HEAD, zIndex: 3, fontWeight: 700, minWidth: 92 }}>{c.label}</Box>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((r, ri) => {
                            const bold = r.level !== 'item';
                            // Nền ĐẶC (không trong suốt): cột cố định không để lộ ô phía sau khi cuộn ngang
                            const bg =
                                r.level === 'total'
                                    ? `color-mix(in srgb, ${p.accent} 24%, ${p.cardSolid})`
                                    : r.level === 'group'
                                        ? `color-mix(in srgb, ${p.accent} 11%, ${p.cardSolid})`
                                        : p.cardSolid;
                            const cell = (c: number, extra: object = {}) =>
                                ({
                                    borderBottom: border, borderRight: border, px: 0.75, py: 0.4, height: 28, boxSizing: 'border-box',
                                    fontWeight: bold ? 800 : 500, color: p.ink, bgcolor: bg, whiteSpace: 'nowrap', cursor: 'cell',
                                    scrollMarginTop: H_HEAD * 2, scrollMarginLeft: W_TT + W_NAME,
                                    ...(sel && sel.r === ri && sel.c === c
                                        ? { outline: `2px solid ${p.accent}`, outlineOffset: '-2px', backgroundImage: `linear-gradient(${p.accent}33, ${p.accent}33)` }
                                        : {}),
                                    ...extra,
                                }) as const;
                            const props = (c: number) => ({ 'data-rc': `${ri}-${c}`, onMouseDown: () => setSel({ r: ri, c }) });
                            return (
                                <Box
                                    component="tr"
                                    key={`${r.tt}-${r.name}-${ri}`}
                                    sx={{ '&:hover > td': { backgroundImage: 'linear-gradient(rgba(127,127,127,.14), rgba(127,127,127,.14))' } }}
                                >
                                    <Box component="td" {...props(0)} sx={cell(0, { ...fixedTT, position: 'sticky', left: 0, zIndex: 1, textAlign: 'center' })}>{r.tt}</Box>
                                    <Box
                                        component="td"
                                        {...props(1)}
                                        title={r.name}
                                        sx={cell(1, { ...fixedName, position: 'sticky', left: W_TT, zIndex: 1, pl: r.level === 'item' ? 2 : 0.75, overflow: 'hidden', textOverflow: 'ellipsis' })}
                                    >
                                        {r.name}
                                    </Box>
                                    <Box component="td" {...props(2)} sx={cell(2, { textAlign: 'right' })}>{fmtNum(r.staff)}</Box>
                                    <Box component="td" {...props(3)} sx={cell(3, { textAlign: 'center' })}>{r.level === 'total' ? '' : r.cls}</Box>
                                    {FLAT_COLS.map((c, ci) => (
                                        <Box
                                            component="td"
                                            key={c.key}
                                            {...props(FIXED_COLS + ci)}
                                            sx={cell(FIXED_COLS + ci, { textAlign: 'right', color: cellColor(c, r[c.key], p) ?? p.ink })}
                                        >
                                            {fmtNum(r[c.key], c.d)}
                                        </Box>
                                    ))}
                                </Box>
                            );
                        })}
                    </tbody>
                </Box>
            </Box>
        </Box>
    );
}
