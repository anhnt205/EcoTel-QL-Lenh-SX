import React from "react";
import {
  Box,
  Checkbox,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { emptyRow, PermAction, PermRow, rowsToMap, setAction } from "../../permissions/access";
import { groupModules, useModules } from "../../permissions/useModules";

interface Props {
  value: PermRow[];
  onChange?: (next: PermRow[]) => void;
  /** Chỉ cho chọn các module này (phạm vi phòng ban). null/undefined = tất cả. */
  allowedKeys?: string[] | null;
  readOnly?: boolean;
  maxHeight?: number;
}

const COLS: { key: PermAction; label: string }[] = [
  { key: "c", label: "Thêm" },
  { key: "r", label: "Xem" },
  { key: "u", label: "Sửa" },
  { key: "d", label: "Xoá" },
];

// Bảng tick quyền Thêm/Xem/Sửa/Xoá (C/R/U/D) cho từng chức năng, nhóm theo menu. Bật Thêm/Sửa/Xoá tự bật Xem;
// tắt Xem tắt hết. Chức năng ngoài phạm vi phòng ban bị ẩn.
const PermissionMatrix = ({ value, onChange, allowedKeys, readOnly, maxHeight = 420 }: Props) => {
  const { data: modules = [] } = useModules();
  const map = rowsToMap(value);
  const visible = modules.filter((m) => !Array.isArray(allowedKeys) || allowedKeys.includes(m.key));
  const groups = groupModules(visible);

  const emit = (rows: Record<string, PermRow>) =>
    onChange?.(Object.values(rows).filter((r) => r.c || r.r || r.u || r.d));

  const set = (key: string, action: PermAction, on: boolean) => {
    const next = { ...map, [key]: setAction(map[key] || emptyRow(key), action, on) };
    emit(next);
  };
  const setGroup = (keys: string[], action: PermAction, on: boolean) => {
    const next = { ...map };
    keys.forEach((k) => (next[k] = setAction(next[k] || emptyRow(k), action, on)));
    emit(next);
  };
  // Cột "Tất cả": bật/tắt cả Thêm/Xem/Sửa/Xoá cho các chức năng trong `keys`.
  const setAll = (keys: string[], on: boolean) => {
    const next = { ...map };
    keys.forEach((k) => (next[k] = on ? { module: k, c: true, r: true, u: true, d: true } : emptyRow(k)));
    emit(next);
  };
  const fullOf = (k: string) => COLS.every((c) => map[k]?.[c.key]);
  const anyOf = (k: string) => COLS.some((c) => map[k]?.[c.key]);

  // Ô tick tổng hợp cho nhiều chức năng: tick khi tất cả đều bật, gạch ngang khi bật một phần.
  const aggBox = (keys: string[], label: string, action?: PermAction, bold?: boolean) => {
    const all = keys.length > 0 && keys.every((k) => (action ? map[k]?.[action] : fullOf(k)));
    const some = keys.some((k) => (action ? map[k]?.[action] : anyOf(k)));
    return (
      <TableCell key={action || "all"} align="center" padding="checkbox" sx={bold ? { bgcolor: "#e8eef7" } : undefined}>
        <Checkbox
          size="small"
          checked={all}
          indeterminate={!all && some}
          disabled={readOnly}
          onChange={(_, on) => (action ? setGroup(keys, action, on) : setAll(keys, on))}
          inputProps={{ "aria-label": `${label} - ${action ? COLS.find((c) => c.key === action)?.label : "Tất cả"}` }}
        />
      </TableCell>
    );
  };
  const visibleKeys = visible.map((m) => m.key);

  if (visible.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
        Phòng ban chưa được chọn chức năng nào để xem — hãy chọn ở trang Phòng ban.
      </Typography>
    );
  }

  return (
    <Box sx={{ maxHeight, overflow: "auto", border: "1px solid #e5e9f0", borderRadius: 1 }}>
      <Table size="small" stickyHeader>
        <TableHead>
          <TableRow>
            <TableCell sx={{ fontWeight: 700 }}>Chức năng</TableCell>
            {COLS.map((c) => (
              <TableCell key={c.key} align="center" sx={{ fontWeight: 700, width: 72 }}>
                {c.label}
              </TableCell>
            ))}
            <TableCell align="center" sx={{ fontWeight: 700, width: 72, bgcolor: "#e8eef7" }}>
              Tất cả
            </TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          <TableRow sx={{ bgcolor: "#dbe5f3" }}>
            <TableCell sx={{ fontWeight: 700 }}>Tất cả chức năng</TableCell>
            {COLS.map((c) => aggBox(visibleKeys, "Tất cả chức năng", c.key))}
            {aggBox(visibleKeys, "Tất cả chức năng", undefined, true)}
          </TableRow>
          {groups.map(({ group, items }) => {
            const keys = items.map((i) => i.key);
            return (
              <React.Fragment key={group}>
                <TableRow sx={{ bgcolor: "#f1f5f9" }}>
                  <TableCell sx={{ fontWeight: 700 }}>{group}</TableCell>
                  {COLS.map((c) => aggBox(keys, group, c.key))}
                  {aggBox(keys, group, undefined, true)}
                </TableRow>
                {items.map((m) => (
                  <TableRow key={m.key} hover>
                    <TableCell sx={{ pl: 3 }}>{m.label}</TableCell>
                    {COLS.map((c) => (
                      <TableCell key={c.key} align="center" padding="checkbox">
                        <Checkbox
                          size="small"
                          checked={Boolean(map[m.key]?.[c.key])}
                          disabled={readOnly}
                          onChange={(_, on) => set(m.key, c.key, on)}
                          inputProps={{ "aria-label": `${m.label} - ${c.label}` }}
                        />
                      </TableCell>
                    ))}
                    {aggBox([m.key], m.label, undefined, true)}
                  </TableRow>
                ))}
              </React.Fragment>
            );
          })}
        </TableBody>
      </Table>
    </Box>
  );
};

export default PermissionMatrix;
