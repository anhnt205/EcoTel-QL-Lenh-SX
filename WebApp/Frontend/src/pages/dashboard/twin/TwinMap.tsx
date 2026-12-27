// Bản đồ Digital Twin: ảnh mỏ + hình xe/máy chuyển động tượng trưng (chưa có GPS) theo mô phỏng thời gian trong twinSim.
//  - máy xúc đang hoạt động có thẻ thông tin: đang xúc xe nào, xe nào chờ nhận tải; xe được xúc đứng sát máy, xe chờ xếp hàng, xe đã đầy chạy đi rồi quay lại;
//  - xe hoạt động không thuộc máy xúc nào chạy liên tục quanh moong; máy khoan hoạt động thụt cần khoan lên xuống;
//  - thiết bị không hoạt động không vẽ trên bản đồ (xem danh sách bên trái và chú giải: Dừng / kho, Bảo dưỡng).
// Vị trí xe được đặt trực tiếp lên phần tử SVG mỗi khung hình (không qua React) để chạy mượt khi có hàng trăm xe; React chỉ vẽ lại khi có xe đổi giai đoạn.
// Bấm vào xe/máy/thẻ để xem chi tiết ở sidebar phải. Người dùng bật "giảm chuyển động" của hệ điều hành → mọi thứ đứng yên.
import React, { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Box, Typography } from '@mui/material';
import { MONO } from '../overviewShared';
import { StatusDeviceEnum } from '../../../enums';
import { ROAD_PATH, TWIN_H, TWIN_W } from './twinLayout';
import { TILE_BASE_Z, TileRef, tileUrl, tileZoomFor, tilesCovering, TWIN_ATTRIBUTION } from './twinTiles';
import { nearestRoad } from './twinNet';
import { heatToUrl, type HeatPoint } from './twinHeat';
import { clampView, clientToImage, FULL, fullView, IMG_ASPECT, maxW, spriteBoost, View, viewForBox, viewH, zoomAt, zoomOf } from './twinView';
import { TwinItem } from './twinPlan';
import { cyclePath, cycleTruckAt, Phase, Placed, runTruckAt, simTime } from './twinSim';
import { ART_BOTTOM, ART_TOP, ARM_REST, DozerArt, DrillArt, ExcavatorArt, heapTransform, TruckArt, TwinDefs } from './twinArt';
import { deviceOutputShort, deviceTitle, TwinDevice, workLines } from './twinTypes';
import { useSimSnapshot, type TwinState } from './useTwin';
import { setScene, TwinScene, useScene } from './demo/sceneStore';

/** Màu theo trạng thái thiết bị (danh sách, vạch trạng thái của thiết bị ở kho). */
export const TWIN_STATUS_COLOR: Record<string, string> = {
    [StatusDeviceEnum.IN_USE]: '#22c55e',
    [StatusDeviceEnum.MAINTENANCE]: '#facc15',
    [StatusDeviceEnum.AVAILABLE]: '#9ca3af',
    [StatusDeviceEnum.RETIRED]: '#4b5563',
};
export const twinColor = (status: string) => TWIN_STATUS_COLOR[status] ?? '#9ca3af';

/** Màu hoạt động (thanh chú thích dưới bản đồ): đang xúc xanh lá, đang vận chuyển xanh lơ, đang khoan xanh dương, chờ nhận tải trắng, dừng/kho xám, bảo dưỡng vàng. */
export const ACT = { load: '#22c55e', haul: '#22d3ee', drill: '#3b82f6', wait: '#e5e7eb', idle: '#9ca3af', maint: '#facc15' };
export const PHASE_COLOR: Record<Phase, string> = { loading: ACT.load, hauling: ACT.haul, running: ACT.haul, waiting: ACT.wait };
export const PHASE_LABEL: Record<Phase, string> = { loading: 'Đang được xúc', hauling: 'Đang vận chuyển', running: 'Đang vận chuyển', waiting: 'Chờ nhận tải' };


/** Số xe chạy riêng (không thuộc máy xúc nào) vẽ ở mức toàn cảnh. */
const FREE_RUNNERS = 14;

/** Người dùng đã bật "giảm chuyển động" (Windows: Hiệu ứng động tắt). */
function usePrefersReducedMotion() {
    const [reduce, setReduce] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    useEffect(() => {
        const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
        if (!mq) return;
        const on = () => setReduce(mq.matches);
        mq.addEventListener?.('change', on);
        return () => mq.removeEventListener?.('change', on);
    }, []);
    return reduce;
}

/** Biển số đặt ngay phía trên đỉnh hình (ART_TOP) cộng một khoảng nhỏ. */
const plateY = (group: string) => (ART_TOP[group] ?? -18) - 2;

/** Biển chữ nhật nhỏ ghi số xe (biển số, không có thì mã thiết bị) trên đầu xe; viền theo màu giai đoạn. */
function Plate({ text, y, stroke = '#111827' }: { text: string; y: number; stroke?: string }) {
    const w = Math.max(18, text.length * 4.7 + 6);
    return (
        <g transform={`translate(0 ${y})`} pointerEvents="none">
            <rect x={-w / 2} y={-10} width={w} height={10.5} rx={2} fill="rgba(255,255,255,.96)" stroke={stroke} strokeWidth={stroke === '#111827' ? 0.9 : 1.6} />
            <text y={-2.2} fill="#111827" fontSize={7.7} fontWeight="800" textAnchor="middle" fontFamily={MONO}>
                {text}
            </text>
        </g>
    );
}

/** Dòng thông tin dưới xe tải: "→ MX03 · 12 chuyến · 340 m³" (đang phục vụ máy xúc nào + sản lượng); xe chạy riêng thì chỉ sản lượng. */
function TruckTag({ text, color }: { text: string; color: string }) {
    const w = text.length * 4.5 + 10;
    return (
        <g transform={`translate(0 ${ART_BOTTOM + 7})`} pointerEvents="none">
            <rect x={-w / 2} y={0} width={w} height={10} rx={5} fill="rgba(6,24,40,.88)" stroke={color} strokeWidth={0.9} />
            <text y={7.3} fill="#e0f2fe" fontSize={6.9} fontWeight="700" textAnchor="middle" fontFamily={MONO}>
                {text}
            </text>
        </g>
    );
}

/** Nhãn nhỏ dạng viên thuốc (ví dụ "Đang vận chuyển") phía trên biển số. */
function Chip({ text, y, color }: { text: string; y: number; color: string }) {
    const w = text.length * 5 + 14;
    return (
        <g transform={`translate(0 ${y})`} pointerEvents="none">
            <rect x={-w / 2} y={-11} width={w} height={11} rx={5.5} fill="rgba(6,24,40,.9)" stroke={color} strokeWidth={1} />
            <text y={-2.8} fill="#e0f2fe" fontSize={7.6} fontWeight="700" textAnchor="middle" fontFamily={MONO}>
                {text}
            </text>
        </g>
    );
}

interface VehicleProps {
    d: TwinDevice;
    /** màu vạch trạng thái dưới chân */
    color: string;
    /** tỉ lệ hình */
    s?: number;
    anim: boolean;
    plate?: { text: string; stroke?: string } | null;
    flipRef?: (el: SVGGElement | null) => void;
    /** nhóm xoay hình theo hướng đường (xe chạy trên đường moong) */
    rotRef?: (el: SVGGElement | null) => void;
    armRef?: (el: SVGGElement | null) => void;
    heapRef?: (el: SVGPathElement | null) => void;
    flip?: boolean;
    /** góc nghiêng ban đầu (độ) */
    ang?: number;
}

