import React, { useMemo } from "react";
import DepartmentService from "../../services/departmentService";
import { type DesignColumn } from "../../components/design/DesignListView";
import SimpleCatalogPage from "../../components/design/SimpleCatalogPage";
import type { MRField, MRRow } from "../../components/design/MultiRowModal";

const FIELDS: MRField[] = [
    { key: "code", label: "Mã đơn vị", required: true, width: 180, placeholder: "Mã đơn vị" },
    { key: "name", label: "Tên đơn vị", required: true, width: 320, placeholder: "Tên đơn vị" },
    { key: "description", label: "Chức năng", width: 420, placeholder: "Chức năng" },
];

/** Danh mục Phòng ban — cửa sổ Thêm mới dạng bảng nhiều dòng (đồng bộ Thống kê). */
const Departments: React.FC = () => {
    const columns = useMemo<DesignColumn<any>[]>(
        () => [
            { key: "code", label: "Mã đơn vị", width: 170, value: (r) => String(r.code ?? "") },
            { key: "name", label: "Tên đơn vị", width: 320, value: (r) => String(r.name ?? "") },
            { key: "description", label: "Chức năng", width: 420, value: (r) => String(r.description ?? "") },
        ],
        [],
    );
    return (
        <SimpleCatalogPage
            queryKey="departments"
            service={DepartmentService as any}
            trail={["Danh mục", "Đơn vị"]}
            title="Phòng ban"
            description="Quản lý danh mục phòng ban và chức năng được phép sử dụng"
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
