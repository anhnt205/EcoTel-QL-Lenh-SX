import React, { useMemo } from "react";
import PositionService from "../../services/positionService";
import { type DesignColumn } from "../../components/design/DesignListView";
import SimpleCatalogPage from "../../components/design/SimpleCatalogPage";
import { LEGACY_BACKEND } from "../../config/features";
import type { MRField, MRRow } from "../../components/design/MultiRowModal";

const FIELDS: MRField[] = [
    { key: "code", label: "Mã chức danh", width: 180, placeholder: "Mã chức danh" },
    { key: "name", label: "Chức danh", required: true, width: 360, placeholder: "Chức danh" },
    { key: "note", label: "Mô tả", width: 360, placeholder: "Mô tả" },
];

/**
 * Danh mục Chức danh — mỗi chức danh thuộc 1 CHỨC VỤ (2026-11-30), chọn ở danh mục Chức vụ (1 chức vụ gồm nhiều chức
 * danh); ở đây chỉ hiển thị. Cán bộ chọn chức danh thì chức vụ (và quyền theo phòng ban + chức vụ ở Hệ thống → Phân
 * quyền) ăn theo. Cửa sổ Thêm mới dạng bảng nhiều dòng (đồng bộ Thống kê).
 */
const Positions: React.FC = () => {
    const columns = useMemo<DesignColumn<any>[]>(
        () => ([
            { key: "code", label: "Mã chức danh", width: 180, value: (r) => String(r.code ?? "") },
            { key: "name", label: "Chức danh", width: 300, value: (r) => String(r.name ?? "") },
            // chỉ để xem — chọn ở danh mục Chức vụ (1 chức vụ gồm nhiều chức danh)
            { key: "officialPosition", label: "Chức vụ", width: 200, value: (r) => String(r.officialPosition?.name ?? "") },
            { key: "note", label: "Mô tả", width: 300, value: (r) => String(r.note ?? "") },
        ] as DesignColumn<any>[]).filter((c) => !LEGACY_BACKEND || c.key !== "officialPosition"), // backend cũ chưa có danh mục Chức vụ
        [],
    );
    return (
        <SimpleCatalogPage
            queryKey="positions"
            service={PositionService as any}
            trail={["Danh mục", "Đơn vị"]}
            title="Chức danh"
            description="Quản lý danh mục chức danh, nghề nghiệp và chức vụ tương ứng (cán bộ ăn theo chức vụ của chức danh)"
            noun="chức danh"
            columns={columns}
            fields={FIELDS}
            codeKey="code"
            toRow={(r): MRRow => ({ code: r.code ?? "", name: r.name ?? "", note: r.note ?? "" })}
            // KHÔNG gửi officialPosition: chức vụ của chức danh chỉ đổi ở danh mục Chức vụ
            toPayload={(row) => ({ code: row.code.trim(), name: row.name.trim(), note: row.note.trim() })}
        />
    );
};

export default Positions;