/** Hình của một thiết bị kèm vạch trạng thái dưới chân và biển số trên đầu (biển số không xoay theo xe). */
function Vehicle({ d, color, s = 1, anim, plate, flipRef, rotRef, armRef, heapRef, flip, ang = 0 }: VehicleProps) {
    const ph = (d.id.charCodeAt(d.id.length - 1) % 10) / 10;
    const noArm = () => undefined;
    const art =
        d.group === 'truck' ? <TruckArt heapRef={heapRef} /> : d.group === 'excavator' ? <ExcavatorArt armRef={armRef ?? noArm} /> : d.group === 'drill' ? <DrillArt anim={anim} ph={ph} /> : <DozerArt anim={anim} ph={ph} />;
    return (
        <g>
            <g transform={`scale(${s})`}>
                <g ref={rotRef} transform={ang ? `rotate(${ang.toFixed(1)} 0 ${ART_BOTTOM})` : undefined}>
                    <g ref={flipRef} transform={flip ? 'scale(-1 1)' : undefined}>
                        {art}
                    </g>
                    <rect x={-13} y={ART_BOTTOM + 0.5} width={26} height={2.8} rx={1.4} fill={color} stroke="rgba(6,12,20,.9)" strokeWidth={0.7} />
                </g>
            </g>
            {plate && <Plate text={plate.text} y={plateY(d.group) * s} stroke={plate.stroke} />}
        </g>
    );
}

/** Vòng nhấp nháy + nhãn của thiết bị đang chọn (đi theo thiết bị kể cả khi nó chạy). */
function Selection({ d }: { d: TwinDevice }) {
    const color = twinColor(d.deviceStatus);
    const text = deviceTitle(d);
    const w = text.length * 7.4 + 16;
    return (
        <g pointerEvents="none">
            <circle r={18} fill="none" stroke={color} strokeWidth={1.8} opacity={0.9}>
                <animate attributeName="r" values="14;26" dur="1.6s" repeatCount="indefinite" />
                <animate attributeName="opacity" values=".95;0" dur="1.6s" repeatCount="indefinite" />
            </circle>
            <ellipse cx={0} cy={0} rx={21} ry={14} fill="none" stroke="#fff" strokeWidth={1.8} />
            <g transform={`translate(${-w / 2} -56)`}>
                <rect width={w} height={20} rx={5} fill="rgba(6,20,40,.92)" stroke="#38bdf8" strokeWidth={1.4} />
                <text x={w / 2} y={14} fill="#fff" fontSize={12} fontWeight="700" textAnchor="middle">
                    {text}
                </text>
            </g>
        </g>
    );
}

/** Thẻ thông tin trên đầu máy xúc đang hoạt động: đang xúc xe nào, xe nào chờ nhận tải. */
function ExCard({
    d,
    q,
    titleOf,
    served,
    out,
    detail,
}: {
    d: TwinDevice;
    q?: { loading: string | null; waiting: string[] };
    titleOf: (id: string) => string;
    /** các xe tải được máy này phục vụ trong ngày (theo lệnh) */
    served: TwinDevice[];
    /** sản lượng hiện tại của máy (báo chuyến Điều phối) */
    out: string;
    /** phóng to: hiện thêm hàng chờ + danh sách xe phục vụ (thu nhỏ chỉ hiện các dòng chính cho đỡ rối) */
    detail: boolean;
}) {
    const lines: { t: string; c: string; b?: boolean }[] = [];
    const state = q ? (q.loading ? 'Đang xúc' : 'Chờ xe') : 'Hoạt động';
    lines.push({ t: `${deviceTitle(d)} · ${state}`, c: q && q.loading ? ACT.load : '#fde68a', b: true });
    // Theo lệnh trong ngày: "Đang xúc - <vật liệu>", tầng (điểm xúc), "Bãi: <bãi>", xe đang xúc, sản lượng hiện tại
    const wl = workLines(d.work);
    if (detail) {
        lines.push({ t: wl.xuc, c: d.work ? '#bbf7d0' : '#cbd5e1' });
        if (wl.tang) lines.push({ t: wl.tang, c: '#e2e8f0' });
        if (wl.bai) lines.push({ t: wl.bai, c: '#e2e8f0' });
    } else {
        // thẻ nhỏ (toàn cảnh): vật liệu + tầng trên một dòng, chi tiết xem khi rê chuột / phóng to
        lines.push({ t: [wl.xuc, wl.tang].filter(Boolean).join(' · '), c: d.work ? '#bbf7d0' : '#cbd5e1' });
    }
    if (q && q.loading) lines.push({ t: `Xúc cho: ${titleOf(q.loading)}`, c: '#e2e8f0' });
    else if (q) lines.push({ t: 'Chưa có xe vào xúc', c: '#cbd5e1' });
    lines.push({ t: `Sản lượng: ${out}`, c: '#fde68a' });
    if (detail) {
        if (q && q.waiting.length) lines.push({ t: `Chờ: ${q.waiting.slice(0, 3).map(titleOf).join(', ')}${q.waiting.length > 3 ? ` +${q.waiting.length - 3}` : ''}`, c: '#e2e8f0' });
        if (served.length) lines.push({ t: `Phục vụ ${served.length} xe: ${served.slice(0, 4).map(deviceTitle).join(', ')}${served.length > 4 ? ` +${served.length - 4}` : ''}`, c: '#cbd5e1' });
    }
    lines.forEach((l) => void (l.t = l.t.length > 48 ? `${l.t.slice(0, 47)}…` : l.t)); // dòng quá dài (nhiều xe / nhiều bãi): cắt cho thẻ không loe ra
    const w = Math.max(104, Math.max(...lines.map((l) => l.t.length)) * 5.6 + 22);
    const h = 7 + lines.length * 12;
    return (
        <g pointerEvents="all" style={{ cursor: 'pointer' }}>
            <path d="M0 -22 L0 -34" stroke="#38bdf8" strokeWidth={1.2} />
            <g transform={`translate(-16 ${-34 - h})`}>
                <rect width={w} height={h} rx={5} fill="rgba(6,24,40,.9)" stroke={q && q.loading ? ACT.load : '#38bdf8'} strokeWidth={1.3} />
                <circle cx={9} cy={13} r={3.4} fill={q && q.loading ? ACT.load : ACT.wait} />
                {lines.map((l, i) => (
                    <text key={i} x={i === 0 ? 16 : 9} y={15.5 + i * 12} fill={l.c} fontSize={9.4} fontWeight={l.b ? 800 : 500} fontFamily={MONO}>
                        {l.t}
                    </text>
                ))}
            </g>
        </g>
    );
}

