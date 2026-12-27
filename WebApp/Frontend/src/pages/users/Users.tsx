import React, { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Box,
  IconButton,
  Typography,
  TextField,
  MenuItem,
  Autocomplete,
  InputAdornment,
  Grid,
  LinearProgress,
} from "@mui/material";
import { Visibility, VisibilityOff } from "@mui/icons-material";
import { useFormik } from "formik";
import api from "../../config/api.config";
import { Department, Position, User } from "../../types";
import { useAtom } from "jotai";
import { userAtom } from "../../atoms/userAtoms";
import imageCompression from "browser-image-compression";
import UserHistories from "../../components/Modal/UserHistories";
import {
  showConfirmAlert,
  showErrorAlert,
  showSuccessAlert,
} from "../../components/Alert";
import { StyledPopper } from "../../ui/poppers";
import { userValidationSchema } from "../../utils/validation";
import UserService from "../../services/userService";
import PositionService from "../../services/positionService";
import UserAccessInfo from "../../components/permissions/UserAccessInfo";
import { LEGACY_BACKEND, TK_EMBED } from "../../config/features";
import DepartmentService from "../../services/departmentService";
import { RoleEnum } from "../../enums";
import { parseAxiosError } from "../../utils/handleApiError";
import ImageUploadBox from "../../components/ImageUploadBox";
import { DesignListView, type DesignColumn } from "../../components/design/DesignListView";
import DesignModal from "../../components/design/DesignModal";
import MultiRowModal, { type MRField, type MRRow } from "../../components/design/MultiRowModal";
import { useDraftResume } from "../../lib/useDraft";
import DIcon from "../../components/design/DIcon";
import SignatureDialog from "../../components/thongke/SignatureDialog";
import { PenLine } from "lucide-react";

