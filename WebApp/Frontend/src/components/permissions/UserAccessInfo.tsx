import React from "react";
import { Alert, Box, Button, Typography } from "@mui/material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import AccessControlService from "../../services/accessControlService";
import { showErrorAlert, showSuccessAlert } from "../Alert";

interface Props {
  departmentId?: string;
  /** id CHỨC VỤ — ăn theo chức danh đã chọn (Position.officialPosition) */
  positionId?: string;
  /** tên chức vụ để hiển thị */
  officialPositionName?: string;
  /** đã chọn chức danh chưa */
  hasTitle?: boolean;
  /** cán bộ đang sửa (để biết có quyền riêng không); undefined khi tạo mới */
  userId?: string;
  hasCustomPermissions?: boolean;
  /** gọi sau khi bỏ quyền riêng (làm mới dữ liệu cán bộ) */
  onCleared?: () => void;
}

// Khối thông tin trong form Cán bộ nhân viên: quyền được TỰ ĐỘNG cấp theo (đơn vị, chức vụ) đã chọn.
// Chỉnh quyền ở Hệ thống → Phân quyền; ở đây chỉ cho biết cán bộ sẽ nhận quyền gì.
const UserAccessInfo = ({ departmentId, positionId, officialPositionName, hasTitle, userId, hasCustomPermissions, onCleared }: Props) => {
  const queryClient = useQueryClient();
  const { data: departments } = useQuery({
    queryKey: ["access-overview"],
    queryFn: AccessControlService.overview,
  });

  const clearCustom = useMutation({
    mutationFn: () => AccessControlService.clearUserPermissions(userId!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      showSuccessAlert("Đã bỏ quyền riêng — tài khoản ăn theo quyền của chức vụ trong đơn vị");
      onCleared?.();
    },
    onError: (e: any) => showErrorAlert(e?.response?.data?.message || e?.message || "Thất bại"),
  });

  const dept = departments?.find((d) => d._id === departmentId);
  const grant = dept?.positions.find((p) => p.position === positionId);

  let message: React.ReactNode;
  let severity: "info" | "success" | "warning" = "info";
  if (!departmentId || !hasTitle) {
    message = "Chọn đơn vị và chức danh: chức vụ ăn theo chức danh, tài khoản tự động được phân quyền theo chức vụ trong đơn vị đó.";
  } else if (!positionId) {
    severity = "warning";
    message = (
      <>
        Chức danh này chưa thuộc chức vụ nào nên tài khoản vẫn theo quyền vai trò cũ. Vào <b>Danh mục → Chức vụ</b> để thêm
        chức danh này vào một chức vụ.
      </>
    );
  } else if (!dept) {
    message = "Đang tải cấu hình phân quyền…";
  } else if (!grant) {
    severity = "warning";
    message = (
      <>
        Đơn vị "{dept.name}" chưa chọn chức vụ này nên tài khoản vẫn theo quyền vai trò cũ. Vào <b>Hệ thống → Phân quyền →
        Phòng ban</b> để thêm chức vụ vào đơn vị.
      </>
    );
  } else if (!grant.configured) {
    severity = "warning";
    message = (
      <>
        Chức vụ đã được đơn vị chọn nhưng chưa tick quyền — tài khoản vẫn theo quyền vai trò cũ. Vào <b>Hệ thống → Phân quyền →
        Chức vụ</b> để tick Thêm/Xem/Sửa/Xoá.
      </>
    );
  } else {
    severity = "success";
    const n = (grant.permissions || []).filter((p) => p.r || p.c || p.u || p.d).length;
    message = `Tài khoản tự động nhận quyền của chức vụ này trong đơn vị "${dept.name}" (${n} chức năng).`;
  }

  return (
    <Box sx={{ border: "1px solid #e5e9f0", borderRadius: 1, p: 2 }}>
      <Typography fontWeight={700}>Phân quyền chức năng</Typography>
      {hasTitle && (
        <Typography variant="body2" sx={{ mt: 0.5 }}>
          Chức vụ (theo chức danh): <b>{positionId ? officialPositionName || "—" : "chưa gắn"}</b>
        </Typography>
      )}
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
          Tài khoản này đang có <b>quyền riêng</b> (Hệ thống → Phân quyền → Tài khoản), được ưu tiên hơn quyền theo chức vụ.
        </Alert>
      )}
    </Box>
  );
};

export default UserAccessInfo;
