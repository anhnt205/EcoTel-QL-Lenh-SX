// Bản đồ 3D moong Cao Sơn (three.js): địa hình dựng ở twinTerrain.ts (SRTM + lòng moong bậc thang ước lượng), phủ ảnh vệ tinh Esri,
// thiết bị đặt đúng vị trí đang mô phỏng (cùng nguồn với bản đồ 2D: twin.plan + twinSim). Tải theo yêu cầu (React.lazy) nên không làm nặng màn tổng quan.
import { Box, Typography } from '@mui/material';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ACT, PHASE_COLOR } from './TwinMap';
import { TileRef, tileUrl, tilesCovering, TWIN_ATTRIBUTION } from './twinTiles';
import { TWIN_H, TWIN_W } from './twinLayout';
import { cyclePath, cycleTruckAt, Phase, Placed, runTruckAt, simTime } from './twinSim';
import { ROAD_LINES } from './twinNet';
import { buildTerrain, heightAt, M_PER_PX, TerrainGrid } from './twinTerrain';
import type { TwinItem } from './twinPlan';
import { useSimSnapshot } from './useTwin';
import type { TwinState } from './useTwin';
import { deviceTitle } from './twinTypes';

const MONO = '"Roboto Mono", ui-monospace, monospace';
const TEX_Z = 17; // mức gạch ảnh vệ tinh dùng làm bề mặt (≈1 m/px)
const TEX_SCALE = 2; // px ảnh trên mỗi px cơ sở ở mức TEX_Z
const K_SPACING = 1.2; // hệ số khoảng cách xe trong hàng (như bản đồ 2D ở mức phóng gốc)
const EXAGGERATIONS = [1, 1.6, 2.5];
const EXT_X = 900; // địa hình mở rộng ra mỗi bên (px cơ sở)
const EXT_Z = 650;
const PIN_KEY = 'twin3d.pinnedView'; // góc nhìn người dùng đã ghim (localStorage): [x, y, z camera, x, y, z tâm nhìn]
const VIEW_DIST = 1050; // góc nhìn mặc định: khoảng cách tới tâm moong
const VIEW_ELEV = (28 * Math.PI) / 180; // góc ngẩng so với mặt phẳng
const VIEW_AZ = (20 * Math.PI) / 180; // 0 = camera ở hướng đông; tăng dần xoay về phía nam
const ROAD_HALF_W = 6; // nửa bề rộng mặt đường vẽ (px ảnh)
const SKY = 0x5f7480; // màu sương xa: phần ngoài địa hình hoà vào đây thay vì đen

const GROUP_COLOR: Record<string, string> = { excavator: ACT.load, drill: ACT.drill, dozer: '#fb923c', truck: ACT.haul };

const labelCache = new Map<string, THREE.CanvasTexture>();

/** Nhãn dạng viên thuốc: chấm màu trạng thái + tên thiết bị (như ảnh mẫu); texture dùng chung theo (chữ, màu). */
function labelSprite(text: string, color: string, sel = false): THREE.Sprite {
    const key = `${text}|${color}|${sel ? 1 : 0}`;
    let tex = labelCache.get(key);
    if (!tex) {
        const c = document.createElement('canvas');
        c.width = 384;
        c.height = 64;
        const g = c.getContext('2d')!;
        g.font = 'bold 30px monospace';
        const w = Math.min(372, g.measureText(text).width + 56);
        const x0 = (384 - w) / 2;
        g.fillStyle = 'rgba(6,16,28,.9)';
        g.strokeStyle = sel ? '#22d3ee' : 'rgba(125,211,252,.55)';
        g.lineWidth = sel ? 4 : 2.5;
        g.beginPath();
        g.roundRect(x0, 8, w, 48, 24);
        g.fill();
        g.stroke();
        g.fillStyle = color;
        g.beginPath();
        g.arc(x0 + 24, 32, 9, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#f1f5f9';
        g.textAlign = 'left';
        g.textBaseline = 'middle';
        g.fillText(text, x0 + 42, 33);
        tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        labelCache.set(key, tex);
    }
    const m = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, sizeAttenuation: false });
    const s = new THREE.Sprite(m);
    s.scale.set(0.2, 0.2 / 6, 1);
    s.center.set(0.5, 0);
    s.renderOrder = 10;
    return s;
}

/** Số xe thật nhỏ trên đầu thiết bị: chỉ chữ có viền tối (không khung), chấm màu trạng thái; texture dùng chung theo (chữ, màu). */
function tinySprite(text: string, color: string): THREE.Sprite {
    const key = `tiny|${text}|${color}`;
    let tex = labelCache.get(key);
    if (!tex) {
        const c = document.createElement('canvas');
        c.width = 256;
        c.height = 40;
        const g = c.getContext('2d')!;
        g.font = 'bold 26px monospace';
        g.textBaseline = 'middle';
        const w = Math.min(246, g.measureText(text).width + 22);
        const x0 = (256 - w) / 2;
        g.fillStyle = color;
        g.beginPath();
        g.arc(x0 + 7, 21, 6, 0, Math.PI * 2);
        g.fill();
        g.lineJoin = 'round';
        g.lineWidth = 5;
        g.strokeStyle = 'rgba(6,16,28,.95)';
        g.strokeText(text, x0 + 20, 22);
        g.fillStyle = '#f8fafc';
        g.fillText(text, x0 + 20, 22);
        tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        labelCache.set(key, tex);
    }
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, sizeAttenuation: false }));
    s.scale.set(0.085, 0.085 * (40 / 256), 1);
    s.center.set(0.5, 0);
    s.renderOrder = 9;
    return s;
}

