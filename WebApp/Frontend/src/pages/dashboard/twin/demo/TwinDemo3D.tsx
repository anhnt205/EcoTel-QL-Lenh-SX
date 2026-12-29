// Cảnh 3D "Cao Sơn Digital Twin v2" (three.js) — DỮ LIỆU DEMO / MÔ PHỎNG (SIMULATED), xem demoModel.ts.
//  - địa hình 3D ước lượng dựng từ ảnh vệ tinh Sentinel-2 11/10/2026 + mạng đường (demoTerrain.ts), 12 máy xúc ở 3 nhóm tầng L0/L1/L2;
//  - 24 xe chạy trên mạng đường GeoJSON tới đúng máy xúc được phân công: chờ nhận tải (FIFO) → nạp → chở → đổ → quay lại (demoSim.ts); 4 xe đỗ kho; máy khoan, máy gạt làm việc trong vùng riêng;
//  - bấm máy xúc: highlight toàn bộ xe phục vụ nó + đường đến điểm đổ; bấm xe: highlight tuyến + máy xúc mục tiêu;
//  - nhãn dựng bằng DOM, bố trí không chồng nhau (demoLabels.ts); sprite (ảnh PNG/WebP nền trong suốt) — không phải mô hình 3D có khớp nên chỉ có trạng thái, không có hoạt ảnh khớp thật.
import { Box, Typography } from '@mui/material';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { DEMO_CYCLES, DEMO_EQUIPMENT, DEMO_NODES, DEMO_ROADS, DEMO_TIERS, DEMO_WORKPOINTS, IMG_H_M, IMG_W_M, nodeById, TierId } from './demoModel';
import { pointAt, route, Route } from './demoGraph';
import { advanceSim, createDemoSim, DemoSim, ExcSim, recallToDepot, resumeShift, serviceOrder, STATE_COLOR, STATE_LABEL, trucksOf, TruckSim, TruckState } from './demoSim';
import { buildDemoTerrain, DemoTerrain, roadElevation, VegGrid } from './demoTerrain';
import { loadMosaic, mosaicUV } from './demoImagery';
import { TWIN_ATTRIBUTION } from '../twinTiles';
import { layoutLabels, LabelCand } from './demoLabels';

const MONO = '"Roboto Mono", ui-monospace, monospace';
const SKY = 0x5f7480;
const EXAGGERATIONS = [1, 1.5, 2.2];
const SPEEDS = [1, 5, 20, 60];
const TIER_COLOR: Record<string, string> = Object.fromEntries(DEMO_TIERS.map((t) => [t.id, t.color]));
const RAMP_COLOR = '#ce90ff';
const ROAD_HALF = 7; // nửa bề rộng dải đường vẽ (m, đã phóng để thấy rõ ở toàn cảnh)
const RIB_STEP = 14; // bước lấy mẫu dải đường theo địa hình (m)

type Kind = 'excavator' | 'truck' | 'drill' | 'dozer';
const SPRITE: Record<Kind, { url: string; w: number; ratio: number; halo: [number, number] }> = {
    excavator: { url: '/image/twin-v2/excavator.webp', w: 70, ratio: 360 / 420, halo: [31, 36] },
    truck: { url: '/image/twin-v2/truck.webp', w: 33, ratio: 271 / 320, halo: [15, 18] },
    drill: { url: '/image/twin-v2/drill.webp', w: 34, ratio: 417 / 300, halo: [18, 21] },
    dozer: { url: '/image/twin-v2/dozer.webp', w: 40, ratio: 296 / 340, halo: [18, 21] },
};

type SelKind = 'excavator' | 'truck' | 'drill' | 'dozer';
interface Sel {
    kind: SelKind;
    id: string;
}
interface Ent {
    id: string;
    kind: Kind;
    sprite: THREE.Sprite;
    ring: THREE.Mesh;
    coal?: THREE.Sprite;
    tier: TierId;
    flip: number;
}
type StateGroup = 'run' | 'wait' | 'work' | 'park';
const GROUP_OF: Record<TruckState, StateGroup> = { PARKED: 'park', TO_LOAD: 'run', QUEUED_LOAD: 'wait', LOADING: 'work', HAUL_LOADED: 'run', QUEUED_DUMP: 'wait', DUMPING: 'work', RETURN_EMPTY: 'run', RETURN_DEPOT: 'run', NO_ROUTE: 'park' };
const GROUP_LABEL: Record<StateGroup, string> = { run: 'Đang chạy', wait: 'Chờ', work: 'Nạp / đổ', park: 'Đỗ' };

interface Filters {
    tiers: Record<TierId, boolean>;
    types: Record<Kind, boolean>;
    groups: Record<StateGroup, boolean>;
    roads: boolean;
    labels: boolean;
}
const FILTERS0: Filters = {
    tiers: { L0: true, L1: true, L2: true },
    types: { excavator: true, truck: true, drill: true, dozer: true },
    groups: { run: true, wait: true, work: true, park: true },
    roads: false, // đường vẽ đã bỏ (đường đã có sẵn trong ảnh vệ tinh); chỉ vẽ tuyến của thiết bị đang chọn
    labels: true,
};

const shortId = (id: string) => id.replace(/^TRK-/, '');
const smooth01 = (t: number) => t * t * (3 - 2 * t);

/** Lấy mẫu lại đường gấp khúc theo bước đều (m) để dải đường bám sát địa hình. */
function resample(pts: [number, number][], step: number): [number, number][] {
    const out: [number, number][] = [pts[0]];
    for (let i = 0; i + 1 < pts.length; i++) {
        const [x0, z0] = pts[i];
        const [x1, z1] = pts[i + 1];
        const l = Math.hypot(x1 - x0, z1 - z0);
        const n = Math.max(1, Math.round(l / step));
        for (let k = 1; k <= n; k++) out.push([x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n]);
    }
    return out;
}

/** Dải phẳng hai bên tim đường: trả về toạ độ x,z của các đỉnh (cặp trái-phải) và chỉ số tam giác. */
function ribbonXZ(pts: [number, number][], half: number): { xz: number[]; idx: number[] } {
    const xz: number[] = [];
    const idx: number[] = [];
    const n = pts.length;
    pts.forEach((p, i) => {
        const a = pts[Math.max(0, i - 1)];
        const b = pts[Math.min(n - 1, i + 1)];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const nx = -(b[1] - a[1]) / l;
        const nz = (b[0] - a[0]) / l;
        xz.push(p[0] + nx * half, p[1] + nz * half, p[0] - nx * half, p[1] - nz * half);
    });
    for (let i = 0; i + 1 < n; i++) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    return { xz, idx };
}

function coalTexture(): THREE.Texture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 64;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(64, 38, 4, 64, 40, 60);
    grad.addColorStop(0, '#454b55');
    grad.addColorStop(1, '#14171c');
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(6, 56);
    g.quadraticCurveTo(24, 6, 64, 14);
    g.quadraticCurveTo(104, 6, 122, 56);
    g.closePath();
    g.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

function stateOfExc(ex: ExcSim, sim: DemoSim): { color: string; text: string } {
    if (ex.truckId) return { color: '#4ade80', text: 'Đang nạp xe' };
    const q = serviceOrder(sim, ex.id).length;
    if (q) return { color: '#fbbf24', text: 'Chờ xe vào nạp' };
    return { color: '#38bdf8', text: 'Chờ xe' };
}

interface Props {
    /** px chừa phía dưới cho hàng card nổi của trang */
    bottomInset?: number;
    /** px chừa phía trên (thanh nút điều khiển của khung bản đồ) */
    topInset?: number;
}

