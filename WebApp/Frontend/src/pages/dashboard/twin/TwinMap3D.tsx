// Bản đồ 3D moong Cao Sơn (three.js): địa hình dựng ở twinTerrain.ts (SRTM + lòng moong bậc thang ước lượng), phủ ảnh vệ tinh Esri,
// thiết bị đặt đúng vị trí đang mô phỏng (cùng nguồn với bản đồ 2D: twin.plan + twinSim). Tải theo yêu cầu (React.lazy) nên không làm nặng màn tổng quan.
import { Box, Typography } from '@mui/material';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ACT, PHASE_COLOR } from './TwinMap';
import { TileRef, tileUrl, tilesCovering, TWIN_ATTRIBUTION } from './twinTiles';
import { TWIN_H, TWIN_W } from './twinLayout';
import { cyclePath, cycleTruckAt, Phase, Placed, runTruckAt, simTime } from './twinSim';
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
const SKY = 0x0b1118;

const GROUP_COLOR: Record<string, string> = { excavator: ACT.load, drill: ACT.drill, dozer: '#fb923c', truck: ACT.haul };

function labelSprite(text: string, color: string): THREE.Sprite {
    const c = document.createElement('canvas');
    c.width = 384;
    c.height = 64;
    const g = c.getContext('2d')!;
    g.font = 'bold 30px monospace';
    const w = Math.min(372, g.measureText(text).width + 24);
    g.fillStyle = 'rgba(6,16,28,.88)';
    g.strokeStyle = color;
    g.lineWidth = 3;
    g.beginPath();
    g.roundRect((384 - w) / 2, 6, w, 52, 10);
    g.fill();
    g.stroke();
    g.fillStyle = '#f1f5f9';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 192, 33);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, sizeAttenuation: false });
    const s = new THREE.Sprite(m);
    s.scale.set(0.2, 0.2 / 6, 1);
    s.center.set(0.5, 0);
    s.renderOrder = 10;
    return s;
}

interface Marker {
    id: string;
    item: TwinItem;
    obj: THREE.Group;
    paint: THREE.MeshLambertMaterial[]; // phần tô màu theo trạng thái
    load?: THREE.Mesh; // hàng trong thùng xe tải
    label?: THREE.Sprite;
    labelText?: string;
}

const mat = (color: string | number) => new THREE.MeshLambertMaterial({ color });

/** Hình khối đơn giản của từng loại thiết bị (đơn vị = px cơ sở; làm to hơn thật để nhìn thấy ở toàn cảnh), mũi xe hướng +x. */
function buildModel(group: string): { obj: THREE.Group; paint: THREE.MeshLambertMaterial[]; load?: THREE.Mesh } {
    const obj = new THREE.Group();
    const body = mat('#ffffff');
    const dark = mat('#1f2937');
    const paint = [body];
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rz = 0) => {
        const me = new THREE.Mesh(geo, m);
        me.position.set(x, y, z);
        me.rotation.z = rz;
        obj.add(me);
        return me;
    };
    let load: THREE.Mesh | undefined;
    if (group === 'truck') {
        add(new THREE.BoxGeometry(18, 2.4, 8.4), dark, 0, 1.4, 0); // khung gầm
        add(new THREE.BoxGeometry(12, 4.2, 8.2), body, -2.4, 4.6, 0); // thùng
        add(new THREE.BoxGeometry(5, 4.6, 7.4), mat('#e5e7eb'), 6.4, 4, 0); // cabin
        load = add(new THREE.BoxGeometry(10.4, 1, 7), mat('#3b2f26'), -2.4, 7.2, 0); // hàng (đất đá)
        for (const x of [-5.5, 5.5]) for (const z of [-4.5, 4.5]) add(new THREE.BoxGeometry(3.2, 3.2, 1.6), dark, x, 1.6, z);
    } else if (group === 'excavator') {
        add(new THREE.BoxGeometry(17, 2.6, 11), dark, 0, 1.3, 0); // xích
        add(new THREE.BoxGeometry(11, 5, 9), body, -1, 5.1, 0); // thân
        add(new THREE.BoxGeometry(4.5, 4.2, 5), mat('#cbd5e1'), 3.4, 8.4, -1.6); // cabin
        add(new THREE.BoxGeometry(13, 1.8, 2), body, 10, 9.2, 0, 0.35); // cần
        add(new THREE.BoxGeometry(2, 6, 5), dark, 16, 5.2, 0, 0); // gầu
    } else if (group === 'drill') {
        add(new THREE.BoxGeometry(12, 2, 9), dark, 0, 1, 0);
        add(new THREE.BoxGeometry(8, 3, 7), body, 0, 3.5, 0);
        add(new THREE.BoxGeometry(2.4, 24, 2.4), mat('#94a3b8'), 3.2, 14, 0); // tháp khoan
    } else {
        add(new THREE.BoxGeometry(13, 2.2, 8), dark, 0, 1.1, 0);
        add(new THREE.BoxGeometry(8, 4.4, 6.5), body, -1.4, 4.2, 0);
        add(new THREE.BoxGeometry(2, 4.6, 9.6), dark, 7, 3.2, 0); // lưỡi ủi
    }
    return { obj, paint, load };
}

