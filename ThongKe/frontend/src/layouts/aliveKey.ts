/**
 * Khoá giữ sống của một đường dẫn (KeepAliveOutlet + useTabStore).
 *
 * Mặc định mỗi đường dẫn là một trang riêng. Riêng Đầu báo cáo, mọi báo cáo (`/bao-cao/dau-bao-cao/151`,
 * `/bao-cao/dau-bao-cao/KT-1A`…) là CÙNG một màn: danh sách bên trái giữ nguyên, chỉ đổi báo cáo bên phải.
 * Trước 2026-12-20 mỗi báo cáo là một trang mới nên danh sách cuộn về đầu sau mỗi lần chọn (chủ dự án báo).
 */
const SHARED_PREFIXES = ["/bao-cao/dau-bao-cao"];

export function aliveKey(pathname: string): string {
  for (const p of SHARED_PREFIXES) {
    if (pathname === p || pathname.startsWith(`${p}/`)) return p;
  }
  return pathname;
}
