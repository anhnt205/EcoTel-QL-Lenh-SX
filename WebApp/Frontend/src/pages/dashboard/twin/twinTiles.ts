// NỀN bản đồ Digital Twin: ảnh vệ tinh Esri World Imagery của moong than Cao Sơn (Cẩm Phả, Quảng Ninh), ghép từ các "gạch" web-mercator.
// Toàn bộ bản đồ dùng một hệ toạ độ "cơ sở" (px): 1 px cơ sở = 1 px gạch ở zoom 16 (≈ 2,1 m ở vĩ độ 21°), gốc (0,0) là góc trên trái của vùng hiển thị,
// rộng TWIN_W × cao TWIN_H. Đường, điểm xúc, xe… đều theo toạ độ này; chỉ lớp nền đổi mức zoom gạch theo mức phóng của người xem (zoom gạch thật = 14…18).
// Thuần hàm để kiểm thử. Nguồn ảnh: https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery — bản đồ phải ghi nguồn (xem TWIN_ATTRIBUTION).
export const TILE_Z0 = 16;
/** Toạ độ gạch (dạng thập phân, zoom 16) của góc trên trái vùng hiển thị — đặt sao cho tâm moong Cao Sơn (≈ 21,038°N 107,308°E) nằm giữa ảnh. */
export const TILE_OX = 52300.614;
export const TILE_OY = 28847.19;
/** Mức zoom gạch nhỏ nhất luôn được nạp làm nền (không bao giờ trống khi gạch chi tiết chưa tải xong) và lớn nhất (Esri có tới 19, nhưng 18 là đủ nét). */
export const TILE_BASE_Z = 15;
export const TILE_MAX_Z = 18;
export const TILE_PX = 256;

export const TWIN_ATTRIBUTION = 'Ảnh vệ tinh: Esri World Imagery (Maxar, Earthstar Geographics, USDA FSA, USGS, Aerogrid, IGN, IGP, UPR-EGP và cộng đồng GIS)';

export const tileUrl = (z: number, x: number, y: number) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;

export interface TileRef {
    key: string;
    z: number;
    x: number;
    y: number;
    /** góc trên trái và cạnh của gạch, theo px cơ sở */
    bx: number;
    by: number;
    size: number;
}

const tileRef = (z: number, x: number, y: number): TileRef => {
    const f = 2 ** (z - TILE_Z0);
    return { key: `${z}/${x}/${y}`, z, x, y, bx: (x / f - TILE_OX) * TILE_PX, by: (y / f - TILE_OY) * TILE_PX, size: TILE_PX / f };
};

/** Mức zoom gạch cho mức phóng hiện tại: `sz` = px màn hình / px cơ sở. Chọn mức để 1 px gạch ≈ 1 px màn hình (hơi dư độ nét). */
export function tileZoomFor(sz: number): number {
    const z = Math.ceil(TILE_Z0 + Math.log2(Math.max(sz, 1e-3)) - 0.2);
    return Math.min(TILE_MAX_Z, Math.max(TILE_BASE_Z, z));
}

/** Các gạch ở zoom `z` phủ hình chữ nhật [x0, x1] × [y0, y1] (px cơ sở). Giới hạn cứng để không bao giờ nạp quá nhiều gạch. */
export function tilesCovering(z: number, x0: number, y0: number, x1: number, y1: number, max = 60): TileRef[] {
    const f = 2 ** (z - TILE_Z0);
    const tx0 = Math.floor((TILE_OX + x0 / TILE_PX) * f);
    const tx1 = Math.floor((TILE_OX + x1 / TILE_PX) * f);
    const ty0 = Math.floor((TILE_OY + y0 / TILE_PX) * f);
    const ty1 = Math.floor((TILE_OY + y1 / TILE_PX) * f);
    const out: TileRef[] = [];
    for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) if (out.length < max) out.push(tileRef(z, x, y));
    return out;
}
