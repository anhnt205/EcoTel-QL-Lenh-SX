import React, { useMemo } from "react";
import PositionService from "../../services/positionService";
import { type DesignColumn } from "../../components/design/DesignListView";
import SimpleCatalogPage from "../../components/design/SimpleCatalogPage";
import type { MRField, MRRow } from "../../components/design/MultiRowModal";

const FIELDS: MRField[] = [
    { key: "code", label: "Mã chức danh", width: 180, placeholder: "Mã chức danh" },
    { key: "name", label: "Chức danh", required: true, width: 360, placeholder: "Chức danh" },
    { key: "note", label: "Mô tả", width: 360, placeholder: "Mô tả" },
];

/** Danh mục Chức danh (đơn vị phân quyền Phòng ban → Chức danh) — cửa sổ Thêm mới dạng bảng nhiều dòng (đồng bộ Thống kê). */
const Positions: React.FC = () => {
    const columns = useMemo<DesignColumn<any>[]>(
        () => [
            { key: "code", label: "Mã chức danh", width: 180, value: (r) => String(r.code ?? "") },
            { key: "name", label: "Chức danh", width: 300, value: (r) => String(r.name ?? "") },
            { key: "note", label: "Mô tả", width: 300, value: (r) => String(r.note ?? "") },
        ],
        [],
    );
    return (
        <SimpleCatalogPage
            queryKey="positions"
            service={PositionService as any}
            trail={["Danh mục", "Đơn vị"]}
            title="Chức danh"
            description="Quản lý danh mục chức danh, nghề nghiệp và phân quyền chức năng"
            noun="chức danh"
            columns={columns}
            fields={FIELDS}
            codeKey="code"
            toRow={(r): MRRow => ({ code: r.code ?? "", name: r.name ?? "", note: r.note ?? "" })}
            toPayload={(row) => ({ code: row.code.trim(), name: row.name.trim(), note: row.note.trim() })}
        />
    );
};

export default Positions;
