import React, { Dispatch, SetStateAction, useEffect, useState } from "react";
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  TextField,
  MenuItem,
  Grid,
  Autocomplete,
  Typography,
} from "@mui/material";
import { Close } from "@mui/icons-material";
import imageCompression from "browser-image-compression";
import api from "../../config/api.config";
import * as yup from "yup";
import { useFormik } from "formik";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Department, User } from "../../types";
import { showErrorAlert, showSuccessAlert } from "../Alert";
import { RoleEnum } from "../../enums";
import { ROLE_TYPE_OPTIONS } from "../../utils/const";
import ImageUploadBox from "../ImageUploadBox";
import { LEGACY_BACKEND, TK_EMBED } from "../../config/features";
import { signatureCall, toSignatureImage } from "../thongke/signatureApi";

export default function Profile({
  open,
  setOpen,
}: {
  open: boolean;
  setOpen: Dispatch<SetStateAction<boolean>>;
}) {
  const [avatar, setAvatar] = useState("");
  const [signatureUrl, setSignatureUrl] = useState("");
  // Chữ ký ký duyệt báo cáo (lưu bên Thống kê). null = không dùng được (không nhúng Thống kê / tài khoản không vào được) → ô chữ ký như cũ.
  const [kyDuyet, setKyDuyet] = useState<{ saved: string | null } | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [cleared, setCleared] = useState(false);
  const [storeNote, setStoreNote] = useState("");
  const signaturePreview = picked ?? (cleared ? null : (kyDuyet?.saved ?? null));

  const queryClient = useQueryClient();

  const { data: user } = useQuery({
    queryKey: ["user"],
    queryFn: () => api.get(`/auth/me`).then((res) => res.data.data.user),
  });

  const { data: positions = [] } = useQuery({
    queryKey: ["positions"],
    queryFn: () => api.get("/positions").then((res) => res.data.data),
  });

  const { data: departments = [] } = useQuery({
    queryKey: ["departments"],
    queryFn: () => api.get("/departments").then((res) => res.data.data),
  });

  useEffect(() => {
    setKyDuyet(null);
    setPicked(null);
    setCleared(false);
    setStoreNote("");
    if (!open || !user?._id || !TK_EMBED || LEGACY_BACKEND) return;
    let alive = true;
    signatureCall(user._id)
      .then((d) => alive && setKyDuyet({ saved: d?.image ?? null }))
      .catch(() => alive && setKyDuyet(null));
    return () => {
      alive = false;
    };
  }, [open, user?._id]);

  const updateMutation = useMutation({
    mutationFn: async (updatedUser: Partial<User>) => {
      // chữ ký ký duyệt lưu trước: lỗi thì giữ nguyên hộp thoại để thử lại
      if (kyDuyet && updatedUser._id) {
        if (picked) await signatureCall(updatedUser._id, { method: "PUT", body: JSON.stringify({ image: picked }) });
        else if (cleared && kyDuyet.saved) await signatureCall(updatedUser._id, { method: "DELETE" });
      }
      const res = await api.put(`/users/update/${updatedUser._id}`, updatedUser);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["user"] });
      showSuccessAlert("Cập nhật thông tin thành công");
      handleClose();
    },
    onError: (error: any) => {
      showErrorAlert(error.response?.data?.message || error.message || "Lỗi");
    },
  });

  const formik = useFormik({
    initialValues: {
      _id: "",
      username: "",
      password: "",
      fullName: "",
      gender: "",
      email: "",
      phone: "",
      avatar: "",
      signature: "",
      salaryCode: "",
      department: "",
      position: "",
      role: "",
    },
    enableReinitialize: true,
    onSubmit: (values) => {
      updateMutation.mutate({ ...values });
    },
    validationSchema: yup.object({
      fullName: yup.string().required("Vui lòng nhập họ tên"),
      email: yup.string().email("Email không hợp lệ"),
      phone: yup.string(),
      salaryCode: yup.string(),
    }),
  });

  useEffect(() => {
    if (user && open) {
      setAvatar(user.avatar || "");
      setSignatureUrl(user.signature || "");
      formik.setValues({
        _id: user._id,
        username: user.username || "",
        password: "",
        fullName: user.fullName || "",
        gender: user.gender || "",
        email: user.email || "",
        phone: user.phone || "",
        avatar: user.avatar || "",
        signature: user.signature || "",
        salaryCode: user.salaryCode || "",
        department: user.department?._id || "",
        position: user.position?._id || "",
        role: user.role || "",
      });
    }
  }, [user, open]);

  const handleClose = () => {
    setOpen(false);
    formik.resetForm();
  };

  const handleImageUpload = async (
    file: File,
    type: "avatar" | "signature",
  ) => {
    const forKyDuyet = type === "signature" && !!kyDuyet;
    try {
      if (forKyDuyet) {
        setStoreNote("");
        setPicked(await toSignatureImage(file));
        setCleared(false);
      }
      const resizedFile = await imageCompression(file, {
        maxWidthOrHeight: 300,
        maxSizeMB: 1,
        fileType: "image/webp", // ✅ Force convert sang webp
        useWebWorker: true,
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
      if (type === "avatar") {
        setAvatar(fileKey);
        formik.setFieldValue("avatar", fileKey);
      } else {
        setSignatureUrl(fileKey);
        formik.setFieldValue("signature", fileKey);
      }
    } catch (err) {
      // ✅ Catch mọi lỗi, không silent fail
      if (forKyDuyet) {
        // ảnh ký duyệt đã nhận; chỉ bản lưu vào kho ảnh của Điều phối là hỏng
        setStoreNote("Chưa lưu được ảnh vào kho ảnh của Điều phối (dùng cho biểu lệnh sản xuất). Chữ ký ký duyệt báo cáo vẫn lưu được.");
        return;
      }
      showErrorAlert(
        err instanceof Error
          ? err.message
          : "Tải ảnh lên thất bại, vui lòng thử lại",
      );
    }
  };

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="md" fullWidth>
      <DialogTitle>Thông tin người dùng</DialogTitle>
      <DialogContent>
        <Box component="form" onSubmit={formik.handleSubmit} sx={{ mt: 2 }}>
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <TextField
              fullWidth
              name="username"
              label="Tên đăng nhập"
              value={formik.values.username}
              InputProps={{ readOnly: true }}
            />

            <TextField
              fullWidth
              name="fullName"
              label="Họ tên"
              value={formik.values.fullName}
              onChange={formik.handleChange}
              error={!!formik.errors.fullName}
              helperText={formik.errors.fullName}
            />

            <TextField
              fullWidth
              select
              name="gender"
              label="Giới tính"
              value={formik.values.gender}
              onChange={formik.handleChange}
            >
              <MenuItem value="Nam">Nam</MenuItem>
              <MenuItem value="Nữ">Nữ</MenuItem>
            </TextField>

            <TextField
              fullWidth
              name="salaryCode"
              label="Mã thẻ lương"
              value={formik.values.salaryCode}
              onChange={formik.handleChange}
            />

            <TextField
              fullWidth
              name="email"
              label="Email"
              value={formik.values.email}
              onChange={formik.handleChange}
              error={!!formik.errors.email}
              helperText={formik.errors.email}
            />

            <TextField
              fullWidth
              name="phone"
              label="Số điện thoại"
              value={formik.values.phone}
              onChange={formik.handleChange}
            />

            <TextField
              fullWidth
              select
              name="position"
              label="Chức danh, nghề nghiệp"
              value={formik.values.position}
              onChange={formik.handleChange}
            >
              {positions.map((p: any) => (
                <MenuItem key={p._id} value={p._id}>
                  {p.name}
                </MenuItem>
              ))}
            </TextField>

            <Autocomplete
              fullWidth
              options={departments}
              getOptionLabel={(option: Department) => option.name || ""}
              value={
                departments.find(
                  (d: Department) => d._id === formik.values.department,
                ) || null
              }
              onChange={(e, val) =>
                formik.setFieldValue("department", val?._id || "")
              }
              renderInput={(params) => <TextField {...params} label="Đơn vị" />}
            />

            <TextField
              fullWidth
              select
              name="role"
              label="Phân quyền"
              disabled
              value={formik.values.role}
              onChange={formik.handleChange}
            >
              {ROLE_TYPE_OPTIONS.map((i) => (
                <MenuItem
                  key={i.label}
                  value={i.label}
                  hidden={user?.role !== RoleEnum.ADMIN}
                >
                  {i.value}
                </MenuItem>
              ))}
            </TextField>

            <Grid container spacing={2}>
              <Grid item>
                <ImageUploadBox
                  type="avatar"
                  currentKey={avatar}
                  onClear={() => {
                    setAvatar("");
                    formik.setFieldValue("avatar", "");
                  }}
                  onUpload={handleImageUpload}
                />
              </Grid>

              <Grid item>
                <ImageUploadBox
                  type="signature"
                  currentKey={signatureUrl}
                  previewSrc={signaturePreview}
                  onClear={() => {
                    setSignatureUrl("");
                    formik.setFieldValue("signature", "");
                    setPicked(null);
                    setCleared(true);
                    setStoreNote("");
                  }}
                  onUpload={handleImageUpload}
                />
              </Grid>
            </Grid>

            {kyDuyet && (
              <Typography variant="caption" color={!signaturePreview && signatureUrl ? "warning.main" : "text.secondary"}>
                {!signaturePreview && signatureUrl
                  ? "Chưa có chữ ký dùng để ký duyệt báo cáo: chọn lại ảnh chữ ký rồi bấm Cập nhật."
                  : "Chữ ký này dùng khi ký duyệt báo cáo. Chọn ảnh rồi bấm Cập nhật."}
              </Typography>
            )}
            {storeNote && (
              <Typography variant="caption" color="warning.main">
                {storeNote}
              </Typography>
            )}
          </Box>
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={handleClose}>Hủy</Button>
        <Button variant="contained" onClick={() => formik.handleSubmit()}>
          Cập nhật
        </Button>
      </DialogActions>
    </Dialog>
  );
}
