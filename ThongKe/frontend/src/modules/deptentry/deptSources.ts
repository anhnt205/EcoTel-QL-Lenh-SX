import { useMemo } from "react";
import { useQueries, useQuery, type QueryClient } from "@tanstack/react-query";
import api from "@/config/api.config";
import { API } from "@/constants/api-endpoint";
import * as masterData from "@/modules/dataentry/services/masterDataService";
import type { EntryConfig, EntrySource } from "./entryConfigs";
import { drillMachineItems, factorsOf } from "./sheetLogic";
import { coKhiMachineItems } from "./coKhiLogic";
import { deriveMapsOf, fieldOptions, optionsOf, shiftOptionsOf, type DeriveMaps, type Opt, type RowCtx } from "./entryLogic";

/**
 * Nguồn danh mục cho các ô chọn của biểu nhập liệu phân xưởng (2026-12-09). CHỈ tải đúng những danh mục mà cấu hình đang dùng
 * (+ danh mục Ca) — không dùng `useMasterData` (tải cả 13 danh mục kể cả ~3.000 tài khoản). Dùng CÙNG khoá react-query
 * (["masterData", …]) với `useMasterData` nên danh mục đã tải ở màn khác được dùng lại, không tải lần hai.
 */

type Item = { id?: number; code?: string | null; name?: string | null; vehicleNumber?: string | null };

/** "Vị trí khoan" (/drilling-points) chưa có trong masterDataService — lấy ở đây (dùng chung khoá masterData). */
const fetchCatalog = (path: string) => async (): Promise<Item[]> => {
  const res = await api.get(path, { params: { size: 1000 } });
  const d = res.data?.data;
  return ((Array.isArray(d) ? d : d?.content) ?? []) as Item[];
};
const fetchDrillingPoints = fetchCatalog(API.MASTER_DATA.DRILLING_POINTS);

/** Máy khoan = thiết bị nhóm MÁY có chủng loại "Máy khoan …"; chữ chọn "mã - Loại hạng" như mẫu bảng ca, xếp theo nhóm rồi theo mã. */
const fetchDrillMachines = async (): Promise<Item[]> => {
  const res = await api.get(API.MASTER_DATA.DEVICES, { params: { categoryGroup: "MAY", size: 1000 } });
  const d = res.data?.data;
  return drillMachineItems(((Array.isArray(d) ? d : d?.content) ?? []) as Parameters<typeof drillMachineItems>[0]);
};

/** Máy của bảng ca Cơ khí cầu đường = thiết bị nhóm MÁY thuộc đơn vị Cơ khí cầu đường (máy gạt, máy san, H6 / C3 / V1). */
const fetchCoKhiMachines = async (): Promise<Item[]> => {
  const res = await api.get(API.MASTER_DATA.DEVICES, { params: { categoryGroup: "MAY", size: 1000 } });
  const d = res.data?.data;
  return coKhiMachineItems(((Array.isArray(d) ? d : d?.content) ?? []) as Parameters<typeof coKhiMachineItems>[0]);
};

const SOURCES: Record<EntrySource, { key: string; fetch: () => Promise<Item[]> }> = {
  vehicles: { key: "transportVehicles", fetch: masterData.fetchTransportVehicles },
  excavators: { key: "excavators", fetch: masterData.fetchExcavators },
  cargoTypes: { key: "cargoTypes", fetch: masterData.fetchCargoTypes },
  receivingPoints: { key: "receivingPoints", fetch: masterData.fetchReceivingPoints },
  unloadingPoints: { key: "unloadingPoints", fetch: masterData.fetchUnloadingPoints },
  pickupPoints: { key: "pickupPoints", fetch: masterData.fetchPickupPoints },
  drillingPoints: { key: "drillingPoints", fetch: fetchDrillingPoints },
  drillMachines: { key: "drillMachines", fetch: fetchDrillMachines },
  coKhiMachines: { key: "coKhiMachines", fetch: fetchCoKhiMachines },
  machineTypes: { key: "machineTypesFactor", fetch: fetchCatalog("/machine-types") },
  excavationAreas: { key: "excavationAreas", fetch: masterData.fetchExcavationAreas },
  // 3 danh mục mới của Khai thác (2026-12-09): Nhóm kho xuất / Nhóm kho nhập / Tầng nhập (giá trị lưu là MÃ)
  warehouseExportGroups: { key: "warehouseExportGroups", fetch: fetchCatalog(API.MASTER_DATA.WAREHOUSE_EXPORT_GROUPS) },
  warehouseImportGroups: { key: "warehouseImportGroups", fetch: fetchCatalog(API.MASTER_DATA.WAREHOUSE_IMPORT_GROUPS) },
  importFloors: { key: "importFloors", fetch: fetchCatalog(API.MASTER_DATA.IMPORT_FLOORS) },
};

