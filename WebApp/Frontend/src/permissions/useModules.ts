import { useQuery } from "@tanstack/react-query";
import api from "../config/api.config";
import { HIDDEN_MODULES } from "../config/features";
import { SHOW_REPORTS_PAGE } from "../layout/reportsPage";
import { ModuleDef } from "./access";

/** Module không có trên menu của bản này (bị ẩn khi build, hoặc trang đã gỡ) — không hiện ở bảng phân quyền để bảng khớp đúng menu. */
export const isOffMenu = (key: string, hidden: ReadonlySet<string> = HIDDEN_MODULES, showReports: boolean = SHOW_REPORTS_PAGE): boolean =>
  hidden.has(key) || (key === "reports" && !showReports);

// Danh sách module lấy từ backend (config/modules.js) — một nguồn duy nhất, giao diện không tự giữ bản sao.
export const useModules = () =>
  useQuery<ModuleDef[]>({
    queryKey: ["permission-modules"],
    queryFn: async () => (await api.get("/permissions/modules")).data.data,
    staleTime: 10 * 60 * 1000,
    select: (modules) => modules.filter((m) => !isOffMenu(m.key)),
  });

/** Nhóm module theo `group`, giữ thứ tự xuất hiện. */
export const groupModules = (modules: ModuleDef[]): { group: string; items: ModuleDef[] }[] => {
  const map = new Map<string, ModuleDef[]>();
  for (const m of modules) {
    if (!map.has(m.group)) map.set(m.group, []);
    map.get(m.group)!.push(m);
  }
  return Array.from(map.entries()).map(([group, items]) => ({ group, items }));
};
