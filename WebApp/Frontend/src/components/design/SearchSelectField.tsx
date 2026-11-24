import React from "react";
import { Autocomplete, TextField } from "@mui/material";
import { StyledPopper } from "../../ui/poppers";
import { normText } from "./SearchPick";

export interface SelectFieldOption {
    value: string;
    label: string;
    disabled?: boolean;
}

/**
 * Ô chọn CÓ TÌM KIẾM cho biểu mẫu MUI (thay `<TextField select>`): gõ để lọc, không phân biệt dấu. Dùng ở các biểu mẫu danh mục
 * cũ của Điều phối. `onChange` nhận GIÁ TRỊ (không phải sự kiện) — với formik: `(v) => formik.setFieldValue("tên", v)`.
 */
export default function SearchSelectField({
    label,
    value,
    onChange,
    options,
    error,
    helperText,
    size,
    disabled,
    clearable,
}: {
    label: string;
    value: string;
    onChange: (v: string) => void;
    options: SelectFieldOption[];
    error?: boolean;
    helperText?: React.ReactNode;
    size?: "small" | "medium";
    disabled?: boolean;
    /** cho bỏ chọn (ô trống); mặc định không */
    clearable?: boolean;
}) {
    return (
        <Autocomplete
            fullWidth
            size={size}
            disabled={disabled}
            disableClearable={!clearable}
            options={options}
            value={options.find((o) => o.value === value) ?? null}
            onChange={(_, v) => onChange(v ? v.value : "")}
            getOptionLabel={(o) => o.label}
            getOptionDisabled={(o) => !!o.disabled}
            isOptionEqualToValue={(a, b) => a.value === b.value}
            filterOptions={(opts, { inputValue }) => {
                const k = normText(inputValue);
                return k ? opts.filter((o) => normText(o.label).includes(k)) : opts;
            }}
            PopperComponent={StyledPopper}
            noOptionsText="Không có kết quả"
            autoHighlight
            renderInput={(params) => <TextField {...params} label={label} error={error} helperText={helperText} />}
        />
    );
}
