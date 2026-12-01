// Định dạng dùng chung của báo cáo năng suất PXVT (tách riêng để các màn hình không import vòng tròn nhau).
import type { Palette } from './overviewTheme';

export const fmtNum = (v: number | null | undefined, d = 0) =>
    v == null ? '–' : v.toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });

/** Màu theo tỉ lệ hoàn thành kế hoạch: ≥100% xanh, ≥90% vàng, thấp hơn đỏ. */
export const pctColor = (v: number | null | undefined, p: Palette) =>
    v == null ? p.muted : v >= 100 ? p.order[1] : v >= 90 ? p.order[2] : p.order[3];
