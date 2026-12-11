/** Đọc lại trạng thái người dùng đã lưu (localStorage / ảnh chụp phiên bản) — dùng chung cho các báo cáo có bảng số liệu. */
import { NO_HIDDEN, type ConveyorHidden, type SeamMerge } from "./conveyorLogic";
import { NO_SOURCE, type ConveyorSource, type SourceOption } from "./conveyorService";

export const cleanHidden = (v: Partial<ConveyorHidden> | null | undefined): ConveyorHidden => {
  const list = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string") : []);
  return v ? { areas: list(v.areas), floors: list(v.floors), excavators: list(v.excavators) } : NO_HIDDEN;
};

export const cleanMerges = (v: unknown): SeamMerge[] =>
  Array.isArray(v)
    ? v
        .filter((m): m is Partial<SeamMerge> => !!m && typeof m === "object")
        .map((m) => ({ name: typeof m.name === "string" ? m.name : "", members: Array.isArray(m.members) ? m.members.filter((x): x is string => typeof x === "string") : [] }))
    : [];

export const cleanSource = (v: Partial<ConveyorSource> | null | undefined): ConveyorSource => {
  const ids = (x: unknown) => (Array.isArray(x) ? x.filter((n): n is number => typeof n === "number") : []);
  return v ? { cargoIds: ids(v.cargoIds), loadingIds: ids(v.loadingIds), unloadingIds: ids(v.unloadingIds), areaIds: ids(v.areaIds) } : NO_SOURCE;
};

export const sameIds = (a: number[], b: number[]) => a.length === b.length && a.every((x) => b.includes(x));
export const optionLabel = (o: SourceOption) => (o.name && o.code ? `${o.name} (${o.code})` : (o.name ?? o.code ?? String(o.id)));
