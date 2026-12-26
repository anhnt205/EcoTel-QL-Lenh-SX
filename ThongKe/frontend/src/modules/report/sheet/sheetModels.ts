import type { SheetModel } from "./sheetModel";
import { buildVcnbModel, VCNB_CODE } from "./vcnbModel";

/** Mô hình sheet dựng sẵn từ file Excel mẫu (một file JSON cho mỗi đầu báo cáo, tên file = mã đầu báo cáo) */
const loaders = import.meta.glob<{ default: SheetModel }>("./models/*.json");
const path = (code: string) => `./models/${code.trim().toUpperCase()}.json`;
/** tờ dựng bằng code thay cho file mẫu (Vận chuyển nội bộ dựng lại 2026-12-23 — vcnbModel.ts) */
const BUILT: Record<string, () => SheetModel> = { [VCNB_CODE]: buildVcnbModel };

/** Hai biểu theo đơn vị đã chuyển sang khung Báo cáo động (UnitForm, 2026-12-27) — file mẫu .json cũ không còn dùng để hiển thị. */
const DYNAMIC_CODES = ["NLTH-HS-NGAY-MUA", "NLTH-CHENH-LECH-TDIA", "NLTH-CA-XE-SX", "NTNL-VUOT-MAY-XUC-966"];
export const hasSheetModel = (code: string | undefined | null) => !!code && !DYNAMIC_CODES.includes(code.trim().toUpperCase()) && (code.trim().toUpperCase() in BUILT || path(code) in loaders);
export const loadSheetModel = async (code: string): Promise<SheetModel> => {
  const built = BUILT[code.trim().toUpperCase()];
  return built ? built() : (await loaders[path(code)]()).default;
};
