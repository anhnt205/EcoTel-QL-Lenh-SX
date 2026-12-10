import { useEffect, useMemo, useRef, useState } from "react";
import { ThHead } from "@/components/table/ThHead";
import { RowCopyMenu } from "@/components/table/RowCopyMenu";
import { parseRowSpec } from "@/lib/rowCopy";
import { Copy, Maximize, Minimize, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatePickerString } from "@/components/common/DatePickerString";
import { SearchSelect } from "@/components/ui/search-select";
import { toRefOptions, type RefOption } from "./design/refLookup";
import { DraftBanner, rowsAllBlank, useDraft } from "@/lib/useDraft";
import { ColumnFillMenu } from "@/components/table/ColumnFillMenu";
import { copyColumnRows, fillColumnRows, isFilled, pickSourceRow, useFocusedRow } from "@/lib/columnFill";
import api from "@/config/api.config";
import { createCatalogService } from "./catalogService";
import type { CatalogConfig, CatalogField } from "./types";
import { FlatErrorPanel, jumpToRowEl, useFlatRowErrors } from "@/modules/dataentry/components/FlatRowErrors";
import { FlatFilterButton, FlatFilterStatus, useFlatRowFilter } from "@/modules/dataentry/components/FlatRowFilter";
import type { RowErrors, RowProblem } from "@/modules/dataentry/shared/flatRowErrors";
import { ColResizer, ColumnToggleButton, TableLayoutButton, useTableLayout } from "./design/tableLayout";
// style của nút "Hiển thị bảng/cột" + cửa sổ chỉnh (`.tkc .btn`, `.tkc .layout-pop`…) — modal này nằm ngoài `.tkc` nên bọc riêng ở thanh công cụ
import "@/styles/catalog-design.css";

type Row = Record<string, string>;

/**
 * Mã dòng ỔN ĐỊNH (2026-12-05) cho mẫu báo lỗi theo dòng — khoá bắt đầu "__" nên không vào payload (toPayload chỉ đọc `fields`)
 * và không làm nháp "có dữ liệu" (rowsAllBlank bỏ qua khoá "__").
 */
const RID = "__rid";
let ridSeq = 0;
const newRid = () => `r${++ridSeq}`;
const ridOf = (r: Row, i: number) => r[RID] ?? `i${i}`;

interface Props {
  config: CatalogConfig;
  open: boolean;
  /** Bản ghi đang sửa; null = đang thêm mới. */
  editing: Record<string, unknown> | null;
  /** "Sao chép" từ bảng: mở ở chế độ THÊM MỚI, dòng đầu điền sẵn bằng bản ghi này (chép nguyên, kể cả mã — sửa tay chỗ khác). */
  copyFrom?: Record<string, unknown> | null;
  onClose: () => void;
  onSaved: () => void;
}

const emptyRow = (fields: CatalogField[]): Row => ({
  ...Object.fromEntries(fields.map((f) => [f.key, ""])),
  [RID]: newRid(),
});

/**
 * Modal thêm/sửa danh mục.
 *
 * Chế độ THÊM cho nhập NHIỀU dòng rồi lưu một lần (đúng mô tả trong thiết
 * kế: "Có thể thêm nhiều ... và lưu một lần") — gọi endpoint `/bulk`.
 * Chế độ SỬA chỉ một dòng.
 */
