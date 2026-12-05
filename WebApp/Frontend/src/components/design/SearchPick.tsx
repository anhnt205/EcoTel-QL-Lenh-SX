import React, { useEffect, useRef, useState } from "react";
import { Autocomplete, Checkbox, TextField } from "@mui/material";
import { StyledPopper } from "../../ui/poppers";

export interface PickOption {
    value: string;
    label: string;
}

/** Bỏ dấu + chữ thường để tìm không phân biệt dấu ("giam doc" khớp "Giám đốc"). */
export const normText = (s: string) =>
    String(s ?? "")
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/đ/g, "d")
        .replace(/Đ/g, "D")
        .toLowerCase()
        .trim();

/** Khớp một giá trị dán/nhập với lựa chọn: theo giá trị, nhãn, hoặc MÃ đứng đầu nhãn dạng "mã - tên". */
export function matchOption(opts: PickOption[], raw: string): PickOption | undefined {
    const k = normText(raw);
    if (!k) return undefined;
    return opts.find((o) => normText(o.value) === k || normText(o.label) === k) ?? opts.find((o) => normText(o.label).startsWith(`${k} - `));
}

const filterOptions = (opts: PickOption[], { inputValue }: { inputValue: string }) => {
    const k = normText(inputValue);
    return k ? opts.filter((o) => normText(o.label).includes(k)) : opts;
};

/**
 * Ô chọn CÓ TÌM KIẾM (gõ để lọc, không phân biệt dấu) cho bảng nhập nhiều dòng — thay `<select>` gốc.
 * Nhận cả giá trị DÁN từ Excel (lib/gridKeyboard.ts gửi sự kiện `grid-fill` vào ô nhập, ô tự khớp theo giá trị/nhãn).
 *  - `multiple`: chọn nhiều, giá trị lưu "id1,id2"; dán nhiều giá trị cách nhau bằng dấu phẩy / chấm phẩy.
 *    Có ô tick ở từng lựa chọn, danh sách không đóng và chữ đang gõ được GIỮ sau mỗi lần tick (2026-11-30) — tick
 *    liên tiếp nhiều dòng trong cùng kết quả lọc.
 */
export default function SearchPick({
    options,
    value,
    onChange,
    multiple,
    placeholder,
    disabled,
}: {
    options: PickOption[];
    value: string;
    onChange: (v: string) => void;
    multiple?: boolean;
    placeholder?: string;
    disabled?: boolean;
}) {
    const hostRef = useRef<HTMLDivElement>(null);
    // chữ đang gõ để lọc (ô chọn nhiều) — giữ lại giữa các lần tick
    const [search, setSearch] = useState("");
    // luôn dùng bản mới nhất trong trình nghe sự kiện dán
    const latest = useRef({ options, value, onChange, multiple });
    latest.current = { options, value, onChange, multiple };

    useEffect(() => {
        const input = hostRef.current?.querySelector("input");
        if (!input) return;
        const handler = (e: Event) => {
            const raw = String((e as CustomEvent).detail ?? "");
            const { options: opts, onChange: set, multiple: multi } = latest.current;
            if (multi) {
                const picked = raw
                    .split(/[,;]/)
                    .map((s) => matchOption(opts, s))
                    .filter((o): o is PickOption => !!o);
                set(Array.from(new Set(picked.map((o) => o.value))).join(","));
            } else {
                const o = matchOption(opts, raw);
                set(o ? o.value : "");
            }
        };
        input.addEventListener("grid-fill", handler);
        return () => input.removeEventListener("grid-fill", handler);
    });

    const common = {
        size: "small" as const,
        options,
        disabled,
        getOptionLabel: (o: PickOption) => o.label,
        isOptionEqualToValue: (a: PickOption, b: PickOption) => a.value === b.value,
        filterOptions,
        PopperComponent: StyledPopper,
        noOptionsText: "Không có kết quả",
        clearText: "Xóa",
        openText: "Mở",
        closeText: "Đóng",
        autoHighlight: true,
        popupIcon: <Chevron />,
        slotProps: { paper: { className: "sp-paper" } },
    };

    if (multiple) {
        const selected = (value ?? "").split(",").filter(Boolean);
        return (
            <div ref={hostRef}>
                <Autocomplete
                    {...common}
                    multiple
                    disableCloseOnSelect
                    limitTags={1}
                    // Tick liên tiếp nhiều lựa chọn: GIỮ chữ đang gõ sau mỗi lần tick (MUI mặc định xoá -> danh sách lọc
                    // mất, phải gõ lại). Chỉ xoá chữ khi đóng danh sách.
                    inputValue={search}
                    onInputChange={(_, v, reason) => {
                        if (reason === "reset") return;
                        setSearch(v);
                    }}
                    onClose={() => setSearch("")}
                    renderOption={(props, o, { selected: ticked }) => {
                        const { key, ...rest } = props as any;
                        return (
                            <li key={key} {...rest}>
                                <Checkbox size="small" checked={ticked} sx={{ p: 0.25, mr: 1 }} tabIndex={-1} disableRipple />
                                {o.label}
                            </li>
                        );
                    }}
                    value={options.filter((o) => selected.includes(o.value))}
                    onChange={(_, v) => onChange(v.map((o) => o.value).join(","))}
                    renderInput={(params) => (
                        <TextField
                            {...params}
                            placeholder={selected.length ? "" : placeholder}
                            inputProps={{ ...params.inputProps, "data-grid-fill": "" }}
                        />
                    )}
                />
            </div>
        );
    }
    return (
        <div ref={hostRef}>
            <Autocomplete
                {...common}
                value={options.find((o) => o.value === value) ?? null}
                onChange={(_, v) => onChange(v ? v.value : "")}
                renderInput={(params) => (
                    <TextField {...params} placeholder={placeholder} inputProps={{ ...params.inputProps, "data-grid-fill": "" }} />
                )}
            />
        </div>
    );
}

/** Mũi tên xổ xuống đậm, cùng kiểu ô chọn của Thống kê (thay biểu tượng tam giác xám của MUI). */
function Chevron() {
    return (
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#263e61" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3.5 6l4.5 4.5L12.5 6" />
        </svg>
    );
}
