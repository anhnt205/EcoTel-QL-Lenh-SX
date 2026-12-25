// Hình xe / máy của màn Digital Twin: vẽ vector nhìn ngang (hướng sang phải), có đổ bóng, tạo khối bằng gradient, chi tiết (gai lốp, sườn thùng, kính cabin, xi lanh thuỷ lực).
// Gốc toạ độ ≈ giữa thân xe, chân xe ở y ≈ +10 (sau khi thu nhỏ); mỗi hình tự thu nhỏ từ bản vẽ "gấp đôi" cho đúng cỡ trên màn hình.
// Gradient dùng chung nằm ở <TwinDefs/> — đặt một lần trong <svg>.
import React from 'react';

export const EDGE = 'rgba(17,17,17,.85)';
export const ARM_REST = -4;
/** Cỡ chuẩn của từng loại sau khi thu nhỏ (để đặt biển số / vạch trạng thái). */
export const ART_TOP: Record<string, number> = { truck: -20, excavator: -19, drill: -46, dozer: -17 };
export const ART_BOTTOM = 11;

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
            <linearGradient id="twSteel" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#c5ccd4" />
                <stop offset="1" stopColor="#4b5563" />
            </linearGradient>
            <linearGradient id="twTrack" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#3a414b" />
                <stop offset="1" stopColor="#0f1217" />
            </linearGradient>
            <linearGradient id="twCoal" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#3b414a" />
                <stop offset="1" stopColor="#0b0d10" />
            </linearGradient>
            <radialGradient id="twRim" cx="0.4" cy="0.4" r="0.7">
                <stop offset="0" stopColor="#e5e7eb" />
                <stop offset="1" stopColor="#6b7280" />
            </radialGradient>
        </defs>
    );
}

const Wheel = ({ cx, cy, r }: { cx: number; cy: number; r: number }) => (
    <g>
        <circle cx={cx} cy={cy} r={r} fill="#14171c" />
        <circle cx={cx} cy={cy} r={r - 1.4} fill="none" stroke="#313842" strokeWidth={2.4} strokeDasharray="3.4 2.4" />
        <circle cx={cx} cy={cy} r={r * 0.5} fill="url(#twRim)" />
        <circle cx={cx} cy={cy} r={r * 0.17} fill="#4b5563" />
    </g>
);

const Shadow = ({ cx = 0, rx = 38, cy = 19.5 }: { cx?: number; rx?: number; cy?: number }) => <ellipse cx={cx} cy={cy} rx={rx} ry={3.4} fill="rgba(0,0,0,.38)" stroke="none" />;

/** Xe tải tự đổ cỡ lớn (CAT 777 / HD785): thùng có sườn và mái che cabin, cabin kính, lưới tản nhiệt, hai bánh to có gai; `heapRef` là đống than trong thùng (co giãn theo mức tải). */
export function TruckArt({ heapRef }: { heapRef?: (el: SVGPathElement | null) => void }) {
    return (
        <g transform="scale(.58)" stroke={EDGE} strokeWidth={1} strokeLinejoin="round">
            <Shadow />
            <path d="M-31 -4 L27 -2 L27 7 L-31 7 Z" fill="#2f353d" />
            <line x1={-6} y1={-3} x2={-17} y2={-19} stroke="#9aa3ad" strokeWidth={3.2} />
            <Wheel cx={-22} cy={6} r={12.5} />
            <path d="M-37 -5 L-36 -25 L-30 -31 L14 -34 L32 -33 L32 -29 L17 -27 L15 -9 Z" fill="url(#twBody)" />
            <path d="M-37 -5 L15 -9 L15 -4 L-37 1 Z" fill="url(#twBodyDark)" />
            <path d="M-28 -29 L-29 -6 M-19 -30 L-20 -7 M-10 -31 L-11 -8 M-1 -32 L-2 -9 M8 -33 L7 -10" stroke="#a87800" strokeWidth={1.2} fill="none" />
            <path d="M-30 -31 L14 -34 L32 -33" stroke="#ffe27a" strokeWidth={1.7} fill="none" />
            <path ref={heapRef} d="M-32 -28 Q-22 -42 -8 -38 Q6 -43 15 -31 L15 -28 Z" fill="url(#twCoal)" stroke="none" transform="translate(0 -28) scale(1 0.001) translate(0 28)" />
            <rect x={18} y={-26} width={13} height={19} rx={2} fill="url(#twBody)" />
            <path d="M21 -23 L29 -23 L29 -13 L21 -13 Z" fill="url(#twGlass)" />
            <path d="M8 -10 L23 -10 M10 -10 L10 -19 M22 -10 L22 -19" stroke="#374151" strokeWidth={1.2} fill="none" />
            <path d="M14 -8 L14 7 M20 -8 L20 7 M14 -3 L20 -3 M14 2 L20 2" stroke="#4b5563" strokeWidth={1} fill="none" />
            <path d="M25 -9 L37 -6 L37 7 L24 7 Z" fill="url(#twBody)" />
            <rect x={29} y={-4} width={7} height={10} fill="#1f242b" stroke="none" />
            <path d="M29 -1 L36 -1 M29 2 L36 2 M29 5 L36 5" stroke="#4b5563" strokeWidth={0.8} fill="none" />
            <rect x={35.5} y={-7} width={2.6} height={3.2} fill="#fff7c2" stroke="none" />
            <Wheel cx={22} cy={6} r={12.5} />
        </g>
    );
}

