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
import { DATA_SCOPE_OPTIONS, DataScope, emptyRow, PermAction, PermRow, rowsToMap, setAction } from "../../permissions/access";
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

const MIXED = "__mixed__";

/** Ô chọn Phạm vi dữ liệu (một module, hoặc cả nhóm/tất cả khi `mixed`). */
const ScopeSelect = ({
  value,
  mixed,
  disabled,
  label,
  onChange,
}: {
  value: DataScope | "";
  mixed?: boolean;
  disabled?: boolean;
  label: string;
  onChange: (v: DataScope | "") => void;
}) => (
  <select
    aria-label={`${label} - Phạm vi dữ liệu`}
    value={mixed ? MIXED : value}
    disabled={disabled}
    onChange={(e) => e.target.value !== MIXED && onChange(e.target.value as DataScope | "")}
    style={{
      width: "100%",
      padding: "3px 4px",
      fontSize: 13,
      border: "1px solid #cbd5e1",
      borderRadius: 4,
      background: disabled ? "#f1f5f9" : "#fff",
      color: value === "" && !mixed ? "#64748b" : "#0f172a",
    }}
  >
    {mixed && <option value={MIXED}>— khác nhau —</option>}
    <option value="">Theo phòng ban</option>
    {DATA_SCOPE_OPTIONS.map((o) => (
      <option key={o.value} value={o.value}>
        {o.label}
      </option>
    ))}
  </select>
);

// Bảng tick quyền Thêm/Xem/Sửa/Xoá (C/R/U/D) cho từng chức năng, nhóm theo menu. Bật Thêm/Sửa/Xoá tự bật Xem;
// tắt Xem tắt hết. Chức năng ngoài phạm vi phòng ban bị ẩn.
// 2026-12-08: cột "Phạm vi dữ liệu" (Dữ liệu của chính người dùng / Đơn vị của người dùng / Toàn bộ) cho các chức năng có dữ
// liệu chuyến; chọn ở dòng nhóm / "Tất cả chức năng" là áp cho mọi chức năng trong đó.
const PermissionMatrix = ({ value, onChange, allowedKeys, readOnly, maxHeight = 420 }: Props) => {
  const { data: modules = [] } = useModules();
  const map = rowsToMap(value);
  const visible = modules.filter((m) => !Array.isArray(allowedKeys) || allowedKeys.includes(m.key));
  const groups = groupModules(visible);
  const scopedKeys = new Set(visible.filter((m) => m.dataScope).map((m) => m.key));
  const hasScopeCol = scopedKeys.size > 0;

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
  // Cột "Tất cả": bật/tắt cả Thêm/Xem/Sửa/Xoá cho các chức năng trong `keys` (bật giữ nguyên phạm vi đã chọn).
  const setAll = (keys: string[], on: boolean) => {
    const next = { ...map };
    keys.forEach((k) => (next[k] = on ? { ...next[k], module: k, c: true, r: true, u: true, d: true } : emptyRow(k)));
    emit(next);
  };
  // Phạm vi dữ liệu cho các chức năng có phạm vi trong `keys` — chỉ chức năng đang có quyền Xem mới nhận (chưa có quyền thì
  // chưa có gì để giới hạn).
  const setScope = (keys: string[], scope: DataScope | "") => {
    const next = { ...map };
    keys
      .filter((k) => scopedKeys.has(k) && next[k]?.r)
      .forEach((k) => {
        const row = { ...next[k] };
        if (scope) row.scope = scope;
        else delete row.scope;
        next[k] = row;
      });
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

  // Ô phạm vi tổng hợp (nhóm / tất cả): các chức năng có phạm vi + đang có quyền Xem trong `keys`.
  const aggScope = (keys: string[], label: string) => {
    if (!hasScopeCol) return null;
    const ks = keys.filter((k) => scopedKeys.has(k) && map[k]?.r);
    const vals = [...new Set(ks.map((k) => map[k]?.scope ?? ""))];
    return (
      <TableCell sx={{ minWidth: 230 }}>
        {ks.length > 0 ? (
          <ScopeSelect
            value={(vals.length === 1 ? vals[0] : "") as DataScope | ""}
            mixed={vals.length > 1}
            disabled={readOnly}
            label={label}
            onChange={(v) => setScope(ks, v)}
          />
        ) : null}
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
    <>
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
              {hasScopeCol && <TableCell sx={{ fontWeight: 700, minWidth: 230 }}>Phạm vi dữ liệu</TableCell>}
            </TableRow>
          </TableHead>
          <TableBody>
            <TableRow sx={{ bgcolor: "#dbe5f3" }}>
              <TableCell sx={{ fontWeight: 700 }}>Tất cả chức năng</TableCell>
              {COLS.map((c) => aggBox(visibleKeys, "Tất cả chức năng", c.key))}
              {aggBox(visibleKeys, "Tất cả chức năng", undefined, true)}
              {aggScope(visibleKeys, "Tất cả chức năng")}
            </TableRow>
            {groups.map(({ group, items }) => {
              const keys = items.map((i) => i.key);
              return (
                <React.Fragment key={group}>
                  <TableRow sx={{ bgcolor: "#f1f5f9" }}>
                    <TableCell sx={{ fontWeight: 700 }}>{group}</TableCell>
                    {COLS.map((c) => aggBox(keys, group, c.key))}
                    {aggBox(keys, group, undefined, true)}
                    {aggScope(keys, group)}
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
                      {hasScopeCol && (
                        <TableCell sx={{ minWidth: 230 }}>
                          {m.dataScope ? (
                            <ScopeSelect
                              value={map[m.key]?.scope ?? ""}
                              disabled={readOnly || !map[m.key]?.r}
                              label={m.label}
                              onChange={(v) => setScope([m.key], v)}
                            />
                          ) : (
                            <Typography variant="caption" color="text.disabled">
                              —
                            </Typography>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </React.Fragment>
              );
            })}
          </TableBody>
        </Table>
      </Box>
      {hasScopeCol && (
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.75 }}>
          <b>Phạm vi dữ liệu</b> giới hạn những chuyến được XEM: <b>của chính người dùng</b> (chuyến mình nhập), <b>đơn vị của
          người dùng</b> (chuyến người cùng đơn vị nhập) hoặc <b>toàn bộ</b>. Đối chiếu còn thấy chuyến cùng ngày/ca/đầu xe với chuyến
          trong phạm vi để đối chiếu. Sửa/xoá luôn chỉ với chuyến mình nhập. <b>Theo phòng ban</b>: lấy lựa chọn ở tab Phòng ban; phòng ban không
          chọn thì Nhân viên theo đơn vị, vai trò khác toàn bộ.
        </Typography>
      )}
    </>
  );
};

export default PermissionMatrix;
