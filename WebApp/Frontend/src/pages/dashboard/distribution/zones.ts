// MODULE 1/5 — DỮ LIỆU HÌNH HỌC của bản đồ phân bố: các khu trên ảnh mô hình mỏ, chỗ đặt chip đơn vị, khu phụ.
// Chỉ có hằng số, không có logic. Muốn thêm/di chuyển khu hay chỉnh chỗ đặt chip → sửa ở đây, các module khác tự theo.
// Cách dựng học từ QL-TAISAN (BanDoPhanBo): ảnh nền /image/phan-bo-nen.jpg + lớp dữ liệu /image/phan-bo-lop.png
// (kênh R = mã khu, G = vân đất đá, B = độ phủ) để tô bản đồ nhiệt thẳng lên mặt đất từng khu. Cả hai ảnh cùng cỡ IMG_W × IMG_H.

export const IMG_W = 1452;
export const IMG_H = 827;
export const ANH_NEN = '/image/phan-bo-nen.jpg';
export const ANH_LOP = '/image/phan-bo-lop.png';
/** Ảnh nền nối dài EXT_MAX mỗi bên (phan-bo-nen.jpg lật gương, mờ dần, tối dần) để bản đồ giãn kín khung rộng; ảnh gốc nằm ở x = 0..IMG_W. */
export const ANH_RONG = '/image/phan-bo-nen-rong.jpg';
export const EXT_MAX = 700;
/** Mã "đường vận chuyển" trong lớp dữ liệu (không phải một khu). */
export const MA_DUONG = 8;

/** Chip một đơn vị đặt trên mặt đất của khu: kích thước theo toạ độ ảnh. */
export const CHIP_W = 112;
export const CHIP_H = 36;
export const CHIP_GAP = 8;

/**
 * Ô đặt chip đơn vị trong khu: chip đầu tiên có TÂM tại (x, y); các chip sau xếp lưới sang phải (dx) rồi xuống hàng (dy), mỗi hàng
 * `cols` chip. Đơn vị mới phát sinh cứ xếp tiếp theo lưới này nên không cần sửa mã khi thêm đơn vị.
 */
export interface SlotGrid {
    x: number;
    y: number;
    dx: number;
    dy: number;
    cols: number;
}

export interface ZoneDef {
    id: string;
    /** Mã khu trong kênh R của phan-bo-lop.png (R = ma × 28). */
    ma: number;
    ten: string;
    mau: string;
    /** Khớp với mã/tên đơn vị đã bỏ dấu, viết thường. Khu Khai thác xử lý riêng theo số (xem layout.ts: zoneOfDept). */
    khop: RegExp;
    /** Viền khu (toạ độ ảnh, dạng points của SVG). */
    vien: string;
    /** Điểm nóng: [x, y, bán kính] quanh chỗ máy đứng (vòng nhiệt dẹt vì mặt đất nhìn chéo). */
    nong: number[][];
    /** Ô nhãn tổng của khu: tâm ngang, cạnh dưới, rộng tối thiểu. */
    nhan: { giua: number; day: number; rong: number };
    /** Điểm cắm của đường nối nhãn. */
    cam: number[];
    /** Chỗ đặt chip các đơn vị của khu. */
    cho: SlotGrid;
    /** Tấm nền [x, y, rộng, cao] che nhãn tên khu vẽ sẵn trong ảnh (khi không đặt thẻ tổng đè lên được); chip đơn vị nằm trên tấm này. */
    plate?: number[];
}

const NEVER = /(?!)/;

