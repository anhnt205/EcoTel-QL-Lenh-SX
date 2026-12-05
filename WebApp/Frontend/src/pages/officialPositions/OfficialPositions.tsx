import React, { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import OfficialPositionService from "../../services/officialPositionService";
import PositionService from "../../services/positionService";
import { type DesignColumn } from "../../components/design/DesignListView";
import SimpleCatalogPage from "../../components/design/SimpleCatalogPage";
import type { MRField, MRRow } from "../../components/design/MultiRowModal";

/**
 * Danh mục Chức vụ: Mã chức vụ, Chức vụ, các CHỨC DANH thuộc chức vụ (chọn nhiều), Ghi chú.
 * 2026-11-30: 1 chức vụ gồm nhiều chức danh; mỗi chức danh thuộc 1 chức vụ — chọn chức danh đang thuộc chức vụ khác
 * thì chức danh đó chuyển sang chức vụ này. Cán bộ ăn theo chức vụ của chức danh (Hệ thống → Phân quyền).
 */
const OfficialPositions: React.FC = () => {
    const { data: positions = [], refetch: refetchPositions } = useQuery({
        queryKey: ["positions"],
        queryFn: PositionService.getAll,
    });
    // Lưu chức vụ làm đổi "đang thuộc" của chức danh -> mỗi lần danh sách chức vụ tải lại thì tải lại chức danh
    // (cùng khoá truy vấn với SimpleCatalogPage nên chỉ đọc chung bộ nhớ đệm, không gọi API thêm)
    const { dataUpdatedAt } = useQuery({
        queryKey: ["official-positions", ""],
        queryFn: () => OfficialPositionService.getAll({}),
    });
    useEffect(() => {
        if (dataUpdatedAt) refetchPositions();
    }, [dataUpdatedAt, refetchPositions]);

    const fields = useMemo<MRField[]>(
        () => [
            { key: "code", label: "Mã chức vụ", required: true, width: 160, placeholder: "Mã chức vụ" },
            { key: "name", label: "Chức vụ", required: true, width: 240, placeholder: "Chức vụ" },
            {
                key: "positions",
                label: "Chức danh",
                type: "multi",
                width: 380,
                placeholder: "Chọn các chức danh (chọn nhiều)",
                // ghi kèm chức vụ hiện tại của chức danh để biết khi chọn sẽ CHUYỂN chức danh đó sang chức vụ này
                options: (positions as any[]).map((p) => ({
                    value: String(p._id),
                    label: p.officialPosition?.name ? `${p.name} (đang thuộc: ${p.officialPosition.name})` : p.name,
                })),
            },
            { key: "note", label: "Ghi chú", width: 260, placeholder: "Ghi chú" },
        ],
        [positions],
    );

    const columns = useMemo<DesignColumn<any>[]>(
        () => [
            { key: "code", label: "Mã chức vụ", width: 160, value: (r) => String(r.code ?? "") },
            { key: "name", label: "Chức vụ", width: 240, value: (r) => String(r.name ?? "") },
            {
                key: "positions",
                label: "Chức danh",
                width: 420,
                value: (r) => (Array.isArray(r.positions) ? r.positions.map((p: any) => p.name).join("; ") : ""),
            },
            { key: "note", label: "Ghi chú", width: 260, value: (r) => String(r.note ?? "") },
        ],
        [],
    );
    return (
        <SimpleCatalogPage
            queryKey="official-positions"
            service={OfficialPositionService as any}
            trail={["Danh mục", "Đơn vị"]}
            title="Chức vụ"
            description="Quản lý danh mục chức vụ và các chức danh thuộc từng chức vụ (cán bộ ăn theo chức vụ của chức danh)"
            noun="chức vụ"
            columns={columns}
            fields={fields}
            codeKey="code"
            toRow={(r): MRRow => ({
                code: r.code ?? "",
                name: r.name ?? "",
                positions: Array.isArray(r.positions) ? r.positions.map((p: any) => String(p._id)).join(",") : "",
                note: r.note ?? "",
            })}
            toPayload={(row) => ({
                code: row.code.trim(),
                name: row.name.trim(),
                positionIds: String(row.positions ?? "")
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                note: row.note.trim(),
            })}
        />
    );
};

export default OfficialPositions;
