import api from "../config/api.config";

// Hệ thống > Khóa dữ liệu (CHỈ admin) — xem backend routes/dataLock.routes.js
export interface DataLockCounts {
  completed: number; // lệnh đã hoàn thành
  locked: number; // đã quá hạn và đang khoá
  notFrozen: number; // đã hoàn thành nhưng CHƯA có bản chụp (lệnh cũ chờ khôi phục)
  unlocked: number; // đang được admin mở khoá
  at: string;
}
export interface DataLockStatus {
  enabled: boolean;
  enabledSource: "setting" | "env";
  hours: number;
  hoursSource: "setting" | "env";
  defaultHours: number;
  scope: string[];
  counts: DataLockCounts;
}
export interface UnlockedOrder {
  _id: string;
  workingDate?: string;
  endTime?: string;
  unlockedUntil: string;
  unlockedAt?: string;
  unlockReason?: string;
  unlockedBy?: { fullName?: string; username?: string };
  assignedTo?: { fullName?: string; salaryCode?: string };
  shift?: { name?: string };
  job?: { name?: string };
}

const DataLockService = {
  status: async (): Promise<DataLockStatus> => (await api.get("/data-lock/status")).data.data,
  saveConfig: async (body: { enabled?: boolean | null; hours?: number | null }) =>
    (await api.put("/data-lock/config", body)).data,
  unlocked: async (): Promise<UnlockedOrder[]> => (await api.get("/data-lock/unlocked")).data.data,
  unlock: async (id: string, body: { hours: number; reason?: string }) =>
    (await api.post(`/data-lock/orders/${id}/unlock`, body)).data,
  lock: async (id: string) => (await api.post(`/data-lock/orders/${id}/lock`)).data,
  /** Tìm lệnh ĐÃ HOÀN THÀNH theo khoảng ngày làm việc + chuỗi tìm (số thẻ / tên) để mở khoá. */
  searchOrders: async (params: { page: number; limit: number; startTime: string; endTime: string; q?: string }) => {
    const res = await api.get("/orders", { params: { ...params, status: "completed" } });
    return res.data as { data: any[]; totalDocs: number };
  },
};

export default DataLockService;
