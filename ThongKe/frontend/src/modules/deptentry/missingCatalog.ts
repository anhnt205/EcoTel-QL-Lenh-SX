import type { CatalogConfig } from "@/modules/catalog/types";
import {
  cargoTypeConfig,
  drillingPointConfig,
  excavationAreaConfig,
  importFloorConfig,
  pickupPointConfig,
  receivingPointConfig,
  unloadingPointConfig,
  warehouseExportGroupConfig,
  warehouseImportGroupConfig,
} from "@/modules/catalog/configs";
import { quickCreatable } from "@/modules/catalog/CatalogQuickImportDialog";
import { matchOption, type MatchOpt } from "@/lib/optionMatch";
import type { EntryConfig, EntrySource } from "./entryConfigs";
import type { DeptRow } from "./entryLogic";

/** Nguồn ô chọn → danh mục tạo được ngay tại biểu nhập (xe / máy không tạo từ đây — khai ở danh mục Xe, Máy). */
const SOURCE_CATALOG: Partial<Record<EntrySource, CatalogConfig>> = {
  cargoTypes: cargoTypeConfig,
  drillingPoints: drillingPointConfig,
  excavationAreas: excavationAreaConfig,
  importFloors: importFloorConfig,
  pickupPoints: pickupPointConfig,
  receivingPoints: receivingPointConfig,
  unloadingPoints: unloadingPointConfig,
  warehouseExportGroups: warehouseExportGroupConfig,
  warehouseImportGroups: warehouseImportGroupConfig,
};

export interface MissingCatalog {
  catalog: CatalogConfig;
  /** quyền (trùng đường dẫn API của danh mục) */
  resource: string;
  values: string[];
}

/**
 * Chữ đang có trong bảng mà danh mục chưa có, gom theo danh mục — chỉ danh mục tạo nhanh được (mã = tên) và người dùng có quyền
 * Thêm (`canCreate`).
 */
export function missingCatalogValues(config: EntryConfig, rows: DeptRow[], opts: Record<string, readonly MatchOpt[] | undefined>, canCreate: (resource: string) => boolean): MissingCatalog[] {
  const out = new Map<string, MissingCatalog>();
  for (const f of config.fields) {
    const catalog = f.type === "select" && f.source ? SOURCE_CATALOG[f.source] : undefined;
    if (!catalog || !quickCreatable(catalog)) continue;
    const resource = catalog.basePath.replace(/^\//, "");
    if (!canCreate(resource)) continue;
    for (const r of rows) {
      const raw = (r[f.key] ?? "").trim();
      if (!raw) continue;
      const m = matchOption(opts[f.key] ?? [], raw);
      if (m.value || m.ambiguous) continue;
      let entry = out.get(resource);
      if (!entry) out.set(resource, (entry = { catalog, resource, values: [] }));
      if (!entry.values.some((v) => v.toLowerCase() === raw.toLowerCase())) entry.values.push(raw);
    }
  }
  return [...out.values()];
}
