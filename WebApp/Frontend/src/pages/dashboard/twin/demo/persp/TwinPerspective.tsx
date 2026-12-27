// Cảnh PHỐI CẢNH "Cao Sơn Digital Twin v3" — ảnh nền AI dựng phối cảnh 3D (1910×823, tỉ lệ giữ nguyên) + sprite thiết bị + mô phỏng xe. DỮ LIỆU DEMO / SIMULATED.
//  - Một phép biến đổi pan/zoom dùng chung cho nền, tuyến, thiết bị, hit-test và nhãn (Canvas 2D). Góc nhìn cố định, không xoay camera.
//  - Mạng đường/chu trình lấy từ layout.json (perspModel.ts), mô phỏng ở perspSim.ts; không dùng kinh/vĩ độ — cảnh 3D GIS (demo v2) là chế độ riêng.
//  - Bấm máy xúc: highlight toàn bộ xe phục vụ nó + tuyến tới điểm đổ + hàng chờ; bấm xe: highlight máy xúc phụ trách + tuyến. Số liệu tải/trạng thái đều là mô phỏng.
import { Box, Typography } from '@mui/material';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useTwinBoard, useTwinThongke } from '../../useTwin';
import { bindIdentities, buildInfoRows, InfoInput, titleOf } from './perspIdentity';
import type { TkVehicleData, TwinDevice } from '../../twinTypes';
import { layoutLabelsBump, LabelCand } from '../demoLabels';
import { BG_URL, depthScale, DEPOT, DUMP, IMG_H, IMG_W, PEDGES, pnodeById, TIER_COLOR, TIER_NAME } from './perspModel';
import { advanceSim, BAY_POS, createPerspSim, DUMP_BAYS, EXC_OFFSET, PExc, PSim, PTruck, recallToDepot, resumeShift, serviceOrder, STATE_COLOR, STATE_LABEL, TruckState } from './perspSim';

const MONO = '"Roboto Mono", ui-monospace, monospace';
const SPEEDS = [1, 2, 4, 8];
const MAX_SPRITE_TRUCKS = 20; // tối đa số xe vẽ sprite (xe đang hoạt động); phần còn lại là mũi tên xanh nhỏ cho đỡ rối
const MAX_SPRITE_EXCS = 10; // máy xúc: tối đa 10 vẽ sprite, vượt thì mũi tên hồng
const MAX_SPRITE_DRILLS = 10; // máy khoan: tối đa 10 vẽ sprite, vượt thì mũi tên cam
const ARROW_COLOR: Partial<Record<Kind, string>> = { truck: '#22c55e', excavator: '#ec4899', drill: '#f97316' };
const WARM_SECONDS = 900; // chạy trước để xe đã lăn bánh ngay khi mở cảnh
const WARM = (s: PSim): PSim => {
    advanceSim(s, WARM_SECONDS);
    return s;
};
const MAX_SCALE = 4; // px màn hình trên px ảnh — quá mức này chỉ phóng to thêm ảnh, không thêm chi tiết

type Kind = 'excavator' | 'truck' | 'drill' | 'dozer';
const SPRITE: Record<Kind, { url: string; w: number; minPx: number; ratio: number }> = {
    excavator: { url: '/image/twin-v3/excavator.webp', w: 40, minPx: 28, ratio: 219 / 256 },
    truck: { url: '/image/twin-v3/truck.webp', w: 26, minPx: 18, ratio: 217 / 256 },
    drill: { url: '/image/twin-v3/drill.webp', w: 28, minPx: 20, ratio: 355 / 256 },
    dozer: { url: '/image/twin-v3/dozer.webp', w: 34, minPx: 22, ratio: 223 / 256 },
};
const KIND_LABEL: Record<Kind, string> = { excavator: 'Máy xúc', truck: 'Xe tải', drill: 'Máy khoan', dozer: 'Máy gạt' };

type StateGroup = 'move' | 'wait' | 'work' | 'park';
const GROUP_LABEL: Record<StateGroup, string> = { move: 'Di chuyển', wait: 'Chờ', work: 'Nạp/Đổ', park: 'Đỗ' };
const groupOf = (s: TruckState): StateGroup => (s === 'PARKED' ? 'park' : s === 'QUEUED_LOAD' || s === 'QUEUED_DUMP' || s === 'NO_ROUTE' ? 'wait' : s === 'LOADING' || s === 'DUMPING' ? 'work' : 'move');

interface Filters {
    tiers: Record<string, boolean>;
    types: Record<Kind, boolean>;
    groups: Record<StateGroup, boolean>;
    routes: boolean;
    labels: boolean;
}
const FILTERS0: Filters = {
    tiers: { L0: true, L1: true, L2: true },
    types: { excavator: true, truck: true, drill: true, dozer: true },
    groups: { move: true, wait: true, work: true, park: true },
    routes: false,
    labels: true,
};
type Sel = { kind: Kind; id: string } | null;

interface Ent {
    key: string;
    kind: Kind;
    id: string;
    x: number; // chân thiết bị (điểm nền) trong toạ độ ảnh
    y: number;
    face: 1 | -1;
    tier: string;
    color: string;
    wPx: number; // bề rộng sprite trên màn hình
    hPx: number;
    hl: 'sel' | 'rel' | null;
    sx: number; // vị trí màn hình của chân
    sy: number;
    arrow?: { hx: number; hy: number }; // xe không nằm trong nhóm vẽ sprite → mũi tên xanh nhỏ
}

interface Props {
    bottomInset?: number;
    topInset?: number;
}

