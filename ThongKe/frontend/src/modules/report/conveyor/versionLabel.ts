import type { VersionMeta } from "./conveyorService";

const pad2 = (n: number) => String(n).padStart(2, "0");

/** "Báo cáo <tên> - 12/2026 - Tạo ngày 31/12/2026 - Ver.01" */
export function versionLabel(name: string, v: Pick<VersionMeta, "period" | "createdAt" | "version">): string {
  const [y, m] = v.period.split("-");
  const d = new Date(v.createdAt);
  const day = `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
  const base = /^báo cáo/i.test(name.trim()) ? name.trim() : `Báo cáo ${name.trim()}`;
  return `${base} - ${m}/${y} - Tạo ngày ${day} - Ver.${pad2(v.version)}`;
}

/** Nhãn ngắn của một nhánh con trong cây (tên báo cáo đã nằm ở nhánh cha). */
export function versionShortLabel(v: Pick<VersionMeta, "period" | "createdAt" | "version">): string {
  const [y, m] = v.period.split("-");
  const d = new Date(v.createdAt);
  return `${m}/${y} - Tạo ngày ${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()} - Ver.${pad2(v.version)}`;
}

export const VERSIONS_KEY = "report-versions";
