import api from "@/config/api.config";
import type { ConveyorDoc, ConveyorHidden, ConveyorRow, SeamMerge } from "./conveyorLogic";
import type { OutRow } from "./outLogic";
import type { MatrixRow } from "./matrixLogic";
import type { PivotRow } from "./pivotLogic";
import type { TargetRow } from "./chiTieuLogic";
import { fetchMeasures, periodRequest, type PivotConfig, type PivotFields, type PivotLine } from "./dynamicLogic";

const unwrap = <T,>(res: { data?: { data?: T } }): T => res.data?.data as T;
const BASE = "/report-documents";

export interface SavedDoc {
  period: string;
  /** tháng của bản đã lưu đang được dùng; khác period = mang từ tháng trước */
  savedPeriod: string | null;
  data: Partial<ConveyorDoc> | null;
  updatedByName: string | null;
  updatedAt: string | null;
}

export interface Signer {
  id: number;
  name: string;
  position: string | null;
  department: string | null;
}

/** Một dòng của danh sách báo cáo đã lưu. */
export interface VersionMeta {
  id: number;
  /** "yyyy-MM" */
  period: string;
  version: number;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string | null;
}

/** Ảnh chụp lúc lưu: số liệu từng dòng + bộ lọc, để Xem lại đúng như đã lưu. */
export interface VersionSnapshot {
  rows: ConveyorRow[];
  hidden: ConveyorHidden;
  /** nguồn số liệu lúc lưu (chủng loại hàng, nơi dỡ tải người dùng đã chọn) */
  source?: ConveyorSource;
  /** các nhóm gộp vỉa người dùng chọn lúc lưu */
  merges?: SeamMerge[];
}

/** Chủng loại hàng / Nơi dỡ tải người dùng chọn; rỗng = mặc định (cargo: DaBunKe, nơi dỡ tải: tất cả). */
export interface ConveyorSource {
  cargoIds: number[];
  /** Nơi nhận tải; rỗng = mặc định "Băng tải" */
  loadingIds: number[];
  unloadingIds: number[];
  /** Khu vực xúc; rỗng = tất cả */
  areaIds: number[];
}
export const NO_SOURCE: ConveyorSource = { cargoIds: [], loadingIds: [], unloadingIds: [], areaIds: [] };

export interface SourceOption {
  id: number;
  code: string | null;
  name: string | null;
}
export interface SheetDataResult {
  values: Record<string, Record<string, number>>;
  options: { units: string[]; products: string[]; excavators: string[]; excavatorUnits?: string[] };
  /** tên đơn vị theo danh mục — chỉ có khi có nguồn tách theo đơn vị × máy (PA) */
  unitNames?: Record<string, string> | null;
  /** máy xúc trong danh mục theo đơn vị quản lý (mã bỏ dấu chấm cuối) — chỉ có khi có nguồn tách theo đơn vị × máy */
  machineCatalog?: Record<string, string[]> | null;
  /** thiết bị nhóm MÁY của các đơn vị đã hỏi (catalogUnits) — biểu nghiệm thu nhiên liệu dựng hàng theo danh mục */
  devices?: { code: string; unit: string; machineType?: string | null; excavatorType?: string | null }[] | null;
  /** "Phân loại xe" của từng xe, khoá "PXVT1|CAT-106" → "CAT773E_C" — chỉ có khi có nguồn tách theo xe (splitBy "vehicle", biên bản nghiệm thu nhiên liệu QTNL-VTn) */
  vehicleClasses?: Record<string, string> | null;
}

export interface SourceOptions {
  cargoTypes: SourceOption[];
  loadingPoints: SourceOption[];
  unloadingPoints: SourceOption[];
  excavationAreas: SourceOption[];
  defaultCargoCode: string;
  defaultLoadingIds: number[];
  /** Nơi dỡ tải tên "Băng tải" — mặc định của biểu 01 (2026-12-22) */
  defaultUnloadingIds?: number[];
}

export interface VersionDetail extends VersionMeta {
  data: Partial<ConveyorDoc> | null;
  snapshot: Partial<VersionSnapshot> | null;
  /** true: nội dung trùng một phiên bản đã có nên server không tạo thêm Ver mới, trả về bản trùng đó */
  duplicate?: boolean;
}