export function CatalogFormModal({
  config,
  open,
  editing,
  copyFrom = null,
  onClose,
  onSaved,
}: Props) {
  const service = useMemo(
    () => createCatalogService(config.basePath),
    [config.basePath],
  );
  const isEdit = editing !== null;

  // Cột chỉ đọc (giá trị kéo theo danh mục khác) không xuất hiện trong biểu
  // mẫu — cho sửa ở đây là nhập trùng dữ liệu của danh mục gốc.
  const fields = useMemo(
    () => config.fields.filter((f) => !f.readOnly && !f.formHidden),
    [config.fields],
  );

  /**
   * Trường mã DUY NHẤT của danh mục — `undefined` nếu danh mục không có.
   *
   * Có danh mục cố tình KHÔNG có mã duy nhất (Kỳ báo cáo, Tỷ trọng): ở đó
   * nhiều dòng trùng cột đầu là hợp lệ, ví dụ cùng một chủng loại hàng ở hai
   * khoảng thời gian khác nhau. Dùng chung cho việc chặn trùng lúc lưu và
   * việc chép dòng, để hai chỗ không bao giờ hiểu khác nhau.
   */
  const codeField = useMemo(
    () =>
      config.uniqueCodeKey === null
        ? undefined
        : (config.uniqueCodeKey ?? fields[0]?.key),
    [config.uniqueCodeKey, fields],
  );

  const [rows, setRows] = useState<Row[]>(() => [emptyRow(fields)]);
  // Menu "⋯" ở tiêu đề cột: điền cả cột theo ô đang chọn / chép cả cột sang cột khác
  const { focusedRow, onFocusCapture } = useFocusedRow();
  // Kiểu ô giống nhau mới chép sang nhau được; ô chọn thì phải cùng nguồn danh sách (id của danh mục này
  // không có nghĩa ở danh mục khác).
  const sameKind = (a: CatalogField, b: CatalogField) => {
    const kind = (f: CatalogField) => (f.type === "select" ? `select:${f.optionsPath ?? JSON.stringify(f.options ?? [])}` : f.type === "date" ? "date" : "text");
    return kind(a) === kind(b);
  };
  // Không reset theo `open`: giữ nguyên lựa chọn toàn màn hình giữa các lần
  // mở modal trong cùng phiên xem — danh mục nhiều cột thì không phải bấm
  // lại mỗi lần "Thêm mới".
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Lựa chọn cho các trường select: key trường -> danh sách {value,label}. */
  const [options, setOptions] = useState<Record<string, RefOption[]>>({});
  // 2026-12-08 (chủ dự án: "thêm lọc như ở bảng vào trong các ô nhập liệu"): phễu lọc kiểu Excel ở tiêu đề cột — chỉ ẨN dòng,
  // Lưu vẫn lưu tất cả; ô chọn lọc theo chữ hiển thị ("mã - tên"), ô ngày theo dd/MM/yyyy
  const cellText = (row: Row, _i: number, key: string): string => {
    const v = (row[key] ?? "").trim();
    const f = fields.find((x) => x.key === key);
    if (f?.type === "select") return (options[key] ?? f.options)?.find((o) => o.value === v)?.label ?? v;
    if (f?.type === "date") return v.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3/$2/$1");
    return v;
  };
  const rowFilter = useFlatRowFilter(rows, cellText, ridOf);
  const fillColumn = (f: CatalogField) => {
    const src = pickSourceRow(rows, focusedRow.current, (r) => isFilled(r[f.key]) && !rowFilter.isHidden(r, rows.indexOf(r)));
    if (src < 0) return void toast.error(`Chưa có ô nào của cột "${f.label}" có giá trị để điền.`);
    // đang lọc: chỉ điền dòng đang hiện
    setRows((prev) => {
      const filled = fillColumnRows(prev, src, [f.key]);
      return prev.map((r, i) => (rowFilter.isHidden(r, i) ? r : filled[i]));
    });
    toast.success(`Đã điền cả cột "${f.label}" theo dòng ${src + 1}.`);
  };
  const copyColumn = (f: CatalogField, dstKey: string) => {
    const d = fields.find((x) => x.key === dstKey);
    setRows((prev) => {
      const copied = copyColumnRows(prev, f.key, dstKey).map((r) => ({ ...r, [dstKey]: r[dstKey] ?? "" }));
      return prev.map((r, i) => (rowFilter.isHidden(r, i) ? r : copied[i]));
    });
    toast.success(`Đã chép cột "${f.label}" sang cột "${d?.label ?? dstKey}".`);
  };
  // Nháp bản nhập dở (chỉ Thêm mới thuần: không Sửa / Sao chép) — xem lib/useDraft.tsx
  // Sửa: nháp theo TỪNG bản ghi, chỉ lưu khi đã khác bản gốc; nút "Bản nháp" ở góc phải mở lại đúng màn này.
  const editId = isEdit ? String(editing?.id ?? "") : "";
  const unchangedEdit = (v: Row[]) =>
    v.length === 1 && fields.every((f) => String(v[0][f.key] ?? "") === String(editing?.[f.key] ?? ""));
  const draft = useDraft<Row[]>(
    isEdit ? `catalog:${config.basePath}:edit:${editId}` : `catalog:${config.basePath}`,
    rows,
    open && !copyFrom && (!isEdit || !!editId),
    (v) => (isEdit ? unchangedEdit(v) : rowsAllBlank(v)),
    { title: `${isEdit ? "Chỉnh sửa" : "Thêm mới"} ${config.title}`, recordId: isEdit ? editId : undefined },
    (d) => d.length && setRows(d.map((r) => ({ ...emptyRow(fields), ...r, [RID]: newRid() }))),
  );
  // 2026-12-05 (chủ dự án: "tương tự các UI tạo mới khác cũng báo thế này nhé"): mẫu báo lỗi chung theo dòng (FlatRowErrors)
  const rowErrors = useFlatRowErrors();
  const tableWrapRef = useRef<HTMLDivElement>(null);
  /** Tới dòng lỗi — dòng đang bị lọc ẩn thì bỏ lọc trước. */
  const jumpTo = (id: string) => {
    if (rowFilter.hidden.has(id)) {
      rowFilter.clear();
      setTimeout(() => jumpToRowEl(tableWrapRef.current, id), 50);
    } else jumpToRowEl(tableWrapRef.current, id);
  };

  // Hiển thị bảng nhập (kéo cột, kiểu cột, chiều cao hàng, ẩn/hiện cột) — nhớ theo từng danh mục trên trình duyệt
  const fieldCols = useMemo(() => fields.map((f) => ({ key: f.key, label: f.label + (f.required ? " *" : "") })), [fields]);
  // Cột bắt buộc (*) và cột mã/định danh KHÔNG được ẩn — chỉ các cột còn lại vào danh sách "Hiển thị cột"
  const hideableCols = useMemo(
    () => fields.filter((f) => !f.required && f.key !== codeField).map((f) => ({ key: f.key, label: f.label })),
    [fields, codeField],
  );
  const layout = useTableLayout(
    `catalogform:${config.basePath}`,
    fieldCols,
    [] as Row[],
    () => "",
    (k) => {
      const w = fields.find((f) => f.key === k)?.width?.match(/\[(\d+)px\]/)?.[1];
      return w ? Number(w) + 20 : 160;
    },
  );
  // Ẩn cột chỉ ẩn khỏi màn hình (tiêu đề + từng ô); dữ liệu đã nhập, kiểm tra và lưu vẫn chạy trên MỌI cột (`fields`)
  const visibleFields = useMemo(() => {
    const canHide = new Set(hideableCols.map((c) => c.key));
    return fields.filter((f) => !(canHide.has(f.key) && layout.hidden.has(f.key)));
  }, [fields, hideableCols, layout.hidden]);
  const shownWidth = visibleFields.reduce((s, f) => s + layout.widthOf(f.key), 0);
  // Chiều cao hàng: CSS của kiểu này chỉ áp trong `.tkc-modal-overlay` nên modal Tailwind này tự đặt theo kiểu đang chọn
  const rowSizeClass =
    layout.rowPreset === "compact"
      ? "[&_td]:py-0.5! [&_td_input]:h-7!"
      : layout.rowPreset === "tall"
        ? "[&_td]:py-3! [&_td_input]:h-12!"
        : "";

  // Nạp lại dữ liệu mỗi lần mở
  useEffect(() => {
    if (!open) return;
    setError(null);
    rowErrors.clear();
    if (editing) {
      setRows([
        {
          ...Object.fromEntries(
            fields.map((f) => [f.key, String(editing[f.key] ?? "")]),
          ),
          [RID]: newRid(),
        } as Row,
      ]);
    } else if (copyFrom) {
      setRows([
        {
          ...Object.fromEntries(
            fields.map((f) => [f.key, String(copyFrom[f.key] ?? "")]),
          ),
          [RID]: newRid(),
        } as Row,
      ]);
    } else {
      setRows([emptyRow(fields)]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing, copyFrom, fields]);

  // Nạp nguồn cho các combobox
  useEffect(() => {
    if (!open) return;
    fields
      .filter((f) => f.type === "select")
      .forEach(async (f) => {
        try {
          if (f.optionsPath) {
            // Tham chiếu danh mục khác -> dùng id làm giá trị
            const res = await api.get(f.optionsPath, {
              params: { size: 500 },
            });
            const list =
              res.data?.data?.content ?? res.data?.data ?? res.data?.result ?? [];
            // nhãn "mã - tên", khớp theo MÃ (xem design/refLookup.ts)
            setOptions((p) => ({
              ...p,
              [f.key]: toRefOptions(list as { id: number; code?: string; name: string }[]),
            }));
          } else if (f.optionsFrom) {
            const list = await service.options(f.optionsFrom);
            setOptions((p) => ({
              ...p,
              [f.key]: list.map((v) => ({ value: v, label: v })),
            }));
          }
        } catch {
          // Không chặn việc nhập nếu nguồn combobox lỗi — để trống danh sách.
          setOptions((p) => ({ ...p, [f.key]: [] }));
        }
      });
  }, [open, fields, service]);

  /**
   * 2026-12-05 (chủ dự án: "ghi dòng số: lỗi nhé", "tương tự các UI tạo mới khác cũng báo thế này nhé"): kiểm TẤT CẢ dòng, báo
   * theo số dòng (#). Ô bắt buộc để trống = "thiếu …" (chỉ báo khi bấm Xác nhận); số sai / mã trùng giữa các dòng = báo ngay khi
   * đang nhập. Không bỏ dòng trống: mọi dòng đều được lưu (như trước).
   */
  const computeErrors = (): RowErrors[] => {
    const probs: RowProblem[][] = rows.map(() => []);
    rows.forEach((r, i) => {
      for (const f of fields) {
        const raw = (r[f.key] ?? "").trim();
        if (!raw) {
          if (f.required) probs[i].push({ keys: [f.key], msg: `thiếu ${f.label}` });
        } else if (f.type === "number" && Number.isNaN(Number(raw.replace(",", ".")))) {
          probs[i].push({ keys: [f.key], msg: `${f.label} phải là số` });
        }
      }
    });
    // Chặn trùng mã ngay trong danh sách — backend cũng chặn, nhưng báo sớm ở client thì người dùng sửa được ngay thay vì mất cả
    // lần lưu. Báo ở MỌI dòng trùng.
    if (codeField && !isEdit) {
      const codeLabel = fields.find((f) => f.key === codeField)?.label ?? "Mã";
      const byCode = new Map<string, number[]>();
      rows.forEach((r, i) => {
        const c = (r[codeField] ?? "").trim();
        if (c) byCode.set(c, [...(byCode.get(c) ?? []), i]);
      });
      for (const [c, idxs] of byCode)
        if (idxs.length > 1)
          for (const i of idxs)
            probs[i].push({ keys: [codeField], msg: `${codeLabel} "${c}" trùng với dòng ${idxs.filter((j) => j !== i).map((j) => j + 1).join(", ")}` });
    }
    return rows
      .map((r, i) => ({ id: ridOf(r, i), n: i + 1, where: "", problems: probs[i] }))
      .filter((e) => e.problems.length > 0);
  };
  // kiểm trực tiếp khi đang nhập/dán (300ms sau lần sửa cuối) — trước lần Xác nhận đầu chỉ báo ô sai, chưa báo ô thiếu
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => rowErrors.live(computeErrors()), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, rows]);

  if (!open) return null;

  const setCell = (idx: number, key: string, value: string) =>
    setRows((prev) =>
      prev.map((r, i) => (i === idx ? { ...r, [key]: value } : r)),
    );

  const addRow = () => setRows((prev) => [...prev, emptyRow(fields)]);

  /**
   * Chép một dòng thành dòng mới đặt NGAY DƯỚI nó — chép NGUYÊN VẸN mọi ô,
   * kể cả mã. Chỉ chỗ nào khác dòng gốc mới cần sửa tay, kể cả mã.
   *
   * Đặt ngay dưới chứ không đẩy xuống cuối: người dùng chép để sửa vài ô
   * khác nhau, để cạnh nhau mới so được. Ở danh sách dài, thêm vào cuối là
   * mất dấu dòng vừa chép.
   */
  const copyRow = (idx: number) =>
    setRows((prev) => {
      const clone: Row = { ...prev[idx], [RID]: newRid() };
      return [...prev.slice(0, idx + 1), clone, ...prev.slice(idx + 1)];
    });

  /** Sao chép NGANG (2026-12-10): chép nội dung MỘT dòng sang các dòng khác theo số dòng ("3", "3-5", "2,4,7"). */
  const copyRowTo = (idx: number, spec: string) => {
    const parsed = parseRowSpec(spec, idx + 1, rows.length);
    if (!parsed.ok) return void toast.error(parsed.error);
    const want = new Set(parsed.targets.filter((n) => n <= rows.length));
    if (want.size === 0) return void toast.error(`Bảng chỉ có ${rows.length} dòng.`);
    const src = rows[idx];
    setRows((prev) =>
      prev.map((r, i) => (want.has(i + 1) ? { ...r, ...Object.fromEntries(fields.map((f) => [f.key, src[f.key] ?? ""])) } : r)),
    );
    toast.success(`Đã chép dòng ${idx + 1} sang ${want.size} dòng.`);
  };

  const removeRow = (idx: number) =>
    setRows((prev) =>
      prev.length === 1 ? prev : prev.filter((_, i) => i !== idx),
    );

  /** Chuyển 1 dòng biểu mẫu thành payload gửi backend. */
  const toPayload = (row: Row) => {
    const out: Record<string, unknown> = {};
    fields.forEach((f) => {
      const raw = (row[f.key] ?? "").trim();
      if (f.optionsPath) {
        // Trường select tham chiếu danh mục khác gửi lên dạng SỐ (id)
        out[f.key] = raw === "" ? null : Number(raw);
      } else if (f.type === "number") {
        // Gửi số thật: backend nhận BigDecimal/Integer, chuỗi "1,5" sẽ hỏng.
        out[f.key] = raw === "" ? null : Number(raw.replace(",", "."));
      } else if (f.type === "select" && f.options && raw === "") {
        // ô chọn giá trị cố định (enum phía backend, vd Trạng thái) để trống → null; chuỗi rỗng "" làm backend không đọc được JSON
        out[f.key] = null;
      } else {
        out[f.key] = raw;
      }
    });
    // Giá trị cố định của màn ghi ĐÈ: người dùng không chọn được chúng, nên
    // không có lý do gì để giá trị trong biểu mẫu thắng.
    return { ...out, ...(config.fixedValues ?? {}) };
  };

  const handleSubmit = async () => {
    // 2026-12-05 (chủ dự án: "khi ấn xác nhận phải báo thiếu chỗ nào, nháy đỏ lên"): báo đủ mọi dòng lỗi (kể cả ô thiếu) + nháy đỏ
    const errs = computeErrors();
    rowErrors.submit(errs);
    if (errs.length) {
      setError(null);
      const ns = errs.slice(0, 5).map((e) => e.n).join(", ");
      toast.error(`${errs.length} dòng có lỗi (dòng ${ns}${errs.length > 5 ? ", …" : ""}) — chưa lưu.`);
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      if (isEdit) {
        await service.update(Number(editing!.id), toPayload(rows[0]));
        toast.success(`Đã cập nhật ${config.nounPhrase}.`);
        draft.clear();
      } else {
        await service.bulkCreate(rows.map(toPayload));
        toast.success(`Đã thêm ${rows.length} ${config.nounPhrase}.`);
        draft.clear();
      }
      onSaved();
      onClose();
    } catch (e: unknown) {
      const res = (e as { response?: { data?: { message?: string } } }).response;
      setError(res?.data?.message ?? "Lưu thất bại. Kiểm tra lại dữ liệu.");
    } finally {
      setSubmitting(false);
    }
  };

  const renderCell = (row: Row, idx: number, f: CatalogField) => {
    if (f.type === "select") {
      const opts = options[f.key] ?? [];
      return (
        <SearchSelect
          value={row[f.key] || undefined}
          onChange={(v) => setCell(idx, f.key, v)}
          options={opts}
          placeholder={f.placeholder ?? `Chọn ${f.label}`}
        />
      );
    }
    if (f.type === "date") {
      return (
        <DatePickerString
          allowClear
          value={String(row[f.key] ?? "")}
          onChange={(v) => setCell(idx, f.key, v)}
          className="h-9 w-full"
          popoverClassName="z-[200]"
        />
      );
    }
    return (
      <Input
        type={f.type === "number" ? "number" : "text"}
        // Cho phép số thập phân (tỷ trọng, hệ số); mặc định của input số là
        // bước nhảy 1 nên không gõ được 2,25.
        step={f.type === "number" ? "any" : undefined}
        value={row[f.key] ?? ""}
        onChange={(e) => setCell(idx, f.key, e.target.value)}
        placeholder={f.placeholder}
        className="h-9 text-sm"
      />
    );
  };

  return (
    <div
      className={`fixed inset-0 z-[100] flex items-center justify-center bg-black/40 ${isFullscreen ? "" : "p-4"}`}
    >
      <div
        className={
          isFullscreen
            ? "flex h-screen w-screen flex-col overflow-hidden bg-white dark:bg-gray-900"
            : "flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-xl dark:bg-gray-900"
        }
      >
        {/* Tiêu đề */}
        <div className="flex items-start justify-between border-b border-gray-200 dark:border-gray-800 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">
              {isEdit ? "Chỉnh sửa" : "Thêm mới"} {config.nounPhrase}
            </h2>
            {!isEdit && (
              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                Có thể thêm nhiều {config.nounPhrase} và lưu một lần
              </p>
            )}
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setIsFullscreen((v) => !v)}
              title={isFullscreen ? "Thu nhỏ" : "Toàn màn hình"}
              className="rounded p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800"
            >
              {isFullscreen ? (
                <Minimize className="h-4 w-4" />
              ) : (
                <Maximize className="h-4 w-4" />
              )}
            </button>
            <button
              onClick={onClose}
              className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Thân */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {draft.pending && (
            <DraftBanner
              savedAt={draft.pending.savedAt}
              summary={`${draft.pending.data.length} dòng`}
              onRestore={() => {
                const d = draft.restore();
                if (d?.length) setRows(d.map((r) => ({ ...emptyRow(fields), ...r, [RID]: newRid() })));
              }}
              onDiscard={draft.discard}
            />
          )}
          <div className="mb-3 flex flex-wrap items-center gap-3">
            {!isEdit && (
              <>
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  Tổng số{" "}
                  <span className="font-semibold text-blue-700 dark:text-blue-400">
                    {config.nounPhrase}: {rows.length}
                  </span>
                </p>
                <FlatFilterStatus filter={rowFilter} total={rows.length} />
              </>
            )}
            {/* Hiển thị bảng (độ rộng cột / chiều cao hàng) + Hiển thị cột: bọc `.tkc` (đã bỏ nền/đệm) để dùng đúng style nút + cửa sổ chỉnh của màn danh mục */}
            <div
              className="tkc ml-auto"
              style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "none", padding: 0, minHeight: 0 }}
            >
              <TableLayoutButton layout={layout} columns={fieldCols} />
              {hideableCols.length > 0 && <ColumnToggleButton layout={layout} columns={hideableCols} />}
            </div>
          </div>
          {/* ẩn cột nào thì báo để người dùng không tưởng mất dữ liệu */}
          {visibleFields.length < fields.length && (
            <p className="mb-2 text-xs text-gray-500 dark:text-gray-400">
              Đang ẩn {fields.length - visibleFields.length} cột (dữ liệu đã nhập vẫn được kiểm tra và lưu) — bấm biểu tượng cột để hiện lại.
            </p>
          )}

          {rowErrors.list.length > 0 && (
            <div className="mb-3">
              <FlatErrorPanel errors={rowErrors} onJump={jumpTo} />
            </div>
          )}

          <div
            ref={tableWrapRef}
            className="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700 [&_.col-resizer]:absolute [&_.col-resizer]:top-0 [&_.col-resizer]:-right-1 [&_.col-resizer]:bottom-0 [&_.col-resizer]:z-[6] [&_.col-resizer]:w-[9px] [&_.col-resizer]:cursor-col-resize [&_.col-resizer]:after:absolute [&_.col-resizer]:after:top-[22%] [&_.col-resizer]:after:bottom-[22%] [&_.col-resizer]:after:left-1 [&_.col-resizer]:after:w-0.5 [&_.col-resizer]:after:rounded [&_.col-resizer]:after:bg-gray-300 [&_.col-resizer]:after:content-[''] [&_.col-resizer:hover]:after:bg-blue-500"
          >
            <table
              className={`border-collapse text-sm ${layout.tableClass} ${rowSizeClass}`}
              style={{ tableLayout: "fixed", width: (rows.length > 1 ? 76 : 48) + (isEdit ? 0 : 64) + shownWidth, minWidth: 0 }}
            >
              <colgroup>
                <col style={{ width: rows.length > 1 ? 76 : 48 }} />
                {!isEdit && <col style={{ width: 64 }} />}
                {visibleFields.map((f) => (
                  <col key={f.key} style={{ width: layout.widthOf(f.key) }} />
                ))}
              </colgroup>
              <thead>
                <tr className="bg-gray-100 dark:bg-gray-900 text-left text-sm font-bold text-gray-800 dark:text-gray-100">
                  <th className="w-12 border-b border-r border-gray-200 dark:border-gray-700 px-3 py-2.5 text-center">
                    #
                  </th>
                  {/* 2026-12-05 (chủ dự án: "đưa icon xóa/sao chép lên đầu dòng nhé"): cột nút Chép / Xoá đứng ngay sau # */}
                  {!isEdit && (
                    <th className="w-16 border-b border-r border-gray-200 dark:border-gray-700" />
                  )}
                  {visibleFields.map((f) => (
                    <th
                      key={f.key}
                      className="relative border-b border-r border-gray-200 dark:border-gray-700 px-3 py-2.5"
                    >
                      <ThHead label={<>{f.label}{f.required && <span className="text-red-500"> *</span>}</>}>
                        {!isEdit && <FlatFilterButton filter={rowFilter} colKey={f.key} title={f.label} container={tableWrapRef} />}
                        {!isEdit && (
                          <ColumnFillMenu
                            label={f.label}
                            onFill={() => fillColumn(f)}
                            copyTargets={visibleFields.filter((x) => x.key !== f.key && sameKind(f, x)).map((x) => ({ key: x.key, label: x.label }))}
                            onCopyTo={(k) => copyColumn(f, k)}
                          />
                        )}
                      </ThHead>
                      <ColResizer colKey={f.key} layout={layout} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody onFocusCapture={onFocusCapture}>
                {rows.map((row, idx) => {
                  const rid = ridOf(row, idx);
                  if (rowFilter.isHidden(row, idx)) return null;
                  const sp = rowErrors.sttProps(rid);
                  return (
                    <tr
                      key={rid}
                      data-row-id={rid}
                      data-r={idx}
                      className={
                        idx % 2 === 0
                          ? "bg-white dark:bg-gray-950"
                          : "bg-gray-50/50 dark:bg-gray-900/40"
                      }
                    >
                      <td {...sp} className={`border-b border-r border-gray-200 dark:border-gray-700 px-2 py-2 text-center ${sp.className}`}>
                        <span className="inline-flex items-center justify-center gap-1">
                          <span className="font-semibold">{idx + 1}</span>
                          {rows.length > 1 && <RowCopyMenu rowNo={idx + 1} onCopyTo={(spec) => copyRowTo(idx, spec)} />}
                        </span>
                      </td>
                      {!isEdit && (
                        <td className="border-b border-r border-gray-200 dark:border-gray-700 px-1 py-1.5">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              onClick={() => copyRow(idx)}
                              title="Chép thành dòng mới"
                              className="rounded p-0.5 text-gray-400 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-950/30"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => removeRow(idx)}
                              title="Xoá dòng"
                              className="rounded p-1 text-red-500 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/30"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      )}
                      {visibleFields.map((f) => {
                        const ep = rowErrors.cellProps(rid, f.key);
                        return (
                          <td
                            key={f.key}
                            {...ep}
                            className={`border-b border-r border-gray-200 dark:border-gray-700 px-2 py-1.5 ${ep.className}`}
                          >
                            {renderCell(row, idx, f)}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {!isEdit && (
            <Button
              variant="ghost"
              size="sm"
              onClick={addRow}
              className="mt-3 gap-1.5 text-sm text-blue-700 hover:bg-blue-50 dark:text-blue-400"
            >
              <Plus className="h-4 w-4" />
              Thêm dòng mới
            </Button>
          )}

          {error && (
            <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </p>
          )}
        </div>

        {/* Chân */}
        <div className="flex justify-end gap-3 border-t border-gray-200 dark:border-gray-800 px-6 py-4">
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Huỷ
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={submitting}
            className="bg-blue-600 font-semibold text-white hover:bg-blue-700"
          >
            {submitting ? "Đang lưu..." : "Xác nhận"}
          </Button>
        </div>
      </div>
    </div>
  );
}
