import { CatalogQuickImportDialog } from "@/modules/catalog/CatalogQuickImportDialog";
import type { RefOption } from "@/modules/catalog/design/refLookup";
import { MINING_FIELDS, TRANSPORT_FIELDS, type Row, type SmartKind } from "../shared/smartEntryLogic";

// Phần LOGIC THUẦN (cột, lựa chọn, gom phiếu, nhiên liệu theo đầu xe/máy…) nằm ở shared/smartEntryLogic.ts (không phụ thuộc giao diện → kiểm thử được);
// giữ re-export để các nơi đã import từ file này vẫn chạy.
export * from "../shared/smartEntryLogic";

/** Cửa sổ Nhập liệu thông minh cho Khai thác / Vận tải — bọc cửa sổ dùng chung của danh mục. */
export function SmartEntryDialog({
  kind,
  options,
  onAdd,
  onClose,
}: {
  kind: SmartKind;
  options: Record<string, RefOption[]>;
  onAdd: (rows: Row[]) => void;
  onClose: () => void;
}) {
  return (
    <CatalogQuickImportDialog
      fields={kind === "mining" ? MINING_FIELDS : TRANSPORT_FIELDS}
      options={options}
      nounPhrase={kind === "mining" ? "nhập liệu Khai thác" : "nhập liệu Vận tải"}
      ignoreExtra
      onAdd={onAdd}
      onClose={onClose}
    />
  );
}
