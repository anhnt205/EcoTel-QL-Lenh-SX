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

export const ThongKeKetNoiService = {
  lay: async (): Promise<ThongKeKetNoi> => (await api.get("/thongke-ket-noi")).data.data,
  luu: async (body: { baseUrl?: string; token?: string; xoaToken?: boolean }): Promise<ThongKeKetNoi> => (await api.put("/thongke-ket-noi", body)).data.data,
  thu: async (): Promise<{ soDong: number }> => (await api.post("/thongke-ket-noi/thu", {}, { timeout: 60000 })).data.data,
};
