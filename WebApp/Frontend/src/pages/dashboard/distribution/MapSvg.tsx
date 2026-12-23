// MODULE 5b/5 — Vẽ bản đồ: ảnh nền + ảnh nhiệt + viền khu + nhãn tổng khu + chip từng đơn vị + dải khu phụ, tất cả trong MỘT SVG
// cùng toạ độ ảnh nên luôn khớp nhau ở mọi cỡ khung.
import type { MouseEvent as ReactMouseEvent } from 'react';
import { MONO, STATUS } from '../overviewShared';
import { DARK, statusWith } from '../overviewTheme';
import { chipName, layoutSide, placeChips, PlacedChip, typeLine, ZoneStat } from './layout';
import { ANH_RONG, CHIP_H, CHIP_W, EXT_MAX, IMG_H, IMG_W, ROAD_PATH, STRIP_BG, ZONES } from './zones';

const so = (n: number) => n.toLocaleString('vi-VN');
const STATUS_COLORS = statusWith(STATUS, DARK); // chip nằm trên ảnh tối nên luôn dùng màu của nền tối

function UnitChip({ chip, mau, on, onEnter }: { chip: PlacedChip; mau: string; on: boolean; onEnter: (e: ReactMouseEvent) => void }) {
    const { dept } = chip;
    const barW = CHIP_W - 16;
    let off = 0;
    return (
        <g transform={`translate(${chip.x - CHIP_W / 2} ${chip.y - CHIP_H / 2})`} onMouseMove={onEnter}>
            <title>{`${dept.name}: ${STATUS_COLORS.map((s) => `${s.label} ${dept.totals[s.key]}`).join(' · ')}`}</title>
            <rect width={CHIP_W} height={CHIP_H} rx="7" fill="rgba(6,20,40,.9)" stroke={mau} strokeWidth={on ? 3.4 : 2} style={{ filter: `drop-shadow(0 0 ${on ? 6 : 3}px ${mau})` }} />
            <text x="9" y="17" fill="#fff" fontSize="15" fontWeight="700">{chipName(dept.name)}</text>
            <text x={CHIP_W - 9} y="17" fill="#fff" fontSize="18" fontWeight="700" textAnchor="end">{so(dept.total)}</text>
            <rect x="8" y={CHIP_H - 10} width={barW} height="5" rx="2.5" fill="rgba(255,255,255,.16)" />
            {STATUS_COLORS.map((s) => {
                const n = dept.totals[s.key] || 0;
                if (!n || !dept.total) return null;
                const w = (n / dept.total) * barW;
                const x = 8 + off;
                off += w;
                return <rect key={s.key} x={x} y={CHIP_H - 10} width={w} height="5" fill={s.color} />;
            })}
        </g>
    );
}

interface Props {
    zones: ZoneStat[];
    /** Ảnh nhiệt (data URL); chưa có thì chỉ hiện ảnh nền. */
    heatUrl: string | null;
    activeId: string | undefined;
    onEnter: (zone: ZoneStat) => (e: ReactMouseEvent) => void;
    /** Màn hẹp: bỏ nhãn và chip trên ảnh vì chữ quá nhỏ (danh sách khu hiện ở dưới). */
    compact: boolean;
    /** Rộng / cao của khung chứa. Khung rộng hơn ảnh → viền SVG giãn ra hai bên (phần ảnh nối dài) cho kín khung, tối đa EXT_MAX mỗi bên. */
    aspect?: number;
}