const fmtClock = (t: number) => `${String(Math.floor(t / 3600)).padStart(2, '0')}:${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export default function TwinPerspective({ bottomInset = 0, topInset = 0 }: Props) {
    const host = useRef<HTMLDivElement | null>(null);
    const cv = useRef<HTMLCanvasElement | null>(null);
    const tip = useRef<HTMLDivElement | null>(null);
    const [sim] = useState<PSim>(() => WARM(createPerspSim()));
    const [sel, setSel] = useState<Sel>(null);
    // số liệu thật của Điều phối + Thống kê (cùng nguồn màn "Thiết bị thật"); lỗi / chưa kết nối → thẻ vẫn hiện bằng mã mô phỏng
    const board = useTwinBoard(true);
    const tkq = useTwinThongke(true);
    const ident = useMemo(
        () => bindIdentities({ truck: sim.trucks.map((t) => t.id), excavator: sim.excs.map((e) => e.id), drill: ['DR-01'], dozer: ['BD-01'] }, board.data?.devices ?? []),
        [sim, board.data],
    );
    const identRef = useRef(ident);
    identRef.current = ident;
    const [filters, setFilters] = useState<Filters>(FILTERS0);
    const [speedIdx, setSpeedIdx] = useState(0);
    const [paused, setPaused] = useState(false);
    const [shift, setShift] = useState<'on' | 'off'>('on');
    const [filterOpen, setFilterOpen] = useState(false);
    const [listOpen, setListOpen] = useState(true);
    const [status, setStatus] = useState<'loading' | 'ok' | 'fail'>('loading');
    const [, force] = useReducer((n: number) => n + 1, 0);

    const live = useRef({ sel: null as Sel, filters: FILTERS0, speed: SPEEDS[0], paused: false, top: topInset, bottom: bottomInset, hover: null as string | null });
    live.current.sel = sel;
    live.current.filters = filters;
    live.current.speed = SPEEDS[speedIdx];
    live.current.paused = paused;
    live.current.top = topInset;
    live.current.bottom = bottomInset;
    const api = useRef<{ fit: () => void; zoomBy: (k: number) => void; focus: (x: number, y: number) => void } | null>(null);

    useEffect(() => {
        const el = host.current;
        const canvas = cv.current;
        if (!el || !canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        let disposed = false;
        let raf = 0;
        let dpr = 1;
        let W = 300;
        let H = 200;
        const view = { s: 1, tx: 0, ty: 0, atFit: true };
        let tween: { t0: number; dur: number; from: typeof view; to: { s: number; tx: number; ty: number } } | null = null;
        const sprites: Partial<Record<Kind, HTMLImageElement>> = {};
        let bg: HTMLImageElement | null = null;
        let bgBlur: HTMLCanvasElement | null = null;
        let shown = new Set<string>();
        let ents: Ent[] = [];

        const area = () => {
            const top = Math.min(H * 0.25, live.current.top);
            const bot = Math.min(H * 0.35, live.current.bottom);
            return { x: 0, y: top, w: W, h: Math.max(80, H - top - bot) };
        };
        const fitScale = () => {
            const a = area();
            return Math.min(a.w / IMG_W, a.h / IMG_H);
        };
        const clamp = () => {
            const a = area();
            const iw = IMG_W * view.s;
            const ih = IMG_H * view.s;
            view.tx = iw <= a.w ? a.x + (a.w - iw) / 2 : Math.min(a.x, Math.max(a.x + a.w - iw, view.tx));
            view.ty = ih <= a.h ? a.y + (a.h - ih) / 2 : Math.min(a.y, Math.max(a.y + a.h - ih, view.ty));
        };
        // Cỡ mở đầu: lấp kín bề ngang khung (cắt bớt phần trên/dưới nhàm chán của ảnh) khi phải cắt không quá ~30% chiều cao ảnh; ngược lại vừa trọn ảnh. Thu nhỏ tối thiểu = vừa trọn ảnh (không méo).
        const homeScale = () => {
            const a = area();
            const cover = Math.max(a.w / IMG_W, a.h / IMG_H);
            return cover <= fitScale() * 1.45 ? cover : fitScale();
        };
        const homeView = () => {
            const a = area();
            const s = homeScale();
            return { s, tx: a.x + (a.w - IMG_W * s) / 2, ty: a.y + (a.h - IMG_H * s) / 2 };
        };
        const fit = () => {
            Object.assign(view, homeView(), { atFit: true });
            clamp();
        };
        const zoomAt = (k: number, cx: number, cy: number) => {
            const fs = fitScale();
            const ns = Math.min(MAX_SCALE, Math.max(fs, view.s * k));
            if (ns === view.s) return;
            const ix = (cx - view.tx) / view.s;
            const iy = (cy - view.ty) / view.s;
            view.s = ns;
            view.tx = cx - ix * ns;
            view.ty = cy - iy * ns;
            view.atFit = Math.abs(ns - homeScale()) < 1e-6;
            clamp();
        };
        const focus = (ix: number, iy: number) => {
            const a = area();
            const ns = Math.min(MAX_SCALE, Math.max(view.s, homeScale() * 2.4));
            const to = { s: ns, tx: a.x + a.w / 2 - ix * ns, ty: a.y + a.h / 2 - iy * ns };
            tween = { t0: performance.now(), dur: 450, from: { ...view }, to };
        };
        api.current = {
            fit: () => {
                tween = { t0: performance.now(), dur: 350, from: { ...view }, to: homeView() };
            },
            zoomBy: (k) => zoomAt(k, W / 2, area().y + area().h / 2),
            focus,
        };

        const resize = () => {
            const r = el.getBoundingClientRect();
            W = Math.max(100, Math.round(r.width));
            H = Math.max(100, Math.round(r.height));
            dpr = Math.min(2, window.devicePixelRatio || 1);
            canvas.width = Math.round(W * dpr);
            canvas.height = Math.round(H * dpr);
            canvas.style.width = `${W}px`;
            canvas.style.height = `${H}px`;
            if (view.atFit) fit();
            else {
                view.s = Math.max(fitScale(), Math.min(MAX_SCALE, view.s));
                clamp();
            }
        };
        const ro = new ResizeObserver(resize);
        ro.observe(el);
        resize();

        // ---- nạp ảnh nền + sprite ----
        const load = (url: string) =>
            new Promise<HTMLImageElement>((res, rej) => {
                const im = new Image();
                im.decoding = 'async';
                im.onload = () => res(im);
                im.onerror = () => rej(new Error(url));
                im.src = url;
            });
        Promise.all([load(BG_URL), ...(Object.keys(SPRITE) as Kind[]).map((k) => load(SPRITE[k].url).then((im) => { sprites[k] = im; }))])
            .then(([im]) => {
                if (disposed) return;
                bg = im as HTMLImageElement;
                // nền mờ để lấp dải trống khi khung khác tỉ lệ ảnh (letterbox)
                const b = document.createElement('canvas');
                b.width = 96;
                b.height = Math.round((96 * IMG_H) / IMG_W);
                b.getContext('2d')?.drawImage(bg, 0, 0, b.width, b.height);
                bgBlur = b;
                setStatus('ok');
            })
            .catch(() => !disposed && setStatus('fail'));

        // ---- dựng danh sách thực thể hiển thị ----
        const buildEnts = (): Ent[] => {
            const L = live.current;
            const f = L.filters;
            const out: Ent[] = [];
            const sl = L.sel;
            const selExcId = sl?.kind === 'excavator' ? sl.id : sl?.kind === 'truck' ? sim.trucks.find((t) => t.id === sl.id)?.excId ?? null : null;
            const push = (kind: Kind, id: string, x: number, y: number, face: 1 | -1, tier: string, color: string, hl: Ent['hl'], arrow?: { hx: number; hy: number }) => {
                if (!f.types[kind]) return;
                if (arrow) {
                    out.push({ key: `${kind}:${id}`, kind, id, x, y, face, tier, color, wPx: 14, hPx: 16, hl, sx: view.tx + x * view.s, sy: view.ty + y * view.s, arrow });
                    return;
                }
                const sp = SPRITE[kind];
                const wImg = sp.w * depthScale(y);
                const wPx = Math.max(sp.minPx, wImg * view.s);
                out.push({ key: `${kind}:${id}`, kind, id, x, y, face, tier, color, wPx, hPx: wPx * sp.ratio, hl, sx: view.tx + x * view.s, sy: view.ty + y * view.s });
            };
            const excSprite = new Set(sim.excs.map((e) => e.id).sort().slice(0, MAX_SPRITE_EXCS));
            sim.excs.forEach((e) => {
                if (!f.tiers[e.tier]) return;
                const hl: Ent['hl'] = sl?.kind === 'excavator' && sl.id === e.id ? 'sel' : sl?.kind === 'truck' && selExcId === e.id ? 'rel' : null;
                push('excavator', e.id, e.x, e.y, e.face, e.tier, TIER_COLOR[e.tier] ?? '#fff', hl, hl || excSprite.has(e.id) ? undefined : { hx: e.face, hy: 0 });
            });
            // xe đang hoạt động (không đỗ) → sprite, tối đa MAX_SPRITE_TRUCKS theo thứ tự mã xe (ổn định); còn lại mũi tên
            const spriteIds = new Set(sim.trucks.filter((t) => t.state !== 'PARKED').map((t) => t.id).sort().slice(0, MAX_SPRITE_TRUCKS));
            sim.trucks.forEach((t) => {
                const tier = t.cycle?.tier ?? 'L0';
                if (t.cycle && !f.tiers[tier]) return;
                if (!f.groups[groupOf(t.state)]) return;
                const hl: Ent['hl'] = sl?.kind === 'truck' && sl.id === t.id ? 'sel' : sl?.kind === 'excavator' && t.excId === sl.id ? 'rel' : null;
                push('truck', t.id, t.x, t.y, t.face, tier, STATE_COLOR[t.state], hl, hl || spriteIds.has(t.id) ? undefined : { hx: t.hx, hy: t.hy });
            });
            // máy khoan: hiện có 1 (DR-01); từ máy thứ MAX_SPRITE_DRILLS+1 trở đi vẽ mũi tên cam
            ['DR-01'].forEach((id, i) => push('drill', id, sim.drill.x, sim.drill.y, -1, 'L1', '#94a3b8', sl?.kind === 'drill' && sl.id === id ? 'sel' : null, i >= MAX_SPRITE_DRILLS ? { hx: -1, hy: 0 } : undefined));
            push('dozer', 'BD-01', sim.dozer.x, sim.dozer.y, sim.dozer.face, 'L1', '#94a3b8', sl?.kind === 'dozer' ? 'sel' : null);
            return out.sort((a, b) => a.y - b.y);
        };

        // ---- vẽ ----
        const drawRoute = (xs: number[], ys: number[], color: string, w: number, dash?: number[]) => {
            ctx.beginPath();
            xs.forEach((x, i) => (i ? ctx.lineTo(view.tx + x * view.s, view.ty + ys[i] * view.s) : ctx.moveTo(view.tx + x * view.s, view.ty + ys[i] * view.s)));
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            ctx.setLineDash([]);
            ctx.strokeStyle = 'rgba(0,0,0,.55)';
            ctx.lineWidth = w + 2.5;
            ctx.stroke();
            ctx.setLineDash(dash ?? []);
            ctx.strokeStyle = color;
            ctx.lineWidth = w;
            ctx.stroke();
            ctx.setLineDash([]);
        };

        const draw = () => {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.fillStyle = '#0b1510';
            ctx.fillRect(0, 0, W, H);
            if (!bg || !bgBlur) return;
            const L = live.current;
            const f = L.filters;
            // nền mờ phủ kín (lấp letterbox), tối đi cho dịu mắt
            const cover = Math.max(W / bgBlur.width, H / bgBlur.height);
            ctx.imageSmoothingEnabled = true;
            ctx.drawImage(bgBlur, (W - bgBlur.width * cover) / 2, (H - bgBlur.height * cover) / 2, bgBlur.width * cover, bgBlur.height * cover);
            ctx.fillStyle = 'rgba(5,10,8,.55)';
            ctx.fillRect(0, 0, W, H);
            // ảnh nền chính: giữ tỉ lệ 1910:823, chỉ scale đều
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(bg, view.tx, view.ty, IMG_W * view.s, IMG_H * view.s);

            ents = buildEnts();
            const sl = L.sel;
            const selTruck = sl?.kind === 'truck' ? sim.trucks.find((t) => t.id === sl.id) : undefined;
            const selExcId = sl?.kind === 'excavator' ? sl.id : selTruck?.excId ?? null;

            // tuyến: tất cả (nếu bật) hoặc chỉ của máy xúc đang chọn
            if (f.routes) {
                PEDGES.forEach((e) => {
                    const c = e.tier.length > 2 ? '#ce90ff' : TIER_COLOR[e.tier] ?? '#fff';
                    drawRoute(e.pts.map((p) => p[0]), e.pts.map((p) => p[1]), c, 2.2);
                });
            }
            if (selExcId) {
                const ex = sim.excs.find((e) => e.id === selExcId);
                const cyc = selTruck?.cycle ?? sim.trucks.find((t) => t.excId === selExcId)?.cycle;
                if (cyc && ex) {
                    drawRoute(cyc.toLoad.x, cyc.toLoad.y, '#38bdf8', 2.6, [7, 5]); // kho → điểm xúc
                    drawRoute(cyc.haul.x, cyc.haul.y, '#fb923c', 3.4); // điểm xúc → điểm đổ (chở tải)
                }
            }

            // điểm đổ + kho
            const dn = pnodeById.get(DUMP)!;
            const dp = { x: view.tx + dn.x * view.s, y: view.ty + dn.y * view.s };
            BAY_POS.forEach((b, i) => {
                ctx.beginPath();
                ctx.ellipse(view.tx + b.x * view.s, view.ty + b.y * view.s, 8 * Math.max(0.8, view.s), 4 * Math.max(0.8, view.s), 0, 0, Math.PI * 2);
                ctx.strokeStyle = sim.dump.bays[i] ? '#e879f9' : 'rgba(232,121,249,.75)';
                ctx.fillStyle = sim.dump.bays[i] ? 'rgba(232,121,249,.3)' : 'rgba(0,0,0,0)';
                ctx.lineWidth = 1.8;
                ctx.setLineDash([4, 3]);
                ctx.fill();
                ctx.stroke();
                ctx.setLineDash([]);
            });

            // thực thể (đã sắp theo chiều sâu)
            ents.forEach((e) => {
                if (e.arrow) {
                    // thiết bị phụ: mũi tên nhỏ theo hướng (xe xanh, máy xúc hồng, máy khoan cam)
                    const k = Math.min(1.8, Math.max(1, Math.sqrt(view.s / homeScale())));
                    const r = 7 * k;
                    const hl = Math.hypot(e.arrow.hx, e.arrow.hy) || 1;
                    const ux = e.arrow.hx / hl;
                    const uy = (e.arrow.hy / hl) * 0.7; // phối cảnh: nén theo trục dọc
                    const px = -uy;
                    const py = ux;
                    const cx = e.sx;
                    const cy = e.sy - 3;
                    ctx.beginPath();
                    ctx.moveTo(cx + ux * r * 1.6, cy + uy * r * 1.6);
                    ctx.lineTo(cx - ux * r + px * r * 0.95, cy - uy * r + py * r * 0.95);
                    ctx.lineTo(cx - ux * r * 0.35, cy - uy * r * 0.35);
                    ctx.lineTo(cx - ux * r - px * r * 0.95, cy - uy * r - py * r * 0.95);
                    ctx.closePath();
                    ctx.globalAlpha = e.color === STATE_COLOR.PARKED ? 0.6 : 1;
                    ctx.fillStyle = ARROW_COLOR[e.kind] ?? '#22c55e';
                    ctx.fill();
                    ctx.lineWidth = 1.3;
                    ctx.strokeStyle = 'rgba(0,30,10,.85)';
                    ctx.stroke();
                    ctx.globalAlpha = 1;
                    if (e.hl) {
                        ctx.beginPath();
                        ctx.arc(cx, cy, r * 2, 0, Math.PI * 2);
                        ctx.lineWidth = 2;
                        ctx.strokeStyle = e.hl === 'sel' ? '#ffffff' : '#22d3ee';
                        ctx.stroke();
                    }
                    return;
                }
                const im = sprites[e.kind];
                if (!im) return;
                const rx = e.wPx * 0.5;
                const ry = e.wPx * 0.17;
                // bóng + vòng trạng thái dưới chân
                ctx.beginPath();
                ctx.ellipse(e.sx, e.sy, rx * 0.95, ry, 0, 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(0,0,0,.38)';
                ctx.fill();
                if (e.hl) {
                    ctx.beginPath();
                    ctx.ellipse(e.sx, e.sy, rx * 1.25, ry * 1.5, 0, 0, Math.PI * 2);
                    ctx.fillStyle = e.hl === 'sel' ? 'rgba(255,255,255,.28)' : 'rgba(34,211,238,.26)';
                    ctx.fill();
                    ctx.lineWidth = e.hl === 'sel' ? 2.4 : 1.8;
                    ctx.strokeStyle = e.hl === 'sel' ? '#ffffff' : '#22d3ee';
                    ctx.stroke();
                } else if (e.kind === 'truck' || e.kind === 'excavator') {
                    ctx.beginPath();
                    ctx.ellipse(e.sx, e.sy, rx * 0.95, ry, 0, 0, Math.PI * 2);
                    ctx.lineWidth = 1.6;
                    ctx.strokeStyle = e.color;
                    ctx.stroke();
                }
                // sprite: ảnh gốc quay sang trái; lật khi hướng sang phải; chân tại điểm nền
                ctx.save();
                ctx.translate(e.sx, e.sy);
                if (e.face === 1) ctx.scale(-1, 1);
                const bob = e.kind === 'drill' ? Math.sin(sim.drill.phase * Math.PI * 2) * 0.8 : 0;
                ctx.drawImage(im, -e.wPx / 2, -e.hPx * 0.86 + bob, e.wPx, e.hPx);
                ctx.restore();
            });

            // nhãn: ngắn ở toàn cảnh, bố trí không chồng nhau
            if (f.labels) {
                ctx.font = `600 10.5px ${MONO}`;
                const cands: (LabelCand & { text: string; color: string; bump?: number })[] = [];
                const zoomed = view.s > homeScale() * 1.9;
                ents.forEach((e) => {
                    const isSel = e.hl === 'sel';
                    const show = isSel || e.hl === 'rel' || e.kind === 'excavator' || e.kind === 'truck' || zoomed || L.hover === e.key;
                    if (!show) return;
                    const text = titleOf(identRef.current, e.id);
                    const w = ctx.measureText(text).width + 8;
                    cands.push({ key: e.key, x: e.sx, y: e.sy - (e.arrow ? 21 : e.hPx * 0.92), w, h: 15, bump: e.kind === 'truck' ? 3 : 0, prio: isSel ? 10 : L.hover === e.key ? 9 : e.hl === 'rel' ? 6 : e.kind === 'excavator' ? 5 : e.arrow ? 3 : 1, text, color: e.color });
                });
                const yard = pnodeById.get(DEPOT)!;
                [
                    { key: 'yard', text: 'BÃI KHO', x: view.tx + yard.x * view.s, y: view.ty + (yard.y - 26) * view.s, color: '#94a3b8' },
                    { key: 'dump', text: 'ĐIỂM ĐỔ', x: dp.x, y: dp.y - 11 * Math.max(0.8, view.s), color: '#e879f9' },
                ].forEach((p) => cands.push({ key: p.key, x: p.x, y: p.y, w: ctx.measureText(p.text).width + 8, h: 15, prio: 3, text: p.text, color: p.color }));
                const ok = layoutLabelsBump(cands, { w: W, h: H }, shown);
                shown = new Set(ok.keys());
                cands.forEach((c) => {
                    const dy = ok.get(c.key);
                    if (dy === undefined) return;
                    const x = Math.round(c.x - c.w / 2);
                    const y = Math.round(c.y + dy - c.h);
                    if (dy < 0) {
                        // nhãn bị đẩy lên: nối bằng đường mảnh về thiết bị
                        ctx.beginPath();
                        ctx.moveTo(c.x, y + c.h);
                        ctx.lineTo(c.x, c.y);
                        ctx.lineWidth = 1;
                        ctx.strokeStyle = c.color;
                        ctx.stroke();
                    }
                    ctx.fillStyle = 'rgba(6,16,28,.82)';
                    ctx.beginPath();
                    ctx.roundRect(x, y, c.w, c.h, 4);
                    ctx.fill();
                    ctx.strokeStyle = c.color;
                    ctx.lineWidth = 1;
                    ctx.stroke();
                    ctx.fillStyle = '#f8fafc';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(c.text, x + 4, y + c.h / 2 + 0.5);
                });
            }
        };

        // ---- vòng lặp ----
        let last = performance.now();
        const frame = (now: number) => {
            raf = requestAnimationFrame(frame);
            const dt = Math.min(0.1, (now - last) / 1000);
            last = now;
            if (!live.current.paused) advanceSim(sim, dt * live.current.speed);
            if (tween) {
                const k = Math.min(1, (now - tween.t0) / tween.dur);
                const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
                view.s = tween.from.s + (tween.to.s - tween.from.s) * e;
                view.tx = tween.from.tx + (tween.to.tx - tween.from.tx) * e;
                view.ty = tween.from.ty + (tween.to.ty - tween.from.ty) * e;
                view.atFit = Math.abs(view.s - homeScale()) < 1e-6;
                clamp();
                if (k >= 1) tween = null;
            }
            draw();
        };
        raf = requestAnimationFrame(frame);

        // ---- tương tác ----
        const pts = new Map<number, { x: number; y: number }>();
        let dragMoved = 0;
        let pinch0: { d: number; s: number } | null = null;
        const pos = (e: PointerEvent | WheelEvent) => {
            const r = canvas.getBoundingClientRect();
            return { x: e.clientX - r.left, y: e.clientY - r.top };
        };
        const hit = (px: number, py: number): Ent | null => {
            let best: Ent | null = null;
            let bd = Infinity;
            for (const e of ents) {
                const cx = e.sx;
                const cy = e.sy - e.hPx * 0.4;
                const rr = Math.max(11, e.wPx * 0.55);
                const d = Math.hypot(px - cx, py - cy) / rr;
                if (d <= 1 && d < bd) {
                    bd = d;
                    best = e;
                }
            }
            return best;
        };
        const onDown = (e: PointerEvent) => {
            canvas.setPointerCapture(e.pointerId);
            pts.set(e.pointerId, pos(e));
            dragMoved = 0;
            tween = null;
            if (pts.size === 2) {
                const [a, b] = [...pts.values()];
                pinch0 = { d: Math.hypot(a.x - b.x, a.y - b.y), s: view.s };
            }
        };
        const onMove = (e: PointerEvent) => {
            const p = pos(e);
            const prev = pts.get(e.pointerId);
            if (prev && pts.size === 1 && (e.buttons & 1 || e.pointerType === 'touch')) {
                view.tx += p.x - prev.x;
                view.ty += p.y - prev.y;
                dragMoved += Math.abs(p.x - prev.x) + Math.abs(p.y - prev.y);
                view.atFit = false;
                clamp();
            } else if (prev && pts.size === 2 && pinch0) {
                pts.set(e.pointerId, p);
                const [a, b] = [...pts.values()];
                const d = Math.hypot(a.x - b.x, a.y - b.y);
                dragMoved += 10;
                zoomAt((pinch0.s * (d / pinch0.d)) / view.s, (a.x + b.x) / 2, (a.y + b.y) / 2);
            }
            if (prev) pts.set(e.pointerId, p);
            if (pts.size === 0 || e.pointerType === 'mouse') {
                const h = hit(p.x, p.y);
                const key = h?.key ?? null;
                if (key !== live.current.hover) live.current.hover = key;
                canvas.style.cursor = h ? 'pointer' : pts.size ? 'grabbing' : 'grab';
                const t = tip.current;
                if (t) {
                    if (h && !pts.size) {
                        t.style.display = 'block';
                        t.style.left = `${Math.min(W - 230, p.x + 14)}px`;
                        t.style.top = `${Math.max(4, p.y - 8)}px`;
                        t.textContent = tipText(h);
                    } else t.style.display = 'none';
                }
            }
        };
        const tipText = (h: Ent): string => {
            if (h.kind === 'truck') {
                const t = sim.trucks.find((q) => q.id === h.id);
                return t ? `${titleOf(identRef.current, t.id)} · ${STATE_LABEL[t.state]}\nMáy xúc: ${t.excId ? titleOf(identRef.current, t.excId) : '— (đỗ kho)'}` : h.id;
            }
            if (h.kind === 'excavator') {
                const x = sim.excs.find((q) => q.id === h.id);
                return x ? `${titleOf(identRef.current, x.id)} · Máy xúc · ${x.tier}\n${x.truckId ? `Đang nạp ${titleOf(identRef.current, x.truckId)} (${Math.round(x.progress * 100)}%)` : 'Rảnh'} · ${serviceOrder(sim, x.id).filter((t) => t.state !== 'LOADING').length} xe chờ` : h.id;
            }
            return `${titleOf(identRef.current, h.id)} · ${KIND_LABEL[h.kind]}`;
        };
        const onUp = (e: PointerEvent) => {
            const p = pos(e);
            const wasSingle = pts.size === 1;
            pts.delete(e.pointerId);
            if (pts.size < 2) pinch0 = null;
            if (wasSingle && dragMoved < 5) {
                const h = hit(p.x, p.y);
                if (h) setSel({ kind: h.kind, id: h.id });
                else if (!h) setSel(null);
            }
        };
        const onLeave = () => {
            live.current.hover = null;
            if (tip.current) tip.current.style.display = 'none';
        };
        const onWheel = (e: WheelEvent) => {
            e.preventDefault();
            const p = pos(e);
            zoomAt(Math.exp(-e.deltaY * 0.0016), p.x, p.y);
        };
        const onDbl = (e: MouseEvent) => {
            const r = canvas.getBoundingClientRect();
            zoomAt(e.shiftKey ? 0.5 : 2, e.clientX - r.left, e.clientY - r.top);
        };
        canvas.addEventListener('pointerdown', onDown);
        canvas.addEventListener('pointermove', onMove);
        canvas.addEventListener('pointerup', onUp);
        canvas.addEventListener('pointercancel', onUp);
        canvas.addEventListener('pointerleave', onLeave);
        canvas.addEventListener('wheel', onWheel, { passive: false });
        canvas.addEventListener('dblclick', onDbl);
        return () => {
            disposed = true;
            cancelAnimationFrame(raf);
            ro.disconnect();
            canvas.removeEventListener('pointerdown', onDown);
            canvas.removeEventListener('pointermove', onMove);
            canvas.removeEventListener('pointerup', onUp);
            canvas.removeEventListener('pointercancel', onUp);
            canvas.removeEventListener('pointerleave', onLeave);
            canvas.removeEventListener('wheel', onWheel);
            canvas.removeEventListener('dblclick', onDbl);
            api.current = null;
        };
    }, [sim]);

    // cập nhật thẻ thông tin theo nhịp 4 Hz (mô phỏng chạy ngoài React)
    useEffect(() => {
        // chỉ khi chạy dev (Vite): lộ đối tượng mô phỏng để kiểm thử bằng trình duyệt; bản build thật không có
        if (import.meta.env.DEV) (window as unknown as { __perspSim?: PSim }).__perspSim = sim;
    }, [sim]);
    useEffect(() => {
        const id = window.setInterval(force, 250);
        return () => window.clearInterval(id);
    }, []);
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSel(null);
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    const pick = useCallback((s: Sel) => {
        setSel(s);
        if (!s) return;
        const p = s.kind === 'excavator' ? sim.excs.find((e) => e.id === s.id) : s.kind === 'truck' ? sim.trucks.find((t) => t.id === s.id) : s.kind === 'drill' ? sim.drill : sim.dozer;
        if (p) api.current?.focus(p.x, p.y);
    }, [sim]);
    const toggle = <K extends 'tiers' | 'types' | 'groups'>(k: K, sub: string) => setFilters((f) => ({ ...f, [k]: { ...(f[k] as Record<string, boolean>), [sub]: !(f[k] as Record<string, boolean>)[sub] } }));

    const chip = (on: boolean, color = '#22d3ee') => ({ cursor: 'pointer', border: `1px solid ${on ? color : 'rgba(255,255,255,.18)'}`, background: on ? 'rgba(15,17,20,.9)' : 'rgba(15,17,20,.5)', color: on ? '#f8fafc' : 'rgba(226,232,240,.5)', borderRadius: '10px', padding: '0 8px', fontFamily: MONO, fontSize: 10.5, lineHeight: '19px', boxShadow: on ? `inset 0 -2px 0 ${color}` : 'none' });
    const btn = (on = false) => ({ cursor: 'pointer', border: `1px solid ${on ? '#38bdf8' : 'rgba(255,255,255,.2)'}`, background: on ? 'rgba(14,165,233,.4)' : 'rgba(15,17,20,.78)', color: '#f1f5f9', borderRadius: '6px', padding: '2px 9px', fontFamily: MONO, fontSize: 11, lineHeight: '20px', backdropFilter: 'blur(4px)' });

    const counts = sim.trucks.reduce((a, t) => ((a[groupOf(t.state)] += 1), a), { move: 0, wait: 0, work: 0, park: 0 } as Record<StateGroup, number>);

    return (
        <Box ref={host} sx={{ position: 'absolute', inset: 0, zIndex: 3, overflow: 'hidden', bgcolor: '#0b1510', touchAction: 'none' }}>
            <canvas ref={cv} style={{ position: 'absolute', left: 0, top: 0, cursor: 'grab', touchAction: 'none' }} />
            <Box ref={tip} sx={{ display: 'none', position: 'absolute', zIndex: 6, width: 220, p: '5px 8px', borderRadius: 1, bgcolor: 'rgba(6,16,28,.94)', border: '1px solid rgba(125,211,252,.5)', color: '#f1f5f9', fontFamily: MONO, fontSize: 11, lineHeight: 1.4, whiteSpace: 'pre-line', pointerEvents: 'none' }} />
            {status === 'loading' && <Typography sx={{ position: 'absolute', top: 60, left: '50%', transform: 'translateX(-50%)', zIndex: 4, fontFamily: MONO, fontSize: 12, color: '#e0f2fe' }}>Đang tải ảnh nền phối cảnh…</Typography>}
            {status === 'fail' && <Typography sx={{ position: 'absolute', top: 60, left: '50%', transform: 'translateX(-50%)', zIndex: 4, fontFamily: MONO, fontSize: 12, color: '#fecaca' }}>Không tải được ảnh nền phối cảnh.</Typography>}

            {/* Thanh điều khiển (trái trên) */}
            <Box sx={{ position: 'absolute', left: 8, top: 8 + topInset, zIndex: 5, display: 'flex', flexDirection: 'column', gap: 0.6, maxWidth: 360 }}>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, alignItems: 'center' }}>
                    <Box component="button" type="button" onClick={() => setPaused((p) => !p)} sx={btn(paused)} title={paused ? 'Tiếp tục mô phỏng' : 'Tạm dừng mô phỏng'}>{paused ? '▶' : '❚❚'}</Box>
                    {SPEEDS.map((s, i) => (
                        <Box key={s} component="button" type="button" onClick={() => setSpeedIdx(i)} sx={btn(speedIdx === i)}>{s}×</Box>
                    ))}
                    <Typography sx={{ fontFamily: MONO, fontSize: 10.5, color: '#e2e8f0', textShadow: '0 1px 2px #000', ml: 0.5 }}>{fmtClock(sim.t)}</Typography>
                </Box>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, alignItems: 'center' }}>
                    <Box component="button" type="button" onClick={() => setFilters((f) => ({ ...f, routes: !f.routes }))} sx={btn(filters.routes)} title="Hiện/ẩn toàn bộ mạng tuyến (màu theo nhóm tầng)">Tuyến</Box>
                    <Box component="button" type="button" onClick={() => setFilterOpen((o) => !o)} sx={btn(filterOpen)}>Bộ lọc {filterOpen ? '▴' : '▾'}</Box>
                    <Box component="button" type="button" onClick={() => { if (shift === 'on') recallToDepot(sim); else resumeShift(sim); setShift((s) => (s === 'on' ? 'off' : 'on')); }} sx={btn(shift === 'off')} title="Hết ca: các xe được phân công về kho; ca mới: chạy lại">{shift === 'on' ? 'Hết ca → về kho' : 'Ca mới'}</Box>
                </Box>
                {filterOpen && (
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.6, p: 0.8, borderRadius: 1.2, bgcolor: 'rgba(6,16,28,.86)', border: '1px solid rgba(255,255,255,.14)', backdropFilter: 'blur(4px)' }}>
                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, alignItems: 'center' }}>
                            {(['L0', 'L1', 'L2'] as const).map((t) => (
                                <Box key={t} component="button" type="button" onClick={() => toggle('tiers', t)} sx={chip(filters.tiers[t], TIER_COLOR[t])} title={`${TIER_NAME[t]} (nhóm tầng minh hoạ, không phải cao độ đo)`}>{t}</Box>
                            ))}
                            {(Object.keys(KIND_LABEL) as Kind[]).map((k) => (
                                <Box key={k} component="button" type="button" onClick={() => toggle('types', k)} sx={chip(filters.types[k], '#fbbf24')}>{KIND_LABEL[k]}</Box>
                            ))}
                        </Box>
                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, alignItems: 'center' }}>
                            {(Object.keys(GROUP_LABEL) as StateGroup[]).map((g) => (
                                <Box key={g} component="button" type="button" onClick={() => toggle('groups', g)} sx={chip(filters.groups[g], '#4ade80')}>{GROUP_LABEL[g]}</Box>
                            ))}
                            <Box component="button" type="button" onClick={() => setFilters((f) => ({ ...f, labels: !f.labels }))} sx={chip(filters.labels, '#7dd3fc')}>Nhãn</Box>
                        </Box>
                    </Box>
                )}
            </Box>

            {/* Phóng to / thu nhỏ (trái dưới) */}
            <Box sx={{ position: 'absolute', left: 8, bottom: 30 + bottomInset, zIndex: 5, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                <Box component="button" type="button" onClick={() => api.current?.zoomBy(1.6)} sx={{ ...btn(), width: 30, fontSize: 15 }} title="Phóng to" aria-label="Phóng to">+</Box>
                <Box component="button" type="button" onClick={() => api.current?.zoomBy(1 / 1.6)} sx={{ ...btn(), width: 30, fontSize: 15 }} title="Thu nhỏ" aria-label="Thu nhỏ">−</Box>
                <Box component="button" type="button" onClick={() => api.current?.fit()} sx={{ ...btn(), width: 30, fontSize: 12 }} title="Vừa khung (toàn cảnh)" aria-label="Vừa khung">⤢</Box>
            </Box>

            {/* Danh sách + thẻ thông tin (phải) */}
            <Box sx={{ position: 'absolute', right: 8, top: 8 + topInset, bottom: bottomInset + 30, zIndex: 5, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 0.5, minHeight: 0, pointerEvents: 'none' }}>
                <Box component="button" type="button" onClick={() => setListOpen((o) => !o)} sx={{ ...btn(), pointerEvents: 'auto' }}>{listOpen ? 'Thu nhỏ ›' : '‹ Máy xúc'}</Box>
                {listOpen && (
                    <Box sx={{ pointerEvents: 'auto', overflowY: 'auto', flex: '0 1 auto', minHeight: 96, width: 170, borderRadius: 1.2, bgcolor: 'rgba(6,16,28,.82)', border: '1px solid rgba(255,255,255,.14)', backdropFilter: 'blur(4px)' }}>
                        {(['L0', 'L1', 'L2'] as const).map((t) => (
                            <Box key={t}>
                                <Box sx={{ px: 1, py: '3px', fontFamily: MONO, fontSize: 10.5, color: TIER_COLOR[t], borderBottom: '1px solid rgba(255,255,255,.08)' }}>{t} · {TIER_NAME[t]}</Box>
                                {sim.excs.filter((e) => e.tier === t).map((e) => {
                                    const on = sel?.kind === 'excavator' && sel.id === e.id;
                                    const q = serviceOrder(sim, e.id).length;
                                    return (
                                        <Box key={e.id} onClick={() => pick(on ? null : { kind: 'excavator', id: e.id })} sx={{ display: 'flex', alignItems: 'center', gap: 0.7, px: 1, py: '3px', cursor: 'pointer', bgcolor: on ? 'rgba(34,211,238,.22)' : 'transparent', '&:hover': { bgcolor: 'rgba(255,255,255,.1)' } }}>
                                            <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: e.truckId ? '#4ade80' : '#94a3b8', flex: '0 0 auto' }} />
                                            <Typography sx={{ fontFamily: MONO, fontSize: 10.5, color: "#f1f5f9", flex: 1 }}>{titleOf(ident, e.id)}</Typography>
                                            <Typography sx={{ fontFamily: MONO, fontSize: 10, color: 'rgba(226,232,240,.65)' }}>{e.truckId ? `nạp ${Math.round(e.progress * 100)}%` : q ? `${q} xe` : 'rảnh'}</Typography>
                                        </Box>
                                    );
                                })}
                            </Box>
                        ))}
                    </Box>
                )}
                {sel && (
                    <Box sx={{ pointerEvents: 'auto', width: 250, maxHeight: '48%', overflowY: 'auto', p: 1, borderRadius: 1.2, bgcolor: 'rgba(6,16,28,.92)', border: '1px solid rgba(125,211,252,.45)', backdropFilter: 'blur(4px)', fontFamily: MONO, fontSize: 11, color: '#e2e8f0', lineHeight: 1.45 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.7 }}>
                            <Typography sx={{ fontFamily: MONO, fontSize: 12.5, fontWeight: 700, color: '#f8fafc', flex: 1 }}>{titleOf(ident, sel.id)}</Typography>
                            <Box component="button" type="button" onClick={() => setSel(null)} sx={{ ...btn(), padding: '0 7px' }} aria-label="Bỏ chọn">✕</Box>
                        </Box>
                        <InfoCard sim={sim} sel={sel} ident={ident} tk={tkq.data} onPick={pick} />
                    </Box>
                )}
            </Box>

            {/* Chân trang: đếm trạng thái + chú thích */}
            <Box sx={{ position: 'absolute', left: 48, right: 190, bottom: 4 + bottomInset, zIndex: 4, pointerEvents: 'none', display: 'flex', flexDirection: 'column', gap: '1px' }}>
                <Typography sx={{ fontFamily: MONO, fontSize: 10, color: '#e2e8f0', textShadow: '0 1px 3px #000' }}>
                    Xe: {counts.move} chạy · {counts.wait} chờ · {counts.work} nạp/đổ · {counts.park} đỗ — đã đổ {sim.dump.dumps} chuyến
                </Typography>
            </Box>
        </Box>
    );
}

/** Thẻ thông tin thiết bị: số liệu thật (Điều phối + Thống kê) theo loại máy; chỉ những dòng có ý nghĩa với loại đó. */
function InfoCard({ sim, sel, ident, tk, onPick }: { sim: PSim; sel: NonNullable<Sel>; ident: Map<string, TwinDevice>; tk: TkVehicleData | undefined; onPick: (s: Sel) => void }) {
    const nm = (id: string) => titleOf(ident, id);
    const base: InfoInput = { kind: sel.kind, id: sel.id, dev: ident.get(sel.id), tk };
    if (sel.kind === 'truck') {
        const t = sim.trucks.find((q) => q.id === sel.id);
        const ex = t ? sim.excs.find((e) => e.id === t.excId) : undefined;
        const q = ex ? serviceOrder(sim, ex.id) : [];
        const pos = t ? q.findIndex((x) => x.id === t.id) : -1;
        if (t) {
            base.now = { label: STATE_LABEL[t.state], color: STATE_COLOR[t.state] };
            base.exc = ex ? { id: ex.id, title: nm(ex.id) } : undefined;
            if (pos >= 0 && t.state === 'QUEUED_LOAD') base.queuePos = pos + (q[0]?.state === 'LOADING' ? 0 : 1);
        }
    } else if (sel.kind === 'excavator') {
        const e = sim.excs.find((x) => x.id === sel.id);
        const own = sim.trucks.filter((t) => t.excId === sel.id);
        const loading = own.find((t) => t.state === 'LOADING');
        base.loading = loading ? { id: loading.id, title: nm(loading.id) } : undefined;
        base.waiting = serviceOrder(sim, sel.id).filter((t) => t.state !== 'LOADING').map((t) => nm(t.id));
        base.served = own.map((t) => nm(t.id));
        base.now = loading && e ? { label: `Đang nạp ${nm(loading.id)} (${Math.round(e.progress * 100)}%)`, color: '#4ade80' } : { label: 'Rảnh — chờ xe', color: '#94a3b8' };
    } else if (sel.kind === 'drill') base.now = { label: 'Đang khoan', color: '#3b82f6' };
    else base.now = { label: 'Đang làm việc', color: '#4ade80' };
    const rows = buildInfoRows(base);
    return (
        <Box sx={{ mt: 0.4 }}>
            {rows.map((r) => (
                <Box key={r.label} sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 1, py: '2px', borderTop: '1px solid rgba(255,255,255,.1)' }}>
                    <Box sx={{ color: 'rgba(226,232,240,.65)', flex: 'none' }}>{r.label}</Box>
                    <Box sx={{ textAlign: 'right', fontWeight: 700, minWidth: 0, wordBreak: 'break-word', color: r.color }}>
                        {r.pick ? <Box component="span" onClick={() => onPick(r.pick!)} sx={{ color: '#7dd3fc', cursor: 'pointer', textDecoration: 'underline' }}>{r.value}</Box> : r.value}
                        {r.sub && <Box sx={{ fontWeight: 400, fontSize: 10.5, color: 'rgba(226,232,240,.65)' }}>{r.sub}</Box>}
                    </Box>
                </Box>
            ))}
        </Box>
    );
}
