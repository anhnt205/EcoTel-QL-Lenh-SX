/**
 * Nhóm của từng danh mục trong menu "Danh mục" (bố cục chủ dự án chốt 2026-11-09, khớp
 * WebApp/Frontend/src/layout/thongkeMenu.ts bên Điều phối) — dùng cho đường dẫn (breadcrumb):
 * Danh mục > <nhóm> > <tên danh mục>.
 *
 * Khoá = `config.title`. Danh mục không có ở đây (Phân loại, Chủng loại xe + Phân loại...) rơi về
 * `config.breadcrumb` cũ.
 */
export const CATALOG_GROUP_BY_TITLE: Record<string, { group: string; label?: string }> = {
  // Loại hàng
  "Chủng loại hàng": { group: "Loại hàng" },
  "Nhóm chủng loại hàng": { group: "Loại hàng" },
  "Sản phẩm nghiệm thu": { group: "Loại hàng" },
  "TTL CLH": { group: "Loại hàng" },
  "CLH mẫu 5a": { group: "Loại hàng" },
  "CLH mẫu 4a": { group: "Loại hàng" },
  "Tỷ trọng": { group: "Loại hàng" },
  // Vị trí
  "Nơi nhận tải / Vị trí xuất": { group: "Vị trí" },
  "Nơi dỡ tải / Vị trí nhập": { group: "Vị trí" },
  "Nơi chất tải": { group: "Vị trí" },
  "Khu vực xúc": { group: "Vị trí" },
  "Nhóm vỉa": { group: "Vị trí" },
  // Thiết bị
  "Chủng loại xe": { group: "Thiết bị" },
  "Chủng loại máy": { group: "Thiết bị" },
  "Chủng loại máy xúc": { group: "Thiết bị" },
  "Chủng loại xe (NL)": { group: "Thiết bị" },
  "Chủng loại xe + DMNL": { group: "Thiết bị" },
  "Xe": { group: "Thiết bị" },
  "Máy": { group: "Thiết bị" },
  "Hạng xe/máy": { group: "Thiết bị" },
  "Nhóm hạng xe/máy": { group: "Thiết bị" },
  // Số Trắc địa
  "STD (Đất CN)": { group: "Số Trắc địa" },
  "STD (Đất SX/Than SX)": { group: "Số Trắc địa" },
  "Áp Tkm": { group: "Số Trắc địa" },
  // Danh mục khác
  "Hệ số": { group: "Danh mục khác", label: "Hệ số điều chỉnh" },
  "Hệ số than nhập kho": { group: "Danh mục khác" },
  "Hệ số đá thải": { group: "Danh mục khác" },
  "Hệ số trừ đá": { group: "Danh mục khác" },
  "Hệ số xít": { group: "Danh mục khác" },
  "Định mức ca theo máy xúc": { group: "Danh mục khác" },
  "Hệ số tấn DDLT": { group: "Danh mục khác" },
  "Năng suất xúc (966)": { group: "Thiết bị" },
  "Hệ số ĐMNL theo mùa": { group: "Danh mục khác" },
  "Hệ số ĐMNL theo hạng xe": { group: "Danh mục khác" },
  "Hệ số ĐMNL theo cải tạo ben": { group: "Danh mục khác" },
  "Hệ số Than (CN-NK)": { group: "Danh mục khác" },
  "Hệ số BSNL": { group: "Danh mục khác" },
  "HSDML": { group: "Danh mục khác" },
  "Kỳ báo cáo": { group: "Danh mục khác" },
  "Ca làm việc": { group: "Danh mục khác" },
};

/** Đường dẫn hiển thị cho 1 danh mục: `trail` = các mục cha (Danh mục, nhóm), `leaf` = tên trang. */
export function catalogBreadcrumbTrail(config: {
  title: string;
  breadcrumb: string[];
}): { trail: string[]; leaf: string } {
  const hit = CATALOG_GROUP_BY_TITLE[config.title];
  if (!hit) return { trail: config.breadcrumb, leaf: config.title };
  return { trail: ["Danh mục", hit.group], leaf: hit.label ?? config.title };
}