/** Nhãn trên đầu máy khoan đang khoan: tên máy + mũi tên lên xuống. */
function DrillTag({ d }: { d: TwinDevice }) {
    const text = `${deviceTitle(d)} · Đang khoan`;
    const w = text.length * 5.6 + 28;
    return (
        <g transform="translate(0 -36)" pointerEvents="all" style={{ cursor: 'pointer' }}>
            <rect x={-w / 2} y={-14} width={w} height={14} rx={7} fill="rgba(6,24,40,.9)" stroke={ACT.drill} strokeWidth={1.2} />
            <text x={-w / 2 + 8} y={-4} fill="#e0f2fe" fontSize={8.6} fontWeight="700" fontFamily={MONO}>
                {text}
            </text>
            <g transform={`translate(${w / 2 - 9} -7)`} fill={ACT.drill}>
                <animateTransform attributeName="transform" additive="sum" type="translate" values="0 -1.6;0 1.6;0 -1.6" dur="1.1s" repeatCount="indefinite" />
                <path d="M0 -5 L2.6 -1.6 L-2.6 -1.6 Z" />
                <path d="M0 5 L2.6 1.6 L-2.6 1.6 Z" />
            </g>
        </g>
    );
}

/** Máy xúc quay mặt về phía đường moong gần nhất (nơi xe đỗ vào xúc): hình gốc quay mặt phải, nên bên trái đường thì lật. */
const facesLeft = (at: { x: number; y: number }) => {
    const r = nearestRoad(at);
    return r.x < at.x - 2;
};

// Bản đồ 3D cần WebGL: trình duyệt không có thì ẩn nút 3D
const NO_3D = typeof document !== 'undefined' && (() => { try { const c = document.createElement('canvas'); return !(c.getContext('webgl2') || c.getContext('webgl')); } catch { return true; } })();
const TwinMap3D = lazy(() => import('./TwinMap3D'));
const TwinDemo3D = lazy(() => import('./demo/TwinDemo3D')); // cảnh Cao Sơn Digital Twin v2 (địa hình 3D, dữ liệu demo), tải khi dùng
const TwinPerspective = lazy(() => import('./demo/persp/TwinPerspective')); // cảnh Cao Sơn Digital Twin v3 (ảnh nền phối cảnh, dữ liệu demo), tải khi dùng

const ZOOM_BTN = { width: 28, height: 28, borderRadius: '6px', border: '1px solid rgba(56,189,248,.5)', bgcolor: 'rgba(6,16,28,.82)', color: '#e0f2fe', fontSize: 16, fontWeight: 700, lineHeight: 1, cursor: 'pointer', fontFamily: MONO, '&:hover': { bgcolor: 'rgba(14,165,233,.35)' } } as const;

/**
 * Nền bản đồ: ảnh vệ tinh Esri của moong Cao Sơn. Luôn có lớp gạch zoom thấp phủ cả vùng (không bao giờ trống), phía trên là gạch chi tiết
 * theo mức phóng (chỉ các gạch trong khung nhìn). `sz` = px màn hình / px cơ sở.
 */
function TileLayer({ view, fa, sz }: { view: View; fa: number; sz: number }) {
    const base = useMemo(() => tilesCovering(TILE_BASE_Z, 0, 0, TWIN_W, TWIN_H), []);
    const z = tileZoomFor(sz);
    const h = viewH(view, fa);
    const detail = useMemo(() => (z > TILE_BASE_Z ? tilesCovering(z, view.x, view.y, view.x + view.w, view.y + h) : []), [z, view.x, view.y, view.w, h]);
    const img = (t: TileRef) => (
        // +0.4 px: tránh đường chỉ trắng giữa hai gạch do làm tròn khi vẽ
        <image key={t.key} data-twin-tile="1" href={tileUrl(t.z, t.x, t.y)} x={t.bx} y={t.by} width={t.size + 0.4} height={t.size + 0.4} />
    );
    return (
        <g>
            {base.map(img)}
            {detail.map(img)}
        </g>
    );
}

