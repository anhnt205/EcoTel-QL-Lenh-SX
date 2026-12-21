import { EXCEL_SEEDS } from "./excelSeeds";
import type { Overrides, SheetModel } from "./sheetModel";
import type { SourcesConfig } from "./sheetSources";

/**
 * Số nhập tay nạp sẵn (từ file Excel tháng 11/2026) cho tháng CHƯA lưu bản nào của biểu nghiệm thu nhiên liệu — người dùng sửa / bổ sung rồi bấm Lưu.
 * Chỉ nạp ô nhập tay của mẫu (ô trống hoặc ô số của mẫu gốc): bỏ ô công thức, ô chữ, và mọi ô đã có số tự động / hằng số khai sẵn (nguồn có hàng cố định),
 * để số tự động từ kết quả tính sản lượng không bị số cũ đè lên.
 */
export function seedCells(code: string, period: string, model: SheetModel, sources: SourcesConfig): Overrides {
  const raw = EXCEL_SEEDS[code]?.[period];
  if (!raw) return {};
  const typed = new Map<string, string | undefined>();
  for (const c of model.cells) typed.set(`${c[0]},${c[1]}`, c[3]);
  const slots = new Set(sources.items.filter((s) => s.row != null).map((s) => `${s.row},${s.col}`));
  const out: Overrides = {};
  for (const [key, value] of Object.entries(raw)) {
    const row = Number(key.split(",")[0]);
    const kind = typed.get(key);
    if (row < model.dataStart || slots.has(key)) continue;
    if (kind !== undefined && kind !== "i") continue; // ô công thức / chữ / số cố định của mẫu
    out[key] = value;
  }
  return out;
}