/** Máy xúc thuỷ lực cỡ lớn (PC2000 / EX1200): xích, thân, đối trọng có cửa gió, cabin kính, cần + tay + gầu có răng (quay quanh khớp ở thân; góc do vòng lặp khung hình đặt qua armRef). */
export function ExcavatorArt({ armRef }: { armRef?: (el: SVGGElement | null) => void }) {
    return (
        <g transform="scale(.5)" stroke={EDGE} strokeWidth={1} strokeLinejoin="round" strokeLinecap="round">
            <Shadow cx={-4} rx={44} cy={21} />
            <rect x={-37} y={6} width={63} height={15} rx={7.5} fill="url(#twTrack)" />
            <rect x={-35} y={8.2} width={59} height={10.6} rx={5.3} fill="none" stroke="#454d58" strokeWidth={1.5} strokeDasharray="2.2 2" />
            {[-27, -16, -5, 6, 16].map((cx) => (
                <circle key={cx} cx={cx} cy={14} r={3.4} fill="#7b8491" />
            ))}
            <circle cx={21} cy={13.5} r={5} fill="#9ca3af" />
            <circle cx={-31} cy={13.5} r={4.4} fill="#9ca3af" />
            <rect x={-29} y={2} width={44} height={5} rx={1.5} fill="#3b424b" />
            <path d="M-36 -14 L-30 -19 L-9 -19 L-9 2 L-36 2 Z" fill="url(#twBodyDark)" />
            <path d="M-31 -14 L-13 -14 M-31 -10 L-13 -10 M-31 -6 L-13 -6 M-31 -2 L-13 -2" stroke="#6f4f00" strokeWidth={1.2} fill="none" />
            <path d="M-10 -17 L15 -17 L15 2 L-10 2 Z" fill="url(#twBody)" />
            <path d="M-10 -17 L15 -17" stroke="#ffe27a" strokeWidth={1.6} fill="none" />
            <path d="M3 -35 L19 -35 L22 -17 L3 -17 Z" fill="url(#twBody)" />
            <path d="M6 -32 L18 -32 L20 -21 L6 -21 Z" fill="url(#twGlass)" />
            <path d="M2 -35 L21 -35" stroke="#fff3b0" strokeWidth={1.6} fill="none" />
            <g transform="translate(12 -12)">
                <g ref={armRef} transform={`rotate(${ARM_REST})`}>
                    <line x1={-7} y1={-1} x2={16} y2={-21} stroke="#9aa3ad" strokeWidth={3.4} />
                    <path d="M-4 5 L23 -26 L33 -22 L29 -14 L7 9 Z" fill="url(#twBody)" />
                    <path d="M23 -26 L33 -22" stroke="#ffe27a" strokeWidth={1.6} fill="none" />
                    <line x1={20} y1={-22} x2={50} y2={-8} stroke="#9aa3ad" strokeWidth={3} />
                    <path d="M28 -26 L38 -24 L64 -5 L59 2 Z" fill="url(#twBody)" />
                    <circle cx={33} cy={-22} r={2.4} fill="#4b5563" />
                    <path d="M58 -2 L72 -7 L77 8 L68 13 L60 9 Z" fill="url(#twSteel)" />
                    <path d="M77 8 L80 12 L74 11 M72 11 L75 15 L69 13.5 M66 13 L68 17 L62 12" fill="#e5e7eb" stroke="none" />
                </g>
            </g>
        </g>
    );
}

