// Hai bảng của màn Digital Twin: chọn nhóm thiết bị + danh sách (bên trái) và thông tin thiết bị đang chọn (bên phải).
import React from 'react';
import { Box, InputBase, Typography } from '@mui/material';
import {
    AgricultureOutlined,
    ConstructionOutlined,
    HardwareOutlined,
    LocalShippingOutlined,
    SearchOutlined,
} from '@mui/icons-material';
import { MONO, STATUS } from '../overviewShared';
import { hudPanelSx, useOverviewTheme } from '../overviewTheme';
import { fmt, IMG } from '../boardTypes';
import { TwinGroup } from './twinLayout';
import { deviceTitle, ORDER_STATUS_LABEL, TkVehicleOutput, tkOutputOf, TWIN_GROUPS, TwinDevice, workVerb } from './twinTypes';
import { PHASE_COLOR, PHASE_LABEL, twinColor } from './TwinMap';
import { useSimSnapshot, type TwinState } from './useTwin';

const GROUP_ICON: Record<TwinGroup, React.ElementType> = {
    truck: LocalShippingOutlined,
    excavator: ConstructionOutlined,
    drill: HardwareOutlined,
    dozer: AgricultureOutlined,
};
const GROUP_IMAGE: Partial<Record<TwinGroup, string>> = { truck: IMG.truck, excavator: IMG.excavator };

const statusLabel = (s: string) => STATUS.find((x) => x.key === s)?.label ?? s;

/** Bảng trái: nhóm thiết bị (Xe tải / Máy xúc / Máy khoan / Máy gạt), ô tìm kiếm, danh sách thiết bị trong nhóm. */
export function TwinTypePanel({ twin, maxList, compact = false, side = false }: { twin: TwinState; maxList?: number; /** thanh bên hẹp: một cột (nhóm 2×2, ô tìm kiếm, danh sách cuộn) — dùng cùng compact */ side?: boolean; /** gọn: nằm trong hàng card dưới bản đồ (nhóm chỉ hiện biểu tượng + số) */ compact?: boolean }) {
    const { p } = useOverviewTheme();
    const { group, setGroup, counts, query, setQuery, visible, selected, select, isLoading, isError } = twin;
    return (
        <Box sx={{ ...hudPanelSx(p), p: compact ? '8px 10px' : '10px 12px', display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1, minWidth: 0, overflow: 'hidden' }}>
            {!compact && <Typography sx={{ fontFamily: MONO, fontSize: 11, letterSpacing: 1.2, color: p.muted, mb: 0.75 }}>
                <b style={{ color: p.accent, marginRight: 8 }}>01</b>THIẾT BỊ
            </Typography>}
            <Box sx={compact ? { display: 'grid', gridTemplateColumns: side ? '1fr' : '132px 1fr', gridTemplateRows: side ? 'auto minmax(0, 1fr)' : undefined, gap: 1, flex: 1, minHeight: 0 } : { display: 'contents' }}>
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 0.5, alignContent: compact ? 'start' : undefined }}>
                {TWIN_GROUPS.map((g) => {
                    const Icon = GROUP_ICON[g.key];
                    const on = g.key === group;
                    return (
                        <Box
                            key={g.key}
                            role="button"
                            aria-pressed={on}
                            title={g.label}
                            onClick={() => setGroup(g.key)}
                            sx={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 0.6,
                                px: 0.9,
                                py: compact ? 0.25 : 0.6,
                                borderRadius: '6px',
                                cursor: 'pointer',
                                color: on ? p.accent : p.soft,
                                border: `1px solid ${on ? p.accentLine : p.hudBorder}`,
                                bgcolor: on ? p.track : 'transparent',
                                '&:hover': { bgcolor: p.track },
                            }}
                        >
                            <Icon sx={{ fontSize: 18 }} />
                            <Typography noWrap sx={{ fontFamily: MONO, fontSize: 12, fontWeight: on ? 700 : 400, flex: 1, color: 'inherit', display: compact ? 'none' : 'block' }}>
                                {g.label}
                            </Typography>
                            <Typography sx={{ fontFamily: MONO, fontSize: 11.5, fontWeight: 700, color: 'inherit' }}>{counts[g.key] ?? 0}</Typography>
                        </Box>
                    );
                })}
            </Box>

            <Box sx={compact ? { display: 'flex', flexDirection: 'column', minHeight: 0, minWidth: 0 } : { display: 'contents' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: compact ? 0.5 : 0.9, px: 0.9, py: 0.2, borderRadius: '6px', border: `1px solid ${p.hudBorder}` }}>
                <SearchOutlined sx={{ fontSize: 16, color: p.muted }} />
                <InputBase
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Tìm biển số, mã, đơn vị…"
                    inputProps={{ 'aria-label': 'Tìm thiết bị' }}
                    sx={{ flex: 1, fontFamily: MONO, fontSize: 12.5, color: p.ink }}
                />
            </Box>

            <Box sx={{ mt: compact ? 0.4 : 0.75, flex: 1, minHeight: 0, maxHeight: maxList, overflowY: 'auto', pr: 0.25 }}>
                {isLoading && <Typography sx={{ fontFamily: MONO, fontSize: 12, color: p.muted, p: 0.5 }}>Đang tải…</Typography>}
                {isError && <Typography sx={{ fontFamily: MONO, fontSize: 12, color: '#ef4444', p: 0.5 }}>Không tải được dữ liệu thiết bị.</Typography>}
                {!isLoading && !isError && visible.length === 0 && (
                    <Typography sx={{ fontFamily: MONO, fontSize: 12, color: p.muted, p: 0.5 }}>Không có thiết bị nào (xem lại bộ lọc trạng thái dưới bản đồ).</Typography>
                )}
                {visible.map((d) => {
                    const on = selected?.id === d.id;
                    return (
                        <Box
                            key={d.id}
                            onClick={() => select(d.id)}
                            sx={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 0.8,
                                px: 0.7,
                                py: '3px',
                                borderRadius: '5px',
                                cursor: 'pointer',
                                bgcolor: on ? p.track : 'transparent',
                                '&:hover': { bgcolor: p.track },
                            }}
                        >
                            <Box sx={{ flex: 'none', width: 9, height: 9, borderRadius: '50%', bgcolor: twinColor(d.deviceStatus) }} />
                            <Typography noWrap sx={{ fontFamily: MONO, fontSize: 12.5, fontWeight: on ? 700 : 400, color: on ? p.ink : p.soft, flex: 1 }}>
                                {deviceTitle(d)}
                            </Typography>
                            <Typography noWrap sx={{ fontFamily: MONO, fontSize: 11, color: p.muted, maxWidth: 70 }}>
                                {d.department?.code}
                            </Typography>
                        </Box>
                    );
                })}
            </Box>
            </Box>
            </Box>
        </Box>
    );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
    const { p } = useOverviewTheme();
    return (
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 1.5, py: '2.5px', borderTop: `1px solid ${p.hudBorder}` }}>
            <Typography sx={{ fontFamily: MONO, fontSize: 12, color: p.muted, flex: 'none' }}>{label}</Typography>
            <Typography component="div" sx={{ fontFamily: MONO, fontSize: 13, fontWeight: 700, color: p.ink, textAlign: 'right', minWidth: 0, wordBreak: 'break-word' }}>
                {children}
            </Typography>
        </Box>
    );
}