/** Danh mục Cán bộ nhân viên — bảng/cửa sổ theo thiết kế (cùng giao diện danh mục Thống kê). */
const Users: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [history, setHistory] = useState(false);
  const [signatureUser, setSignatureUser] = useState<any>(null);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [department, setDepartment] = useState("");
  const [active, setActive] = useState("");
  const [avatar, setAvatar] = useState("");
  const queryClient = useQueryClient();
  const [user] = useAtom(userAtom);
  const isAdmin = user?.role === RoleEnum.ADMIN;

  const [showPassword, setShowPassword] = useState(false);
  const handleTogglePassword = () => {
    setShowPassword((prev) => !prev);
  };

  // Lọc theo đơn vị ở máy chủ; tìm kiếm và lọc cột ở trình duyệt
  const { data: users = [], isLoading, refetch } = useQuery({
    queryKey: ["users", "", department],
    queryFn: () =>
      UserService.getAll({
        q: "",
        department: department,
      }),
  });
  const filteredUsers = React.useMemo(() => {
    if (!active) return users;
    return users.filter((o: User) => o.active === (active === "true"));
  }, [users, active]);

  const { data: positions = [] } = useQuery({
    queryKey: ["positions"],
    queryFn: PositionService.getAll,
  });
  const { data: departments = [] } = useQuery({
    queryKey: ["departments"],
    queryFn: DepartmentService.getAll,
  });
  // Chức vụ ăn theo Chức danh (danh mục Chức danh, 2026-11-30): chức danh -> chức vụ, dùng cho khối Phân quyền của form
  const officialOfPosition = (positionId?: string): { id: string; name: string } | null => {
    const p: any = (positions as any[]).find((x) => String(x._id) === String(positionId ?? ""));
    const op = p?.officialPosition;
    if (!op) return null;
    return typeof op === "object" ? { id: String(op._id), name: String(op.name ?? "") } : { id: String(op), name: "" };
  };

  const createMutation = useMutation({
    mutationFn: UserService.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      showSuccessAlert("Thêm người dùng thành công");
      handleClose();
    },
    onError: async (error: any) => {
      const message = await parseAxiosError(error);
      showErrorAlert(message);
    },
  });
  const [progress, setProgress] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const importFile = useMutation({
    mutationFn: (formData: FormData) =>
      UserService.importFile(formData, setProgress),
    onMutate: () => {
      setIsUploading(true);
      setProgress(0); // Reset tiến trình khi bắt đầu
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      setIsUploading(false);
      let combinedMessage = `Import dữ liệu hoàn tất. Đã xử lý ${data.summary.totalProcessed} bản ghi.`;
      combinedMessage += `\nĐã thêm mới: ${data.summary.insertedCount}`;
      combinedMessage += `\nĐã cập nhật: ${data.summary.updatedCount}`;

      // Thêm chi tiết lỗi nếu có
      if (data.invalidRows && data.invalidRows.length > 0) {
        combinedMessage += `\n\n--- CÓ LỖI XẢY RA TRONG QUÁ TRÌNH IMPORT ---`;
        combinedMessage += `\n${data.invalidRows.length} bản ghi không hợp lệ:`;

        // Liệt kê chi tiết một vài lỗi đầu tiên
        data.invalidRows.slice(0, 5).forEach((item: any, index: number) => {
          combinedMessage += `\n- Dòng ${index + 1}: Lỗi "${item.error}"`;
        });

        // Thông báo nếu còn nhiều lỗi hơn
        if (data.invalidRows.length > 5) {
          combinedMessage += `\n... và ${data.invalidRows.length - 5} lỗi khác.`;
        }
      }

      showSuccessAlert(combinedMessage);
    },
    onError: (error: any) => {
      setIsUploading(false);
      showErrorAlert(error.response?.data?.message || "Lỗi khi import");
    },
  });

  const exportExcel = useMutation({
    mutationFn: UserService.exportFile,
    onSuccess: () => {},
    onError: async (error: any) => {
      const message = await parseAxiosError(error);
      showErrorAlert(message);
    },
  });

  const updateMutation = useMutation({
    mutationFn: UserService.update,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      showSuccessAlert("Cập nhật người dùng thành công");
      handleClose();
    },
    onError: (error: any) => {
      showErrorAlert(error.response.data.message || error.message || "Lỗi");
    },
  });
  // Nút bật/tắt "Dùng Thống kê" (2026-11-30) — chỉ admin; ghi qua API phân quyền riêng
  const toggleThongKe = useMutation({
    mutationFn: async ({ id, enabled }: { id: string; enabled: boolean }) =>
      (await api.put(`/permissions/users/${id}/thong-ke-access`, { enabled })).data,
    onSuccess: (_d, v) => {
      // 2026-12-01 (chủ dự án: "khi ấn tắt nó vẫn hiện"): cập nhật NGAY dòng trong bộ nhớ đệm rồi mới tải lại từ máy chủ
      queryClient.setQueriesData({ queryKey: ["users"] }, (old: unknown) =>
        Array.isArray(old) ? old.map((u: any) => (u?._id === v.id ? { ...u, thongKeAccess: v.enabled } : u)) : old,
      );
      queryClient.invalidateQueries({ queryKey: ["users"], refetchType: "all" });
      showSuccessAlert(v.enabled ? "Đã bật quyền dùng Thống kê" : "Đã tắt quyền dùng Thống kê");
    },
    onError: (error: any) => {
      showErrorAlert(error?.response?.data?.message || error?.message || "Lỗi");
    },
  });
  const resetMutation = useMutation({
    mutationFn: UserService.resetPass,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      showSuccessAlert('Reset mật khẩu thành công. Mật khẩu là:"123456"');
      handleClose();
    },
    onError: async (error: any) => {
      const message = await parseAxiosError(error);
      showErrorAlert(message);
    },
  });
  const deleteMutation = useMutation({
    mutationFn: UserService.delete,
    onSuccess: (message) => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      showSuccessAlert(message || "Xóa thành công");
    },
    onError: (error: any) => {
      showErrorAlert(error.response.data.message || error.message || "Lỗi");
    },
  });

  const formik = useFormik({
    initialValues: {
      username: "",
      password: "",
      fullName: "",
      gender: "",
      email: "",
      phone: "",
      avatar: avatar,
      salaryCode: "",
      department: user?.role === RoleEnum.ADMIN ? user?.department?._id : "",
      position: undefined,
      role: "",
      ...selectedUser,
    },
    validationSchema: userValidationSchema,
    onSubmit: (values) => {
      const submitValues: Partial<User> = {
        ...values,
        // phone: values.phone ?? '',
      };
      if (!values.password) {
        delete submitValues.password;
      }
      if (selectedUser) {
        updateMutation.mutate({ ...submitValues, _id: selectedUser._id });
      } else {
        createMutation.mutate(submitValues);
      }
    },
  });

  const handleOpen = (user?: any) => {
    if (user) {
      setSelectedUser(user);
      formik.setValues({
        ...user,
        password: "",
        position:
          user.position !== null && typeof user.position === "object"
            ? user.position._id
            : user.position || "",
        department:
          user.department !== null && typeof user.department === "object"
            ? user.department._id
            : user.department || undefined,
      });
      setAvatar(user.avatar);
    } else {
      // Thêm mới: cửa sổ dạng bảng nhiều dòng (đồng bộ các danh mục khác); Chỉnh sửa vẫn dùng biểu mẫu đầy đủ (ảnh đại diện, quyền riêng)
      setSelectedUser(null);
      formik.resetForm();
      setCreateOpen(true);
      return;
    }
    setOpen(true);
  };

  const handleClose = () => {
    setOpen(false);
    setSelectedUser(null);
    setAvatar("");
    formik.resetForm();
  };

    // Mở từ nút "Bản nháp" góc phải: mở lại đúng cửa sổ Thêm mới / Chỉnh sửa đang làm dở
    const resumeRef = useRef<{ ids?: string[] } | null>(null);
    const tryResume = () => {
        const r = resumeRef.current;
        if (!r) return;
        if (!r.ids) {
            resumeRef.current = null;
            handleOpen();
            return;
        }
        const rec = (users as any[]).find((x) => r.ids!.includes(String(x._id)));
        if (!rec) return; // danh sách chưa tải xong — thử lại khi có dữ liệu
        resumeRef.current = null;
        handleOpen(rec);
    };
    useDraftResume(
        (k) => k === "users" || k.startsWith("users:edit:"),
        (rid) => {
            resumeRef.current = { ids: rid ? String(rid).split(",") : undefined };
            tryResume();
        },
    );
    useEffect(tryResume, [users]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDelete = (rows: any[]) => {
    // không xóa tài khoản quản trị hệ thống
    const ids = rows.filter((r) => r.role !== RoleEnum.ADMIN).map((r) => r._id);
    if (ids.length === 0) {
      showErrorAlert("Không tìm thấy bản ghi cần xóa");
      return;
    }
    showConfirmAlert(`Bạn có muốn xóa ${ids.length} bản ghi?`).then((result) => {
      if (result.isConfirmed) {
        deleteMutation.mutate(ids);
      }
    });
  };

  const handleImageUpload = async (
    file: File,
    type: "avatar" | "signature",
    onKey?: (fileKey: string) => void,
  ) => {
    try {
      const resizedFile = await imageCompression(file, {
        maxWidthOrHeight: 300,
        maxSizeMB: 1,
        initialQuality: 0.8,
        useWebWorker: true,
        fileType: "image/webp",
      });
      const ext = "webp";
      const fileName = `${Date.now()}-${Math.random().toString(36).substring(7)}.${ext}`;
      const res = await api.get(`/uploads/put`, { params: { fileName, type } });
      const { uploadUrl, fileKey } = res.data.data;
      const uploadRes = await fetch(uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": "image/webp" },
        body: resizedFile,
      });
      if (!uploadRes.ok) {
        throw new Error(
          `Upload failed: ${uploadRes.status} ${uploadRes.statusText}`,
        );
      }
      setAvatar(fileKey);
      formik.setFieldValue("avatar", fileKey);
      onKey?.(fileKey);
    } catch (err) {
      // Không set key nếu có lỗi bất kỳ bước nào
      showErrorAlert(
        err instanceof Error
          ? err.message
          : "Tải ảnh lên thất bại, vui lòng thử lại",
      );
    }
  };

  const columns = useMemo<DesignColumn<any>[]>(
    () => ([
      { key: "fullName", label: "Họ tên", width: 200, value: (r) => String(r.fullName ?? "") },
      { key: "salaryCode", label: "Thẻ lương", width: 120, value: (r) => String(r.salaryCode ?? "") },
      { key: "username", label: "Tài khoản", width: 150, value: (r) => String(r.username ?? "") },
      { key: "gender", label: "Giới tính", width: 100, value: (r) => String(r.gender ?? "") },
      { key: "phone", label: "Số điện thoại", width: 140, value: (r) => String(r.phone ?? "") },
      { key: "email", label: "Email", width: 210, value: (r) => String(r.email ?? "") },
      { key: "position", label: "Chức danh, nghề nghiệp", width: 220, value: (r) => r?.position?.name || "" },
      // ăn theo chức danh (không chọn riêng ở đây)
      { key: "officialPosition", label: "Chức vụ", width: 170, value: (r) => r?.position?.officialPosition?.name || "" },
      {
        key: "department",
        label: "Đơn vị",
        width: 200,
        value: (r) => (typeof r.department === "object" && r.department !== null ? r.department.name : "Chưa có"),
      },
      // 2026-11-30 (chủ dự án: "xóa giúp tôi cột phân quyền"): bỏ cột vai trò — phân quyền theo Phòng ban → Chức vụ → Tài khoản (Hệ thống)
      {
        key: "active",
        label: "Trạng thái",
        width: 130,
        value: (r) => (r.active ? "Hoạt động" : "Không hoạt động"),
        render: (r) =>
          isAdmin ? (
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input
                className="checkbox"
                type="checkbox"
                checked={!!r.active}
                onChange={(e) => updateMutation.mutate({ _id: r._id, active: e.target.checked })}
              />
              {r.active ? "Hoạt động" : "Tạm dừng"}
            </label>
          ) : r.active ? (
            "Hoạt động"
          ) : (
            "Không hoạt động"
          ),
      },
      // 2026-11-30 (chủ dự án: "tôi active tài khoản nào thì tài khoản đó mới vào được PM thống kê", "cho nút tắt bật"):
      // nút bật/tắt quyền dùng phần mềm Thống kê — mặc định tắt; quản trị viên luôn vào được.
      {
        key: "thongKeAccess",
        label: "Phần mềm Thống kê",
        width: 140,
        value: (r) => (r.role === RoleEnum.ADMIN || r.thongKeAccess ? "Có" : "Không"),
        render: (r) =>
          r.role === RoleEnum.ADMIN ? (
            <span title="Quản trị viên luôn được dùng phần mềm Thống kê">Luôn có</span>
          ) : isAdmin ? (
            // 2026-12-01 (chủ dự án): chữ cạnh ô là VIỆC SẼ LÀM khi bấm — đang tick (đang được dùng) thì "Tắt", chưa tick thì "Bật"
            <label
              style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: toggleThongKe.isPending ? "wait" : "pointer" }}
              title={r.thongKeAccess ? "Đang được dùng phần mềm Thống kê — bấm để tắt" : "Chưa được dùng phần mềm Thống kê — bấm để bật"}
            >
              <input
                className="checkbox"
                type="checkbox"
                checked={!!r.thongKeAccess}
                disabled={toggleThongKe.isPending}
                onChange={(e) => toggleThongKe.mutate({ id: r._id, enabled: e.target.checked })}
              />
              {r.thongKeAccess ? "Tắt" : "Bật"}
            </label>
          ) : r.thongKeAccess ? (
            "Có"
          ) : (
            "Không"
          ),
      },
    ] as DesignColumn<any>[]).filter((c) => !LEGACY_BACKEND || (c.key !== "thongKeAccess" && c.key !== "officialPosition")), // backend cũ chưa có Chức vụ / quyền Thống kê
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isAdmin],
  );

  const saving = createMutation.isPending || updateMutation.isPending;

  // Cột của bảng Thêm mới nhiều dòng
  const ownDepartmentId = (user as any)?.department?._id ? String((user as any).department._id) : "";
  const createFields = useMemo<MRField[]>(
    () => [
      { key: "username", label: "Tên đăng nhập", required: true, width: 160 },
      { key: "password", label: "Mật khẩu", required: true, type: "password", width: 150 },
      { key: "fullName", label: "Họ tên", required: true, width: 200 },
      { key: "gender", label: "Giới tính", type: "select", width: 110, options: [{ value: "Nam", label: "Nam" }, { value: "Nữ", label: "Nữ" }] },
      { key: "salaryCode", label: "Mã thẻ lương", required: true, width: 130 },
      { key: "email", label: "Email", width: 200 },
      { key: "phone", label: "Số điện thoại", width: 140 },
      { key: "position", label: "Chức danh", required: true, type: "select", width: 240, options: (positions as Position[]).map((p) => ({ value: p._id, label: p.name })) },
      {
        key: "department",
        label: "Đơn vị",
        required: true,
        type: "select",
        width: 200,
        disabled: user?.role === RoleEnum.MANAGER,
        options: (departments as Department[]).map((d: any) => ({ value: d._id, label: d.name })),
      },
      // 2026-11-30: bỏ ô "Vai trò (quyền cơ bản)" — tài khoản mới mặc định nhân viên, quyền theo Chức vụ (Hệ thống → Phân quyền)
    ],
    [positions, departments, user?.role],
  );
  // Chỉnh sửa: cùng các cột như Thêm mới (trừ Mật khẩu); cán bộ quản trị hệ thống không đổi vai trò
  const editFields = useMemo<MRField[]>(
    () =>
      createFields
        .filter((f) => f.key !== "password")
        .filter((f) => f.key !== "role"),
    [createFields, selectedUser?.role],
  );
  const idOf = (v: any): string => (v !== null && typeof v === "object" ? String(v._id ?? "") : String(v ?? ""));
  const editRows = useMemo<MRRow[] | null>(
    () =>
      selectedUser
        ? [
            {
              __id: String(selectedUser._id),
              username: String(selectedUser.username ?? ""),
              fullName: String(selectedUser.fullName ?? ""),
              gender: String(selectedUser.gender ?? ""),
              salaryCode: String(selectedUser.salaryCode ?? ""),
              email: String((selectedUser as any).email ?? ""),
              phone: String((selectedUser as any).phone ?? ""),
              position: idOf((selectedUser as any).position),
              department: idOf((selectedUser as any).department),
              // vai trò không còn sửa ở đây (2026-11-30)
              avatar: String((selectedUser as any).avatar ?? ""),
            },
          ]
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedUser?._id],
  );
  const createDefaults = useMemo(() => (ownDepartmentId ? { department: ownDepartmentId } : undefined), [ownDepartmentId]);
  const countActive = users.filter((o: User) => o.active).length;

  return (
    <DesignListView
      trail={["Danh mục", "Đơn vị"]}
      title="Cán bộ nhân viên"
      description="Quản lý tài khoản, đơn vị, chức danh và phân quyền của cán bộ nhân viên"
      noun="cán bộ nhân viên"
      rows={filteredUsers}
      getId={(r: any) => r._id}
      columns={columns}
      loading={isLoading}
      onRefresh={() => refetch()}
      onAdd={isAdmin ? () => handleOpen() : undefined}
      onEdit={isAdmin ? (r) => handleOpen(r) : undefined}
      onView={(r) => {
        setSelectedUser(r);
        setHistory(true);
      }}
      onDelete={isAdmin ? handleDelete : undefined}
      isRowSelectable={(r) => r.role !== RoleEnum.ADMIN}
      onImport={isAdmin ? (file) => {
        const formData = new FormData();
        formData.append("file", file);
        importFile.mutate(formData);
      } : undefined}
      isImporting={isUploading}
      onExport={isAdmin ? () => exportExcel.mutate() : undefined}
      extraRowActions={
        isAdmin
          ? (r: any) => (
              <>
              {TK_EMBED && !LEGACY_BACKEND && (
                <button className="row-action copy" title="Chữ ký" aria-label="Chữ ký" onClick={() => setSignatureUser(r)}>
                  <PenLine size={15} />
                </button>
              )}
              <button
                className="row-action copy"
                title="Reset mật khẩu"
                onClick={async () => {
                  const result = await showConfirmAlert(
                    `Bạn có muốn reset mật khẩu cho người dùng ${r?.username}?`,
                  );
                  if (result.isConfirmed) {
                    resetMutation.mutate(r._id);
                  }
                }}
              >
                <DIcon name="refresh" />
              </button>
              </>
            )
          : undefined
      }
      toolbarSlot={
        <>
          <select className="select" aria-label="Lọc theo trạng thái" value={active} onChange={(e) => setActive(e.target.value)}>
            <option value="">{`Tất cả (${users.length})`}</option>
            <option value="true">{`Hoạt động (${countActive})`}</option>
            <option value="false">{`Không hoạt động (${users.length - countActive})`}</option>
          </select>
          {/* 2026-12-01 "Cho xem mọi đơn vị" */ (
            <select className="select" aria-label="Lọc theo đơn vị" value={department} onChange={(e) => setDepartment(e.target.value)}>
              <option value="">Tất cả đơn vị</option>
              {departments.map((d: Department) => (
                <option key={d._id} value={d._id}>
                  {d.code}
                </option>
              ))}
            </select>
          )}
        </>
      }
      belowToolbar={
        isUploading ? (
          <Box sx={{ mb: 2 }}>
            {progress < 100 ? (
              <>
                <Typography variant="body2" align="center">
                  Đang tải lên... {progress}%
                </Typography>
                <LinearProgress variant="determinate" value={progress} />
              </>
            ) : (
              <>
                <Typography variant="body2" align="center">
                  Đang xử lý dữ liệu trên server...
                </Typography>
                <LinearProgress />
              </>
            )}
          </Box>
        ) : null
      }
    >

      <MultiRowModal
        open={createOpen || open}
        title={selectedUser ? "Chỉnh sửa cán bộ nhân viên" : "Thêm mới cán bộ nhân viên"}
        description={
          selectedUser
            ? "Cập nhật cán bộ đã chọn. Các trường có dấu * là bắt buộc. Mật khẩu đổi bằng chức năng Reset mật khẩu."
            : "Có thể thêm nhiều cán bộ cùng lúc. Các trường có dấu * là bắt buộc. Ảnh đại diện và quyền riêng cập nhật sau ở màn Chỉnh sửa."
        }
        noun="cán bộ nhân viên"
        fields={selectedUser ? editFields : createFields}
        initialRows={editRows}
        defaults={createDefaults}
        draftKey="users"
        secretKeys={["password"]}
        onClose={() => {
          setCreateOpen(false);
          handleClose();
        }}
        onSaveRow={async (row, isEdit) => {
          const payload = {
            username: row.username.trim(),
            fullName: row.fullName.trim(),
            gender: row.gender,
            salaryCode: row.salaryCode.trim(),
            email: row.email.trim(),
            phone: row.phone.trim(),
            position: row.position,
            department: row.department,
            // vai trò không gửi nữa (2026-11-30): máy chủ giữ nguyên vai trò hiện có, tài khoản mới mặc định nhân viên
            avatar: row.avatar ?? "",
          };
          try {
            if (isEdit) {
              const { password: _pw, ...rest } = (selectedUser ?? {}) as any;
              return await UserService.update({ ...rest, ...payload, _id: row.__id } as any);
            }
            return await UserService.create({ ...payload, password: row.password } as any);
          } catch (e) {
            throw new Error(await parseAxiosError(e));
          }
        }}
        onSaved={() => queryClient.invalidateQueries({ queryKey: ["users"] })}
        onDone={(count, isEdit) => showSuccessAlert(`${isEdit ? "Đã cập nhật" : "Đã thêm"} ${count} cán bộ nhân viên.`)}
        footer={(rows, setCell) => (
          <Box sx={{ mt: 2, display: "flex", flexDirection: "column", gap: 2 }}>
            {isAdmin && !LEGACY_BACKEND && (
              <UserAccessInfo
                departmentId={rows[0]?.department as string}
                positionId={officialOfPosition(rows[0]?.position)?.id}
                officialPositionName={officialOfPosition(rows[0]?.position)?.name}
                hasTitle={Boolean(rows[0]?.position)}
                userId={selectedUser?._id}
                hasCustomPermissions={Boolean((selectedUser as any)?.customPermissions)}
                onCleared={() => {
                  refetch();
                }}
              />
            )}
            <ImageUploadBox
              type="avatar"
              currentKey={rows[0]?.avatar ?? ""}
              onClear={() => setCell(0, "avatar", "")}
              onUpload={(file, type) => handleImageUpload(file, type, (k) => setCell(0, "avatar", k))}
            />
          </Box>
        )}
      />

      {/* Ảnh chữ ký dùng để ký duyệt báo cáo */}
      <SignatureDialog user={signatureUser} onClose={() => setSignatureUser(null)} />

      <UserHistories
        open={history}
        setOpen={setHistory}
        initialValues={selectedUser}
      />
    </DesignListView>
  );
};

export default Users;
