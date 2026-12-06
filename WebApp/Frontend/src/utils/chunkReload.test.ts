// Chạy bằng vitest với cờ --globals: copy chunkReload.ts + file này vào thư mục tạm rồi `npx vitest run --globals`.
// Dùng describe/it/expect toàn cục (kiểu của @types/jest) nên `tsc` của frontend không cần thư viện vitest.
import { hasOpenDialog, isChunkLoadError, shouldReloadNow } from "./chunkReload";

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe("tự tải lại khi file giao diện cũ không còn (sau triển khai)", () => {
  it("nhận đúng lỗi của các trình duyệt", () => {
    // đúng thông điệp ghi được trên bản thật 2026-12-06 11:07
    expect(isChunkLoadError(new TypeError("Failed to fetch dynamically imported module: https://dieuhanhquanlythietbitcs.vn/assets/OrderByUser-6yKm4Cl7.js"))).toBe(true);
    expect(isChunkLoadError("error loading dynamically imported module: x.js")).toBe(true); // Firefox
    expect(isChunkLoadError("Importing a module script failed.")).toBe(true); // Safari
    expect(isChunkLoadError(new Error("Unable to preload CSS for /assets/a.css"))).toBe(true);
  });
  it("không động tới lỗi khác", () => {
    expect(isChunkLoadError(new TypeError("Cannot read properties of undefined (reading 'map')"))).toBe(false);
    expect(isChunkLoadError("Failed to fetch")).toBe(false); // lỗi mạng gọi API
    expect(isChunkLoadError(undefined)).toBe(false);
  });
  it("chỉ tải lại 1 lần trong 30 giây (không lặp vô hạn)", () => {
    const s = mem();
    expect(shouldReloadNow(s, 1_000_000)).toBe(true);
    expect(shouldReloadNow(s, 1_010_000)).toBe(false);
    expect(shouldReloadNow(s, 1_031_000)).toBe(true);
  });
  it("đang mở hộp thoại (vd. Nhập nhanh) → không tự tải lại, tránh mất dữ liệu đang nhập", () => {
    expect(hasOpenDialog({ querySelector: () => ({}) as any })).toBe(true);
    expect(hasOpenDialog({ querySelector: () => null })).toBe(false);
    expect(hasOpenDialog({ querySelector: () => { throw new Error("x"); } })).toBe(true);
  });
  it("không có sessionStorage → không tự tải lại", () => {
    const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => {} };
    expect(shouldReloadNow(broken, 1)).toBe(false);
  });
});
