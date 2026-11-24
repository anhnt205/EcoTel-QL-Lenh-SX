import React from "react";
import { Alert, Box, Button, Typography } from "@mui/material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import AccessControlService from "../../services/accessControlService";
import api from "../../config/api.config";
import { showErrorAlert, showSuccessAlert } from "../Alert";

interface Props {
  departmentId?: string;
  positionId?: string;
  /** cán bộ đang sửa (để biết có quyền riêng cũ không); undefined khi tạo mới */
  userId?: string;
  hasCustomPermissions?: boolean;
  /** gọi sau khi xoá quyền riêng cũ (làm mới dữ liệu cán bộ) */
  onCleared?: () => void;
}

// Khối thông tin trong form Cán bộ nhân viên: quyền được TỰ ĐỘNG cấp theo (phòng ban, chức danh) đã chọn.
// Chỉnh quyền ở Cài đặt hệ thống → Phân quyền; ở đây chỉ cho biết cán bộ sẽ nhận quyền gì.
const UserAccessInfo = ({ departmentId, positionId, userId, hasCustomPermissions, onCleared }: Props) => {
  const queryClient = useQueryClient();
  const { data: departments } = useQuery({
    queryKey: ["access-overview"],
    queryFn: AccessControlService.overview,
  });

  const clearCustom = useMutation({
    mutationFn: async () => (await api.delete(`/permissions/users/${userId}/custom-permissions`)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      showSuccessAlert("Đã bỏ quyền riêng — tài khoản ăn theo chức danh của phòng ban");
      onCleared?.();
    },
    onError: (e: any) => showErrorAlert(e?.response?.data?.message || e?.message || "Thất bại"),
  });

  const dept = departments?.find((d) => d._id === departmentId);
  const grant = dept?.positions.find((p) => p.position === positionId);

  let message: React.ReactNode;
  let severity: "info" | "success" | "warning" = "info";
  if (!departmentId || !positionId) {
    message = "Chọn phòng ban và chức danh: tài khoản sẽ tự động được phân quyền theo chức danh trong phòng ban đó.";
  } else if (!dept) {
    message = "Đang tải cấu hình phân quyền…";
  } else if (!grant) {
    severity = "warning";
    message = (
      <>
        Phòng ban "{dept.name}" chưa chọn chức danh này nên tài khoản vẫn theo quyền vai trò cũ. Vào <b>Hệ thống → Phân quyền →
        Phòng ban</b> để thêm chức danh vào phòng ban.
      </>
    );
  } else if (!grant.configured) {
    severity = "warning";
    message = (
      <>
        Chức danh đã được phòng ban chọn nhưng chưa tick quyền — tài khoản vẫn theo quyền vai trò cũ. Vào <b>Hệ thống → Phân
        quyền → Chức danh</b> để tick Thêm/Xem/Sửa/Xoá.
      </>
    );
  } else {
    severity = "success";
    const n = (grant.permissions || []).filter((p) => p.r || p.c || p.u || p.d).length;
    message = `Tài khoản tự động nhận quyền của chức danh này trong phòng ban "${dept.name}" (${n} chức năng).`;
  }

  return (
    <Box sx={{ border: "1px solid #e5e9f0", borderRadius: 1, p: 2 }}>
      <Typography fontWeight={700}>Phân quyền chức năng</Typography>
      <Alert severity={severity} sx={{ mt: 1 }}>
        {message}
      </Alert>
      {hasCustomPermissions && userId && (
        <Alert
          severity="warning"
          sx={{ mt: 1 }}
          action={
            <Button color="inherit" size="small" disabled={clearCustom.isPending} onClick={() => clearCustom.mutate()}>
              Bỏ quyền riêng
            </Button>
          }
        >
          Tài khoản này còn một bộ quyền riêng từ cách phân quyền cũ và đang được ưu tiên hơn quyền theo chức danh.
        </Alert>
      )}
    </Box>
  );
};

export default UserAccessInfo;
