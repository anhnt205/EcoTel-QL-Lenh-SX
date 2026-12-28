import React, { useMemo } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAtom } from "jotai";
import { userAtom } from "../../atoms/userAtoms";
import { RoleEnum } from "../../enums";
import DepartmentService from "../../services/departmentService";
import { type DesignColumn } from "../../components/design/DesignListView";
import SimpleCatalogPage from "../../components/design/SimpleCatalogPage";
import type { MRField, MRRow } from "../../components/design/MultiRowModal";
import { showErrorAlert, showSuccessAlert } from "../../components/Alert";

const FIELDS: MRField[] = [
    { key: "code", label: "Mã đơn vị", required: true, width: 180, placeholder: "Mã đơn vị" },
    { key: "name", label: "Tên đơn vị", required: true, width: 320, placeholder: "Tên đơn vị" },
    { key: "description", label: "Chức năng", width: 420, placeholder: "Chức năng" },
];

/** Bản ghi cũ chưa có trường `active` = còn hoạt động. */
const isActive = (r: any) => r?.active !== false;

/** Danh mục Phòng ban — cửa sổ Thêm mới dạng bảng nhiều dòng (đồng bộ Thống kê). */
const Departments: React.FC = () => {
    const [user] = useAtom(userAtom);
    const canToggle = user?.role === RoleEnum.ADMIN || user?.role === RoleEnum.MANAGER;
    const queryClient = useQueryClient();

    // Bật/tắt hoạt động của đơn vị: đơn vị ngừng hoạt động không còn được tính lên Tổng quan (dữ liệu cũ vẫn giữ nguyên)
    const toggleActive = useMutation({
        mutationFn: ({ _id, active }: { _id: string; active: boolean }) => DepartmentService.update({ _id, active }),
        onSuccess: (_res, v) => {
            queryClient.invalidateQueries({ queryKey: ["departments"] });
            queryClient.invalidateQueries({ queryKey: ["devices"] });
            queryClient.invalidateQueries({ queryKey: ["deviceCount"] });
            showSuccessAlert(v.active ? "Đã kích hoạt đơn vị" : "Đã ngừng hoạt động đơn vị — không còn tính lên Tổng quan");
        },
        onError: (error: any) => {
            showErrorAlert(error.response?.data?.message || error.message || "Lỗi");
        },
    });

    const columns = useMemo<DesignColumn<any>[]>(
        () => [
            { key: "code", label: "Mã đơn vị", width: 170, value: (r) => String(r.code ?? "") },
            { key: "name", label: "Tên đơn vị", width: 320, value: (r) => String(r.name ?? "") },
            { key: "description", label: "Chức năng", width: 420, value: (r) => String(r.description ?? "") },
            {
                key: "active",
                label: "Trạng thái",
                width: 170,
                value: (r) => (isActive(r) ? "Hoạt động" : "Ngừng hoạt động"),
                render: (r) =>
                    canToggle ? (
                        <label
                            style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: toggleActive.isPending ? "wait" : "pointer" }}
                            title={isActive(r) ? "Đang hoạt động — bấm để ngừng (không tính lên Tổng quan)" : "Đã ngừng hoạt động — bấm để kích hoạt lại"}
                        >
                            <input
                                className="checkbox"
                                type="checkbox"
                                checked={isActive(r)}
                                disabled={toggleActive.isPending}
                                onChange={(e) => toggleActive.mutate({ _id: r._id, active: e.target.checked })}
                            />
                            {isActive(r) ? "Hoạt động" : "Ngừng hoạt động"}
                        </label>
                    ) : isActive(r) ? (
                        "Hoạt động"
                    ) : (
                        "Ngừng hoạt động"
                    ),
            },
        ],
        [canToggle, toggleActive.isPending], // eslint-disable-line react-hooks/exhaustive-deps
    );
    return (
        <SimpleCatalogPage
            queryKey="departments"
            service={DepartmentService as any}
            trail={["Danh mục", "Đơn vị"]}
            title="Phòng ban"
            description="Quản lý danh mục phòng ban và chức năng được phép sử dụng. Đơn vị không còn hoạt động thì tắt Trạng thái — không tính lên Tổng quan."
            noun="phòng ban"
            columns={columns}
            fields={FIELDS}
            codeKey="code"
            toRow={(r): MRRow => ({ code: r.code ?? "", name: r.name ?? "", description: r.description ?? "" })}
            toPayload={(row) => ({ code: row.code.trim(), name: row.name.trim(), description: row.description.trim() })}
        />
    );
};

export default Departments;
