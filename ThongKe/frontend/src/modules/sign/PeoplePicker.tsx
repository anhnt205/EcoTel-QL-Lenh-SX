import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { signService } from "./signService";

/** Chọn người ký: CHỈ chọn tài khoản (người ký phải đăng nhập mới ký được). */
export interface Picked {
  id: number;
  name: string;
  position?: string | null;
}

export default function PeoplePicker({ value, onPick }: { value: Picked | null; onPick: (p: Picked | null) => void }) {
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState("");
  const { data = [], isFetching } = useQuery({
    queryKey: ["report-signs", "people", keyword],
    queryFn: () => signService.people(keyword),
    enabled: open,
    staleTime: 60_000,
  });
  const pick = (p: Picked | null) => {
    onPick(p);
    setOpen(false);
    setKeyword("");
  };
  return (
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>
        <button type="button" className={`flex h-9 w-full min-w-0 items-center gap-2 rounded-md border bg-white px-3 text-left text-sm hover:border-blue-400 ${value ? "font-medium" : "text-slate-400"}`}>
          <span className="min-w-0 flex-1 truncate">{value?.name || "Chọn người ký..."}</span>
          <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
        </button>
      </PopoverTrigger>
      {/* z cao hơn hộp thoại Trình duyệt (z-100), nếu không danh sách mở ra bị khuất phía sau */}
      <PopoverContent className="z-[120] w-80 p-2 text-sm">
        <input autoFocus value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="Gõ họ tên hoặc số thẻ…" className="mb-1 h-8 w-full rounded border px-2" />
        <div className="max-h-60 overflow-y-auto">
          {data.map((p) => (
            <button key={p.id} type="button" onClick={() => pick({ id: p.id, name: p.name, position: p.position })} className="block w-full rounded px-2 py-1 text-left hover:bg-blue-50">
              <div>{p.name}</div>
              <div className="text-xs text-gray-500">{[p.position, p.department].filter(Boolean).join(" · ")}</div>
            </button>
          ))}
          {!isFetching && data.length === 0 && <div className="px-2 py-1 text-gray-500">Không thấy tài khoản nào khớp.</div>}
        </div>
        {value && (
          <div className="mt-1 flex border-t pt-1">
            <button type="button" className="ml-auto rounded px-2 py-1 text-red-600 hover:bg-red-50" onClick={() => pick(null)}>
              Bỏ chọn
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
