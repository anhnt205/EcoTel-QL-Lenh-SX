import api from "../config/api.config";
import { PermRow } from "../permissions/access";

// Phân quyền 2 cấp (cài đặt hệ thống -> Phân quyền). API: backend routes/permission.routes.js (chỉ admin).

export interface AccessPositionGrant {
  position: string;
  /** đã tick quyền ở tab Chức vụ chưa (chưa = cán bộ vẫn theo vai trò cũ) */
  configured: boolean;
  permissions: PermRow[] | null;
}

export interface AccessDepartment {
  _id: string;
  name: string;
  code: string;
  /** module phòng ban được xem; null = chưa giới hạn */
  allowedModules: string[] | null;
  positions: AccessPositionGrant[];
}

const AccessControlService = {
  overview: async (): Promise<AccessDepartment[]> => {
    const res = await api.get("/permissions/overview");
    return res.data.data.departments;
  },
  /** Cấp 1: module được xem + danh sách chức vụ của một phòng ban. */
  saveDepartment: async (
    departmentId: string,
    body: { allowedModules: string[] | null; positionIds: string[] },
  ): Promise<AccessDepartment> => {
    const res = await api.put(`/permissions/departments/${departmentId}`, body);
    return res.data.data;
  },
  /** Cấp 2: quyền C/R/U/D của một chức vụ trong một phòng ban. */
  savePositionPermissions: async (
    departmentId: string,
    positionId: string,
    permissions: PermRow[],
  ): Promise<AccessDepartment> => {
    const res = await api.put(`/permissions/departments/${departmentId}/positions/${positionId}`, { permissions });
    return res.data.data;
  },
};

export default AccessControlService;