/** Máy khoan xoay cóc: xích, cabin, khoang máy nén, tháp (mast) dàn giáo cao; cần khoan + đầu khoan thụt lên xuống trong tháp khi `anim`, bụi bốc lên ở mũi khoan. */
export function DrillArt({ anim, ph }: { anim: boolean; ph: number }) {
    const dur = 1.6;
    const begin = `-${(ph * dur).toFixed(2)}s`;
    return (
        <g transform="scale(.62)" stroke={EDGE} strokeWidth={1} strokeLinejoin="round">
            <Shadow cx={-2} rx={36} cy={21} />
            <rect x={-32} y={7} width={58} height={14} rx={7} fill="url(#twTrack)" />
            <rect x={-30} y={9} width={54} height={10} rx={5} fill="none" stroke="#454d58" strokeWidth={1.4} strokeDasharray="2.2 2" />
            {[-22, -10, 2, 14].map((cx) => (
                <circle key={cx} cx={cx} cy={14} r={3.2} fill="#7b8491" />
            ))}
            <rect x={-28} y={-22} width={22} height={29} rx={2} fill="url(#twBody)" />
            <path d="M-25 -19 L-9 -19 L-9 -8 L-25 -8 Z" fill="url(#twGlass)" />
            <path d="M-29 -22 L-5 -22" stroke="#fff3b0" strokeWidth={1.6} fill="none" />
            <rect x={-6} y={-12} width={20} height={19} rx={2} fill="url(#twBodyDark)" />
            <path d="M-3 -9 L11 -9 M-3 -5 L11 -5 M-3 -1 L11 -1 M-3 3 L11 3" stroke="#6f4f00" strokeWidth={1.1} fill="none" />
            <rect x={14} y={-70} width={11} height={78} rx={1.5} fill="url(#twSteel)" />
            <path d="M14 -64 L25 -52 L14 -40 L25 -28 L14 -16 L25 -4" fill="none" stroke="#2b3038" strokeWidth={1.1} />
            <rect x={11} y={-76} width={17} height={8} rx={1.5} fill="url(#twBodyDark)" />
            <g>
                {anim && <animateTransform attributeName="transform" type="translate" values="0 0;0 44;0 0" dur={`${dur}s`} begin={begin} repeatCount="indefinite" />}
                <rect x={18} y={-62} width={3.4} height={54} fill="#e5e7eb" stroke="none" />
                <rect x={14.5} y={-64} width={10.4} height={9} rx={1.5} fill="url(#twBody)" />
                <path d="M17 -8 L22.4 -8 L19.7 -1 Z" fill="#fff" />
            </g>
            <ellipse cx={19.5} cy={7.5} rx={11} ry={3} fill="rgba(210,200,180,.55)" stroke="none">
                {anim && <animate attributeName="opacity" values=".15;.75;.15" dur={`${dur}s`} begin={begin} repeatCount="indefinite" />}
            </ellipse>
        </g>
    );
}

/** Máy gạt (dozer D155): xích bánh sao cao phía sau, thân, cabin kính, ống xả, lưỡi gạt + tay đẩy (rung nhẹ khi `anim`). */
export function DozerArt({ anim, ph }: { anim: boolean; ph: number }) {
    return (
        <g transform="scale(.55)" stroke={EDGE} strokeWidth={1} strokeLinejoin="round">
            {anim && <animateTransform attributeName="transform" type="translate" additive="sum" values="0 0;0.9 0.5;0 0;-0.9 -0.5;0 0" dur="0.45s" begin={`-${(ph * 0.45).toFixed(2)}s`} repeatCount="indefinite" />}
            <Shadow cx={0} rx={40} cy={20} />
            <path d="M-36 20 Q-41 5 -28 3 L16 3 Q32 5 34 20 Z" fill="url(#twTrack)" />
            <path d="M-33 18 Q-36 7 -27 5.5 L15 5.5 Q28 7 30 18 Z" fill="none" stroke="#454d58" strokeWidth={1.4} strokeDasharray="2.2 2" />
            {[-20, -8, 4, 16].map((cx) => (
                <circle key={cx} cx={cx} cy={15} r={3.4} fill="#7b8491" />
            ))}
            <circle cx={-27} cy={9} r={5.2} fill="#9ca3af" />
            <path d="M-26 -3 L10 -3 L10 4 L-26 4 Z" fill="url(#twBodyDark)" />
            <path d="M-10 -14 L24 -9 L26 4 L-10 4 Z" fill="url(#twBody)" />
            <path d="M-10 -14 L24 -9" stroke="#ffe27a" strokeWidth={1.5} fill="none" />
            <path d="M-12 -4 L24 -4" stroke="#8a6200" strokeWidth={1} fill="none" />
            <rect x={-32} y={-28} width={22} height={25} rx={2} fill="url(#twBody)" />
            <path d="M-29 -25 L-13 -25 L-13 -9 L-29 -9 Z" fill="url(#twGlass)" />
            <path d="M-33 -28 L-9 -28" stroke="#fff3b0" strokeWidth={1.6} fill="none" />
            <rect x={14} y={-27} width={3.4} height={16} fill="#374151" />
            <line x1={10} y1={8} x2={34} y2={13} stroke="#9aa3ad" strokeWidth={3.4} />
            <path d="M31 -8 L40 -8 L42 21 L33 21 Z" fill="url(#twBodyDark)" />
            <path d="M31 -8 L40 -8" stroke="#ffe27a" strokeWidth={1.4} fill="none" />
            <path d="M-36 6 L-44 14 L-38 15 Z" fill="#4b5563" />
        </g>
    );
}
