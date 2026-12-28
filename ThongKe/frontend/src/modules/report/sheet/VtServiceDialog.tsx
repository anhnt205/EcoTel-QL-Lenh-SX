import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export interface VtServiceRow {
  name: string;
  cls: string;
  /** số ca có chuyến (số phiếu vận tải) */
  trips: number;
  /** ca xe phục vụ đang có trên biểu ("" = chưa nhập) */
  value: string;
}

const num = (s: string) => Number(s.trim().replace(",", ".")) || 0;

/** Nhập tay "ca xe phục vụ" từng xe của biên bản nhiên liệu PXVT (file Excel: cột BA) — cột Ca xe = ca có chuyến + số nhập ở đây. */
export default function VtServiceDialog({ title, rows, busy, onClose, onSave }: { title: string; rows: VtServiceRow[]; busy: boolean; onClose: () => void; onSave: (values: string[]) => void }) {
  const [values, setValues] = useState(() => rows.map((r) => r.value));
  const invalid = values.some((v) => v.trim() !== "" && !/^\d+([.,]\d+)?$/.test(v.trim()));
  const total = values.reduce((s, v) => s + num(v), 0);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="max-h-[55vh] overflow-y-auto" data-testid="vt-service-rows">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-white text-left text-xs text-slate-500">
              <tr>
                <th className="py-1">Số xe</th>
                <th>Phân loại</th>
                <th className="text-right">Ca có chuyến</th>
                <th className="w-28 text-right">Ca phục vụ</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.name} className="border-t border-slate-100">
                  <td className="py-0.5 font-medium">{r.name}</td>
                  <td className="text-slate-500">{r.cls}</td>
                  <td className="text-right tabular-nums">{r.trips}</td>
                  <td className="text-right">
                    <input
                      inputMode="decimal"
                      aria-label={`Ca xe phục vụ ${r.name}`}
                      className="h-7 w-24 rounded border border-slate-300 px-2 text-right"
                      value={values[i]}
                      onChange={(e) => setValues((list) => list.map((v, j) => (j === i ? e.target.value : v)))}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="text-sm">
          Tổng: <b>{total}</b> ca xe phục vụ
          {invalid && <span className="ml-2 text-red-600">Chỉ nhập số.</span>}
        </div>
        <DialogFooter>
          <Button size="sm" variant="outline" onClick={onClose}>
            Hủy
          </Button>
          <Button size="sm" className="bg-blue-600 text-white hover:bg-blue-700" disabled={busy || invalid} onClick={() => onSave(values)}>
            Lưu
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