/** Bỏ nhãn khỏi thiết bị: giải phóng material, và texture nếu là texture riêng (không phải texture dùng chung trong labelCache). */
function dropLabelSprite(s: THREE.Sprite) {
    s.parent?.remove(s);
    if (s.userData.ownTex) s.material.map?.dispose();
    s.material.dispose();
}

interface Marker {
    id: string;
    item: TwinItem;
    obj: THREE.Group;
    paint: THREE.MeshBasicMaterial[]; // vòng sáng dưới chân, tô màu theo trạng thái
    sprite: THREE.Sprite; // ảnh thiết bị
    h: number; // chiều cao ảnh (đặt nhãn phía trên)
    label?: THREE.Sprite;
    labelText?: string;
}


/** Ảnh thật của từng loại thiết bị (cắt từ ảnh mẫu của chủ dự án, nền trong suốt, mặt hướng sang TRÁI) — vẽ dạng bảng luôn quay về camera. */
const SPRITE_URL: Record<string, string> = { truck: '/image/twin/truck.png', excavator: '/image/twin/excavator.png', drill: '/image/twin/drill.png', dozer: '/image/twin/dozer.png' };
/** Kích thước [rộng, cao] trong hệ px cơ sở (làm to hơn thật để nhìn rõ ở toàn cảnh; tỉ lệ đúng tỉ lệ ảnh). */
const SPRITE_SIZE: Record<string, [number, number]> = { truck: [24, 12.7], excavator: [44, 22.8], drill: [14, 27], dozer: [22, 12] };
const HALO: Record<string, [number, number]> = { truck: [6, 8], excavator: [11, 14], drill: [5.5, 7.5], dozer: [8, 10.5] };
const texCache = new Map<string, THREE.Texture>();
const haloGeo = new Map<string, THREE.RingGeometry>();
const spriteTex = (group: string, onLoad?: () => void) => {
    let t = texCache.get(group);
    if (!t) {
        t = new THREE.TextureLoader().load(SPRITE_URL[group] ?? SPRITE_URL.truck, onLoad);
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 4;
        texCache.set(group, t);
    }
    return t;
};

/** Một thiết bị = ảnh thật (sprite) đứng trên mặt đất + vòng sáng dưới chân tô màu theo trạng thái. */
function buildModel(group: string): { obj: THREE.Group; paint: THREE.MeshBasicMaterial[]; sprite: THREE.Sprite; h: number } {
    const obj = new THREE.Group();
    const [w, h] = SPRITE_SIZE[group] ?? SPRITE_SIZE.truck;
    const sm = new THREE.SpriteMaterial({ map: spriteTex(group), transparent: true, alphaTest: 0.08, depthWrite: true });
    const sprite = new THREE.Sprite(sm);
    sprite.scale.set(w, h, 1);
    sprite.center.set(0.5, 0.06); // đáy ảnh chạm đất
    sprite.position.y = 0.5;
    obj.add(sprite);
    let rg = haloGeo.get(group);
    if (!rg) {
        const [a, b] = HALO[group] ?? HALO.truck;
        rg = new THREE.RingGeometry(a, b, 28);
        rg.rotateX(-Math.PI / 2);
        haloGeo.set(group, rg);
    }
    const halo = new THREE.MeshBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false });
    const ringMesh = new THREE.Mesh(rg, halo);
    ringMesh.position.y = 0.8;
    ringMesh.userData.sharedGeo = true;
    obj.add(ringMesh);
    return { obj, paint: [halo], sprite, h };
}

/** Ảnh vệ tinh Esri hơi tối và phẳng khi phủ lên địa hình → tăng sáng / tương phản / sắc độ cho nhìn rõ bậc thang và mặt đường. */
function brighten(cv: HTMLCanvasElement): HTMLCanvasElement {
    try {
        const c2 = document.createElement('canvas');
        c2.width = cv.width;
        c2.height = cv.height;
        const g2 = c2.getContext('2d')!;
        g2.filter = 'brightness(1.22) contrast(1.18) saturate(1.25)';
        g2.drawImage(cv, 0, 0);
        return c2;
    } catch {
        return cv; // trình duyệt không hỗ trợ ctx.filter: dùng ảnh gốc
    }
}

