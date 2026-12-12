import type { SheetModel } from "./sheetModel";

/** Mô hình sheet dựng sẵn từ file Excel mẫu (một file JSON cho mỗi đầu báo cáo, tên file = mã đầu báo cáo) */
const loaders = import.meta.glob<{ default: SheetModel }>("./models/*.json");
const path = (code: string) => `./models/${code.trim().toUpperCase()}.json`;

export const hasSheetModel = (code: string | undefined | null) => !!code && path(code) in loaders;
export const loadSheetModel = async (code: string): Promise<SheetModel> => (await loaders[path(code)]()).default;