export default function TwinMap({ twin, card, bottomInset = 0 }: { twin: TwinState; /** px chừa phía dưới cho hàng card nổi trên bản đồ (đẩy chú giải lên) */ bottomInset?: number; /** thẻ thông tin thiết bị: hover = nổi theo con trỏ khi rê chuột; pin = ghim góc phải khi đã bấm chọn (có nút đóng) */ card?: (d: TwinDevice, mode: 'hover' | 'pin', onClose?: () => void) => React.ReactNode }) {
    const box = useRef<HTMLDivElement | null>(null);
    // Rê chuột lên thiết bị → thẻ thông tin nổi cạnh con trỏ (vị trí đặt thẳng vào phần tử, không qua React để không vẽ lại cả bản đồ mỗi lần chuột nhúc nhích)
    const [hoverId, setHoverId] = useState<string | null>(null);
    const hoverEl = useRef<HTMLDivElement | null>(null);
    const mouse = useRef({ x: 0, y: 0 });
    const placeHover = useCallback(() => {
        const el = hoverEl.current;
        const b = box.current;
        if (!el || !b) return;
        const r = b.getBoundingClientRect();
        const x = mouse.current.x - r.left;
        const y = mouse.current.y - r.top;
        const left = x + 18 + el.offsetWidth > r.width ? x - 18 - el.offsetWidth : x + 18;
        el.style.left = `${Math.max(8, left)}px`;
        el.style.top = `${Math.min(Math.max(8, y - 24), Math.max(8, r.height - el.offsetHeight - 8))}px`;
    }, []);
    useLayoutEffect(() => {
        if (hoverId) placeHover();
    }, [hoverId, placeHover]);
    const hov = (id: string) => ({
        onMouseEnter: (e: React.MouseEvent) => {
            mouse.current = { x: e.clientX, y: e.clientY };
            setHoverId(id);
        },
        onMouseLeave: () => setHoverId((h) => (h === id ? null : h)),
    });
    // Rê chuột trong bản đồ 3D (three.js tự bắt thiết bị dưới con trỏ) dùng chung thẻ thông tin với bản đồ 2D
    const on3dHover = useCallback(
        (id: string | null, x: number, y: number) => {
            if (id) mouse.current = { x, y };
            setHoverId((h) => (h === id ? h : id));
            if (id) placeHover();
        },
        [placeHover],
    );
    const [boxEl, setBoxEl] = useState<HTMLDivElement | null>(null); // phần tử khung hiện tại (đổi khi chuyển sang chế độ phủ cửa sổ)
    const [barEl, setBarEl] = useState<HTMLDivElement | null>(null); // chỗ trên thanh nút dưới bản đồ để TwinMap3D đặt nút điều khiển 3D    const barMode = bottomInset > 0; // có hàng card nổi phía dưới: các nút tương tác nằm trong suốt sát hàng card thay vì ở góc trên    const tb = (extra: Record<string, unknown> = {}) => ({ ...ZOOM_BTN, ...(barMode ? { bgcolor: 'transparent', textShadow: '0 1px 3px #000', '&:hover': { bgcolor: 'rgba(14,165,233,.3)' } } : {}), ...extra });
    const barMode = bottomInset > 0; // có hàng card nổi phía dưới: các nút tương tác nằm trong suốt sát hàng card thay vì ở góc trên
    const tb = (extra: Record<string, unknown> = {}) => ({
        ...ZOOM_BTN,
        ...(barMode ? { bgcolor: 'transparent', textShadow: '0 1px 3px #000', '&:hover': { bgcolor: 'rgba(14,165,233,.3)' } } : {}),
        ...extra,
    });
    const setBox = useCallback((n: HTMLDivElement | null) => {
        box.current = n;
        if (n) setBoxEl(n);
    }, []);
    const scene = useScene(); // 'persp' = Cao Sơn Digital Twin v3 (ảnh phối cảnh, mô phỏng, mặc định), 'demo' = v2 (địa hình 3D), 'live' = cảnh thiết bị thật cũ
    const demo3d = scene === 'demo' && !NO_3D;
    const persp = scene === 'persp';
    const demo = demo3d || persp; // một trong hai cảnh demo đang phủ khung
    const [mode3d, setMode3d] = useState(!NO_3D); // mặc định vào là bản đồ 3D (chủ dự án 2026-12-26); false: bản đồ phẳng 2D
    const [expanded, setExpanded] = useState(false); // mở rộng toàn màn hình (Fullscreen API; trình duyệt không hỗ trợ thì phủ kín cửa sổ)
    const nativeFs = useRef(false);
    const overlay = expanded && !nativeFs.current; // không có Fullscreen API: phủ kín cửa sổ, đưa ra thẳng body để nằm trên mọi lớp của trang
    useEffect(() => {
        const on = () => {
            if (nativeFs.current) setExpanded(document.fullscreenElement === box.current);
        };
        document.addEventListener('fullscreenchange', on);
        return () => document.removeEventListener('fullscreenchange', on);
    }, []);
    useEffect(() => {
        if (!expanded || nativeFs.current) return;
        const esc = (e: KeyboardEvent) => e.key === 'Escape' && setExpanded(false); // chế độ phủ cửa sổ: Esc để thu lại
        window.addEventListener('keydown', esc);
        return () => window.removeEventListener('keydown', esc);
    }, [expanded]);
    const toggleExpand = () => {
        const el = box.current;
        if (!el) return;
        if (expanded) {
            if (document.fullscreenElement) void document.exitFullscreen();
            nativeFs.current = false;
            setExpanded(false);
        } else if (el.requestFullscreen) {
            nativeFs.current = true;
            const fallback = () => {
                nativeFs.current = false;
                setExpanded(true);
            };
            // Vài môi trường (khung nhúng, trình duyệt cũ) nhận lệnh mà không vào toàn màn hình thật → phủ kín cửa sổ thay thế
            el.requestFullscreen()
                .then(() => {
                    if (document.fullscreenElement !== el) fallback();
                })
                .catch(fallback);
        } else {
            setExpanded(true);
        }
    };
    const [scale, setScale] = useState(0.6); // px màn hình / px ảnh (tại mức phóng 1×: ảnh phủ kín khung)
    const [fa, setFa] = useState(IMG_ASPECT); // tỉ lệ rộng/cao của khung bản đồ: khung nhìn luôn cùng tỉ lệ này nên ảnh tràn khung, không lề
    const faRef = useRef(fa);
    faRef.current = fa;
    const reduce = usePrefersReducedMotion();
    // Phóng to / thu nhỏ: lăn chuột (quanh con trỏ) hoặc giữ chuột trái kéo vẽ ô để phóng vào ô đó; Shift + kéo (hoặc chuột phải/giữa kéo) để di chuyển khi đang phóng
    const [view, setView] = useState<View>(FULL);
    const viewRef = useRef(view);
    viewRef.current = view;
    const lastFa = useRef<number | null>(null); // tỉ lệ khung lần đo trước (cập nhật ngay trong lần đo, không chờ render)
    useEffect(() => {
        const el = box.current;
        if (!el) return;
        const ro = new ResizeObserver(() => {
            const r = el.getBoundingClientRect();
            if (!(r.width > 0 && r.height > 0)) return;
            const a = Number((r.width / r.height).toFixed(3));
            setScale(Math.max(r.width / TWIN_W, r.height / TWIN_H));
            setFa(a);
            // Lần đầu (hoặc đang ở toàn cảnh): mở toàn cảnh phủ kín khung; đang phóng thì chỉ giữ khung nhìn trong ảnh
            const prev = lastFa.current;
            lastFa.current = a;
            // Đang ở toàn cảnh (bề rộng khung nhìn = mức tối đa của khung cũ) thì mở lại toàn cảnh cho khung mới; đang phóng thì chỉ giữ trong ảnh
            setView((v) => (prev === null || Math.abs(v.w - maxW(prev)) < 1.5 ? fullView(a) : clampView(v, a)));
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, [overlay]);

    const svgRef = useRef<SVGSVGElement>(null);
    const [boxSel, setBoxSel] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
    const drag = useRef<{ mode: 'box' | 'pan'; sx: number; sy: number; v0: View; moved: boolean } | null>(null);
    const suppressClick = useRef(false);
    const zoom = zoomOf(view, fa);
    useEffect(() => {
        const el = svgRef.current;
        if (!el) return;
        const onWheel = (e: WheelEvent) => {
            e.preventDefault();
            const r = el.getBoundingClientRect();
            const v = viewRef.current;
            const p = clientToImage(v, r.width, r.height, e.clientX - r.left, e.clientY - r.top);
            setView(zoomAt(v, p.x, p.y, Math.exp(-e.deltaY * 0.0016), faRef.current));
        };
        el.addEventListener('wheel', onWheel, { passive: false });
        return () => el.removeEventListener('wheel', onWheel);
    }, [overlay]);
    const local = (e: React.PointerEvent) => {
        const r = svgRef.current!.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
    };
    const onDown = (e: React.PointerEvent) => {
        if (e.button > 2) return;
        const l = local(e);
        drag.current = { mode: e.button === 0 && !e.shiftKey ? 'box' : 'pan', sx: l.x, sy: l.y, v0: viewRef.current, moved: false };
    };
    const onMove = (e: React.PointerEvent) => {
        const d = drag.current;
        if (!d) return;
        // Nhả chuột ngoài bản đồ trước khi kéo đủ 6px thì không nhận được pointerup → đừng để thao tác kéo "kẹt" và tự vẽ ô khi chỉ rê chuột
        if (e.buttons === 0) {
            drag.current = null;
            return;
        }
        const l = local(e);
        if (!d.moved && Math.hypot(l.x - d.sx, l.y - d.sy) < 6) return;
        d.moved = true;
        svgRef.current?.setPointerCapture(e.pointerId); // chỉ bắt khi đang kéo: bắt ngay lúc nhấn sẽ làm sự kiện click không tới được xe
        if (d.mode === 'box') {
            setBoxSel({ x0: d.sx, y0: d.sy, x1: l.x, y1: l.y });
        } else {
            const s = clientToImage(d.v0, l.w, l.h, 0, 0).s;
            setView(clampView({ w: d.v0.w, x: d.v0.x - (l.x - d.sx) / s, y: d.v0.y - (l.y - d.sy) / s }, fa));
        }
    };
    const onUp = (e: React.PointerEvent) => {
        const d = drag.current;
        drag.current = null;
        setBoxSel(null);
        if (!d || !d.moved) return;
        suppressClick.current = true; // lần bấm ngay sau khi kéo không được chọn xe
        setTimeout(() => (suppressClick.current = false), 0);
        if (d.mode === 'box') {
            const l = local(e);
            if (Math.abs(l.x - d.sx) < 12 || Math.abs(l.y - d.sy) < 12) return; // ô quá nhỏ: bỏ qua
            const a = clientToImage(d.v0, l.w, l.h, d.sx, d.sy);
            const b = clientToImage(d.v0, l.w, l.h, l.x, l.y);
            setView(viewForBox(a.x, a.y, b.x, b.y, fa));
        }
    };
    const zoomBy = (f: number) => setView((v) => zoomAt(v, v.x + v.w / 2, v.y + viewH(v, fa) / 2, f, fa));

    const { all, plan, picked, select, tk, trucksByExcavator } = twin;
    const items = plan.items;
    const snap = useSimSnapshot(plan);
    // Hình xe, biển số và thẻ vẽ theo px "hình vẽ"; màn nhỏ thì thu nhỏ tới 72% cho đỡ chồng chéo. k = px ảnh / px hình vẽ
    const sz = scale * zoom; // px màn hình / px ảnh tại mức phóng hiện tại
    const u = Math.min(1, Math.max(0.72, sz / 0.9)) * spriteBoost(zoom);
    const k = u / sz;
    const selId = picked?.id; // chỉ thiết bị người dùng đã bấm chọn mới có vòng nhấp nháy + đường nối (không mặc định thiết bị đầu danh sách)
    const titleOf = useMemo(() => {
        const m = new Map(all.map((d) => [d.id, deviceTitle(d)]));
        return (id: string) => m.get(id) ?? id;
    }, [all]);

    // Đường đi của từng chu kỳ phụ thuộc cỡ màn hình (khoảng cách hàng xe tính theo px màn hình)
    const paths = useMemo(() => new Map(plan.cycles.map((c) => [c.exId, cyclePath(c, k)])), [plan, k]);


    const placedOf = (it: TwinItem, T: number): Placed => (it.kind === 'run' || !it.cycle ? runTruckAt(it.d.id, T) : cycleTruckAt(it.cycle.c, it.cycle.i, T, paths.get(it.cycle.c.exId)!, k));
    const movers = useMemo(() => items.filter((i) => i.kind === 'run' || i.kind === 'cycle'), [items]);
    // Không vẽ hết xe cho đỡ rối (chủ dự án 2026-12-26): toàn cảnh chỉ vẽ xe đang phục vụ máy xúc + tối đa FREE_RUNNERS xe chạy riêng (cố định theo mã); phóng to dần hiện thêm. Xe đang chọn / rê chuột luôn hiện.
    const shownMovers = useMemo(() => {
        const cap = zoom >= 2.2 ? Infinity : zoom >= 1.5 ? 4 * FREE_RUNNERS : FREE_RUNNERS;
        const free = movers.filter((m) => m.kind === 'run').sort((a, b) => a.d.id.localeCompare(b.d.id));
        const step = free.length / Math.max(1, Math.min(cap, free.length));
        const keep = new Set<string>();
        for (let i = 0; i < Math.min(cap, free.length); i++) keep.add(free[Math.floor(i * step)].d.id);
        return movers.filter((m) => m.kind !== 'run' || keep.has(m.d.id) || m.d.id === selId || m.d.id === hoverId);
    }, [movers, zoom, selId, hoverId]);
    // Vài xe có nhãn "Đang vận chuyển" (chỉ hiện khi xe đó đang chạy) — chọn cố định theo mã để không nhảy nhãn
    const chipIds = useMemo(() => new Set([...movers].sort((a, b) => a.d.id.localeCompare(b.d.id)).filter((_, i) => i % Math.max(1, Math.floor(movers.length / 5)) === 0).slice(0, 5).map((m) => m.d.id)), [movers]);

    // Vòng lặp khung hình: đặt vị trí + chiều quay của xe, góc cần máy xúc (đọc dữ liệu mới nhất qua ref)
    const live = useRef({ items, movers, placedOf, snap });
    live.current = { items, movers, placedOf, snap };
    // Bản đồ nhiệt nền (thay các ô nét đứt quanh máy xúc / khoan): mật độ máy và xe, làm mới 2,5 giây một lần
    const [heatUrl, setHeatUrl] = useState<string | null>(null);
    useEffect(() => {
        const refresh = () => {
            const { items: its, movers: mv, placedOf: place } = live.current;
            const T = simTime();
            const pts: HeatPoint[] = [];
            for (const it of its) {
                if (it.kind !== 'work') continue;
                pts.push({ x: it.at.x, y: it.at.y, w: it.d.group === 'excavator' ? 3 : it.d.group === 'drill' ? 2 : 1.5 });
            }
            for (const it of mv) {
                const p = place(it, T);
                pts.push({ x: p.x, y: p.y, w: 1 });
            }
            setHeatUrl(heatToUrl(pts));
        };
        refresh();
        const id = window.setInterval(refresh, 2500);
        return () => window.clearInterval(id);
    }, []);
    const posRefs = useRef(new Map<string, SVGGElement | null>());
    const flipRefs = useRef(new Map<string, SVGGElement | null>());
    const rotRefs = useRef(new Map<string, SVGGElement | null>());
    const armRefs = useRef(new Map<string, SVGGElement | null>());
    const heapRefs = useRef(new Map<string, SVGPathElement | null>());
    useEffect(() => {
        if (reduce || mode3d) return; // 3D đang mở: bản đồ 2D bị ẩn, khỏi chạy vòng khung hình
        let raf = 0;
        let last = 0;
        const frame = (ts: number) => {
            raf = requestAnimationFrame(frame);
            if (ts - last < 33) return; // ~30 khung/giây là đủ mượt
            last = ts;
            const T = simTime();
            const { movers: ms, placedOf: place, snap: sn } = live.current;
            ms.forEach((it) => {
                const pos = posRefs.current.get(it.d.id);
                if (!pos) return;
                const p = place(it, T);
                pos.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
                flipRefs.current.get(it.d.id)?.setAttribute('transform', p.flip ? 'scale(-1 1)' : '');
                rotRefs.current.get(it.d.id)?.setAttribute('transform', `rotate(${p.ang.toFixed(1)} 0 ${ART_BOTTOM})`);
                heapRefs.current.get(it.d.id)?.setAttribute('transform', heapTransform(p.load));
            });
            armRefs.current.forEach((el, id) => {
                if (!el) return;
                const loading = !!sn.byExcavator[id]?.loading;
                const ph = (id.charCodeAt(id.length - 1) % 10) / 10;
                const ang = loading ? -16 + 28 * (0.5 + 0.5 * Math.sin(2 * Math.PI * (T / 2.6 + ph))) : ARM_REST;
                el.setAttribute('transform', `rotate(${(ang * 0.1).toFixed(2)} 0 ${ART_BOTTOM})`); // ảnh máy xúc cố định: chỉ nhún nhẹ khi đang xúc
            });
        };
        raf = requestAnimationFrame(frame);
        return () => cancelAnimationFrame(raf);
    }, [reduce, mode3d]);


    // Đường nét đứt nối từ thiết bị đang chọn tới bảng "Thông tin thiết bị" ở sidebar phải (đi theo xe khi xe chạy; ẩn khi xe ra ngoài khung nhìn)
    const leaderPath = useRef<SVGPathElement>(null);
    const leaderDot = useRef<SVGCircleElement>(null);
    const leaderEnd = useRef<SVGCircleElement>(null);
    useEffect(() => {
        if (!selId) return;
        let raf = 0;
        const frame = () => {
            raf = requestAnimationFrame(frame);
            const path = leaderPath.current;
            const dot = leaderDot.current;
            const end = leaderEnd.current;
            const svg = svgRef.current;
            const panel = box.current?.querySelector('[data-twin-info]'); // thẻ ghim nổi trong bản đồ
            if (!path || !dot || !end || !svg || !panel) return;
            const { items: its, placedOf: place } = live.current;
            const it = its.find((i) => i.d.id === selId);
            let hide = !it || it.kind === 'idle';
            let px = 0;
            let py = 0;
            const ctm = svg.getScreenCTM();
            if (!hide && it && ctm) {
                const pos = it.kind === 'run' || it.kind === 'cycle' ? place(it, simTime()) : it.at;
                px = pos.x * ctm.a + ctm.e;
                py = pos.y * ctm.d + ctm.f;
                const r = svg.getBoundingClientRect();
                if (px < r.left || px > r.right || py < r.top || py > r.bottom) hide = true;
            }
            const pr = panel.getBoundingClientRect();
            const show = !hide && pr.width > 0;
            path.style.display = dot.style.display = end.style.display = show ? '' : 'none';
            if (!show) return;
            const ex = pr.left;
            const ey = Math.min(Math.max(py, pr.top + 26), pr.bottom - 26);
            const mx = px + (ex - px) * 0.55;
            path.setAttribute('d', `M ${px.toFixed(1)} ${py.toFixed(1)} L ${mx.toFixed(1)} ${ey.toFixed(1)} L ${ex.toFixed(1)} ${ey.toFixed(1)}`);
            dot.setAttribute('cx', px.toFixed(1));
            dot.setAttribute('cy', py.toFixed(1));
            end.setAttribute('cx', ex.toFixed(1));
            end.setAttribute('cy', ey.toFixed(1));
        };
        raf = requestAnimationFrame(frame);
        return () => cancelAnimationFrame(raf);
    }, [selId, expanded]);

    const T0 = simTime();
    const anim = !reduce;
    // Bấm lên nền bản đồ: chọn xe/thiết bị GẦN NHẤT quanh chỗ bấm (xe nhỏ và đang chạy nên bấm trúng thân xe rất khó)
    const pickNearest = (e: React.MouseEvent) => {
        const svg = svgRef.current;
        const t = e.target as Element;
        if (!svg || (t !== svg && !t.hasAttribute('data-twin-tile'))) return; // bấm trúng xe thì chính xe đó đã nhận
        const ctm = svg.getScreenCTM();
        if (!ctm) return;
        const T = simTime();
        let best: { id: string; d: number } | null = null;
        live.current.items.forEach((it) => {
            if (it.kind === 'idle') return;
            const pos = it.kind === 'run' || it.kind === 'cycle' ? live.current.placedOf(it, T) : it.at;
            const d = Math.hypot(pos.x * ctm.a + ctm.e - e.clientX, (pos.y - 4 * k) * ctm.d + ctm.f - e.clientY);
            if (d < 22 && (!best || d < best.d)) best = { id: it.d.id, d };
        });
        if (best) select((best as { id: string }).id);
    };
    const click = (id: string) => ({ onClick: () => select(id), style: { cursor: 'pointer' } as const });
    const title = (d: TwinDevice) => <title>{`${deviceTitle(d)}${d.department ? ` · ${d.department.code}` : ''}`}</title>;
    const work = items.filter((i) => i.kind === 'work');

    const content = (
        <Box ref={setBox} sx={overlay ? { position: 'fixed', inset: 0, zIndex: 1400, overflow: 'hidden', bgcolor: '#0b1118' } : { position: 'absolute', inset: 0, overflow: 'hidden', bgcolor: '#0b1118' }}>
            <svg
                ref={svgRef}
                viewBox={`${view.x.toFixed(2)} ${view.y.toFixed(2)} ${view.w.toFixed(2)} ${viewH(view, fa).toFixed(2)}`}
                preserveAspectRatio="xMidYMid slice"
                style={{ display: mode3d ? "none" : undefined, position: "absolute", inset: 0, width: "100%", height: "100%", cursor: drag.current?.mode === "pan" ? "grabbing" : "crosshair", touchAction: "none", userSelect: "none" }}
                fontFamily={MONO}
                onPointerDown={onDown}
                onPointerMove={onMove}
                onPointerUp={onUp}
                onPointerCancel={onUp}
                onContextMenu={(e) => e.preventDefault()}
                onClick={pickNearest}
                onClickCapture={(e) => {
                    if (suppressClick.current) {
                        e.stopPropagation();
                        e.preventDefault();
                    }
                }}
            >
                <TwinDefs />
                <TileLayer view={view} fa={fa} sz={sz} />
                {/* Bản đồ nhiệt: mật độ máy / xe trên mặt mỏ (xanh lam thưa → vàng → đỏ dày) */}
                {heatUrl && <image href={heatUrl} x="0" y="0" width={TWIN_W} height={TWIN_H} preserveAspectRatio="none" opacity={0.85} pointerEvents="none" />}
                <path d={ROAD_PATH} fill="none" stroke="rgba(34,211,238,.6)" strokeWidth={1.4 * k} strokeDasharray={`${6 * k} ${8 * k}`} pointerEvents="none">
                    {anim && <animate attributeName="stroke-dashoffset" values={`0;${-28 * k}`} dur="1.6s" repeatCount="indefinite" />}
                </path>


                {/* Máy xúc / khoan / gạt đang hoạt động */}
                {work.map((it) => {
                    const { d } = it;
                    const q = d.group === 'excavator' ? snap.byExcavator[d.id] : undefined;
                    const color = d.group === 'excavator' ? (q?.loading ? ACT.load : ACT.wait) : d.group === 'drill' ? ACT.drill : ACT.load;
                    const tagged = d.group === 'excavator' || d.group === 'drill';
                    return (
                        <g key={d.id} transform={`translate(${it.at.x} ${it.at.y})`} {...click(d.id)} {...hov(d.id)}>
                            {title(d)}
                            <g transform={`scale(${k})`}>
                                <ellipse rx={24} ry={16} fill="transparent" />
                                <Vehicle d={d} color={color} anim={anim} flip={d.group === 'excavator' && facesLeft(it.at)} plate={tagged ? null : { text: deviceTitle(d) }} armRef={(el) => void (el ? armRefs.current.set(d.id, el) : armRefs.current.delete(d.id))} />
                                {d.id === selId && <Selection d={d} />}
                            </g>
                        </g>
                    );
                })}

                {/* Xe chạy / xe theo chu kỳ của máy xúc (vị trí do vòng lặp khung hình cập nhật) */}
                {shownMovers.map((it) => {
                    const { d } = it;
                    const p = placedOf(it, T0);
                    const phase: Phase = snap.phase[d.id] ?? 'running';
                    const color = PHASE_COLOR[phase];
                    const chip = chipIds.has(d.id) && (phase === 'hauling' || phase === 'running');
                    return (
                        <g
                            key={d.id}
                            ref={(el) => void (el ? posRefs.current.set(d.id, el) : posRefs.current.delete(d.id))}
                            transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`}
                            {...click(d.id)} {...hov(d.id)}
                        >
                            {title(d)}
                            <g transform={`scale(${k})`}>
                                <ellipse rx={14} ry={9} cy={-4} fill="transparent" /> {/* vùng bấm đúng cỡ thân xe: to hơn sẽ đè lên xe bên cạnh */}
                                <Vehicle
                                    d={d}
                                    color={color}
                                    anim={anim}
                                    flip={p.flip}
                                    ang={p.ang}
                                    rotRef={(el) => void (el ? rotRefs.current.set(d.id, el) : rotRefs.current.delete(d.id))}
                                    flipRef={(el) => void (el ? flipRefs.current.set(d.id, el) : flipRefs.current.delete(d.id))}
                                    heapRef={(el) => void (el ? heapRefs.current.set(d.id, el) : heapRefs.current.delete(d.id))}
                                    plate={zoom >= 1.3 || phase === "loading" || phase === "waiting" || d.id === selId || d.id === hoverId ? { text: deviceTitle(d), stroke: color } : null}
                                />
                                {chip && <Chip text="Đang vận chuyển" y={-25} color={ACT.haul} />}
                                {(zoom >= 1.6 || d.id === selId) && (
                                    <TruckTag text={`${it.kind === 'cycle' && d.excavatorId ? `→ ${titleOf(d.excavatorId)} · ` : ''}${deviceOutputShort(tk, d)}`} color={color} />
                                )}
                                {d.id === selId && <Selection d={d} />}
                            </g>
                        </g>
                    );
                })}

                {/* Thẻ thông tin máy xúc + nhãn máy khoan */}
                {work.map((it) => {
                    const { d } = it;
                    if (d.group !== 'excavator' && d.group !== 'drill') return null;
                    return (
                        <g key={`tag-${d.id}`} transform={`translate(${it.at.x} ${it.at.y}) scale(${k})`} onClick={() => select(d.id)} {...hov(d.id)}>
                            {d.group === 'excavator' ? (
                                <ExCard d={d} q={snap.byExcavator[d.id]} titleOf={titleOf} served={trucksByExcavator[d.id] ?? []} out={deviceOutputShort(tk, d)} detail={zoom >= 2 || d.id === selId || d.id === hoverId} />
                            ) : (
                                <DrillTag d={d} />
                            )}
                        </g>
                    );
                })}
            </svg>


            {/* Ô đang vẽ để phóng */}
            {boxSel && (
                <Box
                    sx={{ position: 'absolute', left: Math.min(boxSel.x0, boxSel.x1), top: Math.min(boxSel.y0, boxSel.y1), width: Math.abs(boxSel.x1 - boxSel.x0), height: Math.abs(boxSel.y1 - boxSel.y0), border: '1.5px dashed #22d3ee', bgcolor: 'rgba(34,211,238,.14)', pointerEvents: 'none', zIndex: 2 }}
                />
            )}

            {/* Cảnh demo v2 (three.js): phủ kín khung, có điều khiển 2D/3D, bộ lọc, mô phỏng xe riêng */}
            {demo3d && (
                <Suspense fallback={<Typography sx={{ position: 'absolute', top: 44, left: '50%', transform: 'translateX(-50%)', zIndex: 3, fontFamily: MONO, fontSize: 12, color: '#e0f2fe' }}>Đang tải cảnh Digital Twin…</Typography>}>
                    <TwinDemo3D bottomInset={bottomInset} topInset={0} />
                </Suspense>
            )}
            {persp && (
                <Suspense fallback={<Typography sx={{ position: 'absolute', top: 44, left: '50%', transform: 'translateX(-50%)', zIndex: 3, fontFamily: MONO, fontSize: 12, color: '#e0f2fe' }}>Đang tải cảnh Digital Twin…</Typography>}>
                    <TwinPerspective bottomInset={bottomInset} topInset={0} />
                </Suspense>
            )}

            {/* Bản đồ 3D (three.js, tải khi bấm nút 3D) phủ lên bản đồ 2D */}
            {mode3d && !demo && (
                <Suspense fallback={<Typography sx={{ position: 'absolute', top: 44, left: '50%', transform: 'translateX(-50%)', zIndex: 2, fontFamily: MONO, fontSize: 12, color: '#e0f2fe' }}>Đang tải bản đồ 3D…</Typography>}>
                    <TwinMap3D twin={twin} rightInset={expanded ? 8 : 215} bottomInset={bottomInset} controlsHost={barMode ? barEl : null} heatUrl={heatUrl} onHover={on3dHover} />
                </Suspense>
            )}

            {/* Nút phóng / thu / toàn cảnh */}
            <Box sx={{ position: 'absolute', left: 8, zIndex: 4, display: 'flex', alignItems: 'center', gap: 0.5, ...(barMode ? { bottom: bottomInset + 2 } : { top: 8 }) }}>
                {(mode3d || demo ? [] : [
                    { t: '+', tip: 'Phóng to', f: () => zoomBy(1.5) },
                    { t: '−', tip: 'Thu nhỏ', f: () => zoomBy(1 / 1.5) },
                ]).map((b) => (
                    <Box key={b.t} component="button" type="button" title={b.tip} onClick={b.f} sx={tb()}>
                        {b.t}
                    </Box>
                ))}
                <Box component="button" type="button" title={expanded ? 'Thu nhỏ bản đồ (Esc)' : 'Mở rộng bản đồ toàn màn hình'} aria-label={expanded ? 'Thu nhỏ bản đồ' : 'Mở rộng bản đồ toàn màn hình'} onClick={toggleExpand} sx={tb()}>
                    {expanded ? '✕' : '⛶'}
                </Box>
                {/* Chọn cảnh: phối cảnh (v3, mặc định) · 3D (v2, cần WebGL) · thiết bị thật */}
                {([['persp', 'Phối cảnh', 'Cảnh Cao Sơn v3: ảnh nền phối cảnh 3D + thiết bị mô phỏng (dữ liệu demo)'], ...(NO_3D ? [] : [['demo', '3D', 'Cảnh Cao Sơn v2: địa hình 3D dựng từ ảnh vệ tinh + thiết bị mô phỏng (dữ liệu demo)']]), ['live', 'Thiết bị thật', 'Cảnh thiết bị thật theo lệnh và vị trí đang mô phỏng']] as [TwinScene, string, string][]).map(([k, label, title]) => (
                    <Box key={k} component="button" type="button" title={title} aria-pressed={scene === k} onClick={() => setScene(k)} sx={tb({ width: 'auto', px: 1, fontSize: 11, ...(scene === k ? { bgcolor: k === 'live' ? (barMode ? 'rgba(14,165,233,.35)' : 'rgba(14,165,233,.55)') : (barMode ? 'rgba(245,158,11,.35)' : 'rgba(245,158,11,.55)') } : {}) })}>
                        {label}
                    </Box>
                ))}
                {!NO_3D && !demo && (
                    <Box component="button" type="button" title={mode3d ? "Xem bản đồ phẳng 2D" : "Xem bản đồ 3D moong Cao Sơn"} aria-label={mode3d ? "Chuyển sang bản đồ 2D" : "Chuyển sang bản đồ 3D"} aria-pressed={mode3d} onClick={() => setMode3d((v) => !v)} sx={tb({ width: 'auto', px: 1, fontSize: 11, ...(mode3d ? { bgcolor: barMode ? 'rgba(14,165,233,.35)' : 'rgba(14,165,233,.55)' } : {}) })}>
                        {mode3d ? "2D" : "3D"}
                    </Box>
                )}
                {!mode3d && zoom > 1.01 && (
                    <Box component="button" type="button" title="Về toàn cảnh" onClick={() => setView(fullView(fa))} sx={tb({ width: 'auto', px: 1, fontSize: 11 })}>
                        Toàn cảnh · {zoom.toFixed(1)}×
                    </Box>
                )}
                <Typography sx={{ fontFamily: MONO, fontSize: 10, color: 'rgba(226,232,240,.75)', ml: 0.5, textShadow: '0 1px 2px #000', display: mode3d || demo ? 'none' : { xs: 'none', md: 'block' } }}>
                    Lăn chuột để phóng/thu · giữ chuột trái kéo để vẽ ô phóng · Shift + kéo để di chuyển
                </Typography>
                <Box ref={setBarEl} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }} />
            </Box>


            {selId && !mode3d && !demo && (
                <>{createPortal(
                    <svg style={{ position: 'fixed', left: 0, top: 0, width: '100vw', height: '100vh', pointerEvents: 'none', zIndex: 1200 }}>
                        <path ref={leaderPath} fill="none" stroke="#22d3ee" strokeWidth={1.6} strokeDasharray="6 5" strokeLinejoin="round" style={{ display: 'none', filter: 'drop-shadow(0 0 3px rgba(34,211,238,.8))' }}>
                            <animate attributeName="stroke-dashoffset" values="0;-22" dur="1s" repeatCount="indefinite" />
                        </path>
                        <circle ref={leaderDot} r={4} fill="#22d3ee" stroke="#0b1118" strokeWidth={1.2} style={{ display: 'none' }} />
                        <circle ref={leaderEnd} r={3.5} fill="#0b1118" stroke="#22d3ee" strokeWidth={1.6} style={{ display: 'none' }} />
                    </svg>,
                    expanded && boxEl ? boxEl : document.body,
                )}</>
            )}

            <Typography sx={{ position: 'absolute', left: 8, bottom: 4 + bottomInset + (barMode ? 34 : 0), zIndex: 1, display: mode3d || demo ? 'none' : 'block', maxWidth: '42%', fontFamily: MONO, fontSize: 9, lineHeight: 1.25, color: 'rgba(229,231,235,.8)', textShadow: '0 1px 3px #000', pointerEvents: 'none' }}>
                {TWIN_ATTRIBUTION}
            </Typography>
            {/* Thẻ thông tin thiết bị: chỉ hiện khi rê chuột (nổi cạnh con trỏ); bấm chọn KHÔNG ghim thẻ nữa (chủ dự án 2026-12-27) */}
            {card && !demo && hoverId && all.find((d) => d.id === hoverId) && (
                <Box ref={hoverEl} sx={{ position: 'absolute', zIndex: 5, width: 270, pointerEvents: 'none' }}>
                    {card(all.find((d) => d.id === hoverId)!, 'hover')}
                </Box>
            )}

            {!demo && <Legend twin={twin} snap={snap} bottom={6 + bottomInset} />}
        </Box>
    );
    return overlay ? createPortal(content, document.body) : content;
}

/** Thanh chú thích dưới ảnh: màu = giai đoạn hoạt động, số = số thiết bị; bấm để ẩn/hiện nhóm trạng thái tương ứng. */
function Legend({ twin, snap, bottom }: { twin: TwinState; snap: ReturnType<typeof useSimSnapshot>; bottom: number }) {
    const { statuses, toggleStatus, plan } = twin;
    const items = plan.items;
    const c = useMemo(() => {
        const q = Object.values(snap.byExcavator);
        return {
            load: q.filter((x) => x.loading).length,
            haul: items.filter((i) => i.kind === 'run' || snap.phase[i.d.id] === 'hauling').length,
            drill: items.filter((i) => i.kind === 'work' && i.d.group === 'drill').length,
            wait: q.reduce((s, x) => s + x.waiting.length, 0),
            idle: items.filter((i) => i.kind === 'idle' && i.d.deviceStatus !== StatusDeviceEnum.MAINTENANCE).length,
            maint: items.filter((i) => i.kind === 'idle' && i.d.deviceStatus === StatusDeviceEnum.MAINTENANCE).length,
        };
    }, [items, snap]);
    const rows: { label: string; hint: string; color: string; n: number; status: string }[] = [
        { label: 'Đang xúc', hint: 'máy xúc – đang tải', color: ACT.load, n: c.load, status: StatusDeviceEnum.IN_USE },
        { label: 'Đang vận chuyển', hint: 'xe tải – di chuyển', color: ACT.haul, n: c.haul, status: StatusDeviceEnum.IN_USE },
        { label: 'Đang khoan', hint: 'máy khoan – khoan', color: ACT.drill, n: c.drill, status: StatusDeviceEnum.IN_USE },
        { label: 'Chờ nhận tải', hint: 'xe tải – xếp hàng', color: ACT.wait, n: c.wait, status: StatusDeviceEnum.IN_USE },
        { label: 'Dừng / kho', hint: 'thiết bị đỗ ở kho', color: ACT.idle, n: c.idle, status: StatusDeviceEnum.AVAILABLE },
        { label: 'Bảo dưỡng', hint: 'đang sửa chữa, bảo trì', color: ACT.maint, n: c.maint, status: StatusDeviceEnum.MAINTENANCE },
    ];
    return (
        <Box
            sx={{
                position: 'absolute',
                right: 8,
                bottom,
                zIndex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-end',
                gap: 0.25,
                maxWidth: 'calc(100% - 16px)',
            }}
        >
            <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 0.75, px: 1, py: 0.5, borderRadius: '8px', bgcolor: 'rgba(6,16,28,.86)', border: '1px solid rgba(56,189,248,.35)' }}>
                <Typography sx={{ fontFamily: MONO, fontSize: 11, color: '#7dd3fc', alignSelf: 'center', letterSpacing: 0.8 }}>CHÚ GIẢI</Typography>
                {rows.map((r) => {
                    const on = statuses.includes(r.status);
                    return (
                        <Box
                            key={r.label}
                            role="button"
                            aria-pressed={on}
                            onClick={() => toggleStatus(r.status)}
                            title={`${r.hint} — bấm để ${on ? 'ẩn' : 'hiện'}`}
                            sx={{ display: 'flex', alignItems: 'center', gap: 0.6, cursor: 'pointer', px: 0.75, borderRadius: '5px', opacity: on ? 1 : 0.45, '&:hover': { bgcolor: 'rgba(255,255,255,.1)' } }}
                        >
                            <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: r.color, boxShadow: `0 0 6px ${r.color}` }} />
                            <Typography sx={{ fontFamily: MONO, fontSize: 12, color: '#e5e7eb', whiteSpace: 'nowrap' }}>
                                {r.label} <b>{r.n}</b>
                            </Typography>
                        </Box>
                    );
                })}
            </Box>
            <Typography sx={{ fontFamily: MONO, fontSize: 10.5, color: 'rgba(229,231,235,.8)', textShadow: '0 1px 3px #000', textAlign: 'center' }}>
                Ai xúc / chờ / chạy lấy theo lệnh điều hành trong ngày; vị trí và chuyển động mang tính mô phỏng, chưa có GPS
            </Typography>
        </Box>
    );
}
