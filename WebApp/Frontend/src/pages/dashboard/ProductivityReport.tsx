// Báo cáo năng suất ca xe – sản lượng các PXVT: dữ liệu từ Google Sheet (tab TỔNG HỢP) qua backend
// (/api/sheet-reports/productivity). Tự làm mới mỗi 3 phút; nút "Đồng bộ" tải lại ngay từ Google Sheet.
import React, { useState } from 'react';
import { Alert, Box, Button, CircularProgress, Link, Tab, Tabs, Typography } from '@mui/material';
import { OpenInNew, Sync } from '@mui/icons-material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import api from '../../config/api.config';
import { LEGACY_BACKEND } from '../../config/features';
import { MONO } from './overviewShared';
import { useOverviewTheme } from './overviewTheme';
import SheetTable from './SheetTable';
import ProductivitySummary from './ProductivitySummary';

export { pctColor } from './productivityFormat';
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

/** Khối tiêu đề phía trên bảng của sheet: đơn vị (trái), quốc hiệu - tiêu ngữ (phải), tên báo cáo, dòng phụ. */
export interface SheetHeader {
    left: string[];
    right: string[];
    title: string;
    subtitle: string;
}

export interface MonthReport {
    key: string; // "2026-11"
    year: number;
    month: number;
    label: string; // "Tháng 11/2026"
    name: string; // tên tab
    gid: string;
    title: string;
    header?: SheetHeader;
    rows: SheetRow[];
    current: boolean; // tháng đang chạy (lũy kế)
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
    header?: SheetHeader; // khối tiêu đề của tab TỔNG HỢP, giữ đúng như sheet
    months?: MonthReport[]; // các tháng (mới nhất trước): tab TỔNG HỢP = tháng đang chạy + các tab THÁNG n
    monthErrors?: { name: string; message: string }[];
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
        enabled: !LEGACY_BACKEND, // backend cũ chưa có API Google Sheet
    });
    const sync = useMutation({
        mutationFn: (): Promise<ProductivityData> => api.post('/sheet-reports/productivity/sync').then((res) => res.data.data),
        onSuccess: (data) => qc.setQueryData(QUERY_KEY, data),
    });
    return { query, sync };
}

export const errorMessage = (err: any): string =>
    err?.response?.data?.message || err?.message || 'Không đọc được Google Sheet';


const RED = '#e02020'; // chữ "THÁNG n" màu đỏ như tiêu đề trong Google Sheet

/**
 * Khối tiêu đề GIỐNG tiêu đề của Google Sheet: đơn vị (trái: dòng đầu thường, dòng sau đậm), quốc hiệu - tiêu ngữ (phải),
 * tên báo cáo ở giữa (chữ đậm, "THÁNG n" màu đỏ) và dòng phụ nghiêng "(Lũy kế thực hiện      ngày)".
 */
export function SheetHeaderBlock({
    header,
    title,
    subtitle,
    highlight,
}: {
    header?: SheetHeader;
    title?: string;
    subtitle?: string;
    highlight?: string; // đoạn chữ tô đỏ (mặc định: "THÁNG n" đầu tiên)
}) {
    const { p } = useOverviewTheme();
    const serif = '"Times New Roman", Times, serif';
    const text = title ?? header?.title ?? '';
    const sub = subtitle ?? header?.subtitle ?? '';
    const at = highlight ? text.indexOf(highlight) : -1;
    const found = at >= 0 ? [at, highlight!.length] : (() => {
        const m = /TH[ÁA]NG\s*\d{1,2}/i.exec(text);
        return m ? [m.index, m[0].length] : null;
    })();
    const parts = found ? [text.slice(0, found[0]), text.slice(found[0], found[0] + found[1]), text.slice(found[0] + found[1])] : [text, '', ''];
    return (
        <Box sx={{ fontFamily: serif, color: p.ink, mb: 1 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 2, flexWrap: 'wrap' }}>
                <Box sx={{ textAlign: 'center', minWidth: 220 }}>
                    {(header?.left ?? []).map((line, i) => (
                        <Typography key={i} sx={{ fontFamily: 'inherit', fontSize: 14, lineHeight: 1.35, fontWeight: i === 0 ? 400 : 700 }}>
                            {line}
                        </Typography>
                    ))}
                </Box>
                <Box sx={{ textAlign: 'center', minWidth: 220 }}>
                    {(header?.right ?? []).map((line, i, arr) => (
                        <Typography
                            key={i}
                            sx={{ fontFamily: 'inherit', fontSize: 13.5, lineHeight: 1.35, fontWeight: 700, ...(i === arr.length - 1 && arr.length > 1 ? { display: 'inline-block', borderBottom: `1px solid ${p.ink}`, px: 1 } : {}) }}
                        >
                            {line}
                        </Typography>
                    ))}
                </Box>
            </Box>
            <Box sx={{ textAlign: 'center', mt: 1 }}>
                <Typography sx={{ fontFamily: 'inherit', fontWeight: 700, fontSize: { xs: 15, md: 21 }, lineHeight: 1.3 }}>
                    {parts[0]}
                    {parts[1] && <span style={{ color: RED }}>{parts[1]}</span>}
                    {parts[2]}
                </Typography>
                {sub && (
                    <Typography sx={{ fontFamily: 'inherit', fontStyle: 'italic', fontSize: 14, whiteSpace: 'pre', color: p.soft }}>{sub}</Typography>
                )}
            </Box>
        </Box>
    );
}

