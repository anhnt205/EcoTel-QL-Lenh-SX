import api from "../config/api.config";

// Hệ thống > Kết nối Thống kê (CHỈ admin) — xem backend services/thongkeKetNoi.js. Token do Thống kê sinh, không bao giờ được trả về.
export interface ThongKeKetNoi {
  baseUrl: string;
  coToken: boolean;
  nguon: { baseUrl: string; token: string }; // giaoDien | env | chuaCo
  /** true: máy chủ này chạy cùng Thống kê nên chưa dán token vẫn dùng được (token ký theo người xem) */
  theoNguoiXem: boolean;
  capNhatLuc: string | null;
}

/** Một token liên thông do Thống kê cấp (không có token rõ) — khớp TokenView của Thống kê. */
export interface ThongKeTokenInfo {
  id: number;
  name: string;
  tokenPrefix: string;
  status: "ACTIVE" | "EXPIRED" | "REVOKED";
  createdAt: string;
  createdBy?: string | null;
  expiresAt: string;
  revokedAt?: string | null;
  revokedBy?: string | null;
  lastUsedAt?: string | null;
}

export const ThongKeKetNoiService = {
  dsToken: async (): Promise<ThongKeTokenInfo[]> => (await api.get("/thongke-ket-noi/token")).data.data ?? [],
  sinhToken: async (body: { ten: string; soNgay?: number; thuHoiCu?: boolean; dungChoDieuPhoi?: boolean }): Promise<{ info: ThongKeTokenInfo; token: string; daLuuChoDieuPhoi: boolean }> =>
    (await api.post("/thongke-ket-noi/token", body, { timeout: 30000 })).data.data,
  thuHoiToken: async (id: number): Promise<ThongKeTokenInfo> => (await api.delete(`/thongke-ket-noi/token/${id}`)).data.data,
  lay: async (): Promise<ThongKeKetNoi> => (await api.get("/thongke-ket-noi")).data.data,
  luu: async (body: { baseUrl?: string; token?: string; xoaToken?: boolean }): Promise<ThongKeKetNoi> => (await api.put("/thongke-ket-noi", body)).data.data,
  thu: async (): Promise<{ soDong: number }> => (await api.post("/thongke-ket-noi/thu", {}, { timeout: 60000 })).data.data,
};
