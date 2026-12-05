import React from "react";
import { Box, Typography } from "@mui/material";
import { useAtom } from "jotai";
import { userAtom } from "../atoms/userAtoms";
import { hasPermission, permissionMode } from "./access";
import { canSeeThongKe } from "../layout/thongkeMenu";
import { HIDDEN_MODULES, LEGACY_BACKEND } from "../config/features";

interface Props {
  /** khoá module (config/modules.js); "tk" = có xem ít nhất một màn Thống kê */
  module: string;
  children: React.ReactNode;
}

// Chặn mở trang bằng đường dẫn trực tiếp khi người dùng đã được cấu hình quyền mới mà không có quyền Xem.
// Người chưa cấu hình (legacy) và admin không bị ảnh hưởng — hành vi cũ giữ nguyên. Đây chỉ là lớp giao diện;
// lớp bảo vệ thật nằm ở backend (middleware/permission.js, quyền token Thống kê).
const RequireModule = ({ module, children }: Props) => {
  const [user] = useAtom(userAtom);
  // Backend cũ chưa có danh mục Chức vụ; module bị ẩn ở bản này (VITE_HIDE_MODULES): chặn cả khi gõ thẳng đường dẫn
  if ((LEGACY_BACKEND && module === "official-positions") || HIDDEN_MODULES.has(module)) {
    return (
      <Box sx={{ p: 4, textAlign: "center" }}>
        <Typography variant="h5" gutterBottom>
          Mục này chưa có ở phiên bản hiện tại
        </Typography>
      </Box>
    );
  }
  // Cài đặt hệ thống: CHỈ admin (chủ dự án 2026-12-05) — áp cho mọi chế độ phân quyền, kể cả khi gõ thẳng đường dẫn /system
  if (module === "system" && user && String(user.role || "").toLowerCase() !== "admin") {
    return (
      <Box sx={{ p: 4, textAlign: "center" }}>
        <Typography variant="h5" gutterBottom>
          Chỉ quản trị viên (admin) được xem Cài đặt hệ thống
        </Typography>
      </Box>
    );
  }
  if (!user) return <>{children}</>; // đang tải thông tin người dùng
  const mode = permissionMode(user);
  if (mode === "legacy" || mode === "full") return <>{children}</>;
  const ok = module === "tk" ? canSeeThongKe(user) : hasPermission(user, module, "r");
  if (ok) return <>{children}</>;
  return (
    <Box sx={{ p: 4, textAlign: "center" }}>
      <Typography variant="h5" gutterBottom>
        Bạn không có quyền xem mục này
      </Typography>
      <Typography color="text.secondary">
        Liên hệ quản trị viên để được cấp quyền (Phòng ban → Chức danh → Cán bộ nhân viên).
      </Typography>
    </Box>
  );
};

export default RequireModule;
