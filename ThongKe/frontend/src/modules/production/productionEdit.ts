import { findByCode, resolveDevice } from "@/modules/dataentry/shared/smartEntryLogic";
import type { ComboboxOption } from "@/components/ui/combobox-input";
import type { ProductionReportRow } from "./productionService";

/**
 * Sửa trực tiếp trên bảng Thống kê sản lượng (2026-12-12, chủ dự án: "mở sửa hết, trường của bên nào thì sửa ngược lại 2 bên đó").
 * Mỗi cột sửa được khai báo ở đây: ghi vào trường nào của yêu cầu sửa chuyến, kiểu nhập, tra danh mục nào.
 * Máy chủ ghi ngược vào chuyến Vận tải và chuyến Khai thác ghép cặp (trường chỉ một bên có thì ghi bên đó);
 * cột TÍNH RA (tổng m3, tấn, tkm, định mức nhiên liệu, hệ số…) không sửa được vì chúng tự tính lại từ các số gốc.
 */
export type EditKind = "text" | "int" | "decimal" | "flag" | "loadLevel" | "vehicle" | "excavator" | "cargoType" | "receivingPoint" | "unloadingPoint";

export interface EditSpec {
  kind: EditKind;
  /** Trường của dòng dữ liệu để đọc giá trị hiện tại / vá lại sau khi lưu (mặc định = khoá cột). */
  rowKey?: keyof ProductionReportRow;
  /** Trường của yêu cầu sửa chuyến (kiểu text/int/decimal/flag). */
  field?: string;
  /** Bên nào có trường này — chỉ để hiện gợi ý. */
  sides: "both" | "transport";
}

export const EDIT_SPECS: Record<string, EditSpec> = {
  vehicleCode: { kind: "vehicle", sides: "both" },
  excavatorCode: { kind: "excavator", sides: "both" },
  cargoTypeName: { kind: "cargoType", sides: "both" },
  loadingPointName: { kind: "receivingPoint", sides: "both" },
  unloadingPointName: { kind: "unloadingPoint", sides: "both" },
  tripCount: { kind: "int", field: "tripCount", sides: "both" },
  receivingFloor: { kind: "text", field: "receivingFloor", sides: "both" },
  unloadingFloor: { kind: "text", field: "unloadingFloor", sides: "transport" },
  loadLevel: { kind: "loadLevel", sides: "both" },
  __ngayMua: { kind: "flag", rowKey: "rainyDay", field: "rainyDay", sides: "transport" },
  __laiXeBoTuc: { kind: "flag", rowKey: "supplementaryVehicle", field: "supplementaryVehicle", sides: "transport" },
  weighedWeightTon: { kind: "decimal", field: "weighedWeightTon", sides: "transport" },
  provisionalModel: { kind: "decimal", field: "provisionalModel", sides: "transport" },
  provisionalDensity: { kind: "decimal", field: "provisionalDensity", sides: "transport" },
  ctnbDeviationCoefficient: { kind: "decimal", field: "ctnbDeviationCoefficient", sides: "transport" },
  ctnbFactor: { kind: "decimal", rowKey: "ctnbFactor", field: "ctnbDeviationCoefficient", sides: "transport" },
  deductionAmount: { kind: "decimal", field: "deductionAmount", sides: "both" },
  wasteRockTon: { kind: "decimal", field: "wasteRockTon", sides: "transport" },
};

export interface EditLookups {
  vehicles: any[];
  excavators: any[];
  cargoTypes: any[];
  receivingPoints: any[];
  unloadingPoints: any[];
}

export interface ParsedEdit {
  /** Phần thân gửi lên máy chủ. */
  body: Record<string, unknown>;
  /** Giá trị hiển thị mới để vá vào dòng ngay (chưa chờ tính lại). */
  patch: Partial<Record<keyof ProductionReportRow, unknown>>;
}

const norm = (s: string) => s.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d");

const dev = (list: any[], text: string, what: string) => {
  const hit = resolveDevice(list, text);
  if (!hit) throw new Error(`${what} "${text}" không có trong danh mục`);
  return hit;
};
const cat = (list: any[], text: string, what: string) => {
  const hit = findByCode(list, text);
  if (!hit) throw new Error(`${what} "${text}" không có trong danh mục (hoặc trùng tên, hãy nhập mã)`);
  return hit;
};