export default function MapSvg({ zones, heatUrl, activeId, onEnter, compact, aspect }: Props) {
    const byId = new Map(zones.map((z) => [z.def.id, z]));
    const side = layoutSide(zones);
    const H = IMG_H + side.extraH;
    const ext = aspect ? Math.min(EXT_MAX, Math.max(0, (aspect * H - IMG_W) / 2)) : 0;
    return (
        <svg viewBox={`${-ext} 0 ${IMG_W + 2 * ext} ${H}`} preserveAspectRatio="xMidYMid meet" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} fontFamily={MONO}>
            <defs>
                {/* Hai xe đang chạy trên đường: nét đứt đi dưới gầm xe */}
                <mask id="map-tru-xe">
                    <rect width={IMG_W} height={IMG_H} fill="#fff" />
                    <ellipse cx="678" cy="520" rx="42" ry="28" fill="#000" />
                    <ellipse cx="961" cy="318" rx="30" ry="22" fill="#000" />
                </mask>
                {/* Mép trái/phải của ảnh mờ dần ra ngoài → hòa vào nền ảnh mờ phủ kín khung, không còn dải đen hai bên */}
                <linearGradient id="map-mo-mep" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0" stopColor="#000" />
                    <stop offset="0.04" stopColor="#fff" />
                    <stop offset="0.96" stopColor="#fff" />
                    <stop offset="1" stopColor="#000" />
                </linearGradient>
                <mask id="map-mep" maskUnits="userSpaceOnUse" x={-EXT_MAX} y="0" width={IMG_W + 2 * EXT_MAX} height={H}>
                    <rect x={-EXT_MAX} width={IMG_W + 2 * EXT_MAX} height={H} fill="url(#map-mo-mep)" />
                </mask>
                <linearGradient id="map-noi-day" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor={STRIP_BG} stopOpacity="0" />
                    <stop offset="1" stopColor={STRIP_BG} stopOpacity="1" />
                </linearGradient>
            </defs>

            <g mask="url(#map-mep)">
                {side.extraH > 0 && <rect x={-EXT_MAX} y={IMG_H - 1} width={IMG_W + 2 * EXT_MAX} height={side.extraH + 1} fill={STRIP_BG} />}
                <image href={ANH_RONG} x={-EXT_MAX} y="0" width={IMG_W + 2 * EXT_MAX} height={IMG_H} />
                {heatUrl && <image href={heatUrl} x="0" y="0" width={IMG_W} height={IMG_H} />}
                {side.extraH > 0 && <rect x={-EXT_MAX} y={IMG_H - 36} width={IMG_W + 2 * EXT_MAX} height="37" fill="url(#map-noi-day)" />}
            </g>

            <path className="map-road" d={ROAD_PATH} mask="url(#map-tru-xe)" fill="none" stroke="#c9f6ff" strokeWidth="2.6" strokeDasharray="12 9" strokeLinecap="round" style={{ pointerEvents: 'none' }} />

            {/* Viền khu + vùng bắt chuột */}
            {ZONES.map((d) => {
                const on = activeId === d.id;
                return (
                    <polygon
                        key={d.id}
                        points={d.vien}
                        fill={on ? 'rgba(255,255,255,.10)' : 'transparent'}
                        stroke={d.mau}
                        strokeWidth={on ? 4.5 : 2.8}
                        strokeLinejoin="round"
                        style={{ filter: `drop-shadow(0 0 ${on ? 9 : 5}px ${d.mau})` }}
                        onMouseMove={onEnter(byId.get(d.id)!)}
                    />
                );
            })}

            {!compact && (
                <>
                    {/* Nhãn tổng từng khu */}
                    {ZONES.map((d) => {
                        const z = byId.get(d.id)!;
                        const line = typeLine(z);
                        const fs = Math.min(19, (258 / Math.max(1, line.length)) * 1.95);
                        const w = Math.max(d.nhan.rong, Math.min(286, line.length * fs * 0.53 + 30));
                        const h = 104;
                        const x = Math.min(IMG_W - w - 6, Math.max(6, d.nhan.giua - w / 2));
                        const y = d.nhan.day - h;
                        const on = activeId === d.id;
                        return (
                            <g key={d.id} onMouseMove={onEnter(z)}>
                                <line x1={d.cam[0]} y1={y + h} x2={d.cam[0]} y2={d.cam[1] - 6} stroke="#fff" strokeWidth="2.6" />
                                <circle cx={d.cam[0]} cy={d.cam[1]} r="6" fill={d.mau} stroke="#fff" strokeWidth="2.6" />
                                <rect x={x} y={y} width={w} height={h} rx="8" fill="#0a1f30" />
                                <rect x={x} y={y} width={w} height={h} rx="8" fill={d.mau} fillOpacity=".17" stroke={d.mau} strokeWidth={on ? 4 : 2.6} style={{ filter: `drop-shadow(0 0 6px ${d.mau})` }} />
                                <text x={x + 14} y={y + 27} fill="#fff" fontSize="21" fontWeight="700" letterSpacing=".3">{d.ten}</text>
                                <line x1={x + 12} y1={y + 36} x2={x + w - 12} y2={y + 36} stroke="rgba(255,255,255,.55)" />
                                <text x={x + 14} y={y + 57} fill="#eaf4ff" fontSize={fs} fontWeight="600">{line}</text>
                                <line x1={x + 12} y1={y + 66} x2={x + w - 12} y2={y + 66} stroke="rgba(255,255,255,.55)" />
                                <text x={x + 14} y={y + 95} fill="#fff" fontSize="31" fontWeight="700">
                                    {so(z.total)}
                                    <tspan fontSize="21" fontWeight="600" dx="7">thiết bị</tspan>
                                </text>
                            </g>
                        );
                    })}

                    {ZONES.filter((d) => d.plate).map((d) => (
                        <rect key={`plate-${d.id}`} x={d.plate![0]} y={d.plate![1]} width={d.plate![2]} height={d.plate![3]} rx="8" fill="rgba(6,20,40,.92)" stroke={d.mau} strokeOpacity=".6" strokeWidth="1.6" />
                    ))}

                    {/* Chip từng đơn vị đặt trên mặt đất của khu (lưới ô trong zones.ts; đơn vị mới tự xếp tiếp) */}
                    {ZONES.map((d) => {
                        const z = byId.get(d.id)!;
                        return placeChips(z.depts, d.cho).map((c) => (
                            <UnitChip key={`${d.id}-${c.dept.name}`} chip={c} mau={d.mau} on={activeId === d.id} onEnter={onEnter(z)} />
                        ));
                    })}

                    {/* Khu phụ không có trên ảnh: vẽ thêm ở dải dưới, chip xếp theo hàng */}
                    {side.tiles.map((t) => {
                        const on = activeId === t.zone.def.id;
                        return (
                            <g key={t.zone.def.id} onMouseMove={onEnter(t.zone)}>
                                <rect x={t.x} y={t.y} width={t.w} height={t.h} rx="10" fill="#0a1f30" />
                                <rect x={t.x} y={t.y} width={t.w} height={t.h} rx="10" fill={t.zone.def.mau} fillOpacity=".12" stroke={t.zone.def.mau} strokeWidth={on ? 3.6 : 2.4} strokeDasharray="14 7" style={{ filter: `drop-shadow(0 0 6px ${t.zone.def.mau})` }} />
                                <text x={t.x + 14} y={t.y + 29} fill="#fff" fontSize="21" fontWeight="700">{t.zone.def.ten}</text>
                                <text x={t.x + t.w - 14} y={t.y + 31} fill="#fff" fontSize="27" fontWeight="700" textAnchor="end">
                                    {so(t.zone.total)}
                                    <tspan fontSize="18" fontWeight="600" dx="6">thiết bị</tspan>
                                </text>
                                <line x1={t.x + 12} y1={t.y + 40} x2={t.x + t.w - 12} y2={t.y + 40} stroke="rgba(255,255,255,.4)" />
                                {t.chips.map((c) => (
                                    <UnitChip key={c.dept.name} chip={c} mau={t.zone.def.mau} on={on} onEnter={onEnter(t.zone)} />
                                ))}
                            </g>
                        );
                    })}
                </>
            )}
        </svg>
    );
}
