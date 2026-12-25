// Màn "Tổng hợp các tháng" của báo cáo năng suất PXVT: so sánh theo tháng (toàn công ty) + cộng dồn, và bảng ma trận
// phân xưởng × tháng theo chỉ tiêu đang chọn. Dữ liệu: các tab THÁNG n + tab TỔNG HỢP (tháng đang chạy, lũy kế).
import React, { useEffect, useRef, useState } from 'react';
import { Box, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { MONO } from './overviewShared';
import { useOverviewTheme } from './overviewTheme';
import { fmtNum, pctColor } from './productivityFormat';
import SheetTable, { type CellMarks } from './SheetTable';
import {
    aggregateMonths,
    Base,
    cumulative,
    METRICS,
    MetricKey,
    metricValue,
    monthsAsc,
    totalBase,
    unitBase,
    unitNames,
} from './productivityMath';
import type { MonthReport } from './ProductivityReport';

interface Cell {
    text: string;
    color?: string;
    bar?: number; // 0..1: thanh tỉ lệ dưới số
}
interface GridRow {
    kind?: 'plain' | 'cum';
    cells: Cell[];
}
interface GridCol {
    label: string;
    minWidth?: number;
}

const H_HEAD = 34;
const W_FIRST = 150;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Bảng tính nhỏ: tiêu đề + cột đầu cố định, bấm chọn ô, mũi tên/Tab di chuyển, Ctrl+C chép giá trị ô. */
function DataGrid({ cols, rows }: { cols: GridCol[]; rows: GridRow[] }) {
    const { p } = useOverviewTheme();
    const border = `1px solid ${p.hudBorder}`;
    const [sel, setSel] = useState<{ r: number; c: number } | null>(null);
    const [copied, setCopied] = useState('');
    const wrapRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!sel) return;
        wrapRef.current?.querySelector(`[data-rc="${sel.r}-${sel.c}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }, [sel]);

    const onKeyDown = (e: React.KeyboardEvent) => {
        if (!sel) return;
        const go = (dr: number, dc: number) => {
            e.preventDefault();
            setSel({ r: clamp(sel.r + dr, 0, rows.length - 1), c: clamp(sel.c + dc, 0, cols.length - 1) });
        };
        if (e.key === 'ArrowDown') go(1, 0);
        else if (e.key === 'ArrowUp') go(-1, 0);
        else if (e.key === 'ArrowRight') go(0, 1);
        else if (e.key === 'ArrowLeft') go(0, -1);
        else if (e.key === 'Tab') go(0, e.shiftKey ? -1 : 1);
        else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
            const text = rows[sel.r]?.cells[sel.c]?.text ?? '';
            e.preventDefault();
            Promise.resolve(navigator.clipboard?.writeText(text))
                .then(() => setCopied(text))
                .catch(() => setCopied(''));
        }
    };

    const head = {
        fontFamily: MONO, fontSize: 11.5, fontWeight: 700, color: p.ink, bgcolor: p.cardSolid, border, textAlign: 'center',
        px: 0.75, py: 0, height: H_HEAD, boxSizing: 'border-box', lineHeight: 1.15, position: 'sticky', top: 0, whiteSpace: 'normal',
    } as const;

    return (
        <Box>
            <Box
                ref={wrapRef}
                tabIndex={0}
                onKeyDown={onKeyDown}
                sx={{ overflow: 'auto', border, borderRadius: 1, bgcolor: p.cardSolid, outline: 'none', '&:focus-visible': { borderColor: p.accent } }}
            >
                <Box component="table" sx={{ borderCollapse: 'separate', borderSpacing: 0, width: '100%', fontFamily: MONO, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                    <thead>
                        <tr>
                            {cols.map((c, ci) => (
                                <Box
                                    component="th"
                                    key={c.label + ci}
                                    sx={{
                                        ...head,
                                        ...(ci === 0
                                            ? { left: 0, zIndex: 3, width: W_FIRST, minWidth: W_FIRST, maxWidth: W_FIRST, textAlign: 'left' }
                                            : { zIndex: 2, minWidth: c.minWidth ?? 96 }),
                                    }}
                                >
                                    {c.label}
                                </Box>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((r, ri) => {
                            const bg = r.kind === 'cum' ? `color-mix(in srgb, ${p.accent} 18%, ${p.cardSolid})` : p.cardSolid;
                            return (
                                <Box
                                    component="tr"
                                    key={ri}
                                    sx={{ '&:hover > td': { backgroundImage: 'linear-gradient(rgba(127,127,127,.14), rgba(127,127,127,.14))' } }}
                                >
                                    {r.cells.map((cell, ci) => {
                                        const selected = sel && sel.r === ri && sel.c === ci;
                                        return (
                                            <Box
                                                component="td"
                                                key={ci}
                                                data-rc={`${ri}-${ci}`}
                                                onMouseDown={() => setSel({ r: ri, c: ci })}
                                                sx={{
                                                    position: ci === 0 ? 'sticky' : 'relative',
                                                    ...(ci === 0 ? { left: 0, zIndex: 1, width: W_FIRST, minWidth: W_FIRST, maxWidth: W_FIRST } : {}),
                                                    borderBottom: border, borderRight: border, px: 0.75, py: 0.4, height: 28, boxSizing: 'border-box',
                                                    fontWeight: r.kind === 'cum' || ci === 0 ? 800 : 500, whiteSpace: 'nowrap', cursor: 'cell',
                                                    textAlign: ci === 0 ? 'left' : 'right', color: cell.color ?? p.ink, bgcolor: bg,
                                                    scrollMarginTop: H_HEAD, scrollMarginLeft: W_FIRST,
                                                    ...(selected ? { outline: `2px solid ${p.accent}`, outlineOffset: '-2px', backgroundImage: `linear-gradient(${p.accent}33, ${p.accent}33)` } : {}),
                                                }}
                                            >
                                                {cell.text}
                                                {cell.bar != null && (
                                                    <Box sx={{ position: 'absolute', left: 6, right: 6, bottom: 2, height: 3, borderRadius: 2, bgcolor: p.track }}>
                                                        <Box sx={{ width: `${clamp(cell.bar, 0, 1) * 100}%`, height: '100%', borderRadius: 2, bgcolor: p.accent }} />
                                                    </Box>
                                                )}
                                            </Box>
                                        );
                                    })}
                                </Box>
                            );
                        })}
                    </tbody>
                </Box>
            </Box>
            {copied && (
                <Typography sx={{ fontFamily: MONO, fontSize: 10.5, color: p.muted, mt: 0.25 }}>Đã chép "{copied}"</Typography>
            )}
        </Box>
    );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
    const { p } = useOverviewTheme();
    return (
        <Box sx={{ mb: 2 }}>
            <Typography sx={{ fontFamily: MONO, fontWeight: 700, fontSize: 13, color: p.ink, mb: 0.25 }}>{title}</Typography>
            {note && <Typography sx={{ fontFamily: MONO, fontSize: 10.5, color: p.muted, mb: 0.75 }}>{note}</Typography>}
            {children}
        </Box>
    );
}

export default function ProductivitySummary({ months, marks }: { months: MonthReport[]; marks?: CellMarks }) {
    const { p } = useOverviewTheme();
    const [metricKey, setMetricKey] = useState<MetricKey>('actTotal');
    const asc = monthsAsc(months);
    const metric = METRICS.find((m) => m.key === metricKey) ?? METRICS[0];

    // ── Bảng 1: toàn công ty theo tháng + cộng dồn ──
    const totals = asc.map((m) => ({ m, b: totalBase(m) }));
    const maxOut = Math.max(1, ...totals.map((t) => t.b?.actTotal ?? 0));
    const cum = cumulative(asc, totalBase);
    const companyRow = (label: string, b: Base | null, kind: GridRow['kind'], bar?: number): GridRow => {
        const caPct = metricValue(b, 'caPct');
        const outPct = metricValue(b, 'outPct');
        return {
            kind,
            cells: [
                { text: label },
                { text: fmtNum(b?.caPlan) },
                { text: fmtNum(b?.caAct) },
                { text: fmtNum(caPct, 1), color: pctColor(caPct, p) },
                { text: fmtNum(b?.planTotal) },
                { text: fmtNum(b?.actTotal), bar },
                { text: fmtNum(outPct, 1), color: pctColor(outPct, p) },
                { text: fmtNum(metricValue(b, 'prod')) },
                { text: fmtNum(b?.fuelAct) },
                { text: fmtNum(metricValue(b, 'fuelRate'), 1) },
            ],
        };
    };
    const companyCols: GridCol[] = [
        { label: 'Tháng' }, { label: 'Ca xe KH' }, { label: 'Ca xe TH' }, { label: '% TH/KH' }, { label: 'Sản lượng KH (Tkm)', minWidth: 120 },
        { label: 'Sản lượng TH (Tkm)', minWidth: 130 }, { label: '% TH/KH' }, { label: 'Năng suất (Tkm/ca)' }, { label: 'Nhiên liệu TH (lít)' }, { label: 'Suất tiêu hao (L/1000Tkm)', minWidth: 120 },
    ];
    const companyRows: GridRow[] = [
        ...totals.map(({ m, b }) => companyRow(`${m.label}${m.current ? ' (lũy kế)' : ''}`, b, 'plain', (b?.actTotal ?? 0) / maxOut)),
        companyRow(`Cộng dồn ${asc.length} tháng`, cum, 'cum'),
    ];

    // ── Bảng 2: phân xưởng × tháng theo chỉ tiêu ──
    const units = unitNames(asc);
    const lines: { label: string; pick: (m: MonthReport) => Base | null }[] = [
        { label: 'Toàn công ty', pick: totalBase },
        ...units.map((u) => ({ label: u, pick: (m: MonthReport) => unitBase(m, u) })),
    ];
    const cellOf = (b: Base | null): Cell => {
        const v = metricValue(b, metric.key);
        return { text: fmtNum(v, metric.d), color: metric.pct ? pctColor(v, p) : undefined };
    };
    const unitCols: GridCol[] = [{ label: `Phân xưởng (${metric.unit})` }, ...asc.map((m) => ({ label: m.label + (m.current ? ' *' : '') })), { label: 'Cộng dồn' }];
    const unitRows: GridRow[] = lines.map((l, i) => ({
        kind: i === 0 ? 'cum' : 'plain',
        cells: [{ text: l.label }, ...asc.map((m) => cellOf(l.pick(m))), cellOf(cumulative(asc, l.pick))],
    }));

    // ── Bảng 0: cộng dồn các tháng, CÙNG ĐỊNH DẠNG sheet (Tổng → phân xưởng → chủng loại xe) ──
    const cumRows = aggregateMonths(asc);

    return (
        <Box>
            <Section
                title="1. Bảng tổng hợp cộng dồn các tháng — cùng định dạng sheet"
                note="Mỗi dòng cộng dồn các tháng có dòng đó (gồm tháng đang chạy, lũy kế). Cộng ca xe, Tkm, lít rồi tính lại tỉ lệ; năng suất ca = bình quân gia quyền theo ca xe TH; cung độ = bình quân gia quyền theo Tkm; biên chế, phân loại lấy của tháng mới nhất."
            >
                <SheetTable rows={cumRows} accent={p.accent} maxHeight="calc(80vh - 120px)" marks={marks} />
            </Section>
            <Section
                title="2. Toàn công ty theo tháng"
                note="* Tháng đang chạy là số LŨY KẾ đến thời điểm báo cáo. Cộng dồn = cộng số gốc (ca xe, Tkm, lít) rồi tính lại tỉ lệ, không cộng các tỉ lệ."
            >
                <DataGrid cols={companyCols} rows={companyRows} />
            </Section>
            <Section title="3. Theo phân xưởng (PXVT) × tháng" note="Chọn chỉ tiêu để so sánh các phân xưởng qua các tháng.">
                <ToggleButtonGroup
                    exclusive
                    size="small"
                    value={metricKey}
                    onChange={(_, v: MetricKey | null) => v && setMetricKey(v)}
                    sx={{ flexWrap: 'wrap', gap: 0.5, mb: 0.75 }}
                >
                    {METRICS.map((m) => (
                        <ToggleButton key={m.key} value={m.key} sx={{ textTransform: 'none', fontFamily: MONO, fontSize: 11.5, px: 1, py: 0.25, borderRadius: '6px !important', border: `1px solid ${p.hudBorder} !important`, color: p.ink }}>
                            {m.label}
                        </ToggleButton>
                    ))}
                </ToggleButtonGroup>
                <DataGrid cols={unitCols} rows={unitRows} />
            </Section>
        </Box>
    );
}
