import { periodToRange } from "../shiftnorm/shiftNormTypes";

/**
 * Danh mục HỆ SỐ TÁCH BÙN THEO XE — hiển thị giống bảng mô hình theo số xe của sheet ĐẤT Book3 (2026-12-04, chủ dự án: "nạp dữ
 * liệu vào hệ số tách bùn (biểu diễn giống file đất)", chọn "Gộp theo nhóm bùn"; "chọn theo năm, bên trong là phân thời gian chi
 * tiết theo tháng (tham khảo thời gian của tỷ trọng)").
 *
 * Lưu xuống vẫn PHẲNG như cũ (mỗi Số xe × Chủng loại hàng × khoảng tháng một bản ghi — phần tính Khai thác tra theo đó); màn này
 * GỘP lại: mỗi dòng = một Số xe + một khoảng tháng, 4 cột giống Excel:
 *   Bùn NK tách từ bùn trộn (AL) · Bùn KR tách từ bùn trộn (AM) → ghi cho MỌI chủng loại hàng nhóm BÙN TRỘN (B.TRON, B.TRON.CN)
 *   BùnC (AW)                    · Bùn KR tách từ bùn chặn (AZ)  → ghi cho MỌI chủng loại hàng nhóm BÙN CHẶN (B.chan, B.Chan.CN)
 */

/** Một bản ghi phẳng — khớp MudSplitCoefficientService.fill. */
export interface MudSplitResponse {
  id: number;
  period: string;
  vehicleId: number | null;
  vehicleName: string | null;
  cargoTypeId: number | null;
  cargoTypeName: string | null;
  mudBlock: number | null;
  mudLoose: number | null;
  note?: string | null;
}

export type MudGroup = "TRON" | "CHAN";

/** Nhóm bùn của một chủng loại hàng theo MÃ: "B.TRON…" = bùn trộn, "B.chan…" = bùn chặn (giống LEFT(J,4) "BùnT"/"BùnC" của Excel). */
export function mudGroupOfCode(code: string | null | undefined): MudGroup | null {
  const c = (code ?? "").trim().toLowerCase();
  if (c.startsWith("b.tron")) return "TRON";
  if (c.startsWith("b.chan")) return "CHAN";
  return null;
}

/** Một dòng hiển thị = Số xe + khoảng tháng, gộp các bản ghi của mọi chủng loại hàng bùn. */
export interface MudLine {
  key: string;
  vehicleId: number | null;
  vehicleName: string | null;
  period: string;
  tronNk: number | null;
  tronKr: number | null;
  chanNk: number | null;
  chanKr: number | null;
  note: string;
  /** bản ghi phẳng gốc (theo chủng loại hàng) */
  records: MudSplitResponse[];
}

export interface MudYear {
  key: string;
  year: number;
  lines: MudLine[];
}

/** Gộp bản ghi phẳng thành dòng (Số xe + khoảng tháng); bản ghi của chủng loại hàng không thuộc nhóm bùn nào bị bỏ qua. */
export function toLines(records: MudSplitResponse[], groupOfCargo: (cargoTypeId: number | null) => MudGroup | null): MudLine[] {
  const map = new Map<string, MudLine>();
  const ordered = [...records].sort((a, b) => a.id - b.id);
  for (const r of ordered) {
    const g = groupOfCargo(r.cargoTypeId);
    if (!g) continue;
    const key = `${r.vehicleId ?? ""}|${r.period}`;
    let l = map.get(key);
    if (!l) {
      l = { key, vehicleId: r.vehicleId, vehicleName: r.vehicleName, period: r.period, tronNk: null, tronKr: null, chanNk: null, chanKr: null, note: "", records: [] };
      map.set(key, l);
    }
    l.records.push(r);
    if (g === "TRON") {
      if (l.tronNk == null) l.tronNk = r.mudBlock;
      if (l.tronKr == null) l.tronKr = r.mudLoose;
    } else {
      if (l.chanNk == null) l.chanNk = r.mudBlock;
      if (l.chanKr == null) l.chanKr = r.mudLoose;
    }
    if (!l.note && r.note) l.note = r.note;
  }
  return [...map.values()];
}

/** Gom dòng theo NĂM (năm của tháng bắt đầu), năm mới nhất lên đầu. */
export function groupLinesIntoYears(lines: MudLine[]): MudYear[] {
  const map = new Map<string, MudYear>();
  for (const l of lines) {
    const y = periodToRange(l.period)?.from.slice(0, 4) ?? "?";
    let item = map.get(y);
    if (!item) {
      item = { key: y, year: Number(y) || 0, lines: [] };
      map.set(y, item);
    }
    item.lines.push(l);
  }
  return [...map.values()].sort((a, b) => b.year - a.year);
}

/** Ghi một dòng xuống: với mỗi chủng loại hàng bùn → tạo / sửa / xoá bản ghi phẳng (cả NK và KR trống = không có bản ghi). */
export interface MudCargo {
  id: number;
  group: MudGroup;
}
export type FlatOp =
  | { kind: "create"; payload: FlatPayload }
  | { kind: "update"; id: number; payload: FlatPayload }
  | { kind: "delete"; id: number };
export interface FlatPayload {
  period: string;
  vehicleId: number;
  cargoTypeId: number;
  mudBlock: number | null;
  mudLoose: number | null;
  note: string | null;
}

export function planLine(
  line: { vehicleId: number; period: string; tronNk: number | null; tronKr: number | null; chanNk: number | null; chanKr: number | null; note: string | null },
  existing: MudSplitResponse[],
  cargos: MudCargo[],
): FlatOp[] {
  const ops: FlatOp[] = [];
  for (const c of cargos) {
    const nk = c.group === "TRON" ? line.tronNk : line.chanNk;
    const kr = c.group === "TRON" ? line.tronKr : line.chanKr;
    const old = existing.find((r) => r.cargoTypeId === c.id);
    if (nk == null && kr == null) {
      if (old) ops.push({ kind: "delete", id: old.id });
      continue;
    }
    const payload: FlatPayload = { period: line.period, vehicleId: line.vehicleId, cargoTypeId: c.id, mudBlock: nk, mudLoose: kr, note: line.note };
    ops.push(old ? { kind: "update", id: old.id, payload } : { kind: "create", payload });
  }
  // bản ghi cũ của chủng loại hàng không còn trong danh sách bùn (hiếm) → giữ nguyên, không đụng
  return ops;
}
