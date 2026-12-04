import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { FlatErrorPanel, jumpToRowEl, useFlatRowErrors } from "@/modules/dataentry/components/FlatRowErrors";
import type { RowErrors } from "@/modules/dataentry/shared/flatRowErrors";
import api from "@/config/api.config";
import DIcon from "../design/DIcon";
import "@/styles/catalog-design.css";
import { matrixService, type MatrixGrid } from "./matrixService";

interface SourceItem {
  id: number;
  code: string;
  name: string;
}

/**
 * Thêm dòng/cột vào lưới.
 *
 * Hai cách nhập, tuỳ trục có danh mục nguồn hay không:
 * - Có nguồn (vd Chủng loại hàng) → chọn từ danh sách, tránh gõ sai mã. Mã sai
 *   thì công thức sẽ không bao giờ tra ra ô đó.
 * - Không nguồn (vd dải cung độ) → gõ tay, mỗi dòng một giá trị.
 */
export function MatrixAxisAddModal({
  grid,
  axis,
  onClose,
  onSaved,
}: {
  grid: MatrixGrid;
  axis: "ROW" | "COL";
  onClose: () => void;
  onSaved: () => void;
}) {
  const isRow = axis === "ROW";
  const sourcePath = isRow ? grid.rowSourcePath : grid.colSourcePath;
  const numeric = isRow ? grid.numericRowAxis : grid.numericColAxis;
  const axisLabel = isRow ? grid.rowAxisLabel : grid.colAxisLabel;
  const existing = new Set((isRow ? grid.rows : grid.cols).map((e) => e.key));

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [manual, setManual] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: source = [], isLoading } = useQuery({
    queryKey: ["matrix-axis-source", sourcePath],
    queryFn: async () => {
      const res = await api.get(sourcePath!, { params: { size: 1000 } });
      return (res.data?.data?.content ?? res.data?.data ?? []) as SourceItem[];
    },
    enabled: !!sourcePath,
  });

  useEffect(() => setError(null), [selected, manual]);

  const toggle = (code: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });

  const buildEntries = () =>
    sourcePath
      ? source
          .filter((s) => selected.has(s.code))
          .map((s) => ({ key: s.code, label: s.name }))
      : manual
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean)
          .map((line) => ({ key: line, label: line }));

  // 2026-12-05 (chủ dự án: "làm tất cả các UI tạo mới luôn nếu có vấn đề"): lỗi báo theo mẫu chung của bảng nhập liệu — ô lỗi
  // nền hồng nhạt + viền mảnh (không nháy), danh sách nhỏ "«Trục»: lỗi". Quy tắc giữ nguyên: phải có ≥ 1 mục; trục SỐ thì mọi
  // giá trị phải đọc được thành số (gõ sai báo ngay khi đang gõ, để trống chỉ báo khi bấm Xác nhận). Lỗi máy chủ giữ dòng báo cũ.
  const formRef = useRef<HTMLDivElement>(null);
  const rowErrors = useFlatRowErrors();
  const fieldLabel = axisLabel || (isRow ? "Dòng" : "Cột");
  const validate = (entries: { key: string }[]): RowErrors[] => {
    const err = (msg: string, missing: boolean): RowErrors[] => [
      { id: "entries", n: 0, where: "", label: fieldLabel, problems: [{ keys: ["entries"], msg, missing }] },
    ];
    if (entries.length === 0) return err(sourcePath ? "chưa chọn mục nào" : "chưa nhập giá trị nào", true);
    if (numeric) {
      const bad = entries.filter((e) => Number.isNaN(Number(e.key.replace(",", "."))));
      if (bad.length > 0) {
        return err(
          `trục này là trục SỐ, không đọc được thành số: ${bad
            .slice(0, 3)
            .map((b) => `"${b.key}"`)
            .join(", ")}`,
          false,
        );
      }
    }
    return [];
  };
  useEffect(() => {
    rowErrors.live(validate(buildEntries()));
    // `source` mặc định [] mới mỗi lần render khi chưa có dữ liệu → theo dõi độ dài, tránh vòng lặp render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, manual, source.length]);
  const ep = rowErrors.cellProps("entries", "entries");

  const submit = async () => {
    const entries = buildEntries();
    const errs = validate(entries);
    rowErrors.submit(errs);
    if (errs.length) {
      setError(null);
      return;
    }

    setSubmitting(true);
    try {
      await (isRow
        ? matrixService.addRows(grid.code, grid.versionId, entries)
        : matrixService.addCols(grid.code, grid.versionId, entries));
      toast.success(`Đã thêm ${entries.length} ${isRow ? "dòng" : "cột"}.`);
      onSaved();
    } catch (e: unknown) {
      const res = (e as { response?: { data?: { message?: string } } }).response;
      setError(res?.data?.message ?? "Thêm thất bại.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="tkc-modal-overlay"
      style={{ zIndex: 100 }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={formRef} className="modal" style={{ width: "min(720px, 100%)" }} role="dialog" aria-modal="true" aria-label={`Thêm ${isRow ? "dòng" : "cột"}`}>
        <div className="modal-header">
          <div>
            <h2>
              Thêm {isRow ? "dòng" : "cột"} — {axisLabel}
            </h2>
            <p>
              {sourcePath
                ? "Chọn từ danh mục nguồn. Mục đã có trong lưới sẽ bị bỏ qua."
                : `Mỗi dòng một giá trị.${numeric ? " Trục này chỉ nhận số." : ""}`}
            </p>
          </div>
          <button className="close-modal" style={{ marginLeft: "auto" }} aria-label="Đóng" onClick={onClose}>
            <DIcon name="x" />
          </button>
        </div>

        <div className="modal-body">
          {sourcePath ? (
            isLoading ? (
              <p className="entry-empty">Đang tải danh mục…</p>
            ) : (
              <div
                {...ep}
                data-row-id="entries"
                className={`mx-add-list ${ep.className}`.trim()}
                style={ep.style ? { ...ep.style, borderRadius: 7, padding: 6 } : undefined}
              >
                {source.map((s) => {
                  const already = existing.has(s.code);
                  return (
                    <label key={s.id} className={`mx-add-item ${already ? "is-had" : ""}`}>
                      <input
                        type="checkbox"
                        className="checkbox"
                        disabled={already}
                        checked={already || selected.has(s.code)}
                        onChange={() => toggle(s.code)}
                      />
                      <span className="mx-add-name" title={s.code}>
                        {s.name}
                      </span>
                      {already && <span className="mx-add-had">đã có</span>}
                    </label>
                  );
                })}
              </div>
            )
          ) : (
            // "flex" để không hở dòng dưới ô (textarea mặc định inline-block)
            <div
              {...ep}
              data-row-id="entries"
              style={{ display: "flex", ...(ep.style ? { ...ep.style, borderRadius: 7 } : null) }}
            >
              <textarea
                rows={10}
                value={manual}
                onChange={(e) => setManual(e.target.value)}
                placeholder={numeric ? "0\n0.5\n1\n1.5" : "Mỗi dòng một giá trị"}
                className="field mx-add-textarea"
                style={ep.style}
              />
            </div>
          )}

          {rowErrors.list.length > 0 && (
            <div style={{ marginTop: 10 }}>
              <FlatErrorPanel errors={rowErrors} onJump={(id) => jumpToRowEl(formRef.current, id)} />
            </div>
          )}
          {error && <div className="form-error">{error}</div>}
        </div>

        <div className="modal-footer">
          <button className="btn" onClick={onClose} disabled={submitting}>
            Huỷ
          </button>
          <button className="btn btn-primary" onClick={submit} disabled={submitting}>
            {submitting ? "Đang lưu…" : "Xác nhận"}
          </button>
        </div>
      </div>
    </div>
  );
}