export default function TwinDemo3D({ bottomInset = 0, topInset = 0 }: Props) {
    const host = useRef<HTMLDivElement>(null);
    const labelsEl = useRef<HTMLDivElement>(null);
    const tipEl = useRef<HTMLDivElement>(null);
    const simRef = useRef<DemoSim | null>(null);
    if (!simRef.current) {
        simRef.current = createDemoSim();
        advanceSim(simRef.current, 1500); // chạy trước 25 phút mô phỏng để cảnh có sẵn xe đang hoạt động
    }
    const [status, setStatus] = useState<'loading' | 'ok' | 'fail'>('loading');
    const [sel, setSel] = useState<Sel | null>(null);
    const [filters, setFilters] = useState<Filters>(FILTERS0);
    const [speedIdx, setSpeedIdx] = useState(1);
    const [paused, setPaused] = useState(false);
    const [mode2d, setMode2d] = useState(false);
    const [exIdx, setExIdx] = useState(1);
    const [tick, setTick] = useState(0);
    const [listOpen, setListOpen] = useState(true);
    const [filterOpen, setFilterOpen] = useState(false);
    const [imagery, setImagery] = useState<'sentinel' | 'esri'>('sentinel');
    const [shift, setShift] = useState<'on' | 'off'>('on'); // ca làm việc: on = xe chạy, off = đã gọi về kho

    // trạng thái mới nhất cho vòng khung hình (đọc qua ref để không dựng lại cảnh)
    const live = useRef({ sel: null as Sel | null, filters: FILTERS0, speed: SPEEDS[1], paused: false, mode2d: false, ex: EXAGGERATIONS[1], hover: null as string | null, bottomInset, topInset });
    live.current.sel = sel;
    live.current.filters = filters;
    live.current.speed = SPEEDS[speedIdx];
    live.current.paused = paused;
    live.current.mode2d = mode2d;
    live.current.ex = EXAGGERATIONS[exIdx];
    live.current.bottomInset = bottomInset;
    live.current.topInset = topInset;

    const api = useRef<{ fit: () => void; applyExag: () => void; refreshSel: () => void; dirty: () => void; setMode2d: (b: boolean) => void; focus: (id: string) => void } | null>(null);
    const pickExc = useCallback((id: string | null) => {
        if (!id) {
            setSel(null);
            return;
        }
        setSel({ kind: 'excavator', id });
        api.current?.focus(id); // chọn từ danh sách: camera bay tới máy xúc
    }, []);

    // danh sách phụ (sidebar) cập nhật 2 lần / giây
    useEffect(() => {
        const t = window.setInterval(() => setTick((n) => n + 1), 500);
        return () => window.clearInterval(t);
    }, []);

    useEffect(() => {
        const el = host.current;
        const labelHost = labelsEl.current;
        if (!el || !labelHost) return;
        let disposed = false;
        let raf = 0;
        const disposers: (() => void)[] = [];

        const renderer = new THREE.WebGLRenderer({ antialias: true });
        renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none';
        el.insertBefore(renderer.domElement, el.firstChild);
        const scene = new THREE.Scene();
        scene.background = new THREE.Color(SKY);
        scene.fog = new THREE.Fog(SKY, 5000, 15000);
        const camera = new THREE.PerspectiveCamera(40, 1, 5, 40000);
        scene.add(new THREE.HemisphereLight(0xffffff, 0x6b7280, 1.0));
        const sun = new THREE.DirectionalLight(0xfff1d6, 1.05);
        sun.position.set(-3200, 2600, -2000); // nắng thấp từ Tây Bắc: làm nổi bậc thang và vách moong
        scene.add(sun);
        const controls = new OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.09;
        controls.maxPolarAngle = Math.PI * 0.46;
        controls.minDistance = 60;
        controls.maxDistance = 7000;
        controls.screenSpacePanning = false;

        const sim = simRef.current!;
        let needsRender = true;
        const markDirty = () => {
            needsRender = true;
        };
        controls.addEventListener('change', markDirty);

        // ---- thiết bị (sprite), dựng sau khi có địa hình ----
        const textures = new Map<Kind, THREE.Texture>();
        const loader = new THREE.TextureLoader();
        (Object.keys(SPRITE) as Kind[]).forEach((k) => {
            const t = loader.load(SPRITE[k].url, markDirty);
            t.colorSpace = THREE.SRGBColorSpace;
            t.anisotropy = 4;
            textures.set(k, t);
        });
        const coalTex = coalTexture();
        const ents = new Map<string, Ent>();
        const sprites: THREE.Sprite[] = [];
        const group = new THREE.Group();
        scene.add(group);

        let terrain: DemoTerrain | null = null;
        let terrainMesh: THREE.Mesh | null = null;
        let terrainPos: Float32Array | null = null;
        let roadsMesh: THREE.Mesh | null = null;
        let roadXZ: number[] = [];
        let roadsPos: Float32Array | null = null;
        let hiMesh: THREE.Mesh | null = null;
        let hiXZ: number[] = [];
        let hiPos: Float32Array | null = null;
        const ex = () => live.current.ex;
        const groundY = (x: number, z: number) => (terrain ? terrain.heightAt(x, z) * ex() : 0);

        const bbox = (() => {
            let x0 = Infinity;
            let x1 = -Infinity;
            let z0 = Infinity;
            let z1 = -Infinity;
            DEMO_NODES.forEach((n) => {
                x0 = Math.min(x0, n.x);
                x1 = Math.max(x1, n.x);
                z0 = Math.min(z0, n.z);
                z1 = Math.max(z1, n.z);
            });
            return { x0, x1, z0, z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 };
        })();

        const rebuildRoadsY = () => {
            if (!roadsPos || !roadsMesh) return;
            for (let k = 0; k < roadXZ.length / 2; k++) {
                roadsPos[k * 3] = roadXZ[k * 2];
                roadsPos[k * 3 + 2] = roadXZ[k * 2 + 1];
                roadsPos[k * 3 + 1] = groundY(roadXZ[k * 2], roadXZ[k * 2 + 1]) + 2.2;
            }
            (roadsMesh.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
            roadsMesh.geometry.computeBoundingSphere();
        };
        const rebuildHiY = () => {
            if (!hiPos || !hiMesh) return;
            for (let k = 0; k < hiXZ.length / 2; k++) {
                hiPos[k * 3] = hiXZ[k * 2];
                hiPos[k * 3 + 2] = hiXZ[k * 2 + 1];
                hiPos[k * 3 + 1] = groundY(hiXZ[k * 2], hiXZ[k * 2 + 1]) + 3.4;
            }
            (hiMesh.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
            hiMesh.geometry.computeBoundingSphere();
        };
        const rebuildTerrainY = () => {
            if (!terrain || !terrainPos || !terrainMesh) return;
            const e = ex();
            for (let k = 0; k < terrain.nx * terrain.nz; k++) terrainPos[k * 3 + 1] = terrain.h[k] * e;
            (terrainMesh.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
            terrainMesh.geometry.computeVertexNormals();
            terrainMesh.geometry.computeBoundingSphere();
            rebuildRoadsY();
            rebuildHiY();
        };

        /** Dải highlight dọc các tuyến (đường tới điểm đổ của máy xúc đang chọn / tuyến đang chạy của xe đang chọn). */
        const setHighlightRoutes = (routes: { pts: [number, number][]; half: number }[]) => {
            if (hiMesh) {
                scene.remove(hiMesh);
                hiMesh.geometry.dispose();
                (hiMesh.material as THREE.Material).dispose();
                hiMesh = null;
            }
            if (!routes.length) {
                markDirty();
                return;
            }
            const xz: number[] = [];
            const idx: number[] = [];
            routes.forEach((r) => {
                const rb = ribbonXZ(resample(r.pts, RIB_STEP), r.half);
                const base = xz.length / 2;
                xz.push(...rb.xz);
                rb.idx.forEach((i) => idx.push(i + base));
            });
            hiXZ = xz;
            hiPos = new Float32Array((xz.length / 2) * 3);
            const geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.BufferAttribute(hiPos, 3));
            geo.setIndex(idx);
            const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
            hiMesh = new THREE.Mesh(geo, mat);
            hiMesh.renderOrder = 4;
            scene.add(hiMesh);
            rebuildHiY();
            markDirty();
        };

        const routeOfSel = (): { pts: [number, number][]; half: number }[] => {
            const s = live.current.sel;
            if (!s) return [];
            if (s.kind === 'excavator') {
                const cyc = DEMO_CYCLES.find((c) => c.excavatorId === s.id);
                if (!cyc) return [];
                const r: Route | null = route(cyc.loadingNode, cyc.dumpNode, sim.disabled);
                return r ? [{ pts: r.x.map((x, i) => [x, r.z[i]] as [number, number]), half: 4 }] : [];
            }
            if (s.kind === 'truck') {
                const t = sim.trucks.find((q) => q.id === s.id);
                if (!t?.route) return [];
                const r = t.route;
                const pts: [number, number][] = [];
                for (let i = 0; i < r.x.length; i++) if (r.cum[i] >= t.s - 1) pts.push([r.x[i], r.z[i]]);
                const p = pointAt(r, t.s);
                pts.unshift([p.x, p.z]);
                return pts.length > 1 ? [{ pts, half: 4 }] : [];
            }
            return [];
        };
        const refreshSel = () => {
            setHighlightRoutes(routeOfSel());
            markDirty();
        };

        // ---- vòng sáng chọn máy xúc + đường nối xe đang nạp ----
        const selRing = new THREE.Mesh(new THREE.TorusGeometry(62, 2, 8, 48), new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
        selRing.rotation.x = Math.PI / 2;
        selRing.visible = false;
        scene.add(selRing);
        const linkGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
        const link = new THREE.Line(linkGeo, new THREE.LineBasicMaterial({ color: 0x4ade80, depthTest: false, transparent: true }));
        link.renderOrder = 8;
        link.visible = false;
        scene.add(link);

        // ---- kho / điểm đổ: đĩa phẳng trên mặt đất ----
        const spotMeshes: { mesh: THREE.Mesh; x: number; z: number }[] = [];
        DEMO_WORKPOINTS.filter((w) => w.type === 'dumping' || w.type === 'parking').forEach((w) => {
            const n = nodeById.get(w.nodeId)!;
            const m = new THREE.Mesh(
                new THREE.RingGeometry(w.type === 'parking' ? 60 : 26, w.type === 'parking' ? 63 : 29, 40),
                new THREE.MeshBasicMaterial({ color: w.type === 'parking' ? 0x94a3b8 : 0xf97316, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }),
            );
            m.rotation.x = -Math.PI / 2;
            m.renderOrder = 3;
            scene.add(m);
            spotMeshes.push({ mesh: m, x: n.x, z: n.z });
        });

        const makeEnt = (id: string, kind: Kind, tier: TierId): Ent => {
            const spec = SPRITE[kind];
            const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: textures.get(kind)!, transparent: true, alphaTest: 0.05, depthWrite: true }));
            sprite.center.set(0.5, 0.1);
            sprite.scale.set(spec.w, spec.w * spec.ratio, 1);
            const e: Ent = { id, kind, sprite, ring: null as unknown as THREE.Mesh, tier, flip: 1 };
            sprite.userData.ent = e;
            const ring = new THREE.Mesh(new THREE.RingGeometry(spec.halo[0], spec.halo[1], 36), new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
            ring.rotation.x = -Math.PI / 2;
            ring.visible = false;
            ring.renderOrder = 3;
            e.ring = ring;
            group.add(ring);
            group.add(sprite);
            sprites.push(sprite);
            if (kind === 'truck') {
                const coal = new THREE.Sprite(new THREE.SpriteMaterial({ map: coalTex, transparent: true, depthWrite: false }));
                coal.center.set(0.5, 0);
                coal.visible = false;
                group.add(coal);
                e.coal = coal;
            }
            ents.set(id, e);
            return e;
        };
        const tierOfTruck = (t: TruckSim): TierId => ((DEMO_EQUIPMENT.find((q) => q.id === t.excId)?.tier as TierId | undefined) ?? 'L0');
        const buildEntities = () => {
            DEMO_EQUIPMENT.forEach((e) => {
                if (e.type === 'excavator') makeEnt(e.id, 'excavator', (e.tier ?? 'L0') as TierId);
                else if (e.type === 'drill') makeEnt(e.id, 'drill', (e.tier ?? 'L2') as TierId);
                else if (e.type === 'bulldozer') makeEnt(e.id, 'dozer', (e.tier ?? 'L1') as TierId);
            });
            sim.trucks.forEach((t) => makeEnt(t.id, 'truck', tierOfTruck(t)));
        };

        // ---- nhãn (DOM) ----
        const labelEls = new Map<string, HTMLDivElement>();
        let shown = new Set<string>();
        const getLabel = (key: string, build: (d: HTMLDivElement) => void): HTMLDivElement => {
            let d = labelEls.get(key);
            if (!d) {
                d = document.createElement('div');
                d.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;white-space:nowrap;will-change:transform;display:none';
                build(d);
                labelHost.appendChild(d);
                labelEls.set(key, d);
            }
            return d;
        };
        const pillCss = (sel: boolean) => `display:flex;align-items:center;gap:5px;padding:1px 8px 1px 6px;border-radius:11px;background:rgba(8,18,30,.82);border:${sel ? '2px solid #22d3ee' : '1px solid rgba(125,211,252,.35)'};color:#f1f5f9;font:600 10.5px ${MONO};box-shadow:0 1px 3px rgba(0,0,0,.45)`;
        const dotHtml = (c: string) => `<span style="width:7px;height:7px;border-radius:50%;background:${c};display:inline-block;box-shadow:0 0 4px ${c}"></span>`;
        const v3 = new THREE.Vector3();
        const camRight = new THREE.Vector3();

        const tip = tipEl.current;
        const raycaster = new THREE.Raycaster();
        const ndc = new THREE.Vector2();
        const mouse = { x: 0, y: 0, in: false };
        const pick = (): Ent | null => {
            raycaster.setFromCamera(ndc, camera);
            const hits = raycaster.intersectObjects(sprites, false);
            for (const h of hits) if ((h.object as THREE.Sprite).visible && (h.object as THREE.Sprite).material.opacity > 0.4) return (h.object as THREE.Sprite).userData.ent as Ent;
            return null;
        };
        const tipText = (e: Ent): string => {
            if (e.kind === 'excavator') {
                const x = sim.excs.find((q) => q.id === e.id)!;
                const st = stateOfExc(x, sim);
                return `${e.id} • ${x.model ?? ''} • ${x.tier}\n${st.text} • ${x.loads} lượt nạp • ${x.assigned.length} xe phục vụ`;
            }
            if (e.kind === 'truck') {
                const t = sim.trucks.find((q) => q.id === e.id)!;
                return `${e.id}${t.model ? ' • ' + t.model : ''}\n${STATE_LABEL[t.state]}${t.excId ? ' • phục vụ ' + t.excId : ' • không nhận lệnh'}`;
            }
            return `${e.id} • ${e.kind === 'drill' ? 'Máy khoan' : 'Máy gạt'}\nVùng làm việc mô phỏng`;
        };
        const onMove = (ev: PointerEvent) => {
            const r = renderer.domElement.getBoundingClientRect();
            mouse.x = ev.clientX - r.left;
            mouse.y = ev.clientY - r.top;
            mouse.in = true;
            ndc.set((mouse.x / r.width) * 2 - 1, -(mouse.y / r.height) * 2 + 1);
            markDirty();
        };
        const onLeave = () => {
            mouse.in = false;
            live.current.hover = null;
            if (tip) tip.style.display = 'none';
            markDirty();
        };
        let down: { x: number; y: number } | null = null;
        const onDown = (ev: PointerEvent) => {
            down = { x: ev.clientX, y: ev.clientY };
        };
        const onUp = (ev: PointerEvent) => {
            if (!down) return;
            const moved = Math.hypot(ev.clientX - down.x, ev.clientY - down.y);
            down = null;
            if (moved > 5) return;
            const e = pick();
            const cur = live.current.sel;
            if (!e) setSel(null);
            else if (cur && cur.id === e.id) setSel(null);
            else setSel({ kind: e.kind as SelKind, id: e.id });
        };
        renderer.domElement.addEventListener('pointermove', onMove);
        renderer.domElement.addEventListener('pointerleave', onLeave);
        renderer.domElement.addEventListener('pointerdown', onDown);
        renderer.domElement.addEventListener('pointerup', onUp);

        // ---- khung nhìn ----
        let W = 1;
        let H = 1;
        const resize = () => {
            const w = Math.max(1, el.clientWidth);
            const h = Math.max(1, el.clientHeight);
            W = w;
            H = h;
            renderer.setSize(w, h, false);
            camera.aspect = w / h;
            const inset = Math.min(h * 0.4, live.current.bottomInset);
            const top = Math.min(h * 0.2, live.current.topInset);
            // dịch hình lên để tâm khung nằm giữa phần trống (trên hàng card dưới, dưới thanh nút trên)
            camera.setViewOffset(w, h, 0, (inset - top) / 2, w, h);
            camera.updateProjectionMatrix();
            markDirty();
        };
        /** Góc nhìn toàn cảnh: đặt camera phía Nam nhìn ra khai trường, lùi dần tới khi cả khu (hộp bao các nút đường + thiết bị) lọt trong phần khung còn trống (trên hàng card dưới). */
        const fit = () => {
            const L = live.current;
            const free = Math.max(120, H - L.bottomInset - L.topInset);
            const lim = Math.min(1, free / H) * 0.96; // phần NDC dọc còn trống (khung đã được dịch để phần trống nằm giữa)
            const elev = L.mode2d ? Math.PI / 2 - 0.0005 : (60 * Math.PI) / 180;
            const ty = groundY(bbox.cx, bbox.cz) - 15;
            const corners: THREE.Vector3[] = [];
            [bbox.x0, bbox.x1].forEach((x) => [bbox.z0, bbox.z1].forEach((z) => [0, 90].forEach((up) => corners.push(new THREE.Vector3(x, groundY(x, z) + up, z)))));
            const tgt = new THREE.Vector3(bbox.cx, ty, bbox.cz);
            const place = (d: number) => {
                camera.position.set(tgt.x, tgt.y + Math.sin(elev) * d, tgt.z + Math.cos(elev) * d);
                camera.lookAt(tgt);
                camera.updateMatrixWorld(true);
            };
            const fits = (d: number) => {
                place(d);
                return corners.every((c) => {
                    const p = c.clone().project(camera);
                    return Math.abs(p.x) <= 0.94 && Math.abs(p.y) <= lim;
                });
            };
            let lo = 150;
            let hi = 14000;
            for (let i = 0; i < 30; i++) {
                const mid = (lo + hi) / 2;
                if (fits(mid)) hi = mid;
                else lo = mid;
            }
            controls.target.copy(tgt);
            place(hi);
            controls.update();
            markDirty();
        };
        // bay camera tới máy xúc vừa chọn từ danh sách (dừng khi người dùng tự xoay / kéo)
        let goal: { x: number; z: number; dist: number } | null = null;
        controls.addEventListener('start', () => {
            goal = null;
        });
        const focus = (id: string) => {
            const xs = sim.excs.find((q) => q.id === id);
            if (!xs) return;
            goal = { x: xs.x, z: xs.z, dist: Math.min(1200, camera.position.distanceTo(controls.target)) };
        };
        const setMode = (b: boolean) => {
            controls.enableRotate = !b;
            controls.maxPolarAngle = b ? 0.01 : Math.PI * 0.46;
            if (b) {
                const d = camera.position.distanceTo(controls.target);
                camera.position.set(controls.target.x, controls.target.y + d, controls.target.z + 0.01);
            }
            controls.update();
            markDirty();
        };
        const ro = new ResizeObserver(() => {
            resize();
        });
        ro.observe(el);

        // ---- vòng khung hình ----
        let last = performance.now();
        let frameNo = 0;
        const frame = (now: number) => {
            raf = requestAnimationFrame(frame);
            const dt = Math.min(0.1, (now - last) / 1000);
            last = now;
            frameNo++;
            const L = live.current;
            if (!L.paused && terrain) {
                advanceSim(sim, dt * L.speed);
                needsRender = true;
            }
            if (goal && terrain) {
                const tg = controls.target;
                const gy = groundY(goal.x, goal.z);
                const dx = goal.x - tg.x;
                const dy = gy - tg.y;
                const dz = goal.z - tg.z;
                const off = camera.position.clone().sub(tg);
                const cur = off.length();
                tg.x += dx * 0.14;
                tg.y += dy * 0.14;
                tg.z += dz * 0.14;
                off.setLength(cur + (goal.dist - cur) * 0.14);
                camera.position.copy(tg).add(off);
                needsRender = true;
                if (Math.hypot(dx, dy, dz) < 3 && Math.abs(goal.dist - cur) < 8) goal = null;
            }
            controls.update();
            if (!terrain) return;
            // giữ tâm nhìn trong vùng khai trường
            const m = 700;
            controls.target.x = Math.min(bbox.x1 + m, Math.max(bbox.x0 - m, controls.target.x));
            controls.target.z = Math.min(bbox.z1 + m, Math.max(bbox.z0 - m, controls.target.z));
            if (!needsRender) return;
            needsRender = false;
            const dist = camera.position.distanceTo(controls.target);
            const k = Math.min(2.1, Math.max(0.55, dist / 1500));
            camRight.setFromMatrixColumn(camera.matrixWorld, 0);
            const selNow = L.sel;
            const related = new Set<string>();
            if (selNow?.kind === 'excavator') {
                related.add(selNow.id);
                trucksOf(sim, selNow.id).forEach((t) => related.add(t.id));
            } else if (selNow?.kind === 'truck') {
                related.add(selNow.id);
                const t = sim.trucks.find((q) => q.id === selNow.id);
                if (t?.excId) related.add(t.excId);
            } else if (selNow) related.add(selNow.id);
            const hasSel = !!selNow;
            const f = L.filters;
            const e = ex();

            const place = (en: Ent, x: number, z: number, hx: number, hz: number, visible: boolean) => {
                const spec = SPRITE[en.kind];
                const gy = groundY(x, z);
                const isRel = related.has(en.id);
                en.sprite.visible = visible;
                en.ring.visible = visible && hasSel && isRel;
                if (!visible) {
                    if (en.coal) en.coal.visible = false;
                    return;
                }
                const d = hx * camRight.x + hz * camRight.z;
                if (Math.abs(d) > 0.12) en.flip = d > 0 ? -1 : 1; // ảnh gốc quay mặt sang TRÁI: lật khi xe đi sang phải màn hình
                const w = spec.w * k;
                en.sprite.scale.set(w * en.flip, w * spec.ratio, 1);
                en.sprite.position.set(x, gy + 1.2, z);
                en.sprite.material.opacity = hasSel && !isRel ? 0.3 : 1;
                en.ring.position.set(x, gy + 1.8, z);
                en.ring.scale.setScalar(k);
            };
            const matchFilters = (en: Ent, grp?: StateGroup) => f.types[en.kind] && f.tiers[en.tier] && (!grp || f.groups[grp]);

            sim.excs.forEach((xs) => {
                const en = ents.get(xs.id)!;
                const bob = xs.truckId ? Math.sin(sim.t * 2.2) * 0.8 : 0;
                place(en, xs.x, xs.z, -xs.hx, -xs.hz, matchFilters(en));
                if (bob) en.sprite.position.y += bob;
                const c = stateOfExc(xs, sim).color;
                (en.ring.material as THREE.MeshBasicMaterial).color.set(c);
            });
            sim.trucks.forEach((t) => {
                const en = ents.get(t.id)!;
                const grp = GROUP_OF[t.state];
                place(en, t.x, t.z, t.hx, t.hz, matchFilters(en, grp));
                (en.ring.material as THREE.MeshBasicMaterial).color.set(STATE_COLOR[t.state]);
                if (en.coal) {
                    const on = en.sprite.visible && t.load > 0.05;
                    en.coal.visible = on;
                    if (on) {
                        const w = SPRITE.truck.w * k * 0.62 * (0.55 + 0.45 * t.load);
                        en.coal.scale.set(w, w * 0.5, 1);
                        en.coal.position.set(t.x, groundY(t.x, t.z) + 1.2 + SPRITE.truck.w * SPRITE.truck.ratio * k * 0.5, t.z);
                        en.coal.material.opacity = hasSel && !related.has(t.id) ? 0.3 : 1;
                    }
                }
            });
            const drillEnt = ents.get(DEMO_EQUIPMENT.find((q) => q.type === 'drill')?.id ?? '');
            if (drillEnt) {
                place(drillEnt, sim.drill.x, sim.drill.z, 1, 0, matchFilters(drillEnt));
                (drillEnt.ring.material as THREE.MeshBasicMaterial).color.set('#fbbf24');
            }
            const dozEnt = ents.get(DEMO_EQUIPMENT.find((q) => q.type === 'bulldozer')?.id ?? '');
            if (dozEnt) {
                place(dozEnt, sim.dozer.x, sim.dozer.z, sim.dozer.hx, sim.dozer.hz, matchFilters(dozEnt));
                (dozEnt.ring.material as THREE.MeshBasicMaterial).color.set('#fbbf24');
            }
            spotMeshes.forEach((s2) => {
                s2.mesh.position.set(s2.x, groundY(s2.x, s2.z) + 1.5, s2.z);
                s2.mesh.scale.setScalar(Math.max(0.9, k));
            });
            if (roadsMesh) roadsMesh.visible = f.roads;

            // vòng chọn máy xúc + đường nối xe đang nạp
            selRing.visible = false;
            link.visible = false;
            if (selNow && selNow.kind === 'excavator') {
                const xs = sim.excs.find((q) => q.id === selNow.id)!;
                selRing.visible = true;
                selRing.position.set(xs.x, groundY(xs.x, xs.z) + 2, xs.z);
                selRing.scale.setScalar(k * (1 + 0.06 * Math.sin(sim.t * 4)));
                if (xs.truckId) {
                    const tr = sim.trucks.find((q) => q.id === xs.truckId);
                    if (tr) {
                        const p = linkGeo.attributes.position as THREE.BufferAttribute;
                        p.setXYZ(0, xs.x, groundY(xs.x, xs.z) + 22 * k, xs.z);
                        p.setXYZ(1, tr.x, groundY(tr.x, tr.z) + 22 * k, tr.z);
                        p.needsUpdate = true;
                        link.visible = true;
                    }
                }
            }
            // tuyến đang chọn: xe di chuyển nên cập nhật lại dải theo vị trí hiện tại (mỗi ~0,5 s)
            if (selNow?.kind === 'truck' && frameNo % 20 === 0) setHighlightRoutes(routeOfSel());

            // hover
            let hover: Ent | null = null;
            if (mouse.in) hover = pick();
            L.hover = hover?.id ?? null;
            if (tip) {
                if (hover) {
                    tip.style.display = 'block';
                    tip.textContent = tipText(hover) + '\nDEMO • dữ liệu mô phỏng';
                    const tw = 250;
                    tip.style.transform = `translate(${Math.min(W - tw - 8, mouse.x + 14)}px,${Math.max(8, mouse.y - 12)}px)`;
                } else tip.style.display = 'none';
                renderer.domElement.style.cursor = hover ? 'pointer' : 'grab';
            }

            // nhãn: ưu tiên theo chọn > rê > máy xúc > khác; ẩn nhãn đè nhau
            const cands: LabelCand[] = [];
            const meta = new Map<string, { build: (d: HTMLDivElement) => void; update?: (d: HTMLDivElement) => void }>();
            if (f.labels) {
                const proj = (x: number, y: number, z: number): { sx: number; sy: number; behind: boolean } => {
                    v3.set(x, y, z).project(camera);
                    return { sx: (v3.x * 0.5 + 0.5) * W, sy: (-v3.y * 0.5 + 0.5) * H, behind: v3.z > 1 };
                };
                const close = dist < 750;
                const addEnt = (en: Ent, label: string, text: string, color: string, prio: number, big: boolean) => {
                    if (!en.sprite.visible) return;
                    const spec = SPRITE[en.kind];
                    const top = en.sprite.position.y + spec.w * spec.ratio * k * 0.95;
                    const p = proj(en.sprite.position.x, top, en.sprite.position.z);
                    if (p.behind) return;
                    const key = `${en.kind}:${en.id}`;
                    const isSel = selNow?.id === en.id;
                    const w = big ? 28 + text.length * 7 : 12 + text.length * 6.5;
                    cands.push({ key, x: p.sx, y: p.sy - 2, w, h: big ? 20 : 14, prio: isSel ? 100 : L.hover === en.id ? 90 : prio });
                    meta.set(key, {
                        build: (d) => {
                            d.innerHTML = big ? `<div style="${pillCss(false)}">${dotHtml(color)}<span>${label}</span></div>` : `<div style="font:700 11px ${MONO};color:#f8fafc;text-shadow:0 0 3px #000,0 0 3px #000,0 0 2px #000;display:flex;gap:3px;align-items:center">${dotHtml(color)}${label}</div>`;
                        },
                        update: (d) => {
                            const inner = d.firstElementChild as HTMLElement | null;
                            if (!inner) return;
                            const dot = inner.querySelector('span') as HTMLElement | null;
                            if (dot) {
                                dot.style.background = color;
                                dot.style.boxShadow = `0 0 5px ${color}`;
                            }
                            if (big) inner.style.border = isSel ? '2px solid #22d3ee' : '1px solid rgba(125,211,252,.35)';
                        },
                    });
                    void text;
                };
                sim.excs.forEach((xs) => {
                    const en = ents.get(xs.id)!;
                    addEnt(en, xs.id, xs.id, stateOfExc(xs, sim).color, 50 - DEMO_TIERS.findIndex((t) => t.id === xs.tier), true);
                });
                [drillEnt, dozEnt].forEach((en) => {
                    if (en) addEnt(en, en.id, en.id, '#fbbf24', 45, true);
                });
                sim.trucks.forEach((t) => {
                    const en = ents.get(t.id)!;
                    const rel = related.has(t.id);
                    if (!(close || rel || L.hover === t.id)) return;
                    addEnt(en, shortId(t.id), shortId(t.id), STATE_COLOR[t.state], rel && hasSel ? 70 : 20, false);
                });
                // kho + điểm đổ
                spotMeshes.forEach((s2, i) => {
                    const wp = DEMO_WORKPOINTS.filter((w) => w.type === 'dumping' || w.type === 'parking')[i];
                    const p = proj(s2.x, groundY(s2.x, s2.z) + 40 * k, s2.z);
                    if (p.behind) return;
                    const key = `wp:${wp.id}`;
                    const label = wp.type === 'parking' ? 'KHO / BÃI XE' : `ĐIỂM ĐỔ ${wp.id === 'dump' ? 'ĐÔNG' : 'TÂY'}`;
                    cands.push({ key, x: p.sx, y: p.sy, w: 18 + label.length * 6.5, h: 20, prio: 40 });
                    meta.set(key, {
                        build: (d) => {
                            d.innerHTML = `<div style="${pillCss(false)};border-color:${wp.type === 'parking' ? 'rgba(148,163,184,.8)' : 'rgba(249,115,22,.9)'}">${dotHtml(wp.type === 'parking' ? '#94a3b8' : '#f97316')}<span>${label}</span></div>`;
                        },
                    });
                });
            }
            const keep = layoutLabels(cands, { w: W, h: H }, shown);
            labelEls.forEach((d, key) => {
                if (!keep.has(key)) d.style.display = 'none';
            });
            cands.forEach((c) => {
                if (!keep.has(c.key)) return;
                const mt = meta.get(c.key)!;
                const d = getLabel(c.key, mt.build);
                mt.update?.(d);
                d.style.display = 'block';
                d.style.zIndex = String(Math.round(c.prio));
                d.style.transform = `translate(${Math.round(c.x)}px,${Math.round(c.y)}px) translate(-50%,-100%)`;
            });
            shown = keep;
            renderer.render(scene, camera);
        };

        // ---- khởi tạo: tải ảnh vệ tinh → dựng địa hình + đường + thiết bị ----
        const img = new Image();
        img.onerror = () => !disposed && setStatus('fail');
        img.onload = () => {
            if (disposed) return;
            try {
                // độ xanh (rừng) của ảnh vệ tinh → chút nhấp nhô cho đồi ngoài khai trường
                const gw = 150;
                const gh = Math.round((gw * IMG_H_M) / IMG_W_M);
                const cv = document.createElement('canvas');
                cv.width = gw;
                cv.height = gh;
                const cx = cv.getContext('2d')!;
                cx.drawImage(img, 0, 0, gw, gh);
                const px = cx.getImageData(0, 0, gw, gh).data;
                const veg = new Float32Array(gw * gh);
                for (let i = 0; i < gw * gh; i++) {
                    const r = px[i * 4];
                    const g = px[i * 4 + 1];
                    const b = px[i * 4 + 2];
                    veg[i] = Math.min(1, Math.max(0, (g - Math.max(r, b)) / 40));
                }
                const vg: VegGrid = { data: veg, w: gw, h: gh };
                // địa hình chỉ dựng quanh khai trường (lề 750 m) — vùng đó có ảnh vệ tinh nét cao Esri; ngoài vùng không cần
                const region = { x0: Math.max(0, bbox.x0 - 750), z0: Math.max(0, bbox.z0 - 750), x1: Math.min(IMG_W_M, bbox.x1 + 750), z1: Math.min(IMG_H_M, bbox.z1 + 750) };
                terrain = buildDemoTerrain(vg, region);
                const T = terrain;
                const geo = new THREE.BufferGeometry();
                terrainPos = new Float32Array(T.nx * T.nz * 3);
                const uv = new Float32Array(T.nx * T.nz * 2);
                for (let j = 0; j < T.nz; j++)
                    for (let i = 0; i < T.nx; i++) {
                        const k2 = j * T.nx + i;
                        terrainPos[k2 * 3] = T.ox + i * T.step;
                        terrainPos[k2 * 3 + 2] = T.oz + j * T.step;
                        uv[k2 * 2] = (T.ox + i * T.step) / IMG_W_M;
                        uv[k2 * 2 + 1] = 1 - (T.oz + j * T.step) / IMG_H_M;
                    }
                const idx = new Uint32Array((T.nx - 1) * (T.nz - 1) * 6);
                let q = 0;
                for (let j = 0; j < T.nz - 1; j++)
                    for (let i = 0; i < T.nx - 1; i++) {
                        const a = j * T.nx + i;
                        const b = a + 1;
                        const c = a + T.nx;
                        const d = c + 1;
                        idx[q++] = a;
                        idx[q++] = c;
                        idx[q++] = b;
                        idx[q++] = b;
                        idx[q++] = c;
                        idx[q++] = d;
                    }
                geo.setAttribute('position', new THREE.BufferAttribute(terrainPos, 3));
                const uvAttr = new THREE.BufferAttribute(uv, 2);
                geo.setAttribute('uv', uvAttr);
                geo.setIndex(new THREE.BufferAttribute(idx, 1));
                const tex = new THREE.Texture(img);
                tex.colorSpace = THREE.SRGBColorSpace;
                tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
                tex.needsUpdate = true;
                const mat = new THREE.MeshLambertMaterial({ map: tex });
                terrainMesh = new THREE.Mesh(geo, mat);
                scene.add(terrainMesh);
                disposers.push(() => {
                    geo.dispose();
                    mat.dispose();
                    tex.dispose();
                });

                // đường: dải màu theo nhóm tầng (đường nối tầng màu tím), bám địa hình
                const xz: number[] = [];
                const ids: number[] = [];
                const cols: number[] = [];
                DEMO_ROADS.forEach((r) => {
                    const rb = ribbonXZ(resample(r.pts, RIB_STEP), ROAD_HALF);
                    const base = xz.length / 2;
                    xz.push(...rb.xz);
                    rb.idx.forEach((i) => ids.push(i + base));
                    const col = new THREE.Color(r.fromTier !== r.toTier ? RAMP_COLOR : TIER_COLOR[r.fromTier] ?? '#ffffff');
                    for (let i = 0; i < rb.xz.length / 2; i++) cols.push(col.r, col.g, col.b);
                    void roadElevation;
                });
                roadXZ = xz;
                roadsPos = new Float32Array((xz.length / 2) * 3);
                const rg = new THREE.BufferGeometry();
                rg.setAttribute('position', new THREE.BufferAttribute(roadsPos, 3));
                rg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(cols), 3));
                rg.setIndex(ids);
                const rm = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
                roadsMesh = new THREE.Mesh(rg, rm);
                roadsMesh.renderOrder = 2;
                scene.add(roadsMesh);
                disposers.push(() => {
                    rg.dispose();
                    rm.dispose();
                });

                buildEntities();
                rebuildTerrainY();
                resize();
                fit();
                setStatus('ok');
                refreshSel();
                markDirty();
                // nâng ảnh nền lên Esri World Imagery (≈1,1 m/px) khi tải xong; lỗi mạng → giữ ảnh Sentinel
                void loadMosaic(region, () => disposed)
                    .then((m) => {
                        if (!m || disposed) return;
                        const t2 = new THREE.CanvasTexture(m.canvas);
                        t2.colorSpace = THREE.SRGBColorSpace;
                        t2.anisotropy = renderer.capabilities.getMaxAnisotropy();
                        for (let j = 0; j < T.nz; j++)
                            for (let i = 0; i < T.nx; i++) {
                                const [u, v] = mosaicUV(m.plan, T.ox + i * T.step, T.oz + j * T.step);
                                uv[(j * T.nx + i) * 2] = u;
                                uv[(j * T.nx + i) * 2 + 1] = v;
                            }
                        uvAttr.needsUpdate = true;
                        mat.map = t2;
                        mat.needsUpdate = true;
                        disposers.push(() => t2.dispose());
                        setImagery('esri');
                        markDirty();
                    })
                    .catch(() => undefined);
            } catch (err) {
                console.error('[TwinDemo3D]', err);
                setStatus('fail');
            }
        };
        img.src = '/image/twin-v2/satellite.jpg';

        api.current = {
            fit,
            applyExag: () => {
                rebuildTerrainY();
                markDirty();
            },
            refreshSel,
            dirty: markDirty,
            setMode2d: setMode,
            focus,
        };
        resize();
        raf = requestAnimationFrame(frame);

        return () => {
            disposed = true;
            cancelAnimationFrame(raf);
            ro.disconnect();
            controls.removeEventListener('change', markDirty);
            controls.dispose();
            renderer.domElement.removeEventListener('pointermove', onMove);
            renderer.domElement.removeEventListener('pointerleave', onLeave);
            renderer.domElement.removeEventListener('pointerdown', onDown);
            renderer.domElement.removeEventListener('pointerup', onUp);
            disposers.forEach((d) => d());
            if (hiMesh) {
                hiMesh.geometry.dispose();
                (hiMesh.material as THREE.Material).dispose();
            }
            ents.forEach((en) => {
                en.sprite.material.dispose();
                (en.ring.geometry as THREE.BufferGeometry).dispose();
                (en.ring.material as THREE.Material).dispose();
                en.coal?.material.dispose();
            });
            textures.forEach((t) => t.dispose());
            coalTex.dispose();
            linkGeo.dispose();
            labelEls.forEach((d) => d.remove());
            renderer.dispose();
            renderer.domElement.remove();
            api.current = null;
        };
    }, []);

    // đổi bộ lọc / chọn / độ cao / chế độ → vẽ lại
    useEffect(() => {
        api.current?.refreshSel();
        api.current?.dirty();
    }, [sel, filters, paused]);
    useEffect(() => {
        api.current?.applyExag();
    }, [exIdx]);
    useEffect(() => {
        api.current?.setMode2d(mode2d);
        api.current?.fit();
    }, [mode2d]);
    useEffect(() => {
        api.current?.fit();
    }, [bottomInset, topInset]);

    const sim = simRef.current!;
    void tick;
    const excRows = useMemo(() => sim.excs, [sim]);
    const chip = (on: boolean, color = '#22d3ee') => ({
        cursor: 'pointer',
        border: `1px solid ${on ? color : 'rgba(255,255,255,.18)'}`,
        background: on ? `${color}33` : 'rgba(15,17,20,.72)',
        color: on ? '#f1f5f9' : 'rgba(255,255,255,.5)',
        borderRadius: '6px',
        padding: '2px 7px',
        fontFamily: MONO,
        fontSize: 11,
        lineHeight: '18px',
    });
    const btn = (on = false) => ({
        cursor: 'pointer',
        border: `1px solid ${on ? '#38bdf8' : 'rgba(255,255,255,.2)'}`,
        background: on ? 'rgba(14,165,233,.4)' : 'rgba(15,17,20,.78)',
        color: '#f1f5f9',
        borderRadius: '6px',
        padding: '2px 9px',
        fontFamily: MONO,
        fontSize: 11,
        lineHeight: '20px',
        backdropFilter: 'blur(4px)',
    });
    const toggle = useCallback(<K extends keyof Filters>(k: K, sub: string) => setFilters((f) => ({ ...f, [k]: { ...(f[k] as Record<string, boolean>), [sub]: !(f[k] as Record<string, boolean>)[sub] } })), []);

    const selExc = sel?.kind === 'excavator' ? sim.excs.find((e) => e.id === sel.id) : null;
    const selTruck = sel?.kind === 'truck' ? sim.trucks.find((t) => t.id === sel.id) : null;

    return (
        <Box ref={host} sx={{ position: 'absolute', inset: 0, zIndex: 3, overflow: 'hidden', bgcolor: '#5f7480' }}>
            <Box ref={labelsEl} sx={{ position: 'absolute', inset: 0, zIndex: 2, pointerEvents: 'none', overflow: 'hidden' }} />
            <Box ref={tipEl} sx={{ display: 'none', position: 'absolute', left: 0, top: 0, zIndex: 6, width: 250, p: '6px 9px', borderRadius: 1, bgcolor: 'rgba(6,16,28,.94)', border: '1px solid rgba(125,211,252,.5)', color: '#f1f5f9', fontFamily: MONO, fontSize: 11, lineHeight: 1.45, whiteSpace: 'pre-line', pointerEvents: 'none' }} />
            {status === 'loading' && <Typography sx={{ position: 'absolute', top: 60, left: '50%', transform: 'translateX(-50%)', zIndex: 4, fontFamily: MONO, fontSize: 12, color: '#e0f2fe' }}>Đang dựng địa hình 3D từ ảnh vệ tinh…</Typography>}
            {status === 'fail' && <Typography sx={{ position: 'absolute', top: 60, left: '50%', transform: 'translateX(-50%)', zIndex: 4, fontFamily: MONO, fontSize: 12, color: '#fecaca' }}>Không dựng được cảnh 3D (thiếu WebGL hoặc ảnh vệ tinh).</Typography>}

            {/* Cụm điều khiển trên-trái: gọn, bộ lọc nằm trong ô bật/tắt */}
            <Box sx={{ position: 'absolute', left: 8, top: 8 + topInset, zIndex: 5, display: 'flex', flexDirection: 'column', gap: 0.6, maxWidth: 340 }}>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, alignItems: 'center' }}>
                    <Box sx={{ px: 1, py: '2px', borderRadius: '6px', bgcolor: 'rgba(245,158,11,.92)', color: '#1a1100', fontFamily: MONO, fontSize: 10.5, fontWeight: 700 }} title="Dữ liệu của gói demo v2: đường, điểm xúc, số xe, tên máy đều là phác thảo mô phỏng, chưa xác minh">DEMO · MÔ PHỎNG</Box>
                    <Box component="button" type="button" onClick={() => setMode2d(false)} sx={btn(!mode2d)}>3D</Box>
                    <Box component="button" type="button" onClick={() => setMode2d(true)} sx={btn(mode2d)}>2D</Box>
                    <Box component="button" type="button" onClick={() => api.current?.fit()} sx={btn()} title="Về góc nhìn toàn cảnh khai trường">Toàn cảnh</Box>
                    <Box component="button" type="button" onClick={() => setFilterOpen((o) => !o)} sx={btn(filterOpen)} title="Bộ lọc theo tầng, loại thiết bị, trạng thái">Bộ lọc ▾</Box>
                </Box>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, alignItems: 'center' }}>
                    <Box component="button" type="button" onClick={() => setPaused((p) => !p)} sx={btn(paused)} title="Tạm dừng / chạy tiếp giờ mô phỏng">{paused ? '▶' : '⏸'}</Box>
                    {SPEEDS.map((s2, i) => (
                        <Box key={s2} component="button" type="button" onClick={() => setSpeedIdx(i)} sx={btn(speedIdx === i)}>{s2}×</Box>
                    ))}
                    <Typography sx={{ fontFamily: MONO, fontSize: 10.5, color: '#e2e8f0', textShadow: '0 1px 2px #000', ml: 0.5 }}>
                        {String(Math.floor(sim.t / 3600)).padStart(2, '0')}:{String(Math.floor((sim.t % 3600) / 60)).padStart(2, '0')}:{String(Math.floor(sim.t % 60)).padStart(2, '0')}
                    </Typography>
                </Box>
                {filterOpen && (
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.6, p: 0.8, borderRadius: 1.2, bgcolor: 'rgba(6,16,28,.86)', border: '1px solid rgba(255,255,255,.14)', backdropFilter: 'blur(4px)' }}>
                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, alignItems: 'center' }}>
                            {DEMO_TIERS.map((t) => (
                                <Box key={t.id} component="button" type="button" onClick={() => toggle('tiers', t.id)} sx={chip(filters.tiers[t.id], t.color)} title={`${t.name} (độ lệch demo ${t.offset} m)`}>{t.id}</Box>
                            ))}
                            {([['excavator', 'Xúc'], ['truck', 'Xe tải'], ['drill', 'Khoan'], ['dozer', 'Gạt']] as [Kind, string][]).map(([k, label]) => (
                                <Box key={k} component="button" type="button" onClick={() => toggle('types', k)} sx={chip(filters.types[k], '#fbbf24')}>{label}</Box>
                            ))}
                        </Box>
                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, alignItems: 'center' }}>
                            {(Object.keys(GROUP_LABEL) as StateGroup[]).map((g) => (
                                <Box key={g} component="button" type="button" onClick={() => toggle('groups', g)} sx={chip(filters.groups[g], '#4ade80')}>{GROUP_LABEL[g]}</Box>
                            ))}
                        </Box>
                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, alignItems: 'center' }}>
                            <Box component="button" type="button" onClick={() => setFilters((f) => ({ ...f, labels: !f.labels }))} sx={chip(filters.labels, '#7dd3fc')}>Nhãn</Box>
                            <Box component="button" type="button" onClick={() => setExIdx((i) => (i + 1) % EXAGGERATIONS.length)} sx={btn()} title="Phóng đại độ cao địa hình (ước lượng)">Cao ×{EXAGGERATIONS[exIdx]}</Box>
                            <Box
                                component="button"
                                type="button"
                                onClick={() => {
                                    if (shift === 'on') recallToDepot(sim);
                                    else resumeShift(sim);
                                    setShift((s2) => (s2 === 'on' ? 'off' : 'on'));
                                    api.current?.refreshSel();
                                }}
                                sx={btn(shift === 'off')}
                                title="Hết ca: các xe được phân công về kho; ca mới: chạy lại"
                            >
                                {shift === 'on' ? 'Hết ca → về kho' : 'Ca mới'}
                            </Box>
                        </Box>
                    </Box>
                )}
            </Box>

            {/* Danh sách máy xúc (bên phải) */}
            <Box sx={{ position: 'absolute', right: 8, top: 8 + topInset, bottom: bottomInset + 8, zIndex: 5, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 0.5, minHeight: 0, pointerEvents: 'none' }}>
                <Box component="button" type="button" onClick={() => setListOpen((o) => !o)} sx={{ ...btn(), pointerEvents: 'auto' }}>{listOpen ? 'Thu nhỏ ›' : '‹ Máy xúc'}</Box>
                {listOpen && (
                    <Box sx={{ pointerEvents: 'auto', overflowY: 'auto', flex: '0 1 auto', minHeight: 96, width: 170, borderRadius: 1.2, bgcolor: 'rgba(6,16,28,.82)', border: '1px solid rgba(255,255,255,.14)', backdropFilter: 'blur(4px)' }}>
                        {DEMO_TIERS.map((tier) => (
                            <Box key={tier.id}>
                                <Box sx={{ px: 1, py: '3px', fontFamily: MONO, fontSize: 10.5, color: tier.color, borderBottom: '1px solid rgba(255,255,255,.08)' }}>{tier.id} · {tier.name}</Box>
                                {excRows.filter((e) => e.tier === tier.id).map((e) => {
                                    const st = stateOfExc(e, sim);
                                    const on = sel?.id === e.id;
                                    return (
                                        <Box key={e.id} onClick={() => pickExc(on ? null : e.id)} sx={{ display: 'flex', alignItems: 'center', gap: 0.7, px: 1, py: '3px', cursor: 'pointer', bgcolor: on ? 'rgba(34,211,238,.22)' : 'transparent', '&:hover': { bgcolor: 'rgba(255,255,255,.1)' } }}>
                                            <span style={{ width: 8, height: 8, borderRadius: '50%', background: st.color, flex: 'none' }} />
                                            <Typography sx={{ fontFamily: MONO, fontSize: 11.5, color: '#f1f5f9', flex: 1 }}>{e.id}</Typography>
                                            <Typography sx={{ fontFamily: MONO, fontSize: 10.5, color: 'rgba(226,232,240,.7)' }}>{serviceOrder(sim, e.id).length}/{e.assigned.length}</Typography>
                                        </Box>
                                    );
                                })}
                            </Box>
                        ))}
                        <Box sx={{ px: 1, py: '4px', fontFamily: MONO, fontSize: 10, color: 'rgba(226,232,240,.6)' }}>số xe đang tại máy / xe phục vụ</Box>
                    </Box>
                )}
                {/* Thẻ thông tin đang chọn */}
                {selExc && (
                    <Box sx={{ p: '7px 10px', borderRadius: 1.2, bgcolor: 'rgba(6,16,28,.92)', border: '1px solid rgba(34,211,238,.7)', color: '#f1f5f9', fontFamily: MONO, fontSize: 11.5, lineHeight: 1.5, width: 262, flex: 'none', pointerEvents: 'auto' }}>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                            <b style={{ fontSize: 13 }}>{selExc.id}</b>
                            <span style={{ color: TIER_COLOR[selExc.tier] }}>{DEMO_TIERS.find((t) => t.id === selExc.tier)?.name} · {selExc.tier}</span>
                        </Box>
                        <div>{selExc.model} · {stateOfExc(selExc, sim).text}</div>
                        <div>Đã nạp {selExc.loads} xe{selExc.truckId ? ` · đang nạp ${selExc.truckId} (${Math.round(selExc.progress * 100)}%)` : ''}</div>
                        <Box sx={{ mt: 0.5, borderTop: '1px solid rgba(255,255,255,.12)', pt: 0.5 }}>
                            {trucksOf(sim, selExc.id).map((t) => (
                                <Box key={t.id} sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, cursor: 'pointer' }} onClick={() => setSel({ kind: 'truck', id: t.id })}>
                                    <span>{t.id}</span>
                                    <span style={{ color: STATE_COLOR[t.state] }}>● {STATE_LABEL[t.state]}</span>
                                </Box>
                            ))}
                        </Box>
                        <div style={{ color: '#fbbf24', marginTop: 4 }}>Đường trắng: tuyến chở tới điểm đổ. Dữ liệu DEMO.</div>
                    </Box>
                )}
                {selTruck && (
                    <Box sx={{ p: '7px 10px', borderRadius: 1.2, bgcolor: 'rgba(6,16,28,.92)', border: `1px solid ${STATE_COLOR[selTruck.state]}`, color: '#f1f5f9', fontFamily: MONO, fontSize: 11.5, lineHeight: 1.5, width: 262, flex: 'none', pointerEvents: 'auto' }}>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                            <b style={{ fontSize: 13 }}>{selTruck.id}</b>
                            <span style={{ color: STATE_COLOR[selTruck.state] }}>● {STATE_LABEL[selTruck.state]}</span>
                        </Box>
                        <div>{selTruck.model ?? 'Xe tải mỏ'} · tải {Math.round(selTruck.load * 100)}% (giả lập)</div>
                        <div>{selTruck.excId ? <>Phục vụ <b style={{ cursor: 'pointer', textDecoration: 'underline' }} onClick={() => pickExc(selTruck.excId!)}>{selTruck.excId}</b> · {selTruck.trips} chuyến đã đổ</> : 'Không nhận lệnh · đỗ kho'}</div>
                        {selTruck.route && <div>Tuyến còn lại {Math.max(0, Math.round(selTruck.route.total - selTruck.s))} m → {selTruck.route.nodeIds[selTruck.route.nodeIds.length - 1]}</div>}
                        <div style={{ color: '#fbbf24', marginTop: 4 }}>Không có dữ liệu cảm biến thật. Dữ liệu DEMO.</div>
                    </Box>
                )}
            </Box>

            <Typography sx={{ position: 'absolute', left: 8, bottom: bottomInset + 36, zIndex: 3, maxWidth: '46%', fontFamily: MONO, fontSize: 9.5, lineHeight: 1.3, color: 'rgba(229,231,235,.85)', textShadow: '0 1px 3px #000', pointerEvents: 'none' }}>
                {imagery === 'esri' ? TWIN_ATTRIBUTION : 'Sentinel-2: 11/10/2026'} • Địa hình 3D ước lượng (chưa có DEM/DTM) • Đường, điểm xúc, thiết bị là DỮ LIỆU MÔ PHỎNG (SIMULATED), không dùng để điều độ
            </Typography>
        </Box>
    );
}
