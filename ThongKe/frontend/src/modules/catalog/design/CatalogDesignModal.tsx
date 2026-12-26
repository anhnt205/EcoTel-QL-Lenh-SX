import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ThHead } from "@/components/table/ThHead";
import { RowCopyMenu } from "@/components/table/RowCopyMenu";
import { parseRowSpec } from "@/lib/rowCopy";
import { toast } from "sonner";
import api from "@/config/api.config";
import { createCatalogService } from "../catalogService";
import type { CatalogConfig, CatalogField } from "../types";
import DIcon from "./DIcon";
import { DatePickerString } from "@/components/common/DatePickerString";
import { MonthRangePicker } from "./MonthInput";
import { MultiPickCell, type PickInfo } from "./MultiPickCell";
import { ColResizer, ColumnToggleButton, TableLayoutButton, useTableLayout } from "./tableLayout";
import { moveItem, useRowDnD } from "./useRowDnD";
import { CatalogQuickImportDialog } from "../CatalogQuickImportDialog";
import { refLabel, toRefOptions, type RefOption } from "./refLookup";
import { DraftBanner, rowsAllBlank, useDraft } from "@/lib/useDraft";
import { ColumnFillMenu } from "@/components/table/ColumnFillMenu";
import { isFilled, pickSourceRow, useFocusedRow } from "@/lib/columnFill";
import { FlatErrorPanel, jumpToRowEl, useFlatRowErrors } from "@/modules/dataentry/components/FlatRowErrors";
import { FlatFilterButton, FlatFilterStatus, useFlatRowFilter } from "@/modules/dataentry/components/FlatRowFilter";
import type { RowErrors, RowProblem } from "@/modules/dataentry/shared/flatRowErrors";
import { computedRatio } from "../computedRatio";

type Row = Record<string, string>;
type Opt = RefOption;

/** So khớp không phân biệt hoa/thường và dấu tiếng Việt. */
const normText = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

// 2026-12-05 (chủ dự án: "tương tự các UI tạo mới khác cũng báo thế này nhé"): mỗi dòng có khoá `__k` cố định (không đổi khi
// sửa / kéo thả) để gắn lỗi theo dòng; chỉ dùng trong biểu — toPayload chỉ lấy các cột `fields` nên không bao giờ gửi lên máy chủ.
let rowKeySeq = 0;
const newRowKey = () => `r${++rowKeySeq}`;

const emptyRow =(fields: CatalogField[]): Row => ({ ...Object.fromEntries(fields.map((f) => [f.key, ""])), __k: newRowKey() });

/**
 * Cột `monthRange` ("Thời gian"): giá trị chuỗi "MM/yyyy - MM/yyyy" ↔ hai ô chọn tháng (giá trị "yyyy-MM").
 * Cho phép dạng dở dang ("09/2026 - ") trong lúc người dùng đang chọn.
 */
const MONTH_RANGE_RE = /^\s*(?:(\d{1,2})\s*\/\s*(\d{4}))?\s*[-–—]\s*(?:(\d{1,2})\s*\/\s*(\d{4}))?\s*$/;

function splitMonthRange(value: string): [string, string] {
  const m = MONTH_RANGE_RE.exec(value ?? "");
  if (!m) return ["", ""];
  const iso = (mo?: string, yr?: string) => (mo && yr ? `${yr}-${mo.padStart(2, "0")}` : "");
  return [iso(m[1], m[2]), iso(m[3], m[4])];
}

