import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { conveyorService } from "./conveyorService";
import { fieldsCache } from "./dynamicLogic";

/** Nạp danh sách trường / cột số một lần cho cả trang; bảng dựng nhãn từ cache này. */
export function usePivotFields() {
  const q = useQuery({ queryKey: ["report-documents", "pivot-fields"], queryFn: conveyorService.dynamicFields, staleTime: Infinity });
  useEffect(() => { if (q.data) fieldsCache.value = q.data; }, [q.data]);
  return q.data ?? null;
}
