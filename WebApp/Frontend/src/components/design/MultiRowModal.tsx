import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import SearchPick from "./SearchPick";
import QuickImportDialog from "./QuickImportDialog";
import { ColResizer, TableLayoutButton, useTableLayout } from "./tableLayout";
import "../../styles/catalog-design.css";
import DIcon from "./DIcon";
import { DraftBanner, rowsAllBlank, useDraft } from "../../lib/useDraft";

/**
 * Cửa sổ Thêm mới / Chỉnh sửa DẠNG BẢNG NHIỀU DÒNG dùng chung cho các danh mục của Điều phối — cùng kiểu với cửa sổ
 * "Thêm mới" của các danh mục Thống kê (nút "Thêm dòng", Enter xuống/ thêm dòng, mũi tên di chuyển, dán nhiều ô từ Excel,
 * lưu nháp bản nhập dở). Bàn phím/dán do `lib/gridKeyboard.ts` lo (áp cho `table.entry-table`).
 *
 *  - Thêm mới: nhiều dòng, lưu lần lượt từng dòng; dòng nào lỗi thì dừng, các dòng đã lưu được bỏ khỏi bảng và báo "Dòng N: …".
 *  - Chỉnh sửa: nạp sẵn bản ghi (`initialRows`, không thêm/bớt dòng).
 */
export interface MRField {
  key: string;
  label: string;
  required?: boolean;
  /** text (mặc định) | password | select (1 giá trị) | multi (nhiều giá trị, lưu "id1,id2") */
  type?: "text" | "password" | "select" | "multi";
  options?: { value: string; label: string }[];
  placeholder?: string;
  /** bề rộng cột (px) */
  width?: number;
  disabled?: boolean;
}

export type MRRow = Record<string, string>;

const blankRow = (fields: MRField[], defaults?: MRRow): MRRow => ({
  ...Object.fromEntries(fields.map((f) => [f.key, ""])),
  ...(defaults ?? {}),
});

export interface MultiRowModalProps {
  open: boolean;
  title: string;
  description?: string;
  /** nhãn 1 bản ghi viết thường, vd "chức danh" (thông báo) */
  noun: string;
  fields: MRField[];
  /** có = chế độ Chỉnh sửa (các dòng nạp sẵn, không thêm/bớt) */
  initialRows?: MRRow[] | null;
  /** giá trị mặc định cho dòng mới (vd đơn vị của người dùng) */
  defaults?: MRRow;
  /** khoá lưu nháp; không đặt = không có nháp */
  draftKey?: string;
  /** trường mã duy nhất — chặn trùng giữa các dòng (không phân biệt hoa thường) */
  codeKey?: string;
  /** cột không được lưu vào nháp (mật khẩu) */
  secretKeys?: string[];
  onClose: () => void;
  /** lưu MỘT dòng (ném lỗi có `message` nếu thất bại) */
  onSaveRow: (row: MRRow, isEdit: boolean) => Promise<unknown>;
  /** gọi sau khi có dòng được lưu (làm mới danh sách) */
  onSaved: () => void;
  /** thông báo thành công khi lưu hết */
  onDone?: (count: number, isEdit: boolean) => void;
  /** nội dung thêm dưới bảng ở chế độ Chỉnh sửa (vd ảnh đại diện, quyền riêng của cán bộ) */
  footer?: (rows: MRRow[], setCell: (i: number, key: string, value: string) => void) => React.ReactNode;
}

const errMessage = (e: any): string =>
  e?.response?.data?.message || e?.response?.data?.error || e?.message || "Lưu thất bại. Kiểm tra lại dữ liệu.";