const STALE = 5 * 60_000;

/** Các nguồn danh mục mà cấu hình dùng (không trùng). */
export const sourcesOf = (config: EntryConfig): EntrySource[] =>
  Array.from(
    new Set([
      ...config.fields.filter((f) => f.type === "select" && f.source).map((f) => f.source as EntrySource),
      ...(config.sheet?.factorSource ? [config.sheet.factorSource] : []),
    ]),
  );

export interface DeptLookups {
  /** danh mục Ca thô (để tra id ca khi lưu) */
  rawShifts: masterData.ShiftApiItem[];
  /** ngữ cảnh kiểm / quy mã (lựa chọn từng ô + Ca) */
  ctx: RowCtx;
  /** các danh mục đã tải xong (Ca + mọi nguồn) */
  ready: boolean;
  /** bảng tự điền theo ô khác (EntryField.deriveFrom) */
  derive: DeriveMaps;
}

export function buildLookups(config: EntryConfig, rawShifts: masterData.ShiftApiItem[], data: Partial<Record<EntrySource, Item[]>>, ready: boolean): DeptLookups {
  const sources: Partial<Record<EntrySource, Opt[]>> = {};
  for (const s of sourcesOf(config)) sources[s] = optionsOf(data[s] ?? [], s === "cargoTypes");
  const factors = config.sheet?.factorSource ? factorsOf((data[config.sheet.factorSource] ?? []) as never) : undefined;
  return { rawShifts, ctx: { opts: fieldOptions(config, sources), shifts: shiftOptionsOf(rawShifts), factors }, ready, derive: deriveMapsOf(config, data as never) };
}

/** Hook cho trang / biểu: tải danh mục Ca + các nguồn của cấu hình (chỉ khi `enabled`). */
export function useDeptLookups(config: EntryConfig, enabled = true): DeptLookups {
  const sources = useMemo(() => sourcesOf(config), [config]);
  const shiftsQ = useQuery({ queryKey: ["masterData", "shifts"], queryFn: masterData.fetchShifts, enabled, staleTime: STALE });
  const results = useQueries({
    queries: sources.map((s) => ({ queryKey: ["masterData", SOURCES[s].key], queryFn: SOURCES[s].fetch, enabled, staleTime: STALE })),
  });
  const sig = results.map((r) => r.dataUpdatedAt).join("|");
  const allDone = results.every((r) => r.isSuccess || r.isError);
  return useMemo(() => {
    const data: Partial<Record<EntrySource, Item[]>> = {};
    sources.forEach((s, i) => {
      data[s] = (results[i]?.data as Item[] | undefined) ?? [];
    });
    return buildLookups(config, shiftsQ.data ?? [], data, shiftsQ.isSuccess && allDone);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config, sources, sig, shiftsQ.data, shiftsQ.isSuccess, allDone]);
}

/** Cho thao tác không nằm trong React (Tải xuống / Tải lên Excel): tải danh mục cần thiết (dùng bộ nhớ đệm nếu còn mới). */
export async function loadDeptLookups(qc: QueryClient, config: EntryConfig): Promise<DeptLookups> {
  const sources = sourcesOf(config);
  const [rawShifts, ...lists] = await Promise.all([
    qc.fetchQuery({ queryKey: ["masterData", "shifts"], queryFn: masterData.fetchShifts, staleTime: STALE }),
    ...sources.map((s) => qc.fetchQuery({ queryKey: ["masterData", SOURCES[s].key], queryFn: SOURCES[s].fetch, staleTime: STALE })),
  ]);
  const data: Partial<Record<EntrySource, Item[]>> = {};
  sources.forEach((s, i) => {
    data[s] = lists[i] as Item[];
  });
  return buildLookups(config, rawShifts, data, true);
}