/** Chữ người dùng nhập → phần thân gửi đi + giá trị vá. Ném Error có câu tiếng Việt khi không hợp lệ. */
export function parseEdit(colKey: string, spec: EditSpec, textRaw: string, lk: EditLookups): ParsedEdit {
  const text = textRaw.trim();
  const rk = (spec.rowKey ?? colKey) as keyof ProductionReportRow;
  switch (spec.kind) {
    case "vehicle": {
      const d = dev(lk.vehicles, text, "Số xe");
      return { body: { vehicleId: Number(d.id) }, patch: { vehicleCode: d.code ?? text } };
    }
    case "excavator": {
      const d = dev(lk.excavators, text, "Máy xúc");
      return { body: { excavatorId: Number(d.id) }, patch: { excavatorCode: d.code ?? text } };
    }
    case "cargoType": {
      const c = cat(lk.cargoTypes, text, "Chủng loại hàng");
      return { body: { cargoTypeId: Number(c.id) }, patch: { cargoTypeName: c.code ?? c.name ?? text } };
    }
    case "receivingPoint": {
      const c = cat(lk.receivingPoints, text, "Nơi nhận tải");
      return { body: { receivingPointId: Number(c.id) }, patch: { loadingPointName: c.code ?? c.name ?? text } };
    }
    case "unloadingPoint": {
      const c = cat(lk.unloadingPoints, text, "Nơi dỡ tải");
      return { body: { unloadingPointId: Number(c.id) }, patch: { unloadingPointName: c.code ?? c.name ?? text } };
    }
    case "loadLevel": {
      const n = norm(text);
      if (n === "" || n === "du tai") return { body: { loadLevelType: "FULL_LOAD" }, patch: { loadLevel: "Đủ tải" } };
      if (n === "roda" || n === "2/3t") return { body: { loadLevelType: "RODA_2_3", loadLevelCustomValue: "2/3T" }, patch: { loadLevel: "Roda" } };
      if (/^\d+\/\d+$/.test(n)) return { body: { loadLevelType: "OTHER", loadLevelCustomValue: n }, patch: { loadLevel: n } };
      throw new Error('Tải trọng nhập "Đủ tải", "Roda" hoặc dạng x/y, ví dụ 1/2');
    }
    case "int": {
      if (!/^\d+$/.test(text)) throw new Error("Nhập số nguyên không âm");
      return { body: { [spec.field!]: Number(text) }, patch: { [rk]: Number(text) } };
    }
    case "decimal": {
      const v = Number(text.replace(",", "."));
      if (text === "" || Number.isNaN(v)) throw new Error("Nhập một số");
      return { body: { [spec.field!]: v }, patch: { [rk]: v } };
    }
    case "flag": {
      const on = ["x", "co", "1", "true", "yes"].includes(norm(text));
      return { body: { [spec.field!]: on }, patch: { [rk]: on } };
    }
    default:
      return { body: { [spec.field!]: text }, patch: { [rk]: text === "" ? null : text } };
  }
}

/** Danh sách gợi ý (datalist) cho kiểu nhập tra danh mục. */
export function suggestionsFor(kind: EditKind, lk: EditLookups): string[] {
  const codes = (l: any[]) => l.map((d) => String(d.code ?? d.vehicleNumber ?? d.name ?? "")).filter(Boolean);
  switch (kind) {
    case "vehicle": return codes(lk.vehicles);
    case "excavator": return codes(lk.excavators);
    // 2026-12-22: bảng hiện theo MÃ (chủ dự án) — gợi ý cũng theo mã; nhập tên vẫn nhận (findByCode khớp cả tên)
    case "cargoType": return codes(lk.cargoTypes);
    case "receivingPoint": return codes(lk.receivingPoints);
    case "unloadingPoint": return codes(lk.unloadingPoints);
    case "loadLevel": return ["Đủ tải", "Roda"];
    default: return [];
  }
}

/**
 * Danh sách THẢ XUỐNG cho ô sửa kiểu tra danh mục (2026-12-23, chủ dự án: "các ô combo box bạn phải đổ xuống để chọn chứ"):
 * giá trị = mã (bảng hiện theo mã); nhãn "mã - tên" để đọc đủ. Dựng MỘT lần cho mỗi danh mục (mảng ổn định → ô combo dùng chung bộ nhớ đệm).
 */
export function optionsFor(kind: EditKind, lk: EditLookups): ComboboxOption[] {
  const build = (l: any[]): ComboboxOption[] => {
    const seen = new Set<string>();
    const out: ComboboxOption[] = [];
    for (const d of l) {
      const value = String(d.code ?? d.vehicleNumber ?? d.name ?? "").trim();
      if (!value || seen.has(value)) continue;
      seen.add(value);
      const name = d.name ? String(d.name).trim() : "";
      out.push({ value, label: name && name !== value ? `${value} - ${name}` : value });
    }
    return out;
  };
  switch (kind) {
    case "vehicle": return build(lk.vehicles);
    case "excavator": return build(lk.excavators);
    case "cargoType": return build(lk.cargoTypes);
    case "receivingPoint": return build(lk.receivingPoints);
    case "unloadingPoint": return build(lk.unloadingPoints);
    case "loadLevel": return [{ value: "Đủ tải", label: "Đủ tải" }, { value: "Roda", label: "Roda (2/3T)" }];
    default: return [];
  }
}

export const COMBO_KINDS: EditKind[] = ["vehicle", "excavator", "cargoType", "receivingPoint", "unloadingPoint", "loadLevel"];
