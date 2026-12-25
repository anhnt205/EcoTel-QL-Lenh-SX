// Bảng báo cáo năng suất PXVT dựng GIỐNG Google Sheet (tab TỔNG HỢP / THÁNG n): tiêu đề 4 tầng (Ca xe | Sản lượng - Năng
// suất → Sản lượng (Tkm) → KẾ HOẠCH / THỰC HIỆN … | Cung độ BQ | NHIÊN LIỆU | …), hàng chỉ số a, b, 1…21, dòng Tổng
// (vàng), dòng phân xưởng (chữ đỏ đậm), dòng chủng loại xe; chữ có chân (Times) như sheet. Luôn dùng nền giấy trắng
// (không theo giao diện sáng/tối) để màu của sheet đọc được ở cả hai chế độ.
// Thao tác như bảng tính: tiêu đề + 2 cột đầu cố định, bấm chọn ô, mũi tên/Tab/Home/End di chuyển, Ctrl+C chép ô.
import React, { useEffect, useRef, useState } from 'react';
import { Box, Typography } from '@mui/material';
import { fmtNum } from './productivityFormat';
import type { RowFull } from './productivityMath';

type NumKey =
    | 'caPlan' | 'caAct' | 'caPct' | 'planCoal' | 'planSoil' | 'planTotal' | 'actCoal' | 'actSoil' | 'actTotal' | 'outPct'
    | 'prodNorm' | 'prodAct' | 'prodPct' | 'distPlan' | 'distAct' | 'fuelNorm' | 'fuelAct' | 'fuelDiff' | 'fuelRate'
    | 'fuelRateNorm' | 'fuelDiffPct';

interface Leaf {
    key: NumKey | 'note' | 'survey';
    d?: number;
    index: string; // nhãn ở hàng chỉ số
    plan?: boolean; // cột kế hoạch: nền xanh nhạt ở dòng chi tiết (như sheet)
    min?: number;
}

// Thứ tự cột lá = thứ tự cột của sheet (sau TT, Tên, Biên chế, Phân loại)
const LEAVES: Leaf[] = [
    { key: 'caPlan', index: '3', plan: true },
    { key: 'caAct', index: '4' },
    { key: 'caPct', d: 1, index: '5' },
    { key: 'planCoal', index: '6', plan: true },
    { key: 'planSoil', index: '7', plan: true },
    { key: 'planTotal', index: '8' },
    { key: 'actCoal', index: '9' },
    { key: 'actSoil', index: '10' },
    { key: 'actTotal', index: '11' },
    { key: 'outPct', d: 1, index: '12=11/8' },
    { key: 'prodNorm', index: '13', min: 96 },
    { key: 'prodAct', index: '14' },
    { key: 'prodPct', d: 1, index: '15=14/13' },
    { key: 'distPlan', d: 2, index: '16', plan: true },
    { key: 'distAct', d: 2, index: '17' },
    { key: 'fuelNorm', index: '18' },
    { key: 'fuelAct', index: '19' },
    { key: 'fuelDiff', index: '20=19-18' },
    { key: 'fuelRate', d: 1, index: '21' },
    { key: 'note', index: '', min: 90 },
    { key: 'survey', index: '', min: 90 },
    { key: 'fuelRateNorm', d: 1, index: '' },
    { key: 'fuelDiffPct', d: 1, index: '' },
];

const FIXED = 4; // TT, Đơn vị, Biên chế, Phân loại
const LAST_COL = FIXED + LEAVES.length - 1;
const W_TT = 46;
const W_NAME = 160;
const H = 30; // cao mỗi hàng tiêu đề
const H_INDEX = 20;
const SERIF = '"Times New Roman", Times, "Liberation Serif", serif';
const BLACK = '#111111';
const LINE = '#d3d7dc';
const HEAD_LINE = '#5f6368';
const PINK = '#f4cccc';
const LILAC = '#e6d0e0';
const BLUE = '#cfe2f3';
const YELLOW = '#fde8b0';
const RED = '#c00000';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Chữ hiển thị của ô (hàng r, cột c) — dùng cho sao chép. */
const textOf = (r: RowFull, c: number): string => {
    if (c === 0) return r.tt;
    if (c === 1) return r.name;
    if (c === 2) return fmtNum(r.staff);
    if (c === 3) return r.level === 'total' ? '' : r.cls;
    const leaf = LEAVES[c - FIXED];
    if (leaf.key === 'note' || leaf.key === 'survey') return r[leaf.key];
    return fmtNum(r[leaf.key], leaf.d);
};

