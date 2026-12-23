import { useQuery } from "@tanstack/react-query";
import { NavLink } from "react-router-dom";
import { DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { ROUTES } from "@/constants/routes";
import { createCatalogService } from "@/modules/catalog/catalogService";

import { orderGroupItems } from "@/modules/report/headOrder";

const service = createCatalogService<{ id?: number; code?: string; name?: string; groupName?: string }>("/report-heads");

/** Các dòng của menu Báo cáo: màn quản lý + từng đầu báo cáo đã tạo (tải lại mỗi lần mở menu). */
export default function ReportHeadMenuItems({ itemClass }: { itemClass: string }) {
  const { data } = useQuery({
    queryKey: ["/report-heads", "menu"],
    queryFn: () => service.getAll({ page: 0, size: 100, sort: "id,asc" }),
    staleTime: 0,
  });
  const heads = data?.content ?? [];
  // nhóm theo tên file (nhóm báo cáo), giữ thứ tự xuất hiện
  const groups: { name: string; items: typeof heads }[] = [];
  for (const h of heads) {
    const name = (h.groupName ?? "").trim();
    let g = groups.find((x) => x.name === name);
    if (!g) groups.push((g = { name, items: [] }));
    g.items.push(h);
  }
  return (
    <>
      <DropdownMenuItem asChild>
        <NavLink to={ROUTES.BAO_CAO.DAU_BAO_CAO} end className={itemClass}>
          Danh sách báo cáo
        </NavLink>
      </DropdownMenuItem>
      {heads.length > 0 && <DropdownMenuSeparator className="my-1 border-t border-zinc-100" />}
      {groups.map((g) => (
        <div key={g.name || "_"}>
          {g.name && <DropdownMenuLabel className="px-3 pb-0.5 pt-2 text-[11px] font-bold uppercase text-zinc-400">{g.name}</DropdownMenuLabel>}
          {orderGroupItems(g.items, (h) => h.code).map((h) => (
            <DropdownMenuItem asChild key={h.id}>
              <NavLink to={`${ROUTES.BAO_CAO.DAU_BAO_CAO}/${h.id}`} className={itemClass}>
                {h.name}
              </NavLink>
            </DropdownMenuItem>
          ))}
        </div>
      ))}

    </>
  );
}
