import React from "react";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "@/components/ui/combobox";

/**
 * Ô lọc "Số máy" dạng combobox chọn nhiều (2026-12-19, chủ dự án: "Số máy, dạng combobox") — cùng kiểu ô "Máy xúc" của Nhập liệu
 * Khai thác: gõ để tìm, tick chọn một hoặc nhiều máy, bỏ trống = tất cả máy.
 */
export const MachineCombobox: React.FC<{ options: string[]; value: string[]; onChange: (v: string[]) => void }> = ({ options, value, onChange }) => {
  const anchor = useComboboxAnchor();
  return (
    <div className="flex min-w-[210px] max-w-[340px] flex-col gap-1">
      <span className="font-medium text-gray-700 dark:text-gray-300">Số máy</span>
      <Combobox items={options} multiple value={value} onValueChange={onChange}>
        <ComboboxChips ref={anchor} className="min-h-9 border-gray-200 bg-white py-1 text-xs dark:border-gray-800 dark:bg-gray-900">
          <ComboboxValue placeholder="Tất cả máy">
            {value.map((item) => (
              <ComboboxChip key={item} className="py-0.5 text-xs">
                {item}
              </ComboboxChip>
            ))}
          </ComboboxValue>
          <ComboboxChipsInput placeholder={value.length === 0 ? "Chọn số máy..." : ""} className="text-xs" />
        </ComboboxChips>
        <ComboboxContent anchor={anchor} sideOffset={4} align="start">
          <ComboboxEmpty className="py-2 text-xs text-gray-400">Không tìm thấy máy nào</ComboboxEmpty>
          <ComboboxList>
            {(item: string) => (
              <ComboboxItem key={item} value={item} className="py-1.5 text-xs">
                {item}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  );
};
