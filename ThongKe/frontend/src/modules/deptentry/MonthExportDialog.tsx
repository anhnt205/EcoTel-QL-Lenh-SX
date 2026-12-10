import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface Props {
  title: string;
  /** ngày đang lọc (yyyy-mm-dd) — chọn sẵn tháng đó; trống = tháng này */
  initial?: string;
  onClose: () => void;
  onConfirm: (year: number, month: number) => void;
}

/** Hỏi "tải tháng nào" trước khi xuất file mỗi ngày một sheet. */
export const MonthExportDialog: React.FC<Props> = ({ title, initial, onClose, onConfirm }) => {
  const base = initial ? new Date(initial) : new Date();
  const [month, setMonth] = useState(base.getMonth() + 1);
  const [year, setYear] = useState(base.getFullYear());
  const thisYear = new Date().getFullYear();
  const years = [...new Set([thisYear - 2, thisYear - 1, thisYear, thisYear + 1, year])].sort();
  const box = "h-9 rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 text-sm";
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Tải xuống {title.toLowerCase()} theo tháng</DialogTitle>
        </DialogHeader>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-sm font-semibold">
            Tháng
            <select className={box} value={month} onChange={(e) => setMonth(Number(e.target.value))}>
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  {i + 1}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm font-semibold">
            Năm
            <select className={box} value={year} onChange={(e) => setYear(Number(e.target.value))}>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Hủy bỏ
          </Button>
          <Button onClick={() => onConfirm(year, month)}>Tải xuống</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
