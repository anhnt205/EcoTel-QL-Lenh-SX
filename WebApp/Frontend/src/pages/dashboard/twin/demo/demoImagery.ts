// Nền ảnh vệ tinh độ nét cao cho cảnh demo v2: ghép các "gạch" Esri World Imagery (web-mercator, zoom 17 ≈ 1,1 m/px) phủ vùng khai trường.
// Cùng nguồn với bản đồ Digital Twin thiết bị thật (twinTiles.ts), nên phải ghi nguồn như TWIN_ATTRIBUTION.
// Mỗi đỉnh địa hình (x, z mét trong cảnh) → kinh/vĩ độ → pixel web-mercator → UV của tấm ghép; không giả định lưới UTM song song với lưới gạch.
import { worldToLonLat } from './demoModel';
import { tileUrl } from '../twinTiles';

export const IMAGERY_ZOOM = 17;
const TILE = 256;

/** kinh/vĩ độ → pixel web-mercator toàn cầu tại zoom z */
export function mercatorPx(lon: number, lat: number, z: number): [number, number] {
    const n = TILE * 2 ** z;
    const s = Math.sin((lat * Math.PI) / 180);
    return [((lon + 180) / 360) * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
}

export interface Region {
    x0: number;
    z0: number;
    x1: number;
    z1: number;
}
export interface MosaicPlan {
    z: number;
    /** góc trên-trái của tấm ghép (pixel toàn cầu) và kích thước (px) */
    px0: number;
    py0: number;
    w: number;
    h: number;
    tx0: number;
    ty0: number;
    cols: number;
    rows: number;
}

/** Tấm ghép gạch nhỏ nhất phủ vùng (kể cả khi lưới UTM nghiêng so với lưới mercator). */
export function planMosaic(r: Region, z: number = IMAGERY_ZOOM): MosaicPlan {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, zz] of [[r.x0, r.z0], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z1]] as [number, number][]) {
        const [lon, lat] = worldToLonLat(x, zz);
        const [px, py] = mercatorPx(lon, lat, z);
        minX = Math.min(minX, px);
        minY = Math.min(minY, py);
        maxX = Math.max(maxX, px);
        maxY = Math.max(maxY, py);
    }
    const tx0 = Math.floor(minX / TILE);
    const ty0 = Math.floor(minY / TILE);
    const tx1 = Math.floor(maxX / TILE);
    const ty1 = Math.floor(maxY / TILE);
    const cols = tx1 - tx0 + 1;
    const rows = ty1 - ty0 + 1;
    return { z, px0: tx0 * TILE, py0: ty0 * TILE, w: cols * TILE, h: rows * TILE, tx0, ty0, cols, rows };
}

/** UV (gốc dưới-trái, như THREE.Texture) của điểm (x, z) mét trong cảnh trên tấm ghép. */
export function mosaicUV(p: MosaicPlan, x: number, z: number): [number, number] {
    const [lon, lat] = worldToLonLat(x, z);
    const [px, py] = mercatorPx(lon, lat, p.z);
    return [(px - p.px0) / p.w, 1 - (py - p.py0) / p.h];
}

export interface Mosaic {
    canvas: HTMLCanvasElement;
    plan: MosaicPlan;
    loaded: number;
    total: number;
}

/** Nạp các gạch (song song có giới hạn) vào một canvas. Trả null nếu quá nhiều gạch lỗi (mất mạng / bị chặn) → dùng ảnh Sentinel thay thế. */
export async function loadMosaic(r: Region, isCancelled: () => boolean, z: number = IMAGERY_ZOOM): Promise<Mosaic | null> {
    const plan = planMosaic(r, z);
    const total = plan.cols * plan.rows;
    if (total > 400) return null;
    const canvas = document.createElement('canvas');
    canvas.width = plan.w;
    canvas.height = plan.h;
    const g = canvas.getContext('2d');
    if (!g) return null;
    g.fillStyle = '#3b3f38';
    g.fillRect(0, 0, plan.w, plan.h);
    const jobs: [number, number][] = [];
    for (let j = 0; j < plan.rows; j++) for (let i = 0; i < plan.cols; i++) jobs.push([i, j]);
    let loaded = 0;
    let next = 0;
    const worker = async () => {
        while (next < jobs.length && !isCancelled()) {
            const [i, j] = jobs[next++];
            // mỗi gạch thử tối đa 2 lần, mỗi lần quá 12 s thì bỏ (không để một gạch treo làm đứng cả hàng đợi)
            for (let attempt = 0; attempt < 2; attempt++) {
                const ok = await new Promise<boolean>((done) => {
                    const im = new Image();
                    const timer = setTimeout(() => {
                        im.onload = null;
                        im.onerror = null;
                        im.src = '';
                        done(false);
                    }, 12000);
                    im.crossOrigin = 'anonymous';
                    im.onload = () => {
                        clearTimeout(timer);
                        g.drawImage(im, i * TILE, j * TILE, TILE, TILE);
                        done(true);
                    };
                    im.onerror = () => {
                        clearTimeout(timer);
                        done(false);
                    };
                    im.src = tileUrl(plan.z, plan.tx0 + i, plan.ty0 + j);
                });
                if (ok) {
                    loaded++;
                    break;
                }
                if (isCancelled()) return;
            }
        }
    };
    await Promise.all(Array.from({ length: 8 }, worker));
    console.info('[demoImagery]', { loaded, total, cancelled: isCancelled() });
    if (isCancelled() || loaded < total * 0.7) return null;
    return { canvas, plan, loaded, total };
}
