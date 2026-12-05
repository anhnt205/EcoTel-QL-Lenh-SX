import React, { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Box, LinearProgress, Typography } from "@mui/material";
import { useAtom } from "jotai";
import { userAtom } from "../../atoms/userAtoms";
import { RoleEnum } from "../../enums";
import { showConfirmAlert, showErrorAlert, showSuccessAlert } from "../Alert";
import { parseAxiosError } from "../../utils/handleApiError";
import { DesignListView, type DesignColumn } from "./DesignListView";
import MultiRowModal, { doneText, type MRField, type MRRow } from "./MultiRowModal";
import { useDraftResume } from "../../lib/useDraft";

/** Dịch vụ CRUD của một danh mục (cùng hình dạng ở Phòng ban, Chức danh, Chức vụ, Công việc). */
export interface CatalogService {
    getAll: (params?: Record<string, any>) => Promise<any[]>;
    create: (data: any) => Promise<any>;
    update: (data: any) => Promise<any>;
    delete: (ids: string[]) => Promise<any>;
    importFile: (formData: FormData, onProgress?: (percent: number) => void) => Promise<any>;
    exportFile: () => Promise<any>;
}

/**
 * Trang danh mục đơn giản của Điều phối: bảng (DesignListView) + cửa sổ Thêm mới/Chỉnh sửa DẠNG BẢNG NHIỀU DÒNG
 * (MultiRowModal — đồng bộ với cửa sổ Thêm mới của các danh mục Thống kê), tải lên/xuống Excel, xóa nhiều bản ghi.
 */
export default function SimpleCatalogPage(props: {
    queryKey: string;
    service: CatalogService;
    trail: string[];
    title: string;
    description: string;
    /** nhãn 1 bản ghi viết thường: "phòng ban" */
    noun: string;
    columns: DesignColumn<any>[];
    fields: MRField[];
    /** trường mã duy nhất (chặn trùng giữa các dòng khi nhập) */
    codeKey?: string;
    /** bản ghi từ máy chủ → dòng trong bảng nhập */
    toRow: (record: any) => MRRow;
    /** dòng trong bảng nhập → dữ liệu gửi lên máy chủ */
    toPayload: (row: MRRow) => Record<string, unknown>;
}) {
    const { queryKey, service, trail, title, description, noun, columns, fields, codeKey, toRow, toPayload } = props;
    const [editing, setEditing] = useState<MRRow[] | null>(null);
    const [open, setOpen] = useState(false);
    const [user] = useAtom(userAtom);
    const isAdmin = user?.role === RoleEnum.ADMIN;
    const queryClient = useQueryClient();

    const { data: items = [], isLoading, refetch } = useQuery({
        queryKey: [queryKey, ""],
        queryFn: () => service.getAll({}),
    });

    // Mở từ nút "Bản nháp" góc phải: mở lại đúng cửa sổ Thêm mới / Chỉnh sửa đang làm dở
    const resumeRef = useRef<{ ids?: string[] } | null>(null);
    const tryResume = () => {
        const r = resumeRef.current;
        if (!r) return;
        if (!r.ids) {
            resumeRef.current = null;
            setEditing(null);
            setOpen(true);
            return;
        }
        const recs = (items as any[]).filter((x) => r.ids!.includes(String(x._id)));
        if (recs.length === 0) return; // danh sách chưa tải xong — thử lại khi có dữ liệu
        resumeRef.current = null;
        setEditing(recs.map((x) => ({ ...toRow(x), __id: String(x._id) })));
        setOpen(true);
    };
    useDraftResume(
        (k) => k === queryKey || k.startsWith(`${queryKey}:edit:`),
        (rid) => {
            resumeRef.current = { ids: rid ? String(rid).split(",") : undefined };
            tryResume();
        },
    );
    useEffect(tryResume, [items]); // eslint-disable-line react-hooks/exhaustive-deps

    const deleteMutation = useMutation({
        mutationFn: service.delete,
        onSuccess: (message) => {
            queryClient.invalidateQueries({ queryKey: [queryKey] });
            showSuccessAlert(message || "Xóa thành công");
        },
        onError: (error: any) => {
            showErrorAlert(error.response?.data?.message || error.message || "Lỗi");
        },
    });

    const [progress, setProgress] = useState(0);
    const [isUploading, setIsUploading] = useState(false);
    const importFile = useMutation({
        mutationFn: (formData: FormData) => service.importFile(formData, setProgress),
        onMutate: () => {
            setIsUploading(true);
            setProgress(0);
        },
        onSuccess: (message) => {
            queryClient.invalidateQueries({ queryKey: [queryKey] });
            setIsUploading(false);
            showSuccessAlert(typeof message === "string" && message ? message : "Import thành công!");
        },
        onError: (error: any) => {
            setIsUploading(false);
            showErrorAlert(error.response?.data?.message || "Lỗi khi import");
        },
    });

    const exportExcel = useMutation({
        mutationFn: service.exportFile,
        onError: async (error: any) => {
            showErrorAlert(await parseAxiosError(error));
        },
    });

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

    const done = useMemo(() => doneText(noun), [noun]);
    const close = () => {
        setOpen(false);
        setEditing(null);
    };

    return (
        <DesignListView
            trail={trail}
            title={title}
            description={description}
            noun={noun}
            rows={items}
            getId={(r: any) => r._id}
            columns={columns}
            loading={isLoading}
            onRefresh={() => refetch()}
            onAdd={isAdmin ? () => { setEditing(null); setOpen(true); } : undefined}
            onEdit={isAdmin ? (r) => { setEditing([{ ...toRow(r), __id: String(r._id) }]); setOpen(true); } : undefined}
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
                                <Typography variant="body2" align="center">Đang tải lên... {progress}%</Typography>
                                <LinearProgress variant="determinate" value={progress} />
                            </>
                        ) : (
                            <>
                                <Typography variant="body2" align="center">Đang xử lý dữ liệu trên server...</Typography>
                                <LinearProgress />
                            </>
                        )}
                    </Box>
                ) : null
            }
        >
            <MultiRowModal
                open={open}
                title={editing ? `Chỉnh sửa ${noun}` : `Thêm mới ${noun}`}
                description={editing ? "Cập nhật bản ghi đã chọn. Các trường có dấu * là bắt buộc." : "Có thể thêm nhiều bản ghi cùng lúc. Các trường có dấu * là bắt buộc."}
                noun={noun}
                fields={fields}
                initialRows={editing}
                draftKey={queryKey}
                codeKey={codeKey}
                onClose={close}
                onSaveRow={(row, isEdit) =>
                    isEdit
                        ? service.update({ ...toPayload(row), _id: row.__id })
                        : service.create(toPayload(row))
                }
                onSaved={() => queryClient.invalidateQueries({ queryKey: [queryKey] })}
                onDone={(count, isEdit) => showSuccessAlert(done(count, isEdit))}
            />
        </DesignListView>
    );
}

export type { MRField, MRRow };