const SUMMARY = 'summary';

/** Tiêu đề màn tổng hợp: "… TỪ THÁNG 8 ĐẾN THÁNG 11 NĂM 2026" (đoạn tháng tô đỏ). */
function summaryTitle(months: MonthReport[]): { title: string; highlight: string; subtitle: string } {
    const asc = [...months].sort((a, b) => (a.key < b.key ? -1 : 1));
    const a = asc[0];
    const b = asc[asc.length - 1];
    const sameYear = a.year === b.year;
    const range = sameYear ? `THÁNG ${a.month} ĐẾN THÁNG ${b.month}` : `THÁNG ${a.month}/${a.year} ĐẾN THÁNG ${b.month}/${b.year}`;
    const title = `TỔNG HỢP NĂNG SUẤT CA XE, SẢN LƯỢNG CÁC PXVT TỪ ${range}${sameYear ? ` NĂM ${a.year}` : ''}`;
    const cur = months.find((m) => m.current);
    return { title, highlight: range, subtitle: cur ? `(Tháng ${cur.month}/${cur.year} là số lũy kế đến thời điểm báo cáo)` : '' };
}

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
    const months = data.months ?? [];
    const hasSummary = months.length > 1;
    const [tab, setTab] = useState<string>(SUMMARY);
    // Tab đang chọn không còn (đổi dữ liệu) hoặc chưa có nhiều tháng -> về tab hợp lệ đầu tiên
    const valid = tab === SUMMARY ? hasSummary : months.some((m) => m.key === tab);
    const active = valid ? tab : hasSummary ? SUMMARY : months[0]?.key ?? SUMMARY;
    const month = months.find((m) => m.key === active);
    const rows = month ? month.rows : data.rows;

    const headerProps =
        active === SUMMARY && hasSummary
            ? { header: data.header, ...summaryTitle(months) }
            : { header: month?.header ?? data.header, title: month?.header?.title ?? month?.title ?? data.header?.title ?? data.title, subtitle: month?.header?.subtitle ?? data.header?.subtitle };

    return (
        <Box sx={fullScreen ? { flex: '1 1 0', minHeight: 0, display: 'flex', flexDirection: 'column', '& > *': { flexShrink: 0 } } : undefined}>
            <SheetHeaderBlock {...headerProps} />

            <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1.5, mb: 0.5 }}>
                <Typography sx={{ flex: 1, minWidth: 260, fontFamily: MONO, fontSize: 11, color: p.muted }}>
                    Cập nhật lúc {dayjs(data.fetchedAt).format('HH:mm:ss DD/MM/YYYY')} · tự làm mới mỗi {Math.round(REFRESH_MS / 60000)} phút · nguồn: Google Sheet
                </Typography>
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
            {(data.monthErrors ?? []).length > 0 && (
                <Alert severity="warning" sx={{ mb: 1, py: 0 }}>
                    Không đọc được tab: {(data.monthErrors ?? []).map((e) => `${e.name} (${e.message})`).join('; ')}
                </Alert>
            )}

            {months.length > 0 && (
                <Tabs
                    value={active}
                    onChange={(_, v: string) => setTab(v)}
                    variant="scrollable"
                    scrollButtons="auto"
                    aria-label="Chọn tháng"
                    sx={{ minHeight: 36, mb: 1, borderBottom: `1px solid ${p.hudBorder}`, '& .MuiTabs-indicator': { bgcolor: p.accent }, '& .Mui-selected': { color: `${p.accent} !important` } }}
                >
                    {hasSummary && <Tab value={SUMMARY} label="Tổng hợp các tháng" sx={{ textTransform: 'none', fontFamily: MONO, fontWeight: 700, fontSize: 12.5, minHeight: 36, py: 0.5, color: p.ink }} />}
                    {months.map((m) => (
                        <Tab key={m.key} value={m.key} label={m.label + (m.current ? ' · đang chạy' : '')} sx={{ textTransform: 'none', fontFamily: MONO, fontWeight: 700, fontSize: 12.5, minHeight: 36, py: 0.5, color: p.ink }} />
                    ))}
                </Tabs>
            )}

            {active === SUMMARY && hasSummary ? <ProductivitySummary months={months} /> : <SheetTable rows={rows} accent={p.accent} fill={fullScreen} maxHeight="calc(92vh - 400px)" />}
        </Box>
    );
}