/** Ghép gạch ảnh vệ tinh Esri thành một ảnh phủ toàn bản đồ. Gạch lỗi → để trống (vẫn còn màu nền theo độ cao). */
function loadSatellite(onDone: (c: HTMLCanvasElement, ok: number, total: number) => void, region?: { z: number; x0: number; y0: number; w: number; h: number; scale: number; max: number }): () => void {
    const R = region ?? { z: TEX_Z, x0: 0, y0: 0, w: TWIN_W, h: TWIN_H, scale: TEX_SCALE, max: 400 };
    const tiles = tilesCovering(R.z, R.x0, R.y0, R.x0 + R.w, R.y0 + R.h, R.max);
    const cv = document.createElement('canvas');
    cv.width = Math.round(R.w * R.scale);
    cv.height = Math.round(R.h * R.scale);
    const g = cv.getContext('2d')!;
    g.fillStyle = '#4b5563';
    g.fillRect(0, 0, cv.width, cv.height);
    let left = tiles.length;
    let ok = 0;
    let dead = false;
    tiles.forEach((t: TileRef) => {
        const im = new Image();
        im.crossOrigin = 'anonymous';
        im.onload = () => {
            if (dead) return;
            g.drawImage(im, (t.bx - R.x0) * R.scale, (t.by - R.y0) * R.scale, t.size * R.scale + 0.6, t.size * R.scale + 0.6);
            ok++;
            if (--left === 0) onDone(cv, ok, tiles.length);
        };
        im.onerror = () => {
            if (!dead && --left === 0) onDone(cv, ok, tiles.length);
        };
        im.src = tileUrl(t.z, t.x, t.y);
    });
    return () => {
        dead = true;
    };
}

