import { useQuery } from "@tanstack/react-query";
import { NavLink } from "react-router-dom";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { ROUTES } from "@/constants/routes";
import { createCatalogService } from "@/modules/catalog/catalogService";

const service = createCatalogService<{ id?: number; name?: string }>("/report-heads");

/** Các dòng của menu Báo cáo: màn quản lý + từng đầu báo cáo đã tạo (tải lại mỗi lần mở menu). */
export default function ReportHeadMenuItems({ itemClass }: { itemClass: string }) {
  const { data } = useQuery({
    queryKey: ["/report-heads", "menu"],
    queryFn: () => service.getAll({ page: 0, size: 100, sort: "id,asc" }),
    staleTime: 0,
  });
  const heads = data?.content ?? [];
  return (
    <>
      <DropdownMenuItem asChild>
        <NavLink to={ROUTES.BAO_CAO.DAU_BAO_CAO} end className={itemClass}>
          Danh sách báo cáo
        </NavLink>
      </DropdownMenuItem>
      {heads.length > 0 && <DropdownMenuSeparator className="my-1 border-t border-zinc-100" />}
      {heads.map((h) => (
        <DropdownMenuItem asChild key={h.id}>
          <NavLink to={`${ROUTES.BAO_CAO.DAU_BAO_CAO}/${h.id}`} className={itemClass}>
            {h.name}
          </NavLink>
        </DropdownMenuItem>
      ))}
      <DropdownMenuSeparator className="my-1 border-t border-zinc-100" />
      <DropdownMenuItem asChild>
        <NavLink to={ROUTES.BAO_CAO.QUAN_LY} className={itemClass}>
          Quản lý danh sách báo cáo
        </NavLink>
      </DropdownMenuItem>
    </>
  );
}