const th = (top: number, extra: object = {}) =>
    ({
        position: 'sticky', top, zIndex: 3, bgcolor: '#fff', color: BLACK, border: `1px solid ${HEAD_LINE}`, boxSizing: 'border-box',
        fontFamily: SERIF, fontWeight: 700, fontSize: 13.5, lineHeight: 1.15, textAlign: 'center', verticalAlign: 'middle', px: 0.5, py: 0,
        whiteSpace: 'normal', height: H, ...extra,
    }) as const;

/** Ô cần tô nổi (so sánh với nguồn khác): chỉ số dòng -> khoá cột -> chú thích hiện khi rê chuột. */
export type CellMarks = Record<number, Partial<Record<string, string>>>;
const MARK_BG = '#ffd54f';
const MARK_OUTLINE = '#e65100';

/** `fill`: bảng chiếm hết chiều cao còn lại của khung cha (cha là flex cột) thay vì giới hạn theo `maxHeight`.
 *  `marks`: các ô lệch cần tô nổi (nền vàng đậm + viền cam) kèm chú thích. */
export default function SheetTable({ rows, maxHeight = 'calc(92vh - 360px)', accent = '#ea6a0a', fill = false, marks }: { rows: RowFull[]; maxHeight?: string; accent?: string; fill?: boolean; marks?: CellMarks }) {
    const [sel, setSel] = useState<{ r: number; c: number } | null>(null);
    const [copied, setCopied] = useState('');
    const wrapRef = useRef<HTMLDivElement>(null);

    // Ô đang chọn luôn nằm trong vùng nhìn thấy (không bị cột/tiêu đề cố định che).
    useEffect(() => {
        if (!sel) return;
        wrapRef.current?.querySelector(`[data-rc="${sel.r}-${sel.c}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }, [sel]);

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

    const T1 = 0, T2 = H, T3 = H * 2, T4 = H * 3, T5 = H * 4; // top của 5 hàng tiêu đề (4 tầng + hàng chỉ số)
    const fixTT = { width: W_TT, minWidth: W_TT, maxWidth: W_TT, left: 0, zIndex: 5 } as const;
    const fixName = { width: W_NAME, minWidth: W_NAME, maxWidth: W_NAME, left: W_TT, zIndex: 5 } as const;

    return (
        // `&&&`: thắng quy tắc "không co" mà khung cha đặt cho các khối con khi toàn màn hình
        <Box sx={fill ? { '&&&': { flex: '1 1 0', minHeight: 0 }, display: 'flex', flexDirection: 'column' } : undefined}>
            <Box
                ref={wrapRef}
                tabIndex={0}
                onKeyDown={onKeyDown}
                sx={{ overflow: 'auto', ...(fill ? { flex: '1 1 0' } : { maxHeight }), minHeight: 220, border: `1px solid ${HEAD_LINE}`, bgcolor: '#fff', outline: 'none', '&:focus-visible': { borderColor: accent } }}
            >
                <Box component="table" sx={{ borderCollapse: 'separate', borderSpacing: 0, width: '100%', fontFamily: SERIF, fontSize: 13.5, color: BLACK }}>
                    <thead>
                        <tr>
                            <Box component="th" rowSpan={4} sx={th(T1, fixTT)}>TT</Box>
                            <Box component="th" rowSpan={4} sx={th(T1, fixName)}>Tên đơn vị/<br />chủng loại</Box>
                            <Box component="th" rowSpan={4} sx={th(T1, { minWidth: 62 })}>Biên chế</Box>
                            <Box component="th" rowSpan={4} sx={th(T1, { minWidth: 62 })}>Phân loại</Box>
                            <Box component="th" colSpan={3} rowSpan={3} sx={th(T1)}>Ca xe</Box>
                            <Box component="th" colSpan={10} sx={th(T1)}>Sản lượng - Năng suất</Box>
                            <Box component="th" colSpan={2} rowSpan={3} sx={th(T1)}>Cung độ BQ (Km)</Box>
                            <Box component="th" colSpan={4} rowSpan={3} sx={th(T1)}>NHIÊN LIỆU (Lít)</Box>
                            <Box component="th" rowSpan={4} sx={th(T1, { minWidth: 90 })}>Ghi chú</Box>
                            <Box component="th" rowSpan={4} sx={th(T1, { minWidth: 90 })}>DK - Trắc địa</Box>
                            <Box component="th" rowSpan={4} sx={th(T1, { minWidth: 100 })}>Suất tiêu hao ĐM<br />L/1000Tkm</Box>
                            <Box component="th" rowSpan={4} sx={th(T1, { minWidth: 100 })}>Tỷ lệ chênh lệch NL</Box>
                        </tr>
                        <tr>
                            <Box component="th" colSpan={7} sx={th(T2)}>Sản lượng (Tkm)</Box>
                            <Box component="th" colSpan={3} rowSpan={2} sx={th(T2)}>Năng suất ca (Tkm/ca)</Box>
                        </tr>
                        <tr>
                            <Box component="th" colSpan={3} sx={th(T3, { bgcolor: PINK })}>KẾ HOẠCH</Box>
                            <Box component="th" colSpan={3} sx={th(T3)}>THỰC HIỆN</Box>
                            <Box component="th" rowSpan={2} sx={th(T3, { minWidth: 78 })}>%<br />(TH/KH)</Box>
                        </tr>
                        <tr>
                            <Box component="th" sx={th(T4, { bgcolor: LILAC, minWidth: 74 })}>KH</Box>
                            <Box component="th" sx={th(T4, { minWidth: 74 })}>TH</Box>
                            <Box component="th" sx={th(T4, { minWidth: 78 })}>%<br />(TH/KH)</Box>
                            {['Tkm than', 'Tkm đất', 'Tổng Tkm', 'Tkm than', 'Tkm đất', 'Tổng Tkm'].map((l, i) => (
                                <Box component="th" key={l + i} sx={th(T4, { minWidth: 104 })}>{l}</Box>
                            ))}
                            <Box component="th" sx={th(T4, { minWidth: 96, fontSize: 12 })}>Năng suất<br />ĐM ĐC<br />(Theo CĐ TH)</Box>
                            <Box component="th" sx={th(T4, { minWidth: 74 })}>TH</Box>
                            <Box component="th" sx={th(T4, { minWidth: 78 })}>%<br />(TH/KH)</Box>
                            <Box component="th" sx={th(T4, { bgcolor: PINK, minWidth: 66 })}>KH</Box>
                            <Box component="th" sx={th(T4, { minWidth: 66 })}>TH</Box>
                            <Box component="th" sx={th(T4, { minWidth: 100 })}>Định mức</Box>
                            <Box component="th" sx={th(T4, { minWidth: 100 })}>TH</Box>
                            <Box component="th" sx={th(T4, { minWidth: 90 })}>Chênh lệch</Box>
                            <Box component="th" sx={th(T4, { minWidth: 100, fontSize: 12 })}>Suất tiêu hao<br />L/1000Tkm</Box>
                        </tr>
                        <tr>
                            {['a', 'b', '1', '2'].map((l, i) => (
                                <Box component="th" key={l} sx={th(T5, { height: H_INDEX, fontStyle: 'italic', fontWeight: 400, fontSize: 11.5, ...(i === 0 ? fixTT : i === 1 ? fixName : {}) })}>{l}</Box>
                            ))}
                            {LEAVES.map((leaf, i) => (
                                <Box component="th" key={i} sx={th(T5, { height: H_INDEX, fontStyle: 'italic', fontWeight: 400, fontSize: 11.5 })}>{leaf.index}</Box>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((r, ri) => {
                            const total = r.level === 'total';
                            const group = r.level === 'group';
                            const bg = total ? YELLOW : '#fff';
                            const color = group ? RED : BLACK;
                            const base = (c: number, extra: object = {}) =>
                                ({
                                    borderBottom: `1px solid ${LINE}`, borderRight: `1px solid ${LINE}`, px: 0.75, py: 0, height: 30, boxSizing: 'border-box',
                                    fontWeight: total || group ? 700 : 600, color, bgcolor: bg, whiteSpace: 'nowrap', cursor: 'cell',
                                    scrollMarginTop: T5 + H_INDEX, scrollMarginLeft: W_TT + W_NAME,
                                    ...(sel && sel.r === ri && sel.c === c ? { outline: `2px solid ${accent}`, outlineOffset: '-2px', backgroundImage: `linear-gradient(${accent}33, ${accent}33)` } : {}),
                                    ...extra,
                                }) as const;
                            const props = (c: number) => ({ 'data-rc': `${ri}-${c}`, onMouseDown: () => setSel({ r: ri, c }) });
                            return (
                                <Box component="tr" key={`${r.level}-${r.tt}-${r.name}-${r.cls}-${ri}`} sx={{ '&:hover > td': { backgroundImage: 'linear-gradient(rgba(0,0,0,.06), rgba(0,0,0,.06))' } }}>
                                    <Box component="td" {...props(0)} sx={base(0, { position: 'sticky', left: 0, zIndex: 2, width: W_TT, minWidth: W_TT, maxWidth: W_TT, textAlign: 'center' })}>{r.tt}</Box>
                                    <Box
                                        component="td"
                                        {...props(1)}
                                        title={r.name}
                                        sx={base(1, { position: 'sticky', left: W_TT, zIndex: 2, width: W_NAME, minWidth: W_NAME, maxWidth: W_NAME, overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: total || group ? 700 : 400, color: total ? BLACK : RED })}
                                    >
                                        {r.name}
                                    </Box>
                                    <Box component="td" {...props(2)} sx={base(2, { textAlign: 'right' })}>{fmtNum(r.staff)}</Box>
                                    <Box component="td" {...props(3)} sx={base(3, { textAlign: 'center', fontWeight: 400 })}>{total ? '' : r.cls}</Box>
                                    {LEAVES.map((leaf, li) => {
                                        const c = FIXED + li;
                                        const isText = leaf.key === 'note' || leaf.key === 'survey';
                                        const text = textOf(r, c);
                                        const mark = marks?.[ri]?.[leaf.key];
                                        return (
                                            <Box
                                                component="td"
                                                key={leaf.key}
                                                {...props(c)}
                                                title={mark}
                                                sx={base(c, {
                                                    textAlign: isText ? 'left' : 'right',
                                                    ...(leaf.plan && r.level === 'item' ? { bgcolor: BLUE } : {}),
                                                    ...(isText ? { fontWeight: 400, minWidth: leaf.min } : {}),
                                                    ...(mark ? { bgcolor: MARK_BG, boxShadow: `inset 0 0 0 2px ${MARK_OUTLINE}`, fontWeight: 800 } : {}),
                                                })}
                                            >
                                                {text}
                                            </Box>
                                        );
                                    })}
                                </Box>
                            );
                        })}
                    </tbody>
                </Box>
            </Box>
            <Typography sx={{ fontFamily: '"JetBrains Mono", Consolas, monospace', fontSize: 10.5, color: '#6b7280', mt: 0.5 }}>
                Bấm vào ô để chọn · phím mũi tên / Tab di chuyển · Ctrl+C chép giá trị ô{copied ? ` · đã chép "${copied}"` : ''}
            </Typography>
        </Box>
    );
}