export interface VersionBody {
  period: string;
  data: ConveyorDoc;
  snapshot: VersionSnapshot;
}

export const conveyorService = {
  versions: async (key: string): Promise<VersionMeta[]> => unwrap<VersionMeta[]>(await api.get(`${BASE}/${key}/versions`)) ?? [],
  version: async (key: string, id: number): Promise<VersionDetail> => unwrap<VersionDetail>(await api.get(`${BASE}/${key}/versions/${id}`)),
  createVersion: async (key: string, body: VersionBody): Promise<VersionDetail> => unwrap<VersionDetail>(await api.post(`${BASE}/${key}/versions`, body)),
  updateVersion: async (key: string, id: number, body: VersionBody): Promise<VersionDetail> => unwrap<VersionDetail>(await api.put(`${BASE}/${key}/versions/${id}`, body)),
  deleteVersion: async (key: string, id: number): Promise<void> => {
    await api.delete(`${BASE}/${key}/versions/${id}`);
  },

  rows: async (year: number, month: number, source: ConveyorSource = NO_SOURCE): Promise<ConveyorRow[]> =>
    unwrap<ConveyorRow[]>(
      await api.get(`${BASE}/bang-tai/rows`, {
        params: {
          year,
          month,
          ...(source.cargoIds.length ? { cargoIds: source.cargoIds.join(",") } : {}),
          ...(source.loadingIds.length ? { loadingIds: source.loadingIds.join(",") } : {}),
          ...(source.areaIds.length ? { areaIds: source.areaIds.join(",") } : {}),
          ...(source.unloadingIds.length ? { unloadingIds: source.unloadingIds.join(",") } : {}),
        },
      }),
    ) ?? [],
  /** Báo cáo "Đá xúc ra khỏi bunke": cùng bộ lọc nguồn, nhưng mỗi dòng là ngày × máy xúc × PXVT × số xe */
  outRows: async (year: number, month: number, source: ConveyorSource = NO_SOURCE): Promise<OutRow[]> =>
    unwrap<OutRow[]>(
      await api.get(`${BASE}/xuc-ra-bunke/rows`, {
        params: {
          year,
          month,
          ...(source.cargoIds.length ? { cargoIds: source.cargoIds.join(",") } : {}),
          ...(source.loadingIds.length ? { loadingIds: source.loadingIds.join(",") } : {}),
          ...(source.areaIds.length ? { areaIds: source.areaIds.join(",") } : {}),
          ...(source.unloadingIds.length ? { unloadingIds: source.unloadingIds.join(",") } : {}),
        },
      }),
    ) ?? [],
  /** Báo cáo "Tổng hợp số liệu thống kê băng tải": m3 theo ngày × máy xúc × chủng loại hàng */
  matrixRows: async (year: number, month: number, source: ConveyorSource = NO_SOURCE): Promise<MatrixRow[]> =>
    unwrap<MatrixRow[]>(
      await api.get(`${BASE}/tk-bang-tai/rows`, {
        params: {
          year,
          month,
          ...(source.cargoIds.length ? { cargoIds: source.cargoIds.join(",") } : {}),
          ...(source.loadingIds.length ? { loadingIds: source.loadingIds.join(",") } : {}),
          ...(source.areaIds.length ? { areaIds: source.areaIds.join(",") } : {}),
          ...(source.unloadingIds.length ? { unloadingIds: source.unloadingIds.join(",") } : {}),
        },
      }),
    ) ?? [],
  /** Báo cáo "Sản lượng": chỉ tiêu từ kết quả tính sản lượng của tháng, cộng gộp theo PXVT × nơi nhận tải × máy xúc × chủng loại xe */
  pivotRows: async (year: number, month: number): Promise<PivotRow[]> => {
    const last = new Date(year, month, 0).getDate();
    const mm = String(month).padStart(2, "0");
    return unwrap<PivotRow[]>(await api.get(`${BASE}/san-luong/rows`, { params: { from: `${year}-${mm}-01`, to: `${year}-${mm}-${String(last).padStart(2, "0")}` } })) ?? [];
  },
  /** Số liệu tự động cho báo cáo bảng tính: mỗi nguồn = chỉ tiêu × bộ lọc, cộng theo ngày trong tháng (máy chủ chỉ ĐỌC) */
  sheetData: async (year: number, month: number, sources: { id: string; measure: string; filters: unknown; split?: boolean; splitBy?: "vehicle" }[], catalogUnits?: string[]): Promise<SheetDataResult> => {
    const last = new Date(year, month, 0).getDate();
    const mm = String(month).padStart(2, "0");
    return unwrap<SheetDataResult>(
      await api.post(`${BASE}/sheet-data`, { from: `${year}-${mm}-01`, to: `${year}-${mm}-${String(last).padStart(2, "0")}`, sources, ...(catalogUnits?.length ? { catalogUnits } : {}) }),
    );
  },
  /** Báo cáo "Các chỉ tiêu khối lượng thực hiện": dòng gộp theo đơn vị xúc × PXVT × SPNT × nơi nhận / dỡ tải × khu vực × chủng loại hàng */
  targetRows: async (year: number, month: number, dims: string[] = []): Promise<TargetRow[]> => {
    const last = new Date(year, month, 0).getDate();
    const mm = String(month).padStart(2, "0");
    return conveyorService.targetRowsRange(`${year}-${mm}-01`, `${year}-${mm}-${String(last).padStart(2, "0")}`, dims);
  },
  /** Cùng báo cáo, theo khoảng ngày bất kỳ (yyyy-MM-dd) — Dashboard "Bảng thống kê sản lượng" dùng */
  targetRowsRange: async (from: string, to: string, dims: string[] = []): Promise<TargetRow[]> =>
    unwrap<TargetRow[]>(await api.get(`${BASE}/chi-tieu/rows`, { params: { from, to, ...(dims.length ? { dims: dims.join(",") } : {}) } })) ?? [],
  /** Báo cáo động: các trường chữ (lọc / gom hàng) và cột số (cộng) của kết quả tính sản lượng */
  dynamicFields: async (): Promise<PivotFields> => unwrap<PivotFields>(await api.get(`${BASE}/pivot/fields`)),
  /** Báo cáo động: bảng đã gom ở máy chủ; dòng cuối có khoá "__TRUNCATED__" khi bị cắt bớt */
  dynamicRows: async (year: number, month: number, cfg: PivotConfig): Promise<PivotLine[]> => {
    const p = periodRequest(year, month, cfg.months);
    const r = unwrap<{ lines: PivotLine[]; truncated: boolean }>(await api.post(`${BASE}/pivot/${cfg.view === "over" ? "excavator-over" : "rows"}`, { from: p.from, to: p.to, rows: cfg.rows, filters: { ...cfg.filters, ...p.monthFilter }, measures: fetchMeasures(cfg) }));
    return r.truncated ? [...r.lines, { keys: ["__TRUNCATED__"], values: [] }] : r.lines;
  },
  /** Giá trị của một trường lọc, thu hẹp theo các bộ lọc KHÁC đang chọn */
  dynamicValues: async (year: number, month: number, dim: string, filters: Record<string, string[]> = {}, months?: number[]): Promise<string[]> => {
    const p = periodRequest(year, month, months);
    return unwrap<string[]>(await api.post(`${BASE}/pivot/values`, { from: p.from, to: p.to, dim, filters: { ...filters, ...p.monthFilter } })) ?? [];
  },
  /** Đơn vị (phòng ban) để chọn gom vào cột của báo cáo chỉ tiêu */
  targetUnits: async (): Promise<{ code: string; name: string }[]> => unwrap<{ code: string; name: string }[]>(await api.get(`${BASE}/chi-tieu/units`)) ?? [],
  sourceOptions: async (): Promise<SourceOptions> => unwrap<SourceOptions>(await api.get(`${BASE}/bang-tai/source-options`)),
  /** key: "bang-tai" hoặc "head-<id>" */
  document: async (key: string, period: string): Promise<SavedDoc> => unwrap(await api.get(`${BASE}/${key}`, { params: { period } })),
  save: async (key: string, period: string, doc: ConveyorDoc): Promise<SavedDoc> => unwrap(await api.put(`${BASE}/${key}`, doc, { params: { period } })),
  signers: async (keyword: string): Promise<Signer[]> => unwrap<Signer[]>(await api.get(`${BASE}/signers`, { params: { keyword } })) ?? [],
};
