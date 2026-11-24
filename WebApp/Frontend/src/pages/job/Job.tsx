import React, { useMemo } from "react";
import JobService from "../../services/jobService";
import { JOB_TYPE_OPTIONS } from "../../utils/const";
import { type DesignColumn } from "../../components/design/DesignListView";
import SimpleCatalogPage from "../../components/design/SimpleCatalogPage";
import type { MRField, MRRow } from "../../components/design/MultiRowModal";

const FIELDS: MRField[] = [
    { key: "name", label: "Tên công việc", required: true, width: 420, placeholder: "Tên công việc" },
    {
        key: "type",
        label: "Loại công việc",
        required: true,
        type: "select",
        width: 280,
        options: JOB_TYPE_OPTIONS.map((o) => ({ value: String(o.value), label: String(o.label) })),
    },
];

/** Danh mục Công việc — cửa sổ Thêm mới dạng bảng nhiều dòng (đồng bộ Thống kê). */
const Jobs: React.FC = () => {
    const columns = useMemo<DesignColumn<any>[]>(
        () => [
            { key: "name", label: "Tên công việc", width: 420, value: (r) => String(r.name ?? "") },
            { key: "type", label: "Loại công việc", width: 280, value: (r) => String(r.type ?? "") },
        ],
        [],
    );
    return (
        <SimpleCatalogPage
            queryKey="jobs"
            service={JobService as any}
            trail={["Danh mục", "Đơn vị"]}
            title="Công việc"
            description="Quản lý danh mục công việc và loại công việc"
            noun="công việc"
            columns={columns}
            fields={FIELDS}
            toRow={(r): MRRow => ({ name: r.name ?? "", type: r.type ?? "" })}
            toPayload={(row) => ({ name: row.name.trim(), type: row.type })}
        />
    );
};

export default Jobs;