const outputText = (d: TwinDevice) => {
    if (!d.trips && !d.cubicMeter && !d.ton) return '—';
    return [d.cubicMeter ? `${fmt(d.cubicMeter)} m³` : '', d.ton ? `${fmt(d.ton)} tấn` : '', d.trips ? `${fmt(d.trips, 0)} chuyến` : ''].filter(Boolean).join(' · ');
};

const tkText = (o: TkVehicleOutput) =>
    [o.m3 ? `${fmt(o.m3)} m³` : '', o.ton ? `${fmt(o.ton)} tấn` : '', o.tkm ? `${fmt(o.tkm)} Tkm` : '', o.trips ? `${fmt(o.trips, 0)} chuyến` : ''].filter(Boolean).join(' · ') || '—';

/**
 * Sản lượng của thiết bị: xe tải lấy từ Thống kê khi có (bản có phần mềm Thống kê); còn lại (máy xúc / khoan / gạt, hoặc chưa liên thông Thống kê)
 * dùng số của Điều phối. Trả về chuỗi + nguồn để ghi chú dưới bảng.
 */
function outputOf(twin: TwinState, d: TwinDevice): { text: string; source: 'tk' | 'dp' } {
    if (d.group === 'truck' && twin.tk) {
        const o = tkOutputOf(twin.tk, d);
        return { text: o ? tkText(o) : 'Chưa có chuyến trong Thống kê', source: 'tk' };
    }
    return { text: outputText(d), source: 'dp' };
}

