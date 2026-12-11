import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { conveyorService } from "./conveyorService";

/** Chọn người ký từ tài khoản (tìm trên máy chủ); người ngoài hệ thống thì dùng đúng tên đã gõ. */
export default function SignerPicker({ name, onPick, className = "" }: { name: string; onPick: (name: string, userId: number | null) => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState("");
  const { data = [], isFetching } = useQuery({
    queryKey: ["report-documents", "signers", keyword],
    queryFn: () => conveyorService.signers(keyword),
    enabled: open,
    staleTime: 60_000,
  });
  const pick = (n: string, id: number | null) => {
    onPick(n, id);
    setOpen(false);
    setKeyword("");
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className={`cursor-pointer rounded border border-dashed border-transparent px-1 hover:border-blue-400 hover:bg-blue-50 ${name ? "" : "text-gray-400"} ${className}`}>
          {name || "(chọn người ký)"}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-2 font-sans text-sm font-normal">
        <input
          autoFocus
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && keyword.trim() && pick(keyword.trim(), null)}
          placeholder="Gõ họ tên hoặc số thẻ…"
          className="mb-1 h-8 w-full rounded border px-2"
        />
        <div className="max-h-60 overflow-y-auto">
          {data.map((p) => (
            <button key={p.id} type="button" onClick={() => pick(p.name, p.id)} className="block w-full rounded px-2 py-1 text-left hover:bg-blue-50">
              <div>{p.name}</div>
              <div className="text-xs text-gray-500">{[p.position, p.department].filter(Boolean).join(" · ")}</div>
            </button>
          ))}
          {!isFetching && data.length === 0 && <div className="px-2 py-1 text-gray-500">Không thấy tài khoản nào khớp.</div>}
        </div>
        <div className="mt-1 flex gap-2 border-t pt-1">
          {keyword.trim() && (
            <button type="button" className="rounded px-2 py-1 text-blue-700 hover:bg-blue-50" onClick={() => pick(keyword.trim(), null)}>
              Dùng tên “{keyword.trim()}”
            </button>
          )}
          {name && (
            <button type="button" className="ml-auto rounded px-2 py-1 text-red-600 hover:bg-red-50" onClick={() => pick("", null)}>
              Bỏ trống
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