export default function MultiRowModal(props: MultiRowModalProps) {
  const { open, title, description, noun, fields, initialRows, defaults, draftKey, codeKey, secretKeys = [], onClose, onSaveRow, onSaved, onDone, footer } = props;
  const isEdit = !!initialRows?.length;
  const [rows, setRows] = useState<MRRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [maxed, setMaxed] = useState(false);

  // Mở cửa sổ: nạp dòng
  useEffect(() => {
    if (!open) {
      setMaxed(false);
      return;
    }
    setError(null);
    setRows(initialRows?.length ? initialRows.map((r) => ({ ...blankRow(fields), ...r })) : [blankRow(fields, defaults)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialRows]);

  const draftRows = useMemo(
    () => rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !secretKeys.includes(k)))) as MRRow[],
    [rows, secretKeys],
  );
  const draftIgnore = useMemo(() => Object.keys(defaults ?? {}), [defaults]);
  // Nháp: Thêm mới theo `draftKey`; Chỉnh sửa theo từng tập bản ghi (`${draftKey}:edit:${ids}`), chỉ lưu khi đã khác bản gốc.
  // Nút "Bản nháp" ở góc phải màn hình mở lại đúng cửa sổ này (xem lib/useDraft.tsx).
  const editIds = useMemo(
    () => (isEdit ? (initialRows ?? []).map((r) => String(r.__id ?? "")).filter(Boolean).sort().join(",") : ""),
    [isEdit, initialRows],
  );
  const unchangedEdit = (v: MRRow[]) => {
    const base = initialRows ?? [];
    return (
      v.length === base.length &&
      v.every((r, i) => fields.every((f) => secretKeys.includes(f.key) || (r[f.key] ?? "") === (base[i]?.[f.key] ?? "")))
    );
  };
  const draft = useDraft<MRRow[]>(
    draftKey ? (isEdit ? `${draftKey}:edit:${editIds}` : draftKey) : null,
    draftRows,
    open && !!draftKey && (!isEdit || !!editIds),
    (v) => (isEdit ? unchangedEdit(v) : rowsAllBlank(v, draftIgnore)),
    { title: `${isEdit ? "Chỉnh sửa" : "Thêm mới"} ${noun}`, recordId: isEdit ? editIds : undefined },
    (d) => d.length && setRows(d.map((r) => ({ ...blankRow(fields, defaults), ...r }))),
  );

  // Hiển thị bảng: kéo cột, kiểu cột, chiều cao hàng (lưu theo từng danh mục) — như cửa sổ Thêm mới của Thống kê
  const fieldCols = useMemo(() => fields.map((f) => ({ key: f.key, label: f.label + (f.required ? " *" : "") })), [fields]);
  const layout = useTableLayout(
    `popup:${draftKey ?? title}`,
    fieldCols,
    [] as MRRow[],
    () => "",
    (k) => (fields.find((f) => f.key === k)?.width ?? 160) + 20,
  );
  const [quickOpen, setQuickOpen] = useState(false);

  if (!open) return null;

  /** Thêm các dòng từ Nhập liệu thông minh; nếu bảng chỉ có một dòng trống chưa nhập gì thì thay luôn dòng đó. */
  const addQuickRows = (added: MRRow[]) =>
    setRows((prev) => {
      const untouched = !isEdit && prev.length === 1 && fields.every((f) => !(prev[0][f.key] ?? "").trim() || (defaults && prev[0][f.key] === defaults[f.key]));
      const made = added.map((r) => ({ ...blankRow(fields, defaults), ...r }));
      return untouched ? made : [...prev, ...made];
    });

  const setCell = (i: number, key: string, value: string) =>
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, [key]: value } : r)));

  const validate = (): string | null => {
    for (let i = 0; i < rows.length; i++) {
      for (const f of fields) {
        if (f.required && !(rows[i][f.key] ?? "").trim()) return `Dòng ${i + 1}: "${f.label}" là bắt buộc.`;
      }
    }
    if (codeKey) {
      const codes = rows.map((r) => (r[codeKey] ?? "").trim().toLowerCase());
      const dup = codes.find((c, i) => c && codes.indexOf(c) !== i);
      if (dup) return `Mã "${rows.find((r) => (r[codeKey] ?? "").trim().toLowerCase() === dup)?.[codeKey]}" bị trùng giữa các dòng.`;
    }
    return null;
  };

  const submit = async () => {
    const msg = validate();
    if (msg) {
      setError(msg);
      return;
    }
    setError(null);
    setBusy(true);
    let saved = 0;
    try {
      for (let i = 0; i < rows.length; i++) {
        try {
          await onSaveRow(rows[i], isEdit);
          saved++;
        } catch (e) {
          // giữ lại từ dòng lỗi trở đi; các dòng đã lưu bỏ khỏi bảng
          setRows((prev) => prev.slice(saved));
          setError(`Dòng ${i + 1}: ${errMessage(e)}${saved ? ` (đã lưu ${saved} dòng trước đó)` : ""}`);
          if (saved) onSaved();
          return;
        }
      }
      draft.clear();
      onSaved();
      onDone?.(saved, isEdit);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const control = (row: MRRow, i: number, f: MRField) => {
    const id = `mr-${f.key}-${i}`;
    if (f.type === "select" || f.type === "multi") {
      // Ô chọn CÓ TÌM KIẾM (gõ để lọc, không phân biệt dấu) — xem SearchPick.tsx
      return (
        <SearchPick
          multiple={f.type === "multi"}
          options={f.options ?? []}
          value={row[f.key] ?? ""}
          placeholder={f.placeholder ?? `Chọn ${f.label.toLowerCase()}`}
          disabled={f.disabled}
          onChange={(v) => setCell(i, f.key, v)}
        />
      );
    }
    return (
      <input
        id={id}
        className="field"
        type={f.type === "password" ? "password" : "text"}
        autoComplete={f.type === "password" ? "new-password" : "off"}
        value={row[f.key] ?? ""}
        placeholder={f.placeholder}
        disabled={f.disabled}
        onChange={(e) => setCell(i, f.key, e.target.value)}
      />
    );
  };

  const wide = fields.length > 3;
  return (
    <>
    {createPortal(
    <div
      className="tkc-modal-overlay"
      style={maxed ? { padding: 0 } : undefined}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal"
        style={
          maxed
            ? { width: "100%", height: "100%", maxHeight: "100%", borderRadius: 0 }
            : { width: wide ? "min(1560px, 100%)" : "min(960px, 100%)" }
        }
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="modal-header">
          <div>
            <h2>{title}</h2>
            {description && <p>{description}</p>}
          </div>
          <button
            className="close-modal"
            style={{ marginLeft: "auto", marginRight: 6 }}
            aria-label={maxed ? "Thu nhỏ cửa sổ" : "Phóng to cửa sổ"}
            title={maxed ? "Thu nhỏ cửa sổ" : "Phóng to cửa sổ"}
            onClick={() => setMaxed((v) => !v)}
          >
            <DIcon name={maxed ? "minimize" : "maximize"} />
          </button>
          <button className="close-modal" aria-label="Đóng" onClick={onClose}>
            <DIcon name="x" />
          </button>
        </div>
        <div className="modal-body">
          {draft.pending && (
            <DraftBanner
              savedAt={draft.pending.savedAt}
              summary={`${draft.pending.data.length} dòng`}
              onRestore={() => {
                const d = draft.restore();
                if (d?.length) setRows(d.map((r) => ({ ...blankRow(fields, defaults), ...r })));
              }}
              onDiscard={draft.discard}
            />
          )}
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
            {/* Chỉnh sửa = sửa dữ liệu ĐÃ CÓ, không thêm/bớt dòng, không nhập hàng loạt */}
            {!isEdit && (
              <button className="btn add-row-btn" data-grid-add-row style={{ margin: 0 }} onClick={() => setRows((p) => [...p, blankRow(fields, defaults)])}>
                <DIcon name="plus" /> Thêm dòng
              </button>
            )}
            {!isEdit && (
              <button className="btn" style={{ margin: 0 }} onClick={() => setQuickOpen(true)} title="Dán ảnh chụp bảng hoặc chọn file Excel để nhập nhanh nhiều dòng">
                Nhập liệu thông minh (Ảnh/Excel)
              </button>
            )}
            <TableLayoutButton layout={layout} columns={fieldCols} />
          </div>
          <div className="modal-table-scroll entry-clean-wrap" style={{ overflow: "auto", maxHeight: "calc(100vh - 330px)" }}>
            <table
              className={`entry-table entry-clean ${layout.tableClass}`}
              style={{ tableLayout: "fixed", width: 76 + layout.totalWidth + 43, minWidth: 0 }}
            >
              <colgroup>
                <col style={{ width: 76 }} />
                {fields.map((f) => (
                  <col key={f.key} style={{ width: layout.widthOf(f.key) }} />
                ))}
                <col style={{ width: 43 }} />
              </colgroup>
              <thead>
                <tr>
                  <th>STT</th>
                  {fields.map((f) => (
                    <th key={f.key} style={{ position: "relative" }}>
                      {f.label}
                      {f.required ? " *" : ""}
                      <ColResizer colKey={f.key} layout={layout} />
                    </th>
                  ))}
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i}>
                    <td style={{ textAlign: "center" }}>
                      <div className="entry-stt" style={{ justifyContent: "center" }}>
                        <span className="entry-stt-no">{i + 1}</span>
                      </div>
                    </td>
                    {fields.map((f) => (
                      <td key={f.key}>{control(row, i, f)}</td>
                    ))}
                    <td style={{ textAlign: "center" }}>
                      {!isEdit && (
                        <button
                          className="remove-line"
                          title="Bỏ dòng"
                          disabled={rows.length === 1}
                          onClick={() => setRows((p) => p.filter((_, idx) => idx !== i))}
                        >
                          <DIcon name="trash" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {isEdit && footer ? footer(rows, setCell) : null}
          {error && <div className="form-error">{error}</div>}
        </div>
        <div className="modal-footer">
          <button className="btn" onClick={onClose}>
            Hủy
          </button>
          <button className="btn btn-primary" onClick={submit} disabled={busy}>
            {busy ? "Đang xử lý…" : isEdit ? "Cập nhật" : "Thêm mới"}
          </button>
        </div>
      </div>
    </div>,
      document.body,
    )}
    {quickOpen && (
      <QuickImportDialog fields={fields} noun={noun} codeKey={codeKey} onAdd={addQuickRows} onClose={() => setQuickOpen(false)} />
    )}
    </>
  );
}

/** Thông báo thành công mặc định: "Đã thêm 3 chức danh." */
export const doneText = (noun: string) => (count: number, isEdit: boolean) =>
  `${isEdit ? "Đã cập nhật" : "Đã thêm"} ${count} ${noun}.`;