export default function TwinMap3D({ twin, rightInset = 8, bottomInset = 0, controlsHost = null, heatUrl = null, onHover }: { twin: TwinState; /** chỗ ngoài (thanh nút dưới bản đồ) để đặt nút điều khiển 3D; null = nút nằm góc trên phải */ controlsHost?: HTMLElement | null; /** px chừa phía dưới cho hàng card nổi */ bottomInset?: number; /** px chừa bên phải cho nút điều khiển (khi thẻ thông tin ghim che góc phải) */ rightInset?: number; /** ảnh bản đồ nhiệt (cùng ảnh với bản đồ 2D) phủ lên mặt đất */ heatUrl?: string | null; /** rê chuột lên thiết bị (id) / ra ngoài (null), kèm toạ độ màn hình */ onHover?: (id: string | null, x: number, y: number) => void }) {
    const host = useRef<HTMLDivElement>(null);
    const [exIdx, setExIdx] = useState(1);
    const [status, setStatus] = useState<'loading' | 'ok' | 'partial' | 'fail'>('loading');
    const { plan, selected, select, all } = twin;
    const snap = useSimSnapshot(plan);
    const paths = useMemo(() => new Map(plan.cycles.map((c) => [c.exId, cyclePath(c, K_SPACING)])), [plan]);
    const titleOf = useMemo(() => new Map(all.map((d) => [d.id, deviceTitle(d)])), [all]);

    // trạng thái mới nhất cho vòng khung hình / sự kiện (đọc qua ref để không phải dựng lại cảnh)
    const live = useRef({ plan, snap, paths, selId: (selected?.id ?? null) as string | null, select, ex: EXAGGERATIONS[1], titleOf, hoverId: null as string | null, onHover });
    live.current.plan = plan;
    live.current.snap = snap;
    live.current.paths = paths;
    live.current.selId = selected?.id ?? null;
    live.current.select = select;
    live.current.ex = EXAGGERATIONS[exIdx];
    live.current.titleOf = titleOf;
    live.current.onHover = onHover;

    const api = useRef<{ rebuildTerrainY: () => void; syncMarkers: () => void; resetView: () => void; pinView: () => void; setHeat: (url: string | null) => void; showHeat: (on: boolean) => void } | null>(null);
    const [heatOn, setHeatOn] = useState(true);
const [pinMsg, setPinMsg] = useState(false);
    const heatOnRef = useRef(true);
    heatOnRef.current = heatOn;
    const heatUrlRef = useRef<string | null>(heatUrl);
    heatUrlRef.current = heatUrl;

    useEffect(() => {
        const el = host.current;
        if (!el) return;
        const renderer = new THREE.WebGLRenderer({ antialias: true });
        renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none';
        el.appendChild(renderer.domElement);
        const scene = new THREE.Scene();
        scene.background = new THREE.Color(SKY);
        scene.fog = new THREE.Fog(SKY, 1700, 4800); // xa dần chìm vào sương
        const camera = new THREE.PerspectiveCamera(40, 1, 2, 9000);
        scene.add(new THREE.HemisphereLight(0xffffff, 0x7b8494, 1.2));
        const sun = new THREE.DirectionalLight(0xfff1d6, 0.85);
        sun.position.set(-600, 900, -500);
        scene.add(sun);

        const grid: TerrainGrid = buildTerrain();
        const yOf = (hm: number) => ((hm - grid.min) / M_PER_PX) * live.current.ex;
        const geo = new THREE.BufferGeometry();
        const pos = new Float32Array(grid.nx * grid.ny * 3);
        const uv = new Float32Array(grid.nx * grid.ny * 2);
        for (let j = 0; j < grid.ny; j++) {
            for (let i = 0; i < grid.nx; i++) {
                const k = j * grid.nx + i;
                pos[k * 3] = (i / (grid.nx - 1)) * TWIN_W;
                pos[k * 3 + 2] = (j / (grid.ny - 1)) * TWIN_H;
                uv[k * 2] = i / (grid.nx - 1);
                uv[k * 2 + 1] = 1 - j / (grid.ny - 1);
            }
        }
        const idx: number[] = [];
        for (let j = 0; j < grid.ny - 1; j++) {
            for (let i = 0; i < grid.nx - 1; i++) {
                const a = j * grid.nx + i;
                const b = a + 1;
                const c = a + grid.nx;
                const d = c + 1;
                idx.push(a, c, b, b, c, d);
            }
        }
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        geo.setIndex(idx);
        const terrainMat = new THREE.MeshLambertMaterial({ color: 0x8a8f78 });
        const terrain = new THREE.Mesh(geo, terrainMat);
        scene.add(terrain);
        const rebuildTerrainY = () => {
            for (let k = 0; k < grid.nx * grid.ny; k++) pos[k * 3 + 1] = yOf(grid.h[k]);
            geo.attributes.position.needsUpdate = true;
            geo.computeVertexNormals();
            geo.computeBoundingSphere();
        };
        rebuildTerrainY();

        // Địa hình MỞ RỘNG quanh bản đồ (độ cao kéo dài từ mép, ảnh vệ tinh mức thấp hơn) để xoay camera thế nào cũng chỉ thấy đất, không lộ vùng đen
        // lưới phần mở rộng thô gấp đôi lưới chính (đường biên trùng nhau) để không dựng hàng trăm nghìn đỉnh
        const innerX = Math.floor((grid.nx - 1) / 2); // số ô phần mở rộng nằm trọn trong bản đồ gốc
        const innerZ = Math.floor((grid.ny - 1) / 2);
        const cellX = TWIN_W / innerX;
        const cellZ = TWIN_H / innerZ;
        const exI = Math.ceil(EXT_X / cellX);
        const exJ = Math.ceil(EXT_Z / cellZ);
        const onx = innerX + 1 + 2 * exI;
        const ony = innerZ + 1 + 2 * exJ;
        const ox0 = -exI * cellX;
        const oz0 = -exJ * cellZ;
        const ow = (onx - 1) * cellX;
        const oh = (ony - 1) * cellZ;
        const opos = new Float32Array(onx * ony * 3);
        const ouv = new Float32Array(onx * ony * 2);
        for (let j = 0; j < ony; j++) {
            for (let i = 0; i < onx; i++) {
                const k = j * onx + i;
                const x = ox0 + i * cellX;
                const z = oz0 + j * cellZ;
                opos[k * 3] = x;
                opos[k * 3 + 2] = z;
                ouv[k * 2] = (x - ox0) / ow;
                ouv[k * 2 + 1] = 1 - (z - oz0) / oh;
            }
        }
        const oidx: number[] = [];
        for (let j = 0; j < ony - 1; j++) {
            for (let i = 0; i < onx - 1; i++) {
                if (i >= exI && i < exI + innerX && j >= exJ && j < exJ + innerZ) continue; // phần bên trong đã có lưới chính
                const a = j * onx + i;
                const b = a + 1;
                const c = a + onx;
                const d = c + 1;
                oidx.push(a, c, b, b, c, d);
            }
        }
        const ogeo = new THREE.BufferGeometry();
        ogeo.setAttribute('position', new THREE.BufferAttribute(opos, 3));
        ogeo.setAttribute('uv', new THREE.BufferAttribute(ouv, 2));
        ogeo.setIndex(oidx);
        const outerMat = new THREE.MeshLambertMaterial({ color: 0x7d8a76 });
        scene.add(new THREE.Mesh(ogeo, outerMat));
        const rebuildOuterY = () => {
            for (let k = 0; k < onx * ony; k++) opos[k * 3 + 1] = yOf(heightAt(grid, opos[k * 3], opos[k * 3 + 2]));
            ogeo.attributes.position.needsUpdate = true;
            ogeo.computeVertexNormals();
            ogeo.computeBoundingSphere();
        };
        rebuildOuterY();

        // Mặt đường: dải bám theo địa hình (đã được nắn phẳng dọc đường, xem twinTerrain.carveRoads) — xe chạy trên dải này nên không còn xuyên đất
        const roadXZ: number[] = [];
        const roadIdx: number[] = [];
        ROAD_LINES.forEach(({ pts, closed }) => {
            const n = pts.length;
            const base = roadXZ.length / 4;
            pts.forEach((p, i) => {
                const a = pts[closed ? (i + n - 1) % n : Math.max(0, i - 1)];
                const b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
                const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
                const nxv = -(b.y - a.y) / l;
                const nyv = (b.x - a.x) / l;
                roadXZ.push(p.x + nxv * ROAD_HALF_W, p.y + nyv * ROAD_HALF_W, p.x - nxv * ROAD_HALF_W, p.y - nyv * ROAD_HALF_W);
            });
            for (let i = 0; i < (closed ? n : n - 1); i++) {
                const a = base + i * 2;
                const b = base + ((i + 1) % n) * 2;
                roadIdx.push(a, a + 1, b, b, a + 1, b + 1);
            }
        });
        const rpos = new Float32Array((roadXZ.length / 2) * 3);
        const rgeo = new THREE.BufferGeometry();
        rgeo.setAttribute('position', new THREE.BufferAttribute(rpos, 3));
        rgeo.setIndex(roadIdx);
        const roadMat = new THREE.MeshBasicMaterial({ color: 0x9c937f, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
        const roadMesh = new THREE.Mesh(rgeo, roadMat);
        roadMesh.renderOrder = 2;
        scene.add(roadMesh);
        const rebuildRoadY = () => {
            for (let k = 0; k < roadXZ.length / 2; k++) {
                rpos[k * 3] = roadXZ[k * 2];
                rpos[k * 3 + 2] = roadXZ[k * 2 + 1];
                rpos[k * 3 + 1] = yOf(heightAt(grid, roadXZ[k * 2], roadXZ[k * 2 + 1])) + 0.5;
            }
            rgeo.attributes.position.needsUpdate = true;
            rgeo.computeBoundingSphere();
        };
        rebuildRoadY();

        const groundY = (x: number, z: number) => yOf(heightAt(grid, x, z));

        // Bản đồ nhiệt: ảnh trong suốt (cùng ảnh với bản đồ 2D) phủ trùm mặt đất, dùng lại đúng lưới địa hình
        const heatMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, visible: false });
        const heatMesh = new THREE.Mesh(geo, heatMat);
        heatMesh.renderOrder = 1;
        scene.add(heatMesh);
        let heatTex: THREE.Texture | null = null;
        let heatImg: HTMLImageElement | null = null;
        const setHeat = (url: string | null) => {
            if (!url) return;
            const im = new Image();
            im.onload = () => {
                if (heatImg !== im) return; // một ảnh mới hơn đã được yêu cầu
                heatTex?.dispose();
                heatTex = new THREE.Texture(im);
                heatTex.colorSpace = THREE.SRGBColorSpace;
                heatTex.needsUpdate = true;
                heatMat.map = heatTex;
                heatMat.visible = heatOnRef.current;
                heatMat.needsUpdate = true;
            };
            heatImg = im;
            im.src = url;
        };
        const showHeat = (on: boolean) => {
            heatMat.visible = on && !!heatMat.map;
        };

        // ảnh vệ tinh
        let tex: THREE.CanvasTexture | null = null;
        const cancelSat = loadSatellite((cv, ok, total) => {
            if (ok === 0) {
                setStatus('fail');
                return;
            }
            tex = new THREE.CanvasTexture(brighten(cv));
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
            terrainMat.map = tex;
            terrainMat.color.set(0xffffff);
            terrainMat.needsUpdate = true;
            setStatus(ok === total ? 'ok' : 'partial');
        });

        // ảnh vệ tinh mức thấp (z16, ~2 m/px) cho phần mở rộng quanh bản đồ
        let outerTex: THREE.CanvasTexture | null = null;
        const cancelOuter = loadSatellite(
            (cv, ok) => {
                if (ok === 0) return;
                outerTex = new THREE.CanvasTexture(brighten(cv));
                outerTex.colorSpace = THREE.SRGBColorSpace;
                outerTex.anisotropy = 4;
                outerMat.map = outerTex;
                outerMat.color.set(0xffffff);
                outerMat.needsUpdate = true;
            },
            { z: 16, x0: ox0, y0: oz0, w: ow, h: oh, scale: 0.8, max: 220 },
        );

        // điều khiển camera
        const controls = new OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;
        controls.maxPolarAngle = Math.PI * 0.37; // không hạ camera sát chân trời
        controls.minDistance = 30;
        controls.maxDistance = 2600;
        const pinView = () => {
            try {
                localStorage.setItem(PIN_KEY, JSON.stringify([...camera.position.toArray(), ...controls.target.toArray()].map((v) => Math.round(v * 10) / 10)));
            } catch {
                /* không ghi được (chế độ riêng tư): bỏ qua */
            }
        };
        const readPin = (): number[] | null => {
            try {
                const v = JSON.parse(localStorage.getItem(PIN_KEY) ?? 'null');
                return Array.isArray(v) && v.length === 6 && v.every((x) => Number.isFinite(x)) ? v : null;
            } catch {
                return null;
            }
        };
        const resetView = () => {
const pin = readPin();            if (pin) {                camera.position.set(pin[0], pin[1], pin[2]);                controls.target.set(pin[3], pin[4], pin[5]);                controls.update();                return;            }
            // góc nhìn chéo mặc định (chủ dự án ghim 2026-12-26): từ phía đông-đông nam nhìn về moong, thấy cả vòng bậc thang và đường xuống đáy
            const tx = 640;
            const tz = 380;
            const ty = groundY(tx, tz) * 0.5;
            controls.target.set(tx, ty, tz);
            camera.position.set(tx + VIEW_DIST * Math.cos(VIEW_ELEV) * Math.cos(VIEW_AZ), ty + VIEW_DIST * Math.sin(VIEW_ELEV), tz + VIEW_DIST * Math.cos(VIEW_ELEV) * Math.sin(VIEW_AZ));
            controls.update();
        };
        resetView();
        let goalId: string | null = null; // thiết bị vừa chọn: camera bay tới đó

        // thiết bị
        const markers = new Map<string, Marker>();
        const group = new THREE.Group();
        scene.add(group);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(15, 0.9, 8, 40), new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
        ring.rotation.x = Math.PI / 2;
        ring.visible = false;
        scene.add(ring);
        const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 90, 6), new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.7 }));
        beacon.visible = false;
        scene.add(beacon);

        const disposeMarker = (m: Marker) => {
            group.remove(m.obj);
            m.obj.traverse((o) => {
                if ((o as THREE.Sprite).isSprite) (o as THREE.Sprite).material.dispose();
                if ((o as THREE.Mesh).isMesh) {
                    const me = o as THREE.Mesh;
                    if (!me.userData.sharedGeo) me.geometry.dispose();
                    (Array.isArray(me.material) ? me.material : [me.material]).forEach((x) => x.dispose());
                }
            });
            if (m.label) dropLabelSprite(m.label);
        };
        const syncMarkers = () => {
            const items = live.current.plan.items.filter((i) => i.kind !== 'idle');
            const keep = new Set(items.map((i) => i.d.id));
            markers.forEach((m, id) => {
                if (!keep.has(id) || m.item.d.group !== items.find((i) => i.d.id === id)?.d.group) {
                    disposeMarker(m);
                    markers.delete(id);
                }
            });
            items.forEach((it) => {
                const old = markers.get(it.d.id);
                if (old) {
                    old.item = it;
                    return;
                }
                const { obj, paint, sprite, h } = buildModel(it.d.group);
                obj.userData.id = it.d.id;
                obj.traverse((o) => (o.userData.id = it.d.id));
                group.add(obj);
                markers.set(it.d.id, { id: it.d.id, item: it, obj, paint, sprite, h });
            });
        };
        syncMarkers();

        const placedOf = (it: TwinItem, T: number): { x: number; y: number; ang: number; load: number; phase: Phase | null } => {
            if (it.kind === 'run' || (it.kind === 'cycle' && !it.cycle)) {
                const p: Placed = runTruckAt(it.d.id, T);
                return { x: p.x, y: p.y, ang: headingOf(p), load: p.load, phase: p.phase };
            }
            if (it.kind === 'cycle' && it.cycle) {
                const path = live.current.paths.get(it.cycle.c.exId);
                if (path) {
                    const p = cycleTruckAt(it.cycle.c, it.cycle.i, T, path, K_SPACING);
                    return { x: p.x, y: p.y, ang: headingOf(p), load: p.load, phase: p.phase };
                }
            }
            // máy xúc / khoan / gạt đứng yên: quay mặt về lòng moong
            return { x: it.at.x, y: it.at.y, ang: Math.atan2(400 - it.at.y, 615 - it.at.x), load: 0, phase: null };
        };

        const frame = () => {
            const T = simTime();
            const { snap: sn, selId, titleOf: titles } = live.current;
            let selPos: THREE.Vector3 | null = null;
            const camRight = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
            markers.forEach((m) => {
                const p = placedOf(m.item, T);
                const gy = groundY(p.x, p.y);
                m.obj.position.set(p.x, gy, p.y);
                m.obj.rotation.y = -p.ang;
                // ảnh gốc quay mặt sang TRÁI: thiết bị đi về phía phải màn hình thì lật ảnh
                const dir = Math.cos(p.ang) * camRight.x + Math.sin(p.ang) * camRight.z;
                if (Math.abs(dir) > 0.06) m.sprite.scale.x = (dir > 0 ? -1 : 1) * Math.abs(m.sprite.scale.x);
                const phase = p.phase === 'running' ? 'running' : sn.phase[m.id] ?? p.phase;
                const color = m.item.d.group === 'truck' ? (phase ? PHASE_COLOR[phase as Phase] : ACT.haul) : GROUP_COLOR[m.item.d.group];
                m.paint.forEach((x) => x.color.set(color));
                const sel = m.id === selId;
                const hovered = m.id === live.current.hoverId;
                const grp = m.item.d.group;
                // chỉ hiện số xe, thật nhỏ trên đầu thiết bị (xe tải chỉ khi camera đủ gần cho đỡ rối); đang chọn / rê chuột thì nhãn viên thuốc rõ hơn
                const dist = camera.position.distanceTo(m.obj.position);
                const wantLabel = sel || hovered || grp !== 'truck' || dist < 900;
                if (wantLabel) {
                    const text = titles.get(m.id) ?? m.id;
                    const big = sel || hovered;
                    const key = `${big ? 'b' : 't'}|${color}|${sel}|${text}`;
                    const build = () => (big ? labelSprite(text, color, sel) : tinySprite(text, color));
                    if (!m.label || m.label.userData.key !== key) {
                        if (m.label) dropLabelSprite(m.label);
                        m.label = build();
                        m.label.userData.key = key;
                        m.label.position.set(0, m.h + 3, 0);
                        m.obj.add(m.label);
                    }
                } else if (m.label) {
                    dropLabelSprite(m.label);
                    m.label = undefined;
                }
                if (sel) selPos = m.obj.position;
            });
            if (selPos) {
                const sp = selPos as THREE.Vector3;
                ring.visible = beacon.visible = true;
                ring.position.set(sp.x, sp.y + 1.5, sp.z);
                beacon.position.set(sp.x, sp.y + 45, sp.z);
            } else ring.visible = beacon.visible = false;
            const gm = goalId ? markers.get(goalId) : undefined;
            if (gm) {
                const goal = gm.obj.position;
                const before = controls.target.clone();
                controls.target.lerp(goal, 0.1);
                camera.position.add(controls.target.clone().sub(before)); // camera dời theo, giữ nguyên góc và khoảng cách
                if (controls.target.distanceTo(goal) < 2) goalId = null;
            }
            // giới hạn dời tâm nhìn: cho vượt mép bản đồ một đoạn (có địa hình mở rộng) để kéo bản đồ lùi sang góc mình muốn
            const PAN_MARGIN = 520;
            const tx = Math.min(TWIN_W + PAN_MARGIN, Math.max(-PAN_MARGIN, controls.target.x));
            const tz = Math.min(TWIN_H + PAN_MARGIN, Math.max(-PAN_MARGIN, controls.target.z));
            if (tx !== controls.target.x || tz !== controls.target.z) {
                camera.position.x += tx - controls.target.x;
                camera.position.z += tz - controls.target.z;
                controls.target.x = tx;
                controls.target.z = tz;
            }
            controls.update();
            renderer.render(scene, camera);
        };
        renderer.setAnimationLoop(frame);

        // chọn thiết bị khi bấm (không tính khi vừa kéo xoay)
        const ray = new THREE.Raycaster();
        let down: { x: number; y: number } | null = null;
        const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY });
        const onUp = (e: PointerEvent) => {
            if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
            const r = renderer.domElement.getBoundingClientRect();
            ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
            const hit = ray.intersectObjects(group.children, true)[0];
            const id = hit?.object.userData.id as string | undefined;
            if (id) live.current.select(id);
        };
        // rê chuột: thiết bị dưới con trỏ (đo ~15 lần/giây, bỏ qua khi đang kéo xoay) → thẻ thông tin nổi
        let lastHover = 0;
        const onMove = (e: PointerEvent) => {
            if (e.buttons !== 0) return;
            const now = performance.now();
            if (now - lastHover < 70) return;
            lastHover = now;
            const r = renderer.domElement.getBoundingClientRect();
            ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
            const id = (ray.intersectObjects(group.children, true)[0]?.object.userData.id as string | undefined) ?? null;
            live.current.hoverId = id;
            renderer.domElement.style.cursor = id ? 'pointer' : '';
            live.current.onHover?.(id, e.clientX, e.clientY);
        };
        const onLeave = () => {
            live.current.hoverId = null;
            live.current.onHover?.(null, 0, 0);
        };
        renderer.domElement.addEventListener('pointerdown', onDown);
        renderer.domElement.addEventListener('pointerup', onUp);
        renderer.domElement.addEventListener('pointermove', onMove);
        renderer.domElement.addEventListener('pointerleave', onLeave);

        const resize = () => {
            const w = el.clientWidth || 1;
            const h = el.clientHeight || 1;
            renderer.setSize(w, h, false);
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
        };
        const ro = new ResizeObserver(resize);
        ro.observe(el);
        resize();

        api.current = { rebuildTerrainY: () => { rebuildTerrainY(); rebuildOuterY(); rebuildRoadY(); }, syncMarkers, resetView, pinView, setHeat, showHeat };
        setHeat(heatUrlRef.current);
        showHeat(heatOnRef.current);
        // bay camera tới thiết bị vừa được chọn (từ danh sách bên trái hoặc bấm trên bản đồ)
        let lastSel: string | null = live.current.selId; // lúc mở 3D không tự bay tới thiết bị đang chọn sẵn
        const watchSel = window.setInterval(() => {
            const id = live.current.selId;
            if (id === lastSel) return;
            lastSel = id;
            const m = id ? markers.get(id) : undefined;
            if (m) goalId = id;
        }, 200);

        return () => {
            window.clearInterval(watchSel);
            cancelSat();
            cancelOuter();
            ogeo.dispose();
            rgeo.dispose();
            roadMat.dispose();
            outerMat.dispose();
            outerTex?.dispose();
            ro.disconnect();
            renderer.setAnimationLoop(null);
            renderer.domElement.removeEventListener('pointerdown', onDown);
            renderer.domElement.removeEventListener('pointerup', onUp);
            renderer.domElement.removeEventListener('pointermove', onMove);
            renderer.domElement.removeEventListener('pointerleave', onLeave);
            controls.dispose();
            markers.forEach(disposeMarker);
            ring.geometry.dispose();
            (ring.material as THREE.Material).dispose();
            beacon.geometry.dispose();
            (beacon.material as THREE.Material).dispose();
            geo.dispose();
            terrainMat.dispose();
            heatMat.dispose();
            heatTex?.dispose();
            labelCache.forEach((t) => t.dispose());
            labelCache.clear();
            texCache.forEach((t) => t.dispose());
            texCache.clear();
            haloGeo.forEach((g) => g.dispose());
            haloGeo.clear();
            tex?.dispose();
            renderer.dispose();
            renderer.domElement.remove();
            api.current = null;
        };
    }, []);

    useEffect(() => api.current?.syncMarkers(), [plan]);
    useEffect(() => api.current?.rebuildTerrainY(), [exIdx]);
    useEffect(() => api.current?.setHeat(heatUrl), [heatUrl]);
    useEffect(() => api.current?.showHeat(heatOn), [heatOn]);

    const btn = { height: 26, px: 1, borderRadius: '6px', border: '1px solid rgba(56,189,248,.5)', color: '#e0f2fe', fontSize: 11, fontWeight: 700, cursor: 'pointer', fontFamily: MONO, '&:hover': { bgcolor: 'rgba(14,165,233,.35)' } } as const;
    const hostMode = !!controlsHost;
    const off = hostMode ? 'transparent' : 'rgba(6,16,28,.82)'; // trên thanh nút dưới bản đồ: nền trong suốt
    const controls = (
                <Box sx={{ ...(hostMode ? {} : { position: 'absolute', top: 8, right: rightInset, zIndex: 2 }), display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    <Typography sx={{ fontFamily: MONO, fontSize: 10, color: 'rgba(226,232,240,.8)', mr: 0.5, textShadow: '0 1px 2px #000' }}>Độ cao</Typography>
                    {EXAGGERATIONS.map((v, i) => (
                        <Box key={v} component="button" type="button" title={`Phóng đại độ cao ×${v}`} onClick={() => setExIdx(i)} sx={{ ...btn, bgcolor: i === exIdx ? 'rgba(14,165,233,.4)' : off }}>
                            ×{v}
                        </Box>
                    ))}
                    <Box component="button" type="button" title="Bật/tắt bản đồ nhiệt (mật độ máy, xe) trên mặt đất" aria-pressed={heatOn} onClick={() => setHeatOn((v) => !v)} sx={{ ...btn, bgcolor: heatOn ? 'rgba(14,165,233,.4)' : off }}>
                        Nhiệt
                    </Box>
                    <Box component="button" type="button" title="Về góc nhìn ban đầu" onClick={() => api.current?.resetView()} sx={{ ...btn, bgcolor: off }}>
                        Góc nhìn gốc
                    </Box>
<Box component="button" type="button" title="Ghim góc nhìn hiện tại làm góc mặc định (nhớ trên máy này); nút Góc nhìn gốc sẽ quay về góc đã ghim" onClick={() => { api.current?.pinView(); setPinMsg(true); window.setTimeout(() => setPinMsg(false), 1600); }} sx={{ ...btn, bgcolor: off }}>                        {pinMsg ? 'Đã ghim ✓' : 'Ghim góc'}                    </Box>
                </Box>
    );
    return (
        <Box ref={host} sx={{ position: 'absolute', inset: 0, zIndex: 1, overflow: 'hidden', bgcolor: '#0b1118' }}>
                                    {controlsHost ? createPortal(controls, controlsHost) : controls}
            {status === 'loading' && (
                <Typography sx={{ position: 'absolute', top: 44, left: '50%', transform: 'translateX(-50%)', zIndex: 2, fontFamily: MONO, fontSize: 12, color: '#e0f2fe', bgcolor: 'rgba(6,16,28,.82)', px: 1.5, py: 0.5, borderRadius: '6px' }}>
                    Đang tải ảnh vệ tinh…
                </Typography>
            )}
            {(status === 'fail' || status === 'partial') && (
                <Typography sx={{ position: 'absolute', top: 44, left: '50%', transform: 'translateX(-50%)', zIndex: 2, fontFamily: MONO, fontSize: 12, color: '#fde68a', bgcolor: 'rgba(6,16,28,.82)', px: 1.5, py: 0.5, borderRadius: '6px' }}>
                    {status === 'fail' ? 'Không tải được ảnh vệ tinh (kiểm tra mạng tới server.arcgisonline.com) — hiện địa hình không có ảnh' : 'Một số gạch ảnh vệ tinh chưa tải được'}
                </Typography>
            )}
            <Typography sx={{ position: 'absolute', left: 8, bottom: 16 + bottomInset + (hostMode ? 34 : 0), zIndex: 2, maxWidth: '55%', fontFamily: MONO, fontSize: 9, lineHeight: 1.25, color: 'rgba(253,230,138,.9)', textShadow: '0 1px 3px #000', pointerEvents: 'none' }}>
                Địa hình ƯỚC LƯỢNG (nền SRTM 2000 + lòng moong dựng bậc thang), không phải số đo trắc địa · kéo chuột để xoay, lăn để phóng/thu, chuột phải để dời · bấm thiết bị để chọn
            </Typography>
            <Typography sx={{ position: 'absolute', left: 8, bottom: 4 + bottomInset + (hostMode ? 34 : 0), zIndex: 2, maxWidth: '55%', fontFamily: MONO, fontSize: 9, lineHeight: 1.25, color: 'rgba(229,231,235,.8)', textShadow: '0 1px 3px #000', pointerEvents: 'none' }}>
                {TWIN_ATTRIBUTION}
            </Typography>
        </Box>
    );
}

/** Góc hướng đi (rad, hệ màn hình: x phải, y xuống) suy từ hình xe (flip + độ nghiêng) của mô phỏng 2D. */
function headingOf(p: Placed): number {
    const a = (p.ang * Math.PI) / 180;
    return p.flip ? a + Math.PI : a;
}
