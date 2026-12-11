import api from "@/config/api.config";
import type { ConveyorDoc, ConveyorRow } from "./conveyorLogic";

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

export const conveyorService = {
  rows: async (year: number, month: number): Promise<ConveyorRow[]> => unwrap<ConveyorRow[]>(await api.get(`${BASE}/bang-tai/rows`, { params: { year, month } })) ?? [],
  document: async (period: string): Promise<SavedDoc> => unwrap(await api.get(`${BASE}/bang-tai`, { params: { period } })),
  save: async (period: string, doc: ConveyorDoc): Promise<SavedDoc> => unwrap(await api.put(`${BASE}/bang-tai`, doc, { params: { period } })),
  signers: async (keyword: string): Promise<Signer[]> => unwrap<Signer[]>(await api.get(`${BASE}/signers`, { params: { keyword } })) ?? [],
};
