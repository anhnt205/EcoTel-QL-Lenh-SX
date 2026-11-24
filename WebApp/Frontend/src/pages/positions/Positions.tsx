import React, { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
    Box,
    Typography,
    TextField,
    LinearProgress,
} from "@mui/material";
import { useFormik } from "formik";
import { Position } from "../../types";
import {
    showConfirmAlert,
    showErrorAlert,
    showSuccessAlert,
} from "../../components/Alert";
import { useAtom } from "jotai";
import { userAtom } from "../../atoms/userAtoms";
import { positionValidationSchema } from "../../utils/validation";
import PositionService from "../../services/positionService";
import { RoleEnum } from "../../enums";
import { parseAxiosError } from "../../utils/handleApiError";
import { DesignListView, type DesignColumn } from "../../components/design/DesignListView";
import DesignModal from "../../components/design/DesignModal";

/** Danh mục Chức vụ — bảng/cửa sổ theo thiết kế (cùng giao diện danh mục Thống kê). */
const Positions: React.FC = () => {
    const [open, setOpen] = useState(false);
    const [selectedPosition, setSelectedPosition] = useState<Position | null>(null);
    const [user] = useAtom(userAtom);
    const isAdmin = user?.role === RoleEnum.ADMIN;
    const queryClient = useQueryClient();


    // Tìm kiếm/lọc/sắp xếp/phân trang ở trình duyệt trên toàn bộ chức vụ
    const { data: positions = [], isLoading, refetch } = useQuery({
        queryKey: ["positions", ""],
        queryFn: () => PositionService.getAll({}),
    });

    const createMutation = useMutation({
        mutationFn: PositionService.create,
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["positions"] });
            showSuccessAlert("Thêm chức danh thành công");
            handleClose();
        },
        onError: (error: any) => {
            showErrorAlert(error.response.data.message || error.message || "Lỗi");
        },
    });

    const updateMutation = useMutation({
        mutationFn: PositionService.update,
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["positions"] });
            showSuccessAlert("Cập nhật chức danh thành công");
            handleClose();
        },
        onError: (error: any) => {
            showErrorAlert(error.response.data.message || error.message || "Lỗi");
        },
    });

    const deleteMutation = useMutation({
        mutationFn: PositionService.delete,
        onSuccess: (message) => {
            queryClient.invalidateQueries({ queryKey: ["positions"] });
            showSuccessAlert(message || "Xóa thành công");
        },
        onError: (error: any) => {
            showErrorAlert(error.response.data.message || error.message || "Lỗi");
        },
    });

    const [progress, setProgress] = useState(0);
    const [isUploading, setIsUploading] = useState(false);
    const importFile = useMutation({
        mutationFn: (formData: FormData) =>
            PositionService.importFile(formData, setProgress),
        onMutate: () => {
            setIsUploading(true);
            setProgress(0); // Reset tiến trình khi bắt đầu
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["positions"] });
            setIsUploading(false);
            showSuccessAlert("Import thành công!");
        },
        onError: (error: any) => {
            setIsUploading(false);
            showErrorAlert(error.response?.data?.message || "Lỗi khi import");
        },
    });

    const exportExcel = useMutation({
        mutationFn: PositionService.exportFile,
        onSuccess: () => { },
        onError: async (error: any) => {
            const message = await parseAxiosError(error)
            showErrorAlert(message);
        }
    });
    const formik = useFormik({
        // Chức vụ là danh mục dùng chung: phòng ban chọn chức vụ + quyền nằm ở Cài đặt hệ thống → Phân quyền.
        initialValues: {
            name: "",
            note: "",
        },
        validationSchema: positionValidationSchema,
        onSubmit: (values) => {
            if (selectedPosition) {
                updateMutation.mutate({ ...values, _id: selectedPosition._id });
            } else {
                createMutation.mutate(values);
            }
        },
    });

    const handleOpen = (position?: Position) => {
        if (position) {
            setSelectedPosition(position);
            formik.setValues({
                name: position.name,
                note: position.note ?? "",
            });
        } else {
            setSelectedPosition(null);
            formik.resetForm();
        }
        setOpen(true);
    };

    const handleClose = () => {
        setOpen(false);
        setSelectedPosition(null);
        formik.resetForm();
    };

    const handleDelete = (rows: any[]) => {
        if (rows.length === 0) {
            showErrorAlert("Không tìm thấy bản ghi cần xóa");
            return;
        }
        showConfirmAlert(`Bạn có muốn xóa ${rows.length} bản ghi?`).then((result) => {
            if (result.isConfirmed) {
                deleteMutation.mutate(rows.map((r) => r._id));
            }
        });
    };

    const columns = useMemo<DesignColumn<any>[]>(
        () => [
            { key: "name", label: "Tên chức danh, nghề nghiệp", width: 300, value: (r) => String(r.name ?? "") },
            { key: "note", label: "Mô tả", width: 300, value: (r) => String(r.note ?? "") },
        ],
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [],
    );

    const saving = createMutation.isPending || updateMutation.isPending;

    return (
        <DesignListView
            trail={["Danh mục", "Đơn vị"]}
            title="Chức vụ"
            description="Quản lý danh mục chức danh, nghề nghiệp và phân quyền chức năng"
            noun="chức vụ"
            rows={positions}
            getId={(r: any) => r._id}
            columns={columns}
            loading={isLoading}
            onRefresh={() => refetch()}
            onAdd={isAdmin ? () => handleOpen() : undefined}
            onEdit={isAdmin ? (r) => handleOpen(r) : undefined}
            onDelete={isAdmin ? handleDelete : undefined}
            onImport={isAdmin ? (file) => {
                const formData = new FormData();
                formData.append("file", file);
                importFile.mutate(formData);
            } : undefined}
            isImporting={isUploading}
            onExport={isAdmin ? () => exportExcel.mutate() : undefined}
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
            <DesignModal
                open={open}
                title={selectedPosition ? "Chỉnh sửa chức vụ" : "Thêm mới chức vụ"}
                description="Các trường có dấu * là bắt buộc."
                confirmLabel={selectedPosition ? "Cập nhật" : "Thêm mới"}
                busy={saving}
                wide
                onClose={handleClose}
                onConfirm={() => formik.submitForm()}
            >
                <Box component="form" onSubmit={formik.handleSubmit}>
                    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        <TextField
                            fullWidth
                            id="name"
                            name="name"
                            label="Tên chức danh *"
                            value={formik.values.name}
                            onChange={formik.handleChange}
                            error={formik.touched.name && Boolean(formik.errors.name)}
                            helperText={formik.touched.name && formik.errors.name}
                        />
                        <TextField
                            fullWidth
                            multiline
                            rows={3}
                            id="note"
                            name="note"
                            label="Mô tả"
                            value={formik.values.note}
                            onChange={formik.handleChange}
                            error={formik.touched.note && Boolean(formik.errors.note)}
                            helperText={formik.touched.note && formik.errors.note}
                        />
                    </Box>
                </Box>
            </DesignModal>
        </DesignListView>
    );
};

export default Positions;