/** Bảng phải: thông tin thiết bị đang chọn — biển số, trạng thái, sản lượng, nhiên liệu tiêu thụ (GPS sẽ gắn sau). */
export function TwinInfoPanel({ twin, bare = false, device, compact = false, onClose }: { twin: TwinState; bare?: boolean; /** thiết bị cần xem (mặc định: thiết bị đang chọn trong danh sách) */ device?: TwinDevice | null; /** gọn: bỏ ảnh, mã, chủng loại, nhiên liệu, GPS — dùng cho thẻ nổi khi rê chuột */ compact?: boolean; /** có nút đóng (thẻ ghim trên bản đồ) */ onClose?: () => void }) {
    const { p } = useOverviewTheme();
    const d = device !== undefined ? device : twin.selected;
    const Icon = d ? GROUP_ICON[d.group] : LocalShippingOutlined;
    const img = d ? GROUP_IMAGE[d.group] : undefined;
    const servingExcavator = d?.excavatorId ? twin.all.find((x) => x.id === d.excavatorId) : undefined;
    const servedTrucks = d && d.group === 'excavator' ? twin.trucksByExcavator[d.id] ?? [] : [];
    const out = d ? outputOf(twin, d) : { text: '—', source: 'dp' as const };
    // Trạng thái mô phỏng ngay lúc này (khớp với hình trên bản đồ): xe đang được xúc / chờ / chạy; máy xúc đang xúc xe nào
    const snap = useSimSnapshot(twin.plan);
    const item = d ? twin.plan.items.find((i) => i.d.id === d.id) : undefined;
    const nameOf = (id: string) => {
        const x = twin.all.find((v) => v.id === id);
        return x ? deviceTitle(x) : id;
    };
    const names = (ids: string[], max = 4) => (ids.length === 0 ? '—' : ids.slice(0, max).map(nameOf).join(', ') + (ids.length > max ? ` +${ids.length - max}` : ''));
    const queue = d && d.group === 'excavator' ? snap.byExcavator[d.id] : undefined;
    const nowText: { label: string; color: string } | null = !d
        ? null
        : d.group === 'truck'
          ? item?.kind === 'cycle'
              ? { label: PHASE_LABEL[snap.phase[d.id] ?? 'hauling'], color: PHASE_COLOR[snap.phase[d.id] ?? 'hauling'] }
              : item?.kind === 'run'
                ? { label: PHASE_LABEL.running, color: PHASE_COLOR.running }
                : { label: d.deviceStatus === 'maintenance' ? 'Bảo dưỡng (ở kho)' : 'Dừng (ở kho)', color: twinColor(d.deviceStatus) }
          : d.group === 'excavator' && item?.kind === 'work'
            ? queue
                ? queue.loading
                    ? { label: 'Đang xúc', color: PHASE_COLOR.loading }
                    : { label: 'Chờ xe vào xúc', color: PHASE_COLOR.waiting }
                : { label: 'Hoạt động (chưa gán xe)', color: PHASE_COLOR.waiting }
            : d.group === 'drill' && item?.kind === 'work'
              ? { label: 'Đang khoan', color: '#3b82f6' }
              : item?.kind === 'work'
                ? { label: 'Đang làm việc', color: PHASE_COLOR.loading }
                : { label: d.deviceStatus === 'maintenance' ? 'Bảo dưỡng (ở kho)' : 'Dừng (ở kho)', color: twinColor(d.deviceStatus) };
    return (
        // Không cuộn (chủ dự án 2026-12-26): mọi dòng gọn vừa một bảng; bare = nằm chung bảng với đồng hồ (OverviewMap)
        <Box {...(compact ? {} : { 'data-twin-info': '' })} sx={{ ...(bare ? {} : hudPanelSx(p)), p: bare ? '4px 14px 10px' : '10px 14px', flex: 1, minHeight: 0, overflow: 'hidden' }}>
            {(!compact || onClose) && (
                <Box sx={{ display: 'flex', alignItems: 'center', mb: 0.75 }}>
                    <Typography sx={{ fontFamily: MONO, fontSize: 11, letterSpacing: 1.2, color: p.muted, flex: 1 }}>
                        <b style={{ color: p.accent, marginRight: 8 }}>02</b>THÔNG TIN THIẾT BỊ
                    </Typography>
                    {onClose && (
                        <Box component="button" type="button" onClick={onClose} aria-label="Đóng thẻ thông tin" title="Đóng" sx={{ border: 0, bgcolor: 'transparent', color: p.muted, cursor: 'pointer', fontSize: 16, lineHeight: 1, p: 0.25, '&:hover': { color: p.ink } }}>
                            ✕
                        </Box>
                    )}
                </Box>
            )}
            {!d ? (
                <Typography sx={{ fontFamily: MONO, fontSize: 12.5, color: p.muted }}>Bấm vào một chấm trên bản đồ hoặc một dòng trong danh sách để xem.</Typography>
            ) : (
                <>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
                        <Icon sx={{ fontSize: 26, color: p.accent }} />
                        <Typography noWrap sx={{ fontFamily: MONO, fontSize: 21, fontWeight: 700, color: p.ink, flex: 1 }}>
                            {deviceTitle(d)}
                        </Typography>
                    </Box>
                    {!compact && img && (
                        <Box sx={{ display: 'flex', justifyContent: 'center', py: 0.5 }}>
                            <img src={img} alt="" draggable={false} style={{ height: 54, objectFit: 'contain' }} />
                        </Box>
                    )}
                    {d.vehicleNumber && <Row label="Biển số">{d.vehicleNumber}</Row>}
                    {!compact && <Row label="Mã thiết bị">{d.code}</Row>}
                    {!compact && <Row label="Chủng loại">{d.model || '—'}</Row>}
                    <Row label="Đơn vị">{d.department?.name || d.department?.code || '—'}</Row>
                    <Row label="Trạng thái">
                        <span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: '50%', background: twinColor(d.deviceStatus), marginRight: 6 }} />
                        {statusLabel(d.deviceStatus)}
                    </Row>
                    <Row label="Lệnh hôm nay">{d.orderStatus ? ORDER_STATUS_LABEL[d.orderStatus] ?? d.orderStatus : 'Chưa có lệnh'}</Row>
                    {nowText && (
                        <Row label="Hiện đang">
                            <span style={{ display: 'inline-block', width: 9, height: 9, borderRadius: '50%', background: nowText.color, marginRight: 6 }} />
                            {nowText.label}
                        </Row>
                    )}
                    {d.group === 'truck' && (
                        <Row label="Máy xúc phục vụ">{servingExcavator ? deviceTitle(servingExcavator) : '—'}</Row>
                    )}
                    {d.group === 'excavator' && (
                        <>
                            <Row label={d.work ? workVerb(d.work) : 'Đang xúc'}>
                                {d.work ? (d.work.materials.length ? d.work.materials.join(', ') : 'Chưa chọn vật liệu') : 'Chưa có lệnh'}
                                {d.work && (d.work.fromLocations?.length ?? 0) > 0 && <div style={{ fontWeight: 400, fontSize: 11.5, color: p.muted }}>Tầng: {d.work.fromLocations!.join(', ')}</div>}
                                {d.work && d.work.locations.length > 0 && <div style={{ fontWeight: 400, fontSize: 11.5, color: p.muted }}>Bãi: {d.work.locations.join(', ')}</div>}
                            </Row>
                        </>
                    )}
                    {d.group === 'excavator' && queue && (
                        <>
                            <Row label="Đang nhận tải">{queue.loading ? nameOf(queue.loading) : '—'}</Row>
                            <Row label="Xe chờ">{names(queue.waiting, 3)}</Row>
                            <Row label="Xe đã rời điểm xúc">{names(queue.left, 3)}</Row>
                        </>
                    )}
                    {d.group === 'excavator' && !queue && (
                        <Row label="Xe đang xúc">
                            {servedTrucks.length === 0 ? (
                                '—'
                            ) : (
                                <>
                                    {servedTrucks.length} xe
                                    <div style={{ fontWeight: 400, fontSize: 11.5, color: p.muted }}>
                                        {servedTrucks.slice(0, 6).map(deviceTitle).join(', ')}
                                        {servedTrucks.length > 6 ? '…' : ''}
                                    </div>
                                </>
                            )}
                        </Row>
                    )}
                    <Row label="Sản lượng">{out.text}</Row>
                    {!compact && <Row label="Nhiên liệu tiêu thụ">{d.fuelUsed === null ? '—' : `${fmt(d.fuelUsed)} lít`}</Row>}
                    {!compact && (
                        <Row label="Vị trí GPS">
                            <span style={{ fontWeight: 400, color: p.muted }}>Chưa có</span>
                        </Row>
                    )}
                    {!compact && (
                    <Typography sx={{ fontFamily: MONO, fontSize: 10.5, color: p.muted, mt: 0.75 }}>
                            {out.source === 'tk' ? 'Sản lượng: từ Thống kê, cả ngày sản xuất. ' : 'Sản lượng: theo báo chuyến của Điều phối trong ngày. '}
                            {twin.tkError && d.group === 'truck' ? 'Chưa lấy được số Thống kê. ' : ''}
                            Vị trí xe trên bản đồ là mô phỏng, chưa có GPS.
                        </Typography>
                    )}
                </>
            )}
        </Box>
    );
}