/** Ghép gạch ảnh vệ tinh Esri thành một ảnh phủ toàn bản đồ. Gạch lỗi → để trống (vẫn còn màu nền theo độ cao). */
function loadSatellite(onDone: (c: HTMLCanvasElement, ok: number, total: number) => void): () => void {
    const tiles = tilesCovering(TEX_Z, 0, 0, TWIN_W, TWIN_H, 400);
    const cv = document.createElement('canvas');
    cv.width = Math.round(TWIN_W * TEX_SCALE);
    cv.height = Math.round(TWIN_H * TEX_SCALE);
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
            g.drawImage(im, t.bx * TEX_SCALE, t.by * TEX_SCALE, t.size * TEX_SCALE + 0.6, t.size * TEX_SCALE + 0.6);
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

export default function TwinMap3D({ twin, rightInset = 8 }: { twin: TwinState; /** px chừa bên phải cho nút điều khiển (khi bảng thông tin nổi che góc phải) */ rightInset?: number }) {
    const host = useRef<HTMLDivElement>(null);
    const [exIdx, setExIdx] = useState(1);
    const [status, setStatus] = useState<'loading' | 'ok' | 'partial' | 'fail'>('loading');
    const { plan, selected, select, all } = twin;
    const snap = useSimSnapshot(plan);
    const paths = useMemo(() => new Map(plan.cycles.map((c) => [c.exId, cyclePath(c, K_SPACING)])), [plan]);
    const titleOf = useMemo(() => new Map(all.map((d) => [d.id, deviceTitle(d)])), [all]);

    // trạng thái mới nhất cho vòng khung hình / sự kiện (đọc qua ref để không phải dựng lại cảnh)
    const live = useRef({ plan, snap, paths, selId: selected?.id ?? null as string | null, select, ex: EXAGGERATIONS[1], titleOf });
    live.current.plan = plan;
    live.current.snap = snap;
    live.current.paths = paths;
    live.current.selId = selected?.id ?? null;
    live.current.select = select;
    live.current.ex = EXAGGERATIONS[exIdx];
    live.current.titleOf = titleOf;

    const api = useRef<{ rebuildTerrainY: () => void; syncMarkers: () => void; resetView: () => void } | null>(null);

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
        const camera = new THREE.PerspectiveCamera(45, 1, 2, 9000);
        scene.add(new THREE.HemisphereLight(0xffffff, 0x6b7280, 1.05));
        const sun = new THREE.DirectionalLight(0xfff4e0, 0.55);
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

        const groundY = (x: number, z: number) => yOf(heightAt(grid, x, z));

        // ảnh vệ tinh
        let tex: THREE.CanvasTexture | null = null;
        const cancelSat = loadSatellite((cv, ok, total) => {
            if (ok === 0) {
                setStatus('fail');
                return;
            }
            tex = new THREE.CanvasTexture(cv);
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
            terrainMat.map = tex;
            terrainMat.color.set(0xffffff);
            terrainMat.needsUpdate = true;
            setStatus(ok === total ? 'ok' : 'partial');
        });

        // điều khiển camera
        const controls = new OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;
        controls.maxPolarAngle = Math.PI * 0.48;
        controls.minDistance = 30;
        controls.maxDistance = 3200;
        const resetView = () => {
            controls.target.set(TWIN_W * 0.5, groundY(620, 400) * 0.5, TWIN_H * 0.48);
            camera.position.set(TWIN_W * 0.5, 1050, TWIN_H * 0.48 + 560);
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
                if ((o as THREE.Mesh).isMesh) {
                    const me = o as THREE.Mesh;
                    me.geometry.dispose();
                    (Array.isArray(me.material) ? me.material : [me.material]).forEach((x) => x.dispose());
                }
            });
            if (m.label) {
                m.obj.remove(m.label);
                (m.label.material as THREE.SpriteMaterial).map?.dispose();
                m.label.material.dispose();
            }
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
                const { obj, paint, load } = buildModel(it.d.group);
                obj.userData.id = it.d.id;
                obj.traverse((o) => (o.userData.id = it.d.id));
                group.add(obj);
                markers.set(it.d.id, { id: it.d.id, item: it, obj, paint, load });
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
            markers.forEach((m) => {
                const p = placedOf(m.item, T);
                const gy = groundY(p.x, p.y);
                m.obj.position.set(p.x, gy, p.y);
                m.obj.rotation.y = -p.ang;
                const phase = p.phase === 'running' ? 'running' : sn.phase[m.id] ?? p.phase;
                const color = m.item.d.group === 'truck' ? (phase ? PHASE_COLOR[phase as Phase] : ACT.haul) : GROUP_COLOR[m.item.d.group];
                m.paint.forEach((x) => x.color.set(color));
                if (m.load) {
                    const l = Math.max(0.01, p.load);
                    m.load.scale.y = l * 3.4;
                    m.load.position.y = 5.6 + l * 1.7;
                    m.load.visible = p.load > 0.03;
                }
                const sel = m.id === selId;
                const wantLabel = sel || m.item.d.group === 'excavator';
                if (wantLabel) {
                    const text = titles.get(m.id) ?? m.id;
                    if (!m.label || m.labelText !== text || (m.label.userData.sel !== sel)) {
                        if (m.label) {
                            m.obj.remove(m.label);
                            (m.label.material as THREE.SpriteMaterial).map?.dispose();
                            m.label.material.dispose();
                        }
                        m.label = labelSprite(text, sel ? '#22d3ee' : '#64748b');
                        m.label.userData.sel = sel;
                        m.labelText = text;
                        m.label.position.set(0, m.item.d.group === 'drill' ? 30 : 17, 0);
                        m.obj.add(m.label);
                    }
                } else if (m.label) {
                    m.obj.remove(m.label);
                    (m.label.material as THREE.SpriteMaterial).map?.dispose();
                    m.label.material.dispose();
                    m.label = undefined;
                    m.labelText = undefined;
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
        renderer.domElement.addEventListener('pointerdown', onDown);
        renderer.domElement.addEventListener('pointerup', onUp);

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

        api.current = { rebuildTerrainY, syncMarkers, resetView };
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
            ro.disconnect();
            renderer.setAnimationLoop(null);
            renderer.domElement.removeEventListener('pointerdown', onDown);
            renderer.domElement.removeEventListener('pointerup', onUp);
            controls.dispose();
            markers.forEach(disposeMarker);
            ring.geometry.dispose();
            (ring.material as THREE.Material).dispose();
            beacon.geometry.dispose();
            (beacon.material as THREE.Material).dispose();
            geo.dispose();
            terrainMat.dispose();
            tex?.dispose();
            renderer.dispose();
            renderer.domElement.remove();
            api.current = null;
        };
    }, []);

    useEffect(() => api.current?.syncMarkers(), [plan]);
    useEffect(() => api.current?.rebuildTerrainY(), [exIdx]);

    const btn = { height: 26, px: 1, borderRadius: '6px', border: '1px solid rgba(56,189,248,.5)', color: '#e0f2fe', fontSize: 11, fontWeight: 700, cursor: 'pointer', fontFamily: MONO, '&:hover': { bgcolor: 'rgba(14,165,233,.35)' } } as const;
    return (
        <Box ref={host} sx={{ position: 'absolute', inset: 0, zIndex: 1, overflow: 'hidden', bgcolor: '#0b1118' }}>
            <Box sx={{ position: 'absolute', top: 8, right: rightInset, zIndex: 2, display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <Typography sx={{ fontFamily: MONO, fontSize: 10, color: 'rgba(226,232,240,.8)', mr: 0.5, textShadow: '0 1px 2px #000' }}>Độ cao</Typography>
                {EXAGGERATIONS.map((v, i) => (
                    <Box key={v} component="button" type="button" title={`Phóng đại độ cao ×${v}`} onClick={() => setExIdx(i)} sx={{ ...btn, bgcolor: i === exIdx ? 'rgba(14,165,233,.55)' : 'rgba(6,16,28,.82)' }}>
                        ×{v}
                    </Box>
                ))}
                <Box component="button" type="button" title="Về góc nhìn ban đầu" onClick={() => api.current?.resetView()} sx={{ ...btn, bgcolor: 'rgba(6,16,28,.82)' }}>
                    Góc nhìn gốc
                </Box>
            </Box>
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
            <Typography sx={{ position: 'absolute', left: 8, bottom: 16, zIndex: 2, maxWidth: '55%', fontFamily: MONO, fontSize: 9, lineHeight: 1.25, color: 'rgba(253,230,138,.9)', textShadow: '0 1px 3px #000', pointerEvents: 'none' }}>
                Địa hình ƯỚC LƯỢNG (nền SRTM 2000 + lòng moong dựng bậc thang), không phải số đo trắc địa · kéo chuột để xoay, lăn để phóng/thu, chuột phải để dời · bấm thiết bị để chọn
            </Typography>
            <Typography sx={{ position: 'absolute', left: 8, bottom: 4, zIndex: 2, maxWidth: '55%', fontFamily: MONO, fontSize: 9, lineHeight: 1.25, color: 'rgba(229,231,235,.8)', textShadow: '0 1px 3px #000', pointerEvents: 'none' }}>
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
