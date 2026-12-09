import api from "../config/api.config";
import { DataScope, PermRow } from "../permissions/access";

// Phân quyền 3 cấp Phòng ban -> Chức vụ -> Tài khoản (cài đặt hệ thống -> Phân quyền).
// API: backend routes/permission.routes.js (chỉ admin).

export interface AccessPositionGrant {
  /** id danh mục CHỨC VỤ (từ 2026-11-30; trước đó là Chức danh) */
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
  /** Phạm vi dữ liệu chung của phòng ban; null = theo vai trò */
  dataScope: DataScope | null;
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
    body: { allowedModules: string[] | null; positionIds: string[]; dataScope: DataScope | null },
  ): Promise<AccessDepartment> => {
    const res = await api.put(`/permissions/departments/${departmentId}`, body);
    return res.data.data;
  },
  /** Sao chép toàn bộ phân quyền (chức năng + chức vụ + quyền) của phòng ban nguồn sang phòng ban đích (2026-12-08). */
  copyDepartment: async (targetId: string, sourceId: string): Promise<AccessDepartment> => {
    const res = await api.post(`/permissions/departments/${targetId}/copy-from`, { sourceId });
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
  /** Cấp 3: các tài khoản của một phòng ban (kèm chức vụ, quyền riêng). */
  departmentUsers: async (departmentId: string): Promise<AccessUser[]> => {
    const res = await api.get(`/permissions/departments/${departmentId}/users`);
    return res.data.data;
  },
  /** Cấp 3: đặt quyền riêng cho một tài khoản (thay quyền của chức vụ). */
  saveUserPermissions: async (userId: string, permissions: PermRow[]) => {
    const res = await api.put(`/permissions/users/${userId}/permissions`, { permissions });
    return res.data.data;
  },
  /** Cấp 3: bỏ quyền riêng -> tài khoản quay về theo chức vụ. */
  clearUserPermissions: async (userId: string) => {
    const res = await api.delete(`/permissions/users/${userId}/custom-permissions`);
    return res.data;
  },
};

export interface AccessUser {
  _id: string;
  username: string;
  fullName: string;
  salaryCode?: string;
  role?: string;
  active: boolean;
  /** tên chức danh của tài khoản */
  positionName: string | null;
  /** id danh mục Chức vụ — ăn theo chức danh của tài khoản; null = chức danh chưa gắn chức vụ */
  officialPosition: string | null;
  customPermissions: boolean;
  /** quyền riêng (chỉ có khi customPermissions) */
  permissions: PermRow[] | null;
}

export default AccessControlService;