export const ZONES: ZoneDef[] = [
    {
        id: 'khoan', ma: 1, ten: 'KHOAN', mau: '#2fd8ff', khop: /^ctk$|khoan/,
        vien: '35,300 57,278 122,230 140,225 176,227 182,225 200,207 206,205 287,205 293,210 306,245 311,250 342,252 354,255 374,268 382,275 383,279 377,286 350,301 330,323 320,328 213,349 165,355 153,356 135,351 124,345 99,323 88,319 54,314 39,306',
        nong: [[155, 292, 60], [218, 336, 60], [284, 306, 60]],
        nhan: { giua: 232, day: 212, rong: 160 }, cam: [232, 282],
        cho: { x: 232, y: 330, dx: 120, dy: 44, cols: 2 },
    },
    {
        id: 'kt1', ma: 2, ten: 'KHAI THÁC 1', mau: '#ffb02e', khop: NEVER,
        vien: '333,194 336,191 353,185 394,176 421,161 449,150 470,139 482,136 487,133 502,115 508,112 648,111 690,105 773,117 833,121 863,126 891,137 907,146 919,159 925,176 923,187 910,213 903,221 892,225 844,229 814,235 774,248 763,254 751,256 732,254 672,258 606,254 570,250 504,251 473,249 462,246 434,235 397,233 379,228 342,206 334,198',
        nong: [[600, 232, 115], [700, 240, 100], [826, 226, 60]],
        nhan: { giua: 583, day: 180, rong: 214 }, cam: [618, 216],
        cho: { x: 700, y: 232, dx: 120, dy: 44, cols: 2 },
    },
    {
        id: 'kt2', ma: 3, ten: 'KHAI THÁC 2', mau: '#2fe0d6', khop: NEVER,
        vien: '290,435 291,431 294,426 315,411 328,399 357,382 380,365 414,352 424,337 434,329 469,321 523,318 658,318 670,319 675,323 689,342 694,346 747,356 761,367 770,381 768,391 758,405 748,434 736,447 692,460 620,469 542,473 464,481 410,478 398,477 370,466 323,458 298,442',
        nong: [[515, 440, 110], [612, 450, 100]],
        nhan: { giua: 580, day: 394, rong: 224 }, cam: [570, 432],
        cho: { x: 680, y: 436, dx: 120, dy: 44, cols: 2 },
    },
    {
        id: 'kt3', ma: 4, ten: 'KHAI THÁC 3', mau: '#ff9340', khop: NEVER,
        vien: '3,500 11,492 28,484 127,455 132,457 148,477 154,481 311,482 364,497 412,501 442,508 514,541 521,551 524,576 521,587 507,619 501,627 496,629 458,641 423,648 345,657 321,656 303,652 281,638 276,637 257,638 164,617 101,597 81,583 65,565 54,560 36,555 21,544 11,529 4,511',
        nong: [[215, 582, 120], [342, 592, 110]],
        nhan: { giua: 217, day: 520, rong: 226 }, cam: [203, 566],
        cho: { x: 440, y: 590, dx: 120, dy: 44, cols: 1 },
    },
    {
        id: 'sangtuyen', ma: 5, ten: 'SÀNG TUYỂN', mau: '#2fe59b', khop: /^sttt|sang tuyen/,
        vien: '991,222 996,212 1004,203 1052,185 1104,153 1116,155 1134,164 1273,164 1290,163 1312,158 1336,159 1367,148 1385,148 1397,150 1407,155 1442,179 1448,188 1450,199 1450,277 1449,283 1441,290 1384,309 1330,320 1288,317 1206,304 1131,285 1091,273 1002,240 994,233',
        nong: [[1160, 290, 90], [1290, 300, 80]],
        nhan: { giua: 1211, day: 186, rong: 216 }, cam: [1196, 250],
        cho: { x: 1270, y: 292, dx: 120, dy: 42, cols: 2 },
    },
    {
        id: 'vantai', ma: 6, ten: 'VẬN TẢI', mau: '#b07bff', khop: /^pxvt|van tai/,
        vien: '927,437 928,433 937,424 981,393 1002,382 1028,365 1051,361 1081,361 1111,370 1189,373 1313,391 1406,413 1414,418 1415,423 1393,450 1330,503 1313,509 1295,508 1259,504 1230,497 1099,476 946,449 935,445',
        nong: [[1100, 440, 95], [1190, 455, 95], [1270, 462, 80]],
        nhan: { giua: 1160, day: 398, rong: 190 }, cam: [1144, 438],
        cho: { x: 1040, y: 449, dx: 120, dy: 36, cols: 3 },
    },
    {
        id: 'cokhi', ma: 7, ten: 'CƠ KHÍ CẦU ĐƯỜNG', mau: '#35d0ff', khop: /^ckc|co khi|cau duong/,
        vien: '692,635 696,627 730,600 741,595 781,582 814,566 859,550 893,535 922,528 970,520 976,522 995,537 1001,540 1239,540 1328,577 1357,584 1409,600 1419,605 1423,609 1424,614 1421,625 1414,642 1392,670 1351,699 1334,709 1322,711 1297,710 1267,713 1148,733 1106,738 1076,739 1046,735 983,715 774,663 744,657 698,642',
        nong: [[870, 652, 110], [990, 688, 110], [1115, 712, 110]],
        nhan: { giua: 830, day: 640, rong: 276 }, cam: [880, 668],
        cho: { x: 1020, y: 524, dx: 120, dy: 40, cols: 3 },
        plate: [966, 503, 306, 44],
    },
];

/** Khu KHÔNG có trên ảnh: vẽ thêm thành ô riêng ở dải dưới bản đồ, chip đơn vị xếp tự động theo hàng. */
export interface SideDef {
    id: string;
    ten: string;
    mau: string;
    khop: RegExp;
}
export const SIDE_ZONES: SideDef[] = [
    { id: 'suachua', ten: 'SỬA CHỮA', mau: '#ff6f91', khop: /^pxsc|sua chua/ },
    // Mọi đơn vị không khớp khu nào (văn phòng, kho, đơn vị mới...) rơi vào đây nên không đơn vị nào bị mất.
    { id: 'khac', ten: 'KHO · KHÁC', mau: '#9fb0c8', khop: /.*/ },
];

/** Tim đường vận chuyển (toạ độ ảnh) — nét đứt chạy dọc đường. */
export const ROAD_PATH =
    'M 452 656 Q 501 642 520 632 Q 539 622 551 610 Q 563 598 573.5 585 Q 584 572 601 564.5 Q 618 557 639 551.5 Q 660 546 682 539 Q 704 532 724 518.5 Q 744 505 762.5 487.5 Q 781 470 800 450.5 Q 819 431 836.5 412 Q 854 393 865.5 381 Q 877 369 895 359.5 Q 913 350 929.5 341.5 Q 946 333 957 325 Q 968 317 969 308 Q 970 299 959.5 292 Q 949 285 930 279 Q 911 273 887.5 268 Q 864 263 840 258.5 Q 816 254 806 249 Q 796 244 803 240 Q 810 236 828.5 233';

/** Nền dải khu phụ: cùng sắc xanh đêm với đáy ảnh để không lộ đường nối. */
export const STRIP_BG = '#061a35';
