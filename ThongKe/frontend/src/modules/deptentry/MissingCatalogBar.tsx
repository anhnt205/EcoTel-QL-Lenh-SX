import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { useAuth } from "@/auth/useAuth";
import { Button } from "@/components/ui/button";
import { createCatalogService } from "@/modules/catalog/catalogService";
import { prefillOf } from "@/modules/catalog/CatalogQuickImportDialog";
import type { MatchOpt } from "@/lib/optionMatch";
import type { EntryConfig } from "./entryConfigs";
import type { DeptRow } from "./entryLogic";
import { missingCatalogValues, type MissingCatalog } from "./missingCatalog";

/**
 * 2026-12-11 (chủ dự án: "như này thì admin được phép tạo luôn"): ô chọn có chữ mà danh mục chưa có → người có quyền Thêm danh mục đó
 * bấm tạo ngay (mã = tên = chữ đã nhập), không phải đóng biểu sang màn danh mục; tạo xong ô tự nhận.
 */
export function MissingCatalogBar({ config, rows, opts }: { config: EntryConfig; rows: DeptRow[]; opts: Record<string, readonly MatchOpt[] | undefined> }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const missing = missingCatalogValues(config, rows, opts, (resource) => Boolean(user?.permissions?.[resource]?.c));
  if (!missing.length) return null;

  const create = async ({ catalog, values }: MissingCatalog) => {
    setBusy(true);
    try {
      await createCatalogService(catalog.basePath).bulkCreate(values.map((v) => ({ ...prefillOf(catalog, v), ...(catalog.fixedValues ?? {}) })));
      toast.success(`Đã tạo ${values.length} mục vào danh mục ${catalog.title}.`);
      await qc.invalidateQueries({ queryKey: ["masterData"] });
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } }).response?.data?.message;
      toast.error(msg ?? `Tạo vào danh mục ${catalog.title} thất bại.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 shrink-0">
      {missing.map((m) => (
        <Button
          key={m.resource}
          size="sm"
          disabled={busy}
          onClick={() => void create(m)}
          title="Mã và tên lấy đúng như chữ trong ô; sửa lại sau ở danh mục nếu cần"
          className="h-8 gap-1.5 text-xs bg-blue-600 hover:bg-blue-700 text-white"
        >
          <Plus className="w-3.5 h-3.5" />
          Tạo vào danh mục {m.catalog.title}: {m.values.slice(0, 5).join(", ")}
          {m.values.length > 5 ? ` … (${m.values.length} mục)` : ""}
        </Button>
      ))}
    </div>
  );
}
