// Hình xe / máy của màn Digital Twin.
//  - xe tải, máy xúc, máy khoan: ảnh dựng 3D đã tách nền (public/image/twin/*.png, cắt từ ảnh mẫu của chủ dự án); máy xúc quay mặt sang trái, xe tải quay mặt sang trái,
//    nên ở đây lật lại cho hướng chuẩn của bản đồ là NHÌN SANG PHẢI (gầu máy xúc vươn sang phải, xe vào xúc đứng bên phải máy xúc);
//  - máy gạt: ảnh dựng 3D tách nền, quay mặt phải.
// Gốc toạ độ ≈ giữa thân, chân xe ở y ≈ +10 (px màn hình, trước khi nhân tỉ lệ `s` của Vehicle).
import React from 'react';

export const EDGE = 'rgba(17,17,17,.85)';
export const ARM_REST = -4;
/** y của chân đống than trong thùng xe tải; RAF đặt `translate(0 HEAP_Y) scale(1 mức) translate(0 -HEAP_Y)` để đống than đầy dần. */
export const HEAP_Y = -3.2;
export const heapTransform = (level: number) => `translate(0 ${HEAP_Y}) scale(1 ${Math.max(level, 0.001).toFixed(3)}) translate(0 ${-HEAP_Y})`;
/** Đỉnh hình của từng loại (px, so với tâm) và chân hình — để đặt biển số / vạch trạng thái. */
export const ART_TOP: Record<string, number> = { truck: -9, excavator: -20, drill: -31, dozer: -9 };
export const ART_BOTTOM = 10;

export const SPRITE = { truck: '/image/twin/truck.png', excavator: '/image/twin/excavator.png', drill: '/image/twin/drill.png', dozer: '/image/twin/dozer.png' };

export function TwinDefs() {
    return (
        <defs>
            <linearGradient id="twBody" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#ffd84d" />
                <stop offset="0.5" stopColor="#f5b800" />
                <stop offset="1" stopColor="#c28b00" />
            </linearGradient>
            <linearGradient id="twBodyDark" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#d9a000" />
                <stop offset="1" stopColor="#8a6200" />
            </linearGradient>
            <linearGradient id="twGlass" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#d8efff" />
                <stop offset="1" stopColor="#4f7ea8" />
            </linearGradient>
            <linearGradient id="twTrack" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#3a414b" />
                <stop offset="1" stopColor="#0f1217" />
            </linearGradient>
            <linearGradient id="twCoal" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#4a515b" />
                <stop offset="1" stopColor="#0b0d10" />
            </linearGradient>
        </defs>
    );
}

const Shadow = ({ cx = 0, rx = 18, cy = 10 }: { cx?: number; rx?: number; cy?: number }) => <ellipse cx={cx} cy={cy} rx={rx} ry={2.4} fill="rgba(0,0,0,.4)" stroke="none" />;

/** Xe tải tự đổ cỡ lớn: ảnh thật (quay mặt phải), thùng xe ở bên trái; `heapRef` là đống than trong thùng (co giãn theo mức tải). */
export function TruckArt({ heapRef }: { heapRef?: (el: SVGPathElement | null) => void }) {
    return (
        <g>
            <Shadow rx={16} />
            <g transform="scale(-1 1)">
                <image href={SPRITE.truck} x={-15} y={-6.6} width={30} height={15.8} />
            </g>
            <path ref={heapRef} d="M-14.2 -3.2 Q-10 -9.2 -6.5 -7.8 Q-2.5 -9.6 1.6 -3.2 Z" fill="url(#twCoal)" stroke="rgba(0,0,0,.5)" strokeWidth={0.4} transform={heapTransform(0)} />
        </g>
    );
}

/** Máy xúc thuỷ lực cỡ lớn: ảnh thật (quay mặt phải, gầu vươn sang phải). Đang xúc thì nhún nhẹ (góc do vòng lặp khung hình đặt qua armRef). */
export function ExcavatorArt({ armRef }: { armRef?: (el: SVGGElement | null) => void }) {
    return (
        <g>
            <Shadow rx={24} cx={-1} />
            <g ref={armRef} transform={`rotate(0 0 ${ART_BOTTOM})`}>
                <g transform="scale(-1 1)">
                    <image href={SPRITE.excavator} x={-23} y={-14} width={46} height={23.9} />
                </g>
            </g>
        </g>
    );
}

/** Máy khoan xoay cóc: ảnh thật; thanh sáng chạy lên xuống dọc tháp khi `anim` và bụi bốc lên ở mũi khoan. */
export function DrillArt({ anim, ph }: { anim: boolean; ph: number }) {
    const dur = 1.6;
    const begin = `-${(ph * dur).toFixed(2)}s`;
    return (
        <g>
            <Shadow rx={13} />
            <image href={SPRITE.drill} x={-10} y={-30} width={20.5} height={40} />
            <g>
                {anim && <animateTransform attributeName="transform" type="translate" values="0 0;0 12;0 0" dur={`${dur}s`} begin={begin} repeatCount="indefinite" />}
                <rect x={5.3} y={-25} width={1.3} height={13} fill="rgba(235,240,245,.9)" />
                <rect x={4.2} y={-26} width={3.5} height={3} rx={0.6} fill="#f5b800" />
            </g>
            <ellipse cx={5.8} cy={9} rx={7} ry={2} fill="rgba(210,200,180,.5)">
                {anim && <animate attributeName="opacity" values=".1;.7;.1" dur={`${dur}s`} begin={begin} repeatCount="indefinite" />}
            </ellipse>
        </g>
    );
}

/** Máy gạt (dozer): ảnh thật (quay mặt phải, lưỡi gạt bên phải), rung nhẹ khi `anim`. */
export function DozerArt({ anim, ph }: { anim: boolean; ph: number }) {
    return (
        <g>
            <Shadow rx={15} />
            <g>
                {anim && <animateTransform attributeName="transform" type="translate" additive="sum" values="0 0;0.4 0.25;0 0;-0.4 -0.25;0 0" dur="0.45s" begin={`-${(ph * 0.45).toFixed(2)}s`} repeatCount="indefinite" />}
                <image href={SPRITE.dozer} x={-13} y={-6} width={26} height={14.2} />
            </g>
        </g>
    );
}
