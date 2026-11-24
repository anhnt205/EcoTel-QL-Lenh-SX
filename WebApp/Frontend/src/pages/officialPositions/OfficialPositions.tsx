import React, { useMemo } from "react";
import OfficialPositionService from "../../services/officialPositionService";
import { type DesignColumn } from "../../components/design/DesignListView";
import SimpleCatalogPage from "../../components/design/SimpleCatalogPage";
import type { MRField, MRRow } from "../../components/design/MultiRowModal";

const FIELDS: MRField[] = [
    { key: "code", label: "Mã chức vụ", required: true, width: 180, placeholder: "Mã chức vụ" },
    { key: "name", label: "Chức vụ", required: true, width: 360, placeholder: "Chức vụ" },
    { key: "note", label: "Ghi chú", width: 360, placeholder: "Ghi chú" },
];

/** Danh mục Chức vụ: Mã chức vụ, Chức vụ, Ghi chú — cửa sổ Thêm mới dạng bảng nhiều dòng (đồng bộ Thống kê). */
const OfficialPositions: React.FC = () => {
    const columns = useMemo<DesignColumn<any>[]>(
        () => [
            { key: "code", label: "Mã chức vụ", width: 180, value: (r) => String(r.code ?? "") },
            { key: "name", label: "Chức vụ", width: 300, value: (r) => String(r.name ?? "") },
            { key: "note", label: "Ghi chú", width: 300, value: (r) => String(r.note ?? "") },
        ],
        [],
    );
    return (
        <SimpleCatalogPage
            queryKey="official-positions"
            service={OfficialPositionService as any}
            trail={["Danh mục", "Đơn vị"]}
            title="Chức vụ"
            description="Quản lý danh mục chức vụ"
            noun="chức vụ"
            columns={columns}
            fields={FIELDS}
            codeKey="code"
            toRow={(r): MRRow => ({ code: r.code ?? "", name: r.name ?? "", note: r.note ?? "" })}
            toPayload={(row) => ({ code: row.code.trim(), name: row.name.trim(), note: row.note.trim() })}
        />
    );
};

export default OfficialPositions;