function joinMonthRange(from: string, to: string): string {
  if (!from && !to) return "";
  const fmt = (iso: string) => (iso ? `${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");
  return `${fmt(from)} - ${fmt(to)}`;
}

/** Đã chọn đủ cả hai tháng chưa. */
const isMonthRangeComplete = (value: string): boolean => {
  const [a, b] = splitMonthRange(value);
  return !!a && !!b;
};

/** Khung cửa sổ theo thiết kế (nền mờ, bo 14px, tiêu đề + mô tả, chân Hủy / Xác nhận). */
function Shell({
  title,
  description,
  small,
  wide,
  confirmLabel = "Xác nhận",
  danger,
  busy,
  onClose,
  onConfirm,
  children,
}: {
  title: string;
  description: string;
  small?: boolean;
  /** nhiều cột: cho cửa sổ rộng hơn để tên cột hiển thị trọn vẹn */
  wide?: boolean;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onClose: () => void;
  onConfirm: () => void;
  children: React.ReactNode;
}) {
  // Phóng to / thu nhỏ cửa sổ để nhập liệu thuận tiện (không áp cho hộp xác nhận nhỏ)
  const [maxed, setMaxed] = useState(false);
  return (
    <div
      className="tkc-modal-overlay"
      style={maxed ? { padding: 0 } : undefined}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`modal ${small ? "small" : ""}`}
        style={
          maxed
            ? { width: "100%", height: "100%", maxHeight: "100%", borderRadius: 0 }
            : wide
              ? { width: "min(1560px, 100%)" }
              : undefined
        }
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="modal-header">
          <div>
            <h2>{title}</h2>
            <p>{description}</p>
          </div>
          {!small && (
            <button
              className="close-modal"
              style={{ marginLeft: "auto", marginRight: 6 }}
              aria-label={maxed ? "Thu nhỏ cửa sổ" : "Phóng to cửa sổ"}
              title={maxed ? "Thu nhỏ cửa sổ" : "Phóng to cửa sổ"}
              onClick={() => setMaxed((v) => !v)}
            >
              <DIcon name={maxed ? "minimize" : "maximize"} />
            </button>
          )}
          <button className="close-modal" aria-label="Đóng" onClick={onClose}>
            <DIcon name="x" />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        <div className="modal-footer">
          <button className="btn" onClick={onClose}>
            Hủy
          </button>
          <button className={`btn ${danger ? "btn-danger" : "btn-primary"}`} onClick={onConfirm} disabled={busy}>
            {busy ? "Đang xử lý…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

interface CatalogUsageItem {
  label: string;
  count: number;
}

/**
 * Hộp xác nhận xóa (theo thiết kế). 2026-11-30 (chủ dự án: "cho phép xóa, tuy nhiên bạn phải hiện xem data này đang được sử
 * dụng ở đâu, khi xóa sẽ xóa ở danh mục nhưng vẫn lưu truy vết"): truyền `basePath` + `ids` thì hộp tự tra
 * `/catalog-usage/{danh-mục}/{id}` và liệt kê nơi đang dùng; mục đang được dùng sẽ được máy chủ XOÁ MỀM.
 */
export function DesignConfirmDelete({
  count,
  label,
  onClose,
  onConfirm,
  busy,
  basePath,
  ids,
}: {
  count: number;
  /** nhãn 1 bản ghi khi xóa đúng 1 (vd mã) */
  label?: string;
  onClose: () => void;
  onConfirm: () => void;
  busy?: boolean;
  /** Đường dẫn API của danh mục (vd "/unloading-points") — để tra nơi đang dùng. */
  basePath?: string;
  ids?: number[];
}) {
  const [usage, setUsage] = useState<{ used: number; items: CatalogUsageItem[]; notes: string[]; blocked: boolean } | null>(null);
  useEffect(() => {
    const segment = (basePath ?? "").replace(/^\//, "").split("/")[0];
    const list = (ids ?? []).filter((x) => Number.isFinite(x)).slice(0, 50);
    if (!segment || !list.length) return;
    let cancelled = false;
    Promise.all(
      list.map((id) =>
        api
          .get(`/catalog-usage/${segment}/${id}`)
          .then((r) => ({ usages: (r.data?.data?.usages ?? []) as CatalogUsageItem[], note: (r.data?.data?.note ?? "") as string, blocked: !!r.data?.data?.blocked }))
          .catch(() => ({ usages: [] as CatalogUsageItem[], note: "", blocked: false })),
      ),
    ).then((all) => {
      if (cancelled) return;
      const sum = new Map<string, number>();
      const notes = new Set<string>();
      let used = 0;
      let blocked = false;
      for (const { usages: u, note, blocked: b } of all) {
        if (u.length) used++;
        if (note) notes.add(note);
        if (b) blocked = true;
        for (const x of u) sum.set(x.label, (sum.get(x.label) ?? 0) + x.count);
      }
      setUsage({ used, items: [...sum.entries()].map(([l, c]) => ({ label: l, count: c })), notes: [...notes], blocked });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [basePath, (ids ?? []).join(",")]);

  const inUse = (usage?.used ?? 0) > 0;
  return (
    <Shell
      title="Xác nhận xóa"
      description={
        inUse && usage?.notes.length
          ? "Xe được xóa hẳn khỏi danh mục khi chưa có phiếu / chuyến thật nào dùng."
          : inUse
          ? "Mục đang được dùng sẽ được ẩn khỏi danh mục và các ô chọn, còn ở các nơi đang dùng thì dữ liệu giữ nguyên như cũ (lưu vết) — không mất dữ liệu."
          : "Hành động này sẽ xóa bản ghi khỏi danh mục và không thể hoàn tác."
      }
      small
      danger
      confirmLabel="Xóa"
      busy={busy}
      onClose={onClose}
      onConfirm={onConfirm}
    >
      <p style={{ lineHeight: 1.7, margin: 0 }}>
        Bạn có chắc muốn xóa <strong className="danger-text">{count} bản ghi</strong>
        {count === 1 && label ? ` (${label})` : ""}?
      </p>
      {basePath && ids?.length ? (
        usage === null ? (
          <p style={{ margin: "8px 0 0", color: "#64748b" }}>Đang kiểm tra nơi đang sử dụng…</p>
        ) : inUse ? (
          <div style={{ marginTop: 8 }}>
            <div style={{ fontWeight: 600 }}>
              {count > 1 ? `${usage.used}/${count} bản ghi đang được sử dụng ở:` : "Đang được sử dụng ở:"}
            </div>
            <ul style={{ margin: "4px 0 0 18px", lineHeight: 1.6 }}>
              {usage.items.map((u) => (
                <li key={u.label}>
                  {u.label}: <strong>{u.count.toLocaleString("vi-VN")}</strong> dòng
                </li>
              ))}
            </ul>
            {usage.notes.map((n) => (
              <p key={n} style={{ margin: "8px 0 0", fontWeight: 600, color: usage.blocked ? "#b91c1c" : "#92400e" }}>
                {n}
              </p>
            ))}
          </div>
        ) : (
          <p style={{ margin: "8px 0 0", color: "#64748b" }}>Không có nơi nào đang sử dụng — sẽ xóa hẳn.</p>
        )
      ) : null}
    </Shell>
  );
}

/**
 * Cửa sổ Thêm mới / Chỉnh sửa / Sao chép theo thiết kế — CÙNG MỘT biểu mẫu dạng bảng nhiều dòng (nút "Thêm dòng"):
 *  - Thêm mới: 1 dòng trống, thêm bao nhiêu dòng tuỳ ý rồi lưu một lần qua `/bulk`.
 *  - Chỉnh sửa: nạp sẵn các bản ghi đã chọn (dòng có `__id` → cập nhật), có thể thêm dòng mới (→ tạo mới) trong cùng lần lưu.
 *  - Sao chép: nạp nội dung các bản ghi nguồn, TRỐNG các trường mã để nhập mã mới (→ tạo mới).
 */
export function CatalogDesignModal({
  config,
  records,
  copyFrom,
  onClose,
  onSaved,
}: {
  config: CatalogConfig;
  /** các bản ghi đang sửa; không có = thêm mới */
  records?: Record<string, unknown>[] | null;
  copyFrom?: Record<string, unknown>[] | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const service = useMemo(() => createCatalogService(config.basePath), [config.basePath]);
  // `derived` = ô chỉ đọc kéo theo ô khác: vẫn hiện trong bảng nhập (xem types.ts); các cột chỉ đọc khác thì không
  const fields = useMemo(() => config.fields.filter((f) => (!f.readOnly || f.derived || f.computed || f.formView) && !f.formHidden), [config.fields]);
  const isEdit = !!records?.length;
  /** Trường nhập chung ở trên bảng (config.commonKeys) — chỉ khi Thêm mới thuần; Sửa/Sao chép giữ cột như cũ. */
  const commonKeys = useMemo(() => (records?.length || copyFrom?.length ? [] : config.commonKeys ?? []), [records, copyFrom, config.commonKeys]);
  const commonFields = useMemo(() => fields.filter((f) => commonKeys.includes(f.key)), [fields, commonKeys]);
  const gridFields = useMemo(() => fields.filter((f) => !commonKeys.includes(f.key)), [fields, commonKeys]);
  /** cột định danh chỉ đọc (mã/tên thiết bị...) để người dùng biết đang sửa bản ghi nào khi các cột đó không cho sửa */
  const identFields = useMemo(
    () => {
      const hidden = config.fields.filter((f) => f.formHidden);
      return hidden.length ? [...hidden, ...config.fields.filter((f) => f.readOnly).slice(0, 1)] : [];
    },
    [config.fields],
  );
  const codeField = config.uniqueCodeKey === null ? undefined : config.uniqueCodeKey ?? fields[0]?.key;

  const fromRecord = (src: Record<string, unknown>): Row => ({
    ...(Object.fromEntries(fields.map((f) => [f.key, String(src[f.key] ?? "")])) as Row),
    __id: String(src.id ?? ""),
    __ident: identFields.map((f) => String(src[f.key] ?? "")).filter(Boolean).join(" — "),
    __k: newRowKey(),
  });
  /** Trường "mã" của bản ghi (để trống khi Sao chép, người dùng điền mã mới). */
  const isCodeField = (f: CatalogField) => f.key === codeField || /code$/i.test(f.key) || /^mã(\s|$)/i.test(f.label);
  const fromCopy = (src: Record<string, unknown>): Row => {
    const row = fromRecord(src);
    row.__id = "";
    fields.forEach((f) => {
      if (isCodeField(f)) row[f.key] = "";
    });
    return row;
  };
  const [rows, setRows] = useState<Row[]>(() =>
    records?.length ? records.map(fromRecord) : copyFrom?.length ? copyFrom.map(fromCopy) : [emptyRow(fields)],
  );
  // Nháp bản nhập dở (chỉ khi Thêm mới thuần: không phải Sửa / Sao chép) — xem lib/useDraft.tsx
  // Sửa: nháp theo đúng tập bản ghi đang sửa, chỉ lưu khi đã khác bản gốc; nút "Bản nháp" ở góc phải mở lại đúng màn này.
  const editIds = isEdit ? records!.map((r) => String(r.id ?? "")).filter(Boolean).sort().join(",") : "";
  const unchangedEdit = (v: Row[]) => {
    const base = records!.map(fromRecord);
    return v.length === base.length && v.every((r, i) => fields.every((f) => (r[f.key] ?? "") === (base[i][f.key] ?? "")));
  };
  const draft = useDraft<Row[]>(
    isEdit ? `catalog:${config.basePath}:edit:${editIds}` : `catalog:${config.basePath}`,
    rows,
    !copyFrom?.length && (isEdit ? !!editIds : config.canCreate !== false),
    (v) => (isEdit ? unchangedEdit(v) : rowsAllBlank(v)),
    { title: `${isEdit ? "Chỉnh sửa" : "Thêm mới"} ${config.title}`, recordId: isEdit ? editIds : undefined },
    (d) => d.length && setRows(d.map((r) => ({ ...emptyRow(fields), ...r, __k: newRowKey() }))),
  );
  // Kéo thả đổi vị trí dòng (setRows ổn định)
  const dnd = useRowDnD((f, t) => setRows((prev) => moveItem(prev, f, t)));
  const { focusedRow, onFocusCapture } = useFocusedRow();
  const [options, setOptions] = useState<Record<string, Opt[]>>(() =>
    Object.fromEntries(config.fields.filter((f) => f.options).map((f) => [f.key, f.options as Opt[]])),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  // 2026-12-05 (chủ dự án: "tương tự các UI tạo mới khác cũng báo thế này nhé"): mẫu báo lỗi theo dòng dùng chung (FlatRowErrors)
  const rowErrors = useFlatRowErrors();
  const tableWrapRef = useRef<HTMLDivElement>(null);
  const rowIdOf = (row: Row, i: number) => row.__k || `i${i}`;
  // 2026-12-08 (chủ dự án: "thêm lọc như ở bảng vào trong các ô nhập liệu"): phễu lọc kiểu Excel ở tiêu đề cột — chỉ ẨN dòng, Lưu vẫn
  // lưu tất cả; ô chọn danh mục lọc theo chữ hiển thị "mã - tên"
  const cellText = (row: Row, _i: number, key: string): string => {
    const v = (row[key] ?? "").trim();
    const f = fields.find((x) => x.key === key);
    if (f?.type === "checkbox") return v ? "Có" : "Không";
    const o = options[key]?.find((x) => x.value === v);
    return o ? o.label : v;
  };
  const rowFilter = useFlatRowFilter(rows, cellText, rowIdOf);
  /** Tới dòng lỗi — dòng đang bị lọc ẩn thì bỏ lọc trước. */
  const jumpTo = (id: string) => {
    if (rowFilter.hidden.has(id)) {
      rowFilter.clear();
      setTimeout(() => jumpToRowEl(tableWrapRef.current, id), 50);
    } else jumpToRowEl(tableWrapRef.current, id);
  };

  /**
   * 2026-12-07 (chủ dự án: "check các danh mục, mã nào báo trùng thì báo đỏ cho tôi dễ tìm"): mã ĐÃ CÓ trong danh mục → tô đỏ
   * đúng dòng ngay khi nhập (trước chỉ hiện 1 dòng chữ "đã tồn tại: X" cuối hộp, phải tự dò trong hàng chục dòng).
   * Chỉ áp cho cột MÃ thật (uniqueCodeKey khai rõ, hoặc cột tên "mã…"/key "…code") — máy chủ so khớp đúng chuỗi.
   */
  const codeFieldDef = fields.find((f) => f.key === codeField);
  const checkExisting = !!codeFieldDef && (!!config.uniqueCodeKey || isCodeField(codeFieldDef));
  const [existingCodes, setExistingCodes] = useState<Map<string, string>>(() => new Map()); // mã → id bản ghi
  useEffect(() => {
    if (!checkExisting || !codeField) return;
    let alive = true;
    (async () => {
      const map = new Map<string, string>();
      try {
        for (let page = 0; page < 20; page++) {
          const res = await service.getAll({ page, size: 2000 });
          for (const r of res.content as Record<string, unknown>[]) {
            const c = String(r[codeField] ?? "").trim();
            if (c) map.set(c, String(r.id ?? ""));
          }
          if (res.last || !res.content.length) break;
        }
      } catch {
        return; // không tải được → vẫn còn kiểm của máy chủ khi Xác nhận
      }
      if (alive) setExistingCodes(map);
    })();
    return () => {
      alive = false;
    };
  }, [checkExisting, codeField, service]);
  /** mã máy chủ vừa báo "đã tồn tại" (phòng khi danh sách tải trước chưa có — người khác vừa thêm) */
  const [serverTaken, setServerTaken] = useState<Set<string>>(() => new Set());

  // nguồn cho các ô chọn (danh mục khác theo id, hoặc danh sách chuỗi)
  const loadOptions = useCallback(() => {
    fields
      .filter((f) => f.type === "select")
      .forEach(async (f) => {
        try {
          if (f.optionsPath) {
            const res = await api.get(f.optionsPath, { params: { size: 500, ...(f.optionsParams ?? {}) } });
            const list = (res.data?.data?.content ?? res.data?.data ?? res.data?.result ?? []) as { id: number; code?: string; name: string }[];
            // hiện "mã - tên", khớp khi dán/nhập theo MÃ (xem design/refLookup.ts)
            setOptions((p) => ({ ...p, [f.key]: toRefOptions(list) }));
          } else if (f.optionsFrom) {
            const list = await service.options(f.optionsFrom);
            setOptions((p) => ({ ...p, [f.key]: list.map((v) => ({ value: v, label: v })) }));
          }
        } catch {
          setOptions((p) => ({ ...p, [f.key]: [] }));
        }
      });
  }, [fields, service]);
  useEffect(() => {
    loadOptions();
  }, [loadOptions]);

  // nguồn cho các ô chọn NHIỀU giá trị (Chủng loại xe / Chủng loại hàng / Số xe)
  const [multiOptions, setMultiOptions] = useState<Record<string, string[]>>({});
  // giá trị → nhãn "mã - tên" (+ mã cho thẻ đã chọn) của từng nguồn — xem MultiPickCell.info
  const [multiInfo, setMultiInfo] = useState<Record<string, Record<string, PickInfo>>>({});
  useEffect(() => {
    const listOf = (res: { data?: { data?: { content?: unknown[] } | unknown[] } }): Record<string, unknown>[] => {
      const d = res.data?.data;
      return ((Array.isArray(d) ? d : d?.content) ?? []) as Record<string, unknown>[];
    };
    const uniqueSorted = (xs: string[]) => Array.from(new Set(xs.map((s) => s.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b));
    const sources = new Set(fields.map((f) => f.multiSource).filter(Boolean));
    sources.forEach(async (src) => {
      try {
        let values: string[] = [];
        let items: Record<string, unknown>[] = [];
        // giá trị lưu: MÃ (Chủng loại xe, Số xe) hoặc TÊN (Chủng loại hàng) — giữ nguyên như cũ
        let valueKey: "code" | "name" = "code";
        if (src === "vehicleTypes") {
          // 2026-12-21 (chủ dự án: "bạn lấy theo Chủng loại xe (NL) cho tôi thôi"): ô chọn Chủng loại xe chỉ liệt kê danh mục Chủng loại xe (NL)
          items = listOf(await api.get("/vehicle-fuel-classes", { params: { size: 500 } }));
        } else if (src === "vehicleKinds") {
          // Hệ số Than (CN-NK): Chủng loại xe thường (danh mục /vehicle-types), KHÔNG phải Chủng loại xe (NL)
          items = listOf(await api.get("/vehicle-types", { params: { size: 2000 } }));
        } else if (src === "vehicleRanks") {
          // Hệ số theo hạng xe: chọn nhiều hạng xe/máy (giá trị lưu là MÃ hạng)
          items = listOf(await api.get("/vehicle-ranks", { params: { size: 500 } }));
        } else if (src === "cargoTypes") {
          items = listOf(await api.get("/cargo-types", { params: { size: 1000 } }));
          valueKey = "name";
        } else if (src === "vehicles") {
          items = listOf(await api.get("/devices", { params: { categoryGroup: "XE", size: 1000 } }));
        } else if (src === "months") {
          // Hệ số theo mùa: 12 tháng trong năm (giá trị lưu là số tháng), giữ thứ tự 1 → 12
          const monthItems = Array.from({ length: 12 }, (_, i) => ({ code: String(i + 1), name: `Tháng ${i + 1}` }));
          const info: Record<string, PickInfo> = {};
          monthItems.forEach((m) => (info[m.code] = { label: m.name, code: m.code }));
          setMultiOptions((p) => ({ ...p, months: monthItems.map((m) => m.code) }));
          setMultiInfo((p) => ({ ...p, months: info }));
          return;
        }
        values = items.map((x) => String(x[valueKey] ?? ""));
        const info: Record<string, PickInfo> = {};
        for (const x of items) {
          const v = String(x[valueKey] ?? "").trim();
          const code = String(x.code ?? "").trim();
          if (v && !info[v]) info[v] = { label: refLabel(code, String(x.name ?? "")) || v, ...(code ? { code } : null) };
        }
        setMultiOptions((p) => ({ ...p, [src as string]: uniqueSorted(values) }));
        setMultiInfo((p) => ({ ...p, [src as string]: info }));
      } catch {
        setMultiOptions((p) => ({ ...p, [src as string]: [] }));
      }
    });
  }, [fields]);

  /** Thêm các dòng từ Nhập liệu thông minh (ảnh/Excel) — cả khi Thêm mới lẫn Chỉnh sửa (dòng thêm là bản ghi mới); nếu bảng chỉ có một dòng trống chưa nhập gì thì thay luôn dòng đó. */
  const addQuickRows = (added: Row[]) =>
    setRows((prev) => {
      const untouched = !isEdit && prev.length === 1 && gridFields.every((f) => !(prev[0][f.key] ?? "").trim());
      const made = added.map((r) => {
        const x: Row = { ...emptyRow(fields), ...r, ...Object.fromEntries(commonKeys.map((k) => [k, prev[0]?.[k] ?? ""])), __k: newRowKey() };
        fields.forEach((f) => {
          if (f.enabledWhen && !isEnabled(x, f)) x[f.key] = ""; // ô bị khoá theo điều kiện thì không nhận giá trị dán
        });
        return x;
      });
      return untouched ? made : [...prev, ...made];
    });

  /** Lựa chọn đang chọn ở ô `key` của dòng (để ô khác lấy giá trị kéo theo / xét điều kiện). */
  const optionOf = (row: Row, key: string) => (options[key] ?? []).find((o) => o.value === row[key]);
  /** Ô có `enabledWhen`: dùng được khi nhãn lựa chọn ở ô điều kiện chứa chữ yêu cầu (không phân biệt hoa thường/dấu). */
  const isEnabled = (row: Row, f: CatalogField) =>
    !f.enabledWhen || normText(optionOf(row, f.enabledWhen.key)?.label ?? "").includes(normText(f.enabledWhen.labelIncludes));
  /** Giá trị hiện ở ô kéo theo: theo lựa chọn ở ô nguồn; chưa chọn thì giữ giá trị sẵn có của bản ghi (vd máy cũ đã có dung tích gầu). */
  const derivedValue = (row: Row, f: CatalogField) => {
    const d = f.derived;
    if (!d) return "";
    if (!d.parts.some((p) => row[p.fromKey])) return d.keepExisting ? (row[f.key] ?? "") : "";
    // nối giá trị của các lựa chọn nguồn (vd Chủng loại xe_Nhóm hạng xe); thiếu một nguồn thì để trống
    const vals = d.parts.map((p) => (row[p.fromKey] ? optionOf(row, p.fromKey)?.data?.[p.field] : undefined));
    if (vals.some((v) => v === null || v === undefined || v === "")) return "";
    return vals.map(String).join(d.sep ?? "_");
  };

  const setCell = (i: number, key: string, value: string) =>
    setRows((prev) => prev.map((r, idx) => (idx !== i && !commonKeys.includes(key) ? r : applyCell(r, key, value))));
  /** Dòng mới trống nhưng đã mang giá trị các trường nhập chung. */
  const blankRow = (): Row => ({ ...emptyRow(fields), ...Object.fromEntries(commonKeys.map((k) => [k, rows[0]?.[k] ?? ""])) });
  /** Gán một ô của dòng kèm các ô liên quan (dùng chung cho nhập tay và "Điền/Sao chép cả cột"). */
  const applyCell = (r: Row, key: string, value: string): Row => {
        const next: Row = { ...r, [key]: value };
        // đổi ô điều kiện làm ô phụ bị khoá → xoá giá trị ô phụ (và ô kéo theo nó)
        fields.forEach((f) => {
          if (f.enabledWhen?.key === key && !isEnabled(next, f) && next[f.key]) {
            next[f.key] = "";
            fields.forEach((d) => {
              if (d.derived?.parts.some((p) => p.fromKey === f.key)) next[d.key] = "";
            });
          }
        });
        // bỏ chọn ô nguồn → ô kéo theo cũng trống
        if (value === "") {
          fields.forEach((d) => {
            if (d.derived?.keepExisting && d.derived.parts.some((p) => p.fromKey === key)) next[d.key] = "";
          });
        }
        return next;
  };

  // Menu "⋯" ở tiêu đề cột: điền cả cột theo ô đang chọn / chép cả cột sang cột khác (qua `applyCell` để giữ các ô liên quan)
  const fillKind = (f: CatalogField) =>
    f.type === "select"
      ? `select:${f.optionsPath ?? ""}|${f.optionsFrom ?? ""}|${JSON.stringify(f.optionsParams ?? null)}|${f.optionsPath || f.optionsFrom ? "" : JSON.stringify(f.options ?? [])}`
      : f.type === "text" && f.multiSource
        ? `multi:${f.multiSource}`
        : f.type === "checkbox"
          ? `checkbox:${f.checkedValue ?? "true"}`
          : f.type === "date" || f.type === "monthRange"
            ? f.type
            : "text";
  /** Ô dùng được ở dòng này (ô bị khoá theo điều kiện thì bỏ qua khi điền/chép). */
  const writable = (r: Row, f: CatalogField) => !f.formView && (!f.enabledWhen || isEnabled(r, f));
  const fillColumn = (f: CatalogField) => {
    const src = pickSourceRow(rows, focusedRow.current, (r) => writable(r, f) && isFilled(r[f.key]) && !rowFilter.isHidden(r, rows.indexOf(r)));
    if (src < 0) return void toast.error(`Chưa có ô nào của cột "${f.label}" có giá trị để điền.`);
    const v = rows[src][f.key];
    setRows((prev) => prev.map((r, i) => (writable(r, f) && !rowFilter.isHidden(r, i) ? applyCell(r, f.key, v) : r))); // đang lọc: chỉ điền dòng đang hiện
    toast.success(`Đã điền cả cột "${f.label}" theo dòng ${src + 1}.`);
  };
  const copyColumn = (f: CatalogField, dstKey: string) => {
    const d = fields.find((x) => x.key === dstKey);
    if (!d) return;
    setRows((prev) => prev.map((r, i) => (writable(r, d) && !rowFilter.isHidden(r, i) ? applyCell(r, dstKey, r[f.key] ?? "") : r)));
    toast.success(`Đã chép cột "${f.label}" sang cột "${d.label}".`);
  };
  /** Chỉ hiện menu khi bảng nhập nhiều dòng (Thêm mới / Sao chép, hoặc Sửa nhiều bản ghi). */
  const showFillMenu = !isEdit || (records?.length ?? 0) > 1;
  /**
   * Sao chép NGANG (2026-12-10, chủ dự án: "chưa có nút sao chép dọc ngang"): nhân đôi một dòng (dòng mới ngay dưới, là bản ghi MỚI)
   * hoặc chép nội dung dòng sang các dòng khác theo số dòng. Ô kéo theo (derived) tự tính lại; ô bị khoá theo điều kiện bỏ qua.
   */
  const duplicateRow = (i: number) =>
    setRows((prev) => {
      const clone: Row = { ...prev[i], __k: newRowKey(), __id: "" };
      return [...prev.slice(0, i + 1), clone, ...prev.slice(i + 1)];
    });
  const copyRowTo = (i: number, spec: string) => {
    const parsed = parseRowSpec(spec, i + 1, rows.length);
    if (!parsed.ok) return void toast.error(parsed.error);
    const want = new Set(parsed.targets.filter((n) => n <= rows.length));
    if (want.size === 0) return void toast.error(`Bảng chỉ có ${rows.length} dòng.`);
    const src = rows[i];
    setRows((prev) =>
      prev.map((r, idx) => {
        if (!want.has(idx + 1)) return r;
        let next = r;
        for (const f of fields) if (!f.derived && !f.computed && !f.formView && writable(next, f)) next = applyCell(next, f.key, src[f.key] ?? "");
        return next;
      }),
    );
    toast.success(`Đã chép dòng ${i + 1} sang ${want.size} dòng.`);
  };
  const sttW = showFillMenu ? 104 : 76;

  const toPayload = (row: Row) => {
    const out: Record<string, unknown> = {};
    fields.forEach((f) => {
      if (f.derived || f.computed || f.formView) return; // ô chỉ đọc kéo theo / tính từ ô khác / chỉ xem: không gửi lên, backend tự suy ra
      const raw = (row[f.key] ?? "").trim();
      if (f.optionsPath) out[f.key] = raw === "" ? null : Number(raw);
      else if (f.type === "number") out[f.key] = raw === "" ? null : Number(raw.replace(",", "."));
      else if (f.type === "checkbox") out[f.key] = row[f.key] === (f.checkedValue ?? "true") ? (f.checkedValue ?? "true") : null;
      // ô chọn giá trị cố định (enum phía backend, vd Trạng thái) để trống → null; chuỗi rỗng "" làm backend không đọc được JSON
      else if (f.type === "select" && f.options && raw === "") out[f.key] = null;
      else out[f.key] = raw;
    });
    return { ...out, ...(config.fixedValues ?? {}) };
  };

  /**
   * 2026-12-05 (chủ dự án: "ghi dòng số: lỗi nhé", "tương tự các UI tạo mới khác cũng báo thế này nhé"): kiểm MỌI dòng, gom đủ lỗi
   * theo số dòng (STT) + cột. Ô bắt buộc để trống / khoảng tháng chọn dở = "thiếu" (chỉ báo khi Xác nhận); giá trị sai (không phải
   * số, mã trùng, mã trùng bản gốc) = báo ngay khi đang nhập.
   */
  const computeErrors = (taken: Set<string> = serverTaken): RowErrors[] => {
    const codeLabel = fields.find((f) => f.key === codeField)?.label ?? "Mã";
    const codes = codeField ? rows.map((r) => (r[codeField] ?? "").trim()) : [];
    const original = new Set(
      codeField && copyFrom?.length ? copyFrom.map((c) => String(c[codeField] ?? "").trim()).filter(Boolean) : [],
    );
    return rows
      .map((row, i): RowErrors => {
        const p: RowProblem[] = [];
        for (const f of fields) {
          const raw = (row[f.key] ?? "").trim();
          if (f.required && !raw) p.push({ keys: [f.key], msg: `thiếu ${f.label}` });
          else if (f.type === "monthRange" && raw && !isMonthRangeComplete(row[f.key]))
            p.push({ keys: [f.key], msg: `${f.label}: cần chọn đủ tháng/năm bắt đầu và kết thúc`, missing: true });
          else if (f.type === "number" && !f.derived && !f.computed && !f.formView && raw && Number.isNaN(Number(raw.replace(",", "."))))
            p.push({ keys: [f.key], msg: `${f.label}: «${raw}» không phải số` });
        }
        if (codeField && codes[i]) {
          const others = codes.map((c, j) => (j !== i && c === codes[i] ? j + 1 : 0)).filter(Boolean);
          if (others.length) p.push({ keys: [codeField], msg: `${codeLabel} "${codes[i]}" trùng với dòng ${others.join(", ")}` });
          // Sao chép = tạo bản MỚI: mã phải khác mã của bản gốc
          if (original.has(codes[i])) p.push({ keys: [codeField], msg: `${codeLabel} "${codes[i]}" trùng với bản gốc — nhập mã mới để tạo bản sao` });
          // đã có trong danh mục (trừ chính bản ghi đang sửa)
          else if (checkExisting) {
            const ownerId = existingCodes.get(codes[i]);
            const dupDb = ownerId !== undefined ? ownerId !== (row.__id || "") : taken.has(codes[i]);
            if (dupDb) p.push({ keys: [codeField], msg: `${codeLabel} "${codes[i]}" đã có trong danh mục` });
          }
        }
        return { id: rowIdOf(row, i), n: i + 1, where: "", problems: p };
      })
      .filter((e) => e.problems.length > 0);
  };

  // kiểm ngay khi nhập (300ms sau khi ngừng gõ) — trước lần Xác nhận đầu chỉ báo ô sai, chưa báo ô thiếu
  useEffect(() => {
    const t = setTimeout(() => rowErrors.live(computeErrors()), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, existingCodes]);

  const submit = async () => {
    const errs = computeErrors();
    rowErrors.submit(errs); // báo đủ (kể cả ô thiếu) + nháy đỏ
    if (errs.length) {
      setError(null);
      toast.error(
        errs.length === 1
          ? `Dòng ${errs[0].n}: ${errs[0].problems.map((p) => p.msg).join("; ")} — chưa lưu.`
          : `${errs.length} dòng có lỗi (dòng ${errs.slice(0, 5).map((e) => e.n).join(", ")}${errs.length > 5 ? ", …" : ""}) — chưa lưu.`,
      );
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const updates = rows.filter((r) => r.__id);
      const creates = rows.filter((r) => !r.__id);
      for (const r of updates) await service.update(Number(r.__id), toPayload(r));
      if (creates.length) await service.bulkCreate(creates.map(toPayload));
      const parts: string[] = [];
      if (updates.length) parts.push(`cập nhật ${updates.length}`);
      if (creates.length) parts.push(`${copyFrom?.length ? "sao chép" : "thêm"} ${creates.length}`);
      toast.success(`Đã ${parts.join(", ")} ${config.nounPhrase}.`);
      draft.clear();
      onSaved();
      onClose();
    } catch (e: unknown) {
      const res = (e as { response?: { status?: number; data?: { message?: string } } }).response;
      // 2026-12-01: nói rõ lý do (trước luôn là "Kiểm tra lại dữ liệu" kể cả khi thiếu quyền → chủ dự án tưởng sai dữ liệu)
      const byStatus =
        res?.status === 403
          ? `Tài khoản không có quyền ${rows.some((r) => r.__id) ? "sửa" : "thêm"} danh mục này — cần bật quyền ở Phân quyền (Chức vụ / Tài khoản).`
          : res?.status === 401
            ? "Phiên đăng nhập đã hết hạn — tải lại trang rồi thử lại."
            : !res || (res.status ?? 0) >= 502
              ? "Không kết nối được máy chủ (có thể đang khởi động lại) — thử lại sau ít giây."
              : null;
      setError(res?.data?.message || byStatus || "Lưu thất bại. Kiểm tra lại dữ liệu.");
      // máy chủ báo "…đã tồn tại: <mã>" → tô đỏ đúng dòng có mã đó (2026-12-07)
      const taken = /đã tồn tại:\s*(.+?)\s*$/.exec(res?.data?.message ?? "")?.[1];
      if (taken && codeField) {
        const next = new Set(serverTaken).add(taken);
        setServerTaken(next);
        const errs = computeErrors(next);
        rowErrors.submit(errs);
        const hit = errs.find((er) => er.problems.some((p) => p.msg.includes(`"${taken}"`)));
        if (hit) jumpTo(hit.id);
      }
      // có thể đã lưu một phần (cập nhật xong, tạo mới lỗi) → làm mới danh sách phía sau
      onSaved();
    } finally {
      setBusy(false);
    }
  };

  const control = (row: Row, i: number, f: CatalogField) => {
    const id = `m-${f.key}-${i}`;
    if (f.type === "checkbox") {
      const on = f.checkedValue ?? "true";
      return (
        <input
          id={id}
          className="checkbox"
          type="checkbox"
          checked={(row[f.key] ?? "").trim() !== ""}
          onChange={(e) => setCell(i, f.key, e.target.checked ? on : "")}
        />
      );
    }
    if (f.formView) {
      return <input id={id} className="field" readOnly tabIndex={-1} value={row[f.key] ?? ""} placeholder="Phần mềm tự tính" style={{ background: "#f1f5fa" }} />;
    }
    if (f.computed) {
      return <input id={id} className="field" readOnly tabIndex={-1} value={computedRatio(row, f.computed)} placeholder="Tự tính" style={{ background: "#f1f5fa" }} />;
    }
    if (f.derived) {
      return <input id={id} className="field" readOnly tabIndex={-1} value={derivedValue(row, f)} placeholder="Tự hiện theo lựa chọn bên cạnh" style={{ background: "#f1f5fa" }} />;
    }
    if (f.type === "select") {
      const enabled = isEnabled(row, f);
      return (
        <select
          id={id}
          className="field"
          value={row[f.key] ?? ""}
          disabled={!enabled}
          title={enabled ? undefined : "Chỉ chọn được khi Chủng loại máy là Máy xúc"}
          onChange={(e) => setCell(i, f.key, e.target.value)}
        >
          <option value="">{enabled ? (f.placeholder ?? `Chọn ${f.label}`) : "—"}</option>
          {/* 2026-12-05 (chủ dự án: "combo box hiện mã-tên để chọn, sau khi chọn thì hiện mã"): ô đóng hiện MÃ, danh sách tìm
              kiếm (lib/selectSearch) hiện "mã - tên" qua data-label; lựa chọn không có mã (giá trị cố định) hiện nhãn như cũ */}
          {(options[f.key] ?? []).map((o) => (
            <option key={o.value} value={o.value} data-label={o.label}>
              {o.code || o.label}
            </option>
          ))}
        </select>
      );
    }
    if (f.type === "monthRange") {
      const [from, to] = splitMonthRange(row[f.key] ?? "");
      // Dùng lại đúng ô chọn khoảng tháng của Mô hình / Tỷ trọng (một ô, bấm hai lần: tháng bắt đầu rồi tháng kết thúc).
      return (
        <div id={id}>
          <MonthRangePicker
            from={from ? `${from}-01` : ""}
            to={to ? `${to}-01` : ""}
            onChange={(a, b) => setCell(i, f.key, joinMonthRange(a.slice(0, 7), b.slice(0, 7)))}
          />
        </div>
      );
    }
    if (f.type === "text" && f.multiSource) {
      return (
        <MultiPickCell
          value={row[f.key] ?? ""}
          onChange={(v) => setCell(i, f.key, v)}
          options={multiOptions[f.multiSource] ?? []}
          info={multiInfo[f.multiSource]}
          placeholder={f.placeholder}
        />
      );
    }
    if (f.type === "date") {
      return (
        <DatePickerString
          allowClear
          value={String(row[f.key] ?? "")}
          onChange={(v) => setCell(i, f.key, v)}
          className="w-full"
          popoverClassName="z-[200]"
        />
      );
    }
    return (
      <input
        id={id}
        className="field"
        type={f.type === "number" ? "number" : "text"}
        step={f.type === "number" ? "any" : undefined}
        value={row[f.key] ?? ""}
        placeholder={f.placeholder}
        onChange={(e) => setCell(i, f.key, e.target.value)}
      />
    );
  };

  // Hiển thị bảng nhập: kéo cột, kiểu cột, chiều cao hàng (lưu theo từng danh mục) — độ rộng tối thiểu theo ô nhập
  const fieldCols = useMemo(() => gridFields.map((f) => ({ key: f.key, label: f.label + (f.required ? " *" : "") })), [gridFields]);
  const layout = useTableLayout(
    `popup:${config.basePath}:${config.title}`,
    fieldCols,
    [] as Row[],
    () => "",
    (k) => {
      const w = fields.find((f) => f.key === k)?.width?.match(/\[(\d+)px\]/)?.[1];
      return w ? Number(w) + 20 : 160;
    },
  );
  // 2026-12-09 (chủ dự án: ô "Hiển thị cột" cho mọi biểu tạo mới dạng lưới): chỉ cho ẩn cột KHÔNG bắt buộc và không phải cột mã
  // (định danh). Ẩn chỉ là không vẽ cột — dữ liệu đã nhập vẫn giữ, kiểm tra/lưu vẫn chạy trên mọi cột (`fields`).
  const hideableCols = useMemo(() => fieldCols.filter((c) => !fields.find((f) => f.key === c.key)?.required && c.key !== codeField), [fieldCols, fields, codeField]);
  const hideableKeys = useMemo(() => new Set(hideableCols.map((c) => c.key)), [hideableCols]);
  const visFields = useMemo(() => gridFields.filter((f) => !(hideableKeys.has(f.key) && layout.hidden.has(f.key))), [gridFields, hideableKeys, layout.hidden]);
  const visWidth = visFields.reduce((s, f) => s + layout.widthOf(f.key), 0);
  const title = isEdit ? `Chỉnh sửa ${config.nounPhrase}` : copyFrom?.length ? `Sao chép ${config.nounPhrase}` : `Thêm mới ${config.nounPhrase}`;
  const description = isEdit
    ? "Cập nhật các bản ghi đã chọn (không thêm/bớt dòng). Các trường có dấu * là bắt buộc."
    : copyFrom?.length
      ? "Nội dung được sao chép từ bản ghi đã chọn — chỉnh lại và nhập mã mới (không trùng bản gốc) để tạo bản mới. Các trường có dấu * là bắt buộc."
      : "Có thể thêm nhiều bản ghi cùng lúc. Các trường có dấu * là bắt buộc.";

  return (
    <>
    <Shell title={title} description={description} busy={busy} wide={fields.length > 6} onClose={onClose} onConfirm={submit}>
      {draft.pending && (
        <DraftBanner
          savedAt={draft.pending.savedAt}
          summary={`${draft.pending.data.length} dòng`}
          onRestore={() => {
            const d = draft.restore();
            if (d?.length) setRows(d.map((r) => ({ ...emptyRow(fields), ...r, __k: newRowKey() })));
            rowErrors.clear();
          }}
          onDiscard={draft.discard}
        />
      )}
      {/* Trường nhập chung (vd Thời gian): chọn MỘT lần ở đây, áp cho mọi dòng bên dưới và cho cả Nhập liệu thông minh */}
      {commonFields.length > 0 && (
        <div style={{ display: "flex", alignItems: "flex-end", gap: 16, marginBottom: 12, flexWrap: "wrap" }}>
          {commonFields.map((f) => (
            <div key={f.key} className="form-group" style={{ minWidth: 300, margin: 0 }}>
              <label>
                {f.label}
                {f.required ? " *" : ""}
              </label>
              {control(rows[0] ?? emptyRow(fields), 0, f)}
            </div>
          ))}
        </div>
      )}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
        {/* Chỉnh sửa = sửa dữ liệu ĐÃ CÓ, không thêm/bớt dòng */}
        {!isEdit && config.canCreate !== false && (
          <button className="btn add-row-btn" style={{ margin: 0 }} onClick={() => setRows((p) => [...p, blankRow()])}>
            <DIcon name="plus" /> Thêm dòng
          </button>
        )}
        {!isEdit && !copyFrom?.length && config.canCreate !== false && (
          <button className="btn" style={{ margin: 0 }} onClick={() => setQuickOpen(true)} title="Dán ảnh chụp bảng hoặc chọn file Excel để nhập nhanh nhiều dòng">
            Nhập liệu thông minh (Ảnh/Excel)
          </button>
        )}
        <TableLayoutButton layout={layout} columns={fieldCols} />
        {hideableCols.length > 0 && <ColumnToggleButton layout={layout} columns={hideableCols} />}
        <FlatFilterStatus filter={rowFilter} total={rows.length} />
      </div>
      {/* 2026-12-05 (chủ dự án: "ghi dòng số: lỗi nhé"): khung lỗi theo dòng ngay trên bảng — bấm một dòng lỗi để tới dòng đó */}
      <div style={{ marginBottom: rowErrors.list.length ? 8 : 0 }}>
        <FlatErrorPanel errors={rowErrors} onJump={jumpTo} />
      </div>
      <div ref={tableWrapRef} className="modal-table-scroll entry-clean-wrap" style={{ overflow: "auto", maxHeight: "calc(100vh - 330px)" }}>
        <table
          className={`entry-table entry-clean ${layout.tableClass}`}
          style={{ tableLayout: "fixed", width: sttW + (identFields.length > 0 ? 230 : 0) + visWidth + 43, minWidth: 0 }}
        >
          <colgroup>
            <col style={{ width: sttW }} />
            {/* 2026-12-05 (chủ dự án: "đưa icon xóa/sao chép lên đầu dòng nhé"): cột nút xoá dòng ngay sau STT */}
            <col style={{ width: 43 }} />
            {identFields.length > 0 && <col style={{ width: 230 }} />}
            {visFields.map((f) => (
              <col key={f.key} style={{ width: layout.widthOf(f.key) }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th>STT</th>
              <th />
              {identFields.length > 0 && <th>{identFields.map((f) => f.label).join(" / ")}</th>}
              {visFields.map((f) => (
                <th key={f.key} style={{ position: "relative" }}>
                  <ThHead label={<>{f.label}{f.required ? " *" : ""}</>}>
                  <FlatFilterButton filter={rowFilter} colKey={f.key} title={f.label} container={tableWrapRef} />
                  {showFillMenu && !f.derived && !f.computed && !f.formView && (
                    <ColumnFillMenu
                      label={f.label}
                      onFill={() => fillColumn(f)}
                      copyTargets={visFields
                        .filter((x) => x.key !== f.key && !x.derived && !x.computed && !x.formView && fillKind(x) === fillKind(f))
                        .map((x) => ({ key: x.key, label: x.label }))}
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
            {rows.map((row, i) => {
              const rid = rowIdOf(row, i);
              if (rowFilter.isHidden(row, i)) return null;
              const sp = rowErrors.sttProps(rid);
              return (
              <tr key={rid} data-row-id={rid} data-r={i} {...dnd.rowProps(i)}>
                <td {...sp} style={{ textAlign: "center", paddingTop: 9, ...sp.style }}>
                  <div className="entry-stt" style={{ justifyContent: "center" }}>
                    <span className="dnd-handle" {...dnd.handleProps(i)} title="Kéo để đổi vị trí" aria-label="Kéo để đổi vị trí">
                      <DIcon name="grip" />
                    </span>
                    <span className="entry-stt-no">{i + 1}</span>
                    {showFillMenu && <RowCopyMenu rowNo={i + 1} onDuplicate={isEdit ? undefined : () => duplicateRow(i)} onCopyTo={(spec) => copyRowTo(i, spec)} />}
                  </div>
                </td>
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
                {identFields.length > 0 && (
                  <td style={{ paddingTop: 15, whiteSpace: "nowrap", fontWeight: 700, color: "#1a4f9d" }}>{row.__ident || "—"}</td>
                )}
                {visFields.map((f) => {
                  const ep = rowErrors.cellProps(rid, f.key);
                  // nền đỏ nhạt đặt inline: CSS .entry-clean tô nền hàng chẵn đè lớp bg-red-100
                  return (
                    <td key={f.key} {...ep} style={{ ...ep.style }}>
                      {control(row, i, f)}
                    </td>
                  );
                })}
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {error && <div className="form-error">{error}</div>}
    </Shell>
    {quickOpen && (
      <CatalogQuickImportDialog
        fields={gridFields.filter((f) => !f.derived && !f.computed && !f.formView)}
        options={options}
        nounPhrase={config.nounPhrase}
        codeField={codeField}
        onAdd={addQuickRows}
        onClose={() => setQuickOpen(false)}
        onOptionsChanged={loadOptions}
      />
    )}
    </>
  );
}
