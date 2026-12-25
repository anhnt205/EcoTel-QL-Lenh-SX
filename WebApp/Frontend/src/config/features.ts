import { AutoUser, openForUser } from "../utils/autoLogin";

// Cờ tính năng đọc LÚC BUILD (CRA nhúng REACT_APP_* vào bundle).
//
// REACT_APP_TK_EMBED=true: bật chế độ "Thống kê là gốc danh mục" — menu Thống
// kê (nhúng cùng domain qua /thong-ke/) xuất hiện, các mục danh mục đã chuyển
// sang Thống kê (đơn vị, chức danh, ca, phân loại/chủng loại thiết bị) bị ẩn
// khỏi menu Điều phối. Mặc định TẮT → giao diện và hành vi y như cũ, nên gộp
// code vào nhánh không làm đổi bản đang chạy thật cho tới khi bật cờ khi build.
// Phải bật cùng lúc với CATALOG_MASTER=thongke ở backend (xem catalogLock.js).
export const TK_EMBED = ((import.meta as any).env?.VITE_TK_EMBED ?? (import.meta as any).env?.REACT_APP_TK_EMBED) === "true";

// Menu "Thống kê sản lượng": mở phần mềm Thống kê ở TAB MỚI (chủ dự án yêu cầu 2026-12-06). Đổi địa chỉ khi build bằng
// VITE_THONGKE_URL; mặc định là bản Thống kê đang chạy trên server.
export const THONGKE_URL: string = (import.meta as any).env?.VITE_THONGKE_URL || "http://14.225.71.145:6883";
// Bản nhúng Thống kê (TK_EMBED, vd. :6883) đã có sẵn menu Thống kê và chính là địa chỉ trên → không hiện mục mở tab mới (tránh tự trỏ về mình).
export const SHOW_THONGKE_LINK = !TK_EMBED;
// Vào thẳng, không qua màn đăng nhập (chủ dự án 2026-12-09): tên đăng nhập đang dùng + mật khẩu mặc định — utils/autoLogin.ts.
export const openThongKe = (user?: AutoUser | null) => openForUser("thongke", THONGKE_URL, user);

// Menu "Quản lý thiết bị": mở phần mềm Quản lý thiết bị ở TAB MỚI (chủ dự án yêu cầu 2026-12-06), cách làm như "Thống kê sản lượng".
// Đổi địa chỉ khi build bằng VITE_THIETBI_URL. Là phần mềm khác → hiện ở MỌI bản (kể cả bản nhúng Thống kê :6883).
export const THIETBI_URL: string = (import.meta as any).env?.VITE_THIETBI_URL || "http://14.225.71.145:6886";
// Bên Quản lý thiết bị tên đăng nhập là SỐ THẺ LƯƠNG.
export const openThietBi = (user?: AutoUser | null) => openForUser("thietbi", THIETBI_URL, user);

// VITE_LEGACY_BACKEND=true: giao diện MỚI chạy trên backend CŨ (bản `main`, chưa có các API mới). Dùng khi chỉ nâng cấp giao
// diện lên bản thật mà KHÔNG đổi backend/CSDL (2026-12-05, chủ dự án). Ẩn mọi phần cần API chỉ có ở backend mới:
// bảng điều hành máy xúc, Năng suất PXVT (Google Sheet), lọc cột kiểu Excel của Lệnh sản xuất, danh mục Chức vụ,
// Hệ thống > Cấu hình giao diện / Phân quyền, cột "Phần mềm Thống kê". Mặc định TẮT → hành vi như bản dev đầy đủ.
export const LEGACY_BACKEND = (import.meta as any).env?.VITE_LEGACY_BACKEND === "true";

// Tab Hệ thống > "Cấu hình giao diện" (tên, logo, ảnh nền banner) + khởi tạo cấu hình giao diện từ /settings/branding cần API của backend
// (có ở backend bản thật từ 2026-12-05). VITE_BRANDING_API=true hiện lại phần này dù VITE_LEGACY_BACKEND=true.
export const NO_BRANDING = LEGACY_BACKEND && (import.meta as any).env?.VITE_BRANDING_API !== "true";

// Nút chuyển sang màn Digital Twin ở Tổng quan cần API GET /dispatch-board/twin (backend bản thật có từ 2026-12-26).
// VITE_TWIN_API=true hiện lại màn này dù VITE_LEGACY_BACKEND=true.
export const NO_TWIN = LEGACY_BACKEND && (import.meta as any).env?.VITE_TWIN_API !== "true";

// Nút "Lấy từ Thống kê" / "So sánh" ở bảng Năng suất PXVT cần API GET /sheet-reports/productivity/thongke.
// VITE_TK_PRODUCTIVITY_API=true hiện lại hai nút dù VITE_LEGACY_BACKEND=true (API tự báo 503 nếu máy chủ chưa nối Thống kê).
export const NO_TK_PRODUCTIVITY = LEGACY_BACKEND && (import.meta as any).env?.VITE_TK_PRODUCTIVITY_API !== "true";

// VITE_HIDE_MODULES="dashboard,orders": ẩn hẳn các module (khoá như config/modules.js) khỏi menu và chặn mở bằng đường dẫn,
// với MỌI người dùng kể cả admin. Bản 6883 (gdata) đặt "dashboard,orders" — chủ dự án 2026-12-05: "Bỏ menu tổng quan và lệnh
// sản xuất khỏi 6883". Bản thật không đặt biến này → giữ nguyên. Ẩn "dashboard" thì "/" chuyển sang mục menu đầu tiên.
export const parseHiddenModules = (raw: unknown): ReadonlySet<string> =>
  new Set(
    String(raw ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
export const HIDDEN_MODULES = parseHiddenModules((import.meta as any).env?.VITE_HIDE_MODULES);

// Tab Hệ thống > "Khóa dữ liệu" cần API /data-lock của backend (có ở backend bản thật từ 2026-12-05). VITE_DATALOCK_API=true hiện tab dù VITE_LEGACY_BACKEND=true.
export const NO_DATALOCK = LEGACY_BACKEND && (import.meta as any).env?.VITE_DATALOCK_API !== "true";

// Nút ba chấm lọc kiểu Excel ở tiêu đề cột bảng lệnh cần API `field__in` + /orders/column-values của backend (có ở backend
// bản thật từ 2026-12-07). VITE_COLUMN_FILTER_API=true hiện lại nút lọc cột dù VITE_LEGACY_BACKEND=true.
export const NO_COLUMN_FILTER = LEGACY_BACKEND && (import.meta as any).env?.VITE_COLUMN_FILTER_API !== "true";

// Tab Hệ thống > "Đồng bộ Tài sản" cần API /devices/taisan-dong-bo của backend (chỉ có trên nhánh dev, chưa có ở backend bản thật).
// VITE_TAISAN_SYNC_API=true hiện tab dù VITE_LEGACY_BACKEND=true.
export const NO_TAISAN_SYNC = LEGACY_BACKEND && (import.meta as any).env?.VITE_TAISAN_SYNC_API !== "true";
