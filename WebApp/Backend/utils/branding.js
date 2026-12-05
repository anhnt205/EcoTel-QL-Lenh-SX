// Kiểm tra / chuẩn hoá cấu hình giao diện (logo, tên phần mềm, tên công ty, màu chủ đạo).
// Tách riêng khỏi route để có thể test thuần (xem tests/branding.test.js).

const MAX_SOFTWARE_NAME = 120;
const MAX_COMPANY_NAME = 160;
// Logo lưu dạng data URL; frontend đã thu nhỏ ảnh (<= 256px) nên thường chỉ vài chục KB.
const MAX_LOGO_CHARS = 1000000;
const LOGO_RE = /^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/;
// Ảnh nền banner đầu trang (2026-12-05): ảnh to hơn logo nhiều; frontend thu nhỏ về <= 1600 px bề rộng và nén JPEG nên thường 150–400 KB.
const MAX_BANNER_CHARS = 2500000;
const BANNER_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
// Độ cao banner đầu trang theo % so với mặc định (2026-12-05, chủ dự án): 100 = mặc định, 0 = ẩn banner (logo hiện ở thanh menu)
const MIN_BANNER_SCALE = 0;
const MAX_BANNER_SCALE = 100;
const DEFAULT_BANNER_SCALE = 100;
// Nền mặc định của trang Tổng quan (2026-12-05, chủ dự án): 'dark' (mặc định) hoặc 'light'; mỗi người vẫn tự đổi bằng nút trên trang
const OVERVIEW_MODES = ['dark', 'light'];
const DEFAULT_OVERVIEW_MODE = 'dark';

/**
 * body: { softwareName?, companyName?, primaryColor?, logo? }
 *  - khoá vắng mặt (undefined) -> giữ nguyên giá trị hiện tại (không có trong `changes`)
 *  - chuỗi rỗng / null          -> xoá, quay về mặc định của ứng dụng
 * Trả về { errors: string[], changes: object }.
 */
function sanitizeBranding(body) {
  const errors = [];
  const changes = {};
  const src = body && typeof body === 'object' ? body : {};

  const text = (key, label, max) => {
    if (src[key] === undefined) return;
    if (src[key] === null) {
      changes[key] = '';
      return;
    }
    if (typeof src[key] !== 'string') {
      errors.push(`${label} không hợp lệ`);
      return;
    }
    const v = src[key].trim();
    if (v.length > max) {
      errors.push(`${label} tối đa ${max} ký tự`);
      return;
    }
    changes[key] = v;
  };
  text('softwareName', 'Tên phần mềm', MAX_SOFTWARE_NAME);
  text('companyName', 'Tên công ty', MAX_COMPANY_NAME);

  if (src.primaryColor !== undefined) {
    if (src.primaryColor === null || src.primaryColor === '') {
      changes.primaryColor = '';
    } else if (typeof src.primaryColor === 'string' && COLOR_RE.test(src.primaryColor.trim())) {
      changes.primaryColor = src.primaryColor.trim().toLowerCase();
    } else {
      errors.push('Màu chủ đạo phải có dạng #RRGGBB');
    }
  }

  if (src.logo !== undefined) {
    if (src.logo === null || src.logo === '') {
      changes.logo = '';
    } else if (typeof src.logo !== 'string' || !LOGO_RE.test(src.logo)) {
      errors.push('Logo phải là ảnh PNG, JPG, WEBP, GIF hoặc SVG');
    } else if (src.logo.length > MAX_LOGO_CHARS) {
      errors.push('Logo quá lớn, vui lòng chọn ảnh nhỏ hơn');
    } else {
      changes.logo = src.logo;
    }
  }

  // Ảnh nền banner: cùng quy ước với logo (vắng = giữ nguyên; rỗng/null = về ảnh mặc định)
  if (src.banner !== undefined) {
    if (src.banner === null || src.banner === '') {
      changes.banner = '';
    } else if (typeof src.banner !== 'string' || !BANNER_RE.test(src.banner)) {
      errors.push('Ảnh nền banner phải là ảnh PNG, JPG hoặc WEBP');
    } else if (src.banner.length > MAX_BANNER_CHARS) {
      errors.push('Ảnh nền banner quá lớn, vui lòng chọn ảnh nhỏ hơn');
    } else {
      changes.banner = src.banner;
    }
  }

  // Độ cao banner: số nguyên 0..100; null/rỗng = về mặc định (100)
  if (src.bannerScale !== undefined) {
    if (src.bannerScale === null || src.bannerScale === '') {
      changes.bannerScale = DEFAULT_BANNER_SCALE;
    } else if (Number.isInteger(src.bannerScale) && src.bannerScale >= MIN_BANNER_SCALE && src.bannerScale <= MAX_BANNER_SCALE) {
      changes.bannerScale = src.bannerScale;
    } else {
      errors.push(`Độ cao banner phải là số nguyên từ ${MIN_BANNER_SCALE} đến ${MAX_BANNER_SCALE}`);
    }
  }

  // Nền mặc định trang Tổng quan: 'dark' | 'light'; null/rỗng = về mặc định (dark)
  if (src.overviewMode !== undefined) {
    if (src.overviewMode === null || src.overviewMode === '') {
      changes.overviewMode = DEFAULT_OVERVIEW_MODE;
    } else if (OVERVIEW_MODES.includes(src.overviewMode)) {
      changes.overviewMode = src.overviewMode;
    } else {
      errors.push('Nền Tổng quan chỉ nhận dark hoặc light');
    }
  }

  return { errors, changes };
}

// Bản trả về cho trình duyệt: KHÔNG chứa nội dung logo, chỉ cho biết có logo + phiên bản để cache URL.
function toPublicBranding(value) {
  const v = value || {};
  return {
    softwareName: v.softwareName || '',
    companyName: v.companyName || '',
    primaryColor: v.primaryColor || '',
    hasLogo: Boolean(v.logo),
    logoVersion: v.logo ? v.logoUpdatedAt || 1 : null,
    hasBanner: Boolean(v.banner),
    bannerVersion: v.banner ? v.bannerUpdatedAt || 1 : null,
    bannerScale: Number.isInteger(v.bannerScale) && v.bannerScale >= MIN_BANNER_SCALE && v.bannerScale <= MAX_BANNER_SCALE ? v.bannerScale : DEFAULT_BANNER_SCALE,
    overviewMode: OVERVIEW_MODES.includes(v.overviewMode) ? v.overviewMode : DEFAULT_OVERVIEW_MODE,
  };
}

module.exports = {
  sanitizeBranding,
  toPublicBranding,
  MAX_SOFTWARE_NAME,
  MAX_COMPANY_NAME,
  MAX_LOGO_CHARS,
  MAX_BANNER_CHARS,
  MIN_BANNER_SCALE,
  MAX_BANNER_SCALE,
  DEFAULT_BANNER_SCALE,
  DEFAULT_OVERVIEW_MODE,
};
