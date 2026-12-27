import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { ThHead } from "@/components/table/ThHead";
import { RowCopyMenu } from "@/components/table/RowCopyMenu";
import { parseRowSpec } from "@/lib/rowCopy";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { refLabel, refOptionProps } from "../design/refLookup";
import DIcon from "../design/DIcon";
import { moveItem, useRowDnD } from "../design/useRowDnD";
import { DraftBanner, useDraft } from "@/lib/useDraft";
import { ColumnFillMenu } from "@/components/table/ColumnFillMenu";
import { isFilled, pickSourceRow, useFocusedRow } from "@/lib/columnFill";
import { ColResizer, ColumnToggleButton, TableLayoutButton, useTableLayout, type LayoutColumn } from "../design/tableLayout";
import { CatalogQuickImportDialog } from "../CatalogQuickImportDialog";
import type { CatalogField } from "../types";
import { FlatErrorPanel, jumpToRowEl, useFlatRowErrors } from "@/modules/dataentry/components/FlatRowErrors";
import { FlatFilterButton, FlatFilterStatus, useFlatRowFilter } from "@/modules/dataentry/components/FlatRowFilter";
import type { RowErrors, RowProblem } from "@/modules/dataentry/shared/flatRowErrors";
import "@/styles/catalog-design.css";
import api from "@/config/api.config";
import { versionLabelOf } from "../vehicleoutput/VehicleOutputYearTable";
import { matrixService, type MatrixCellUpsert, type MatrixGrid } from "../matrix/matrixService";
import {
  AREA_GROUPS,
  FUEL_ADJUST_CLASSIFICATIONS,
  MONTH_COUNT,
  YEARLY_COL_LABEL,
  averageOf,
  classificationKeyOf,
  expandRowKeys,
  monthColumnKeyOf,
  rowKeyOf,
  yearlyColumnKeyOf,
  type AreaGroup,
  type FuelAdjustClassification,
} from "./fuelAdjustKeys";

const CODE = "HS_DIEU_CHINH_NLDM";

/** Cột của bảng nhập (cho nút Hiển thị cột / Hiển thị bảng): Chủng loại xe, Chất lượng, Phân loại, rồi MỖI nhóm khu vực chọn một khối "Hệ số" = HSNL điều chỉnh (năm) + Tháng 1–12 (giống bảng xem). */
const FA_KEY_COLS = ["vehicle", "rank", "cls"];
const faKey = (a: AreaGroup, k: string) => `${a}.${k}`;
const faAreaKeys = (a: AreaGroup): string[] => [faKey(a, "yearly"), ...Array.from({ length: MONTH_COUNT }, (_, i) => faKey(a, `m${i + 1}`))];
const faColsFor = (areas: AreaGroup[]): LayoutColumn[] => {
  const multi = areas.length > 1;
  return [
    { key: "vehicle", label: "Chủng loại xe" },
    { key: "rank", label: "Chất lượng" },
    { key: "cls", label: "Phân loại" },
    ...areas.flatMap((a) => [
      { key: faKey(a, "yearly"), label: multi ? `${YEARLY_COL_LABEL} — ${a}` : YEARLY_COL_LABEL },
      ...Array.from({ length: MONTH_COUNT }, (_, i): LayoutColumn => ({ key: faKey(a, `m${i + 1}`), label: multi ? `Tháng ${i + 1} — ${a}` : `Tháng ${i + 1}` })),
    ]),
  ];
};
/** Nhãn ngắn ở tiêu đề cột (đã nằm dưới tiêu đề khối "Hệ số - CS|KC"). */
const faShortLabel = (key: string): string => {
  const k = key.split(".").pop() ?? key;
  if (k === "yearly") return YEARLY_COL_LABEL;
  const m = /^m(\d+)$/.exec(k);
  return m ? `Tháng ${m[1]}` : "";
};
const FA_FLOOR: Record<string, number> = { vehicle: 170, rank: 110, cls: 130, yearly: 150 };

/** Ô chọn xổ xuống có tick (chọn nhiều nhóm khu vực); luôn giữ lại ít nhất một nhóm. */
function AreaMultiSelect({ value, onChange }: { value: AreaGroup[]; onChange: (v: AreaGroup[]) => void }) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const toggle = (a: AreaGroup) => {
    const next = value.includes(a) ? value.filter((x) => x !== a) : [...value, a];
    if (next.length > 0) onChange(AREA_GROUPS.map((g) => g.value).filter((g) => next.includes(g)));
  };
  return (
    <div ref={boxRef} style={{ position: "relative" }}>
      <button
        type="button"
        className="field"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, textAlign: "left", cursor: "pointer" }}
      >
        <span>{value.join(", ")}</span>
        <DIcon name="chevron-down" />
      </button>
      {open && (
        <div
          role="listbox"
          style={{ position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 60, background: "#fff", border: "1px solid #c2d3ea", borderRadius: 7, boxShadow: "0 8px 22px rgba(8,40,100,.18)", padding: 4 }}
        >
          {AREA_GROUPS.map((a) => (
            <label key={a.value} style={{ display: "flex", alignItems: "center", gap: 9, padding: "8px 10px", cursor: "pointer", margin: 0, fontWeight: 600, borderRadius: 5 }}>
              <input type="checkbox" checked={value.includes(a.value)} onChange={() => toggle(a.value)} />
              {a.label}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

interface VehicleFuelClassOption {
  id: number;
  code: string;
  name: string;
}

/** Chất lượng xe: chỉ chọn A, B hoặc C (khoá dòng lấy đúng chữ cái này — LEFT(mã, 1)). */
const QUALITY_OPTIONS = ["A", "B", "C"];

/** Hệ số 12 tháng của từng nhóm khu vực — nhập cả hai nhóm trong cùng một lượt, bảng chỉ hiện nhóm đang chọn. */
type MonthsByArea = Record<AreaGroup, string[]>;

interface Row {
  id: number;
  vehicleCode: string;
  rankCode: string;
  classification: FuelAdjustClassification | "";
  months: MonthsByArea;
  /** Dòng đã có nhưng khoá không theo quy ước <xe>_<chữ đầu hạng>_<DAT|Than> — giữ nguyên khoá, không cho đổi. */
  rawKey?: string;
}

export type FuelAdjustModalMode = "create" | "editYear" | "copyYear";

const currentYear = new Date().getFullYear();
const YEAR_OPTIONS = Array.from({ length: 7 }, (_, i) => currentYear - 3 + i);

const emptyMonths = (): string[] => Array.from({ length: MONTH_COUNT }, () => "");
const emptyByArea = (): MonthsByArea => ({ CS: emptyMonths(), KC: emptyMonths() });

/** Tách khoá dòng `<xe>_<chữ đầu hạng>_<DAT|Than>` về từng thành phần; null nếu không theo quy ước. */
const parseRowKey = (key: string): { vehicleCode: string; rankCode: string; classification: FuelAdjustClassification } | null => {
  const m = /^(.*)_([^_]*)_([^_]+)$/.exec(key);
  return m ? { vehicleCode: m[1], rankCode: m[2], classification: m[3] } : null;
};

/**
 * Modal "Thêm mới / Sửa / Sao chép HS điều chỉnh NLDM" — bespoke cho danh mục HS điều chỉnh NLĐM (HS_DIEU_CHINH_NLDM), một trong các lưới dùng
 * chung (`MatrixDefinition`/`MatrixCell` qua `matrixService`, giống Năng suất xe): mỗi năm một phiên bản lưới. Chọn Năm, sau đó nhập hệ số cho từng
 * dòng (Chủng loại xe (NL) + Hạng + Phân loại) × 12 tháng — cột "HSNL điều chỉnh" tự tính TRUNG BÌNH 12 tháng, cập nhật ngay khi gõ.
 *
 * <p>Khoá cột mang cả THÁNG lẫn nhóm khu vực ({@code T6.CS}) theo QĐ-12: ô "Nhóm khu vực" chỉ đổi nhóm đang HIỆN trong bảng; hệ số của cả hai nhóm
 * (CS, KC) đã nhập đều được lưu cùng một lượt khi bấm Xác nhận.
 *  - {@code create}: tạo mới cho một năm (đã có phiên bản của năm đó thì ghi bổ sung vào phiên bản ấy).
 *  - {@code editYear}: sửa CẢ bảng của phiên bản (`versions`; có nhiều phiên bản trong năm thì chọn ở ô Phiên bản).
 *  - {@code copyYear}: nạp bảng của năm nguồn rồi lưu sang năm khác (tạo phiên bản mới).
 */
export function FuelAdjustAddModal({
  open,
  mode = "create",
  versions: sourceVersions,
  onClose,
  onSaved,
}: {
  open: boolean;
  mode?: FuelAdjustModalMode;
  /** Các phiên bản (đủ lưới) của năm nguồn — dùng cho editYear / copyYear. */
  versions?: MatrixGrid[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const queryClient = useQueryClient();
  const [year, setYear] = useState(currentYear);
  const [versionId, setVersionId] = useState<number | null>(null);
  const [areaGroups, setAreaGroups] = useState<AreaGroup[]>(["CS"]);
  const [rows, setRows] = useState<Row[]>([]);
  // Kéo thả đổi vị trí dòng (setRows ổn định nên gọi hook ở đây, trước early return)
  const dnd = useRowDnD((f, t) => setRows((prev) => moveItem(prev, f, t)));
  // Menu "⋯" ở tiêu đề cột: điền cả cột theo ô đang chọn / chép cả cột sang cột khác
  const { focusedRow, onFocusCapture } = useFocusedRow();
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 2026-12-05 (chủ dự án: "tương tự các UI tạo mới khác cũng báo thế này nhé"): mẫu báo lỗi theo dòng dùng chung (FlatRowErrors);
  // khoá dòng = `id` sẵn có (cố định khi sửa / kéo thả)
  const rowErrors = useFlatRowErrors();
  const tableWrapRef = useRef<HTMLDivElement>(null);

  const idRef = useRef(0);
  const nextId = () => ++idRef.current;
  const blankRow = (): Row => ({ id: nextId(), vehicleCode: "", rankCode: "", classification: "", months: emptyByArea() });

  /** Nạp bảng của một phiên bản vào các dòng của modal. */
  const loadGrid = (g: MatrixGrid) => {
    const list = [...g.rows].sort((a, b) => a.sortOrder - b.sortOrder).map((r): Row => {
      const p = parseRowKey(r.key);
      const months = emptyByArea();
      AREA_GROUPS.forEach(({ value: a }) =>
        months[a].forEach((_, i) => {
          const v = g.cells?.[r.key]?.[monthColumnKeyOf(i + 1, a)];
          if (v != null) months[a][i] = String(v);
        }),
      );
      return p ? { id: nextId(), ...p, months } : { id: nextId(), vehicleCode: "", rankCode: "", classification: "", months, rawKey: r.key };
    });
    setRows(list.length ? list : [blankRow()]);
    const detected = AREA_GROUPS.map((a) => a.value).filter((a) => g.cols.some((c) => c.key.endsWith(`.${a}`)));
    setAreaGroups(detected.length ? detected : ["CS"]);
  };

  useEffect(() => {
    if (!open) return;
    setError(null);
    rowErrors.clear();
    setAreaGroups(["CS"]);
    if (mode !== "create" && sourceVersions && sourceVersions.length > 0) {
      const first = sourceVersions[0];
      setVersionId(first.versionId);
      loadGrid(first);
      const y = Number((first.effectiveFrom ?? "").slice(0, 4)) || currentYear;
      setYear(mode === "copyYear" ? y + 1 : y);
    } else {
      setVersionId(null);
      setYear(currentYear);
      setRows([blankRow()]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Phân loại: trỏ vào DANH MỤC PHÂN LOẠI (mã DAT/THAN quy về DAT/Than như công thức AD5 và engine tra khoá)
  const { data: classOptionsRaw = [] } = useQuery({
    queryKey: ["classifications-options"],
    queryFn: async () => {
      const res = await api.get("/classifications", { params: { size: 500 } });
      return (res.data?.data?.content ?? res.data?.data ?? []) as { id: number; code: string; name: string }[];
    },
    enabled: open,
  });

  const { data: vehicles = [] } = useQuery({
    queryKey: ["vehicle-fuel-classes-options"],
    queryFn: async () => {
      const res = await api.get("/vehicle-fuel-classes", { params: { size: 500 } });
      return (res.data?.data?.content ?? res.data?.data ?? []) as VehicleFuelClassOption[];
    },
    enabled: open,
  });

  // Không nạp danh mục "Phân loại" và "Khu vực xúc" ở đây: Phân loại là giá
  // trị TỰ SUY DAT/Than (QĐ-10), còn khu vực chỉ vào khoá dưới dạng NHÓM
  // CS/KC (QĐ-13) — chọn từng khu vực cụ thể sẽ sinh cột sai.

  const { data: allVersions = [] } = useQuery({
    queryKey: ["matrix-versions", CODE],
    queryFn: () => matrixService.versions(CODE),
    enabled: open,
  });

  // Hiển thị bảng do người dùng chọn (độ rộng cột, chiều cao hàng, ẩn/hiện cột) — như các bảng nhập khác
  const faCols = useMemo(() => faColsFor(areaGroups), [areaGroups]);
  const layout = useTableLayout<Row>("popup:fuel-adjust", faCols, rows, (r, k) => (k === "vehicle" ? r.vehicleCode : ""), (k) => FA_FLOOR[k.split(".").pop() ?? k] ?? 84, 48);
  // 2026-12-09: ô "Hiển thị cột" chuẩn (ColumnToggleButton) — 3 cột khoá/bắt buộc (Chủng loại xe, Chất lượng, Phân loại) KHÔNG cho ẩn;
  // chỉ ẩn được cột hệ số năm / các cột Tháng (ẩn không xoá dữ liệu; kiểm tra/lưu vẫn chạy mọi cột).
  const faHideable = useMemo(() => faCols.filter((c) => !FA_KEY_COLS.includes(c.key)), [faCols]);
  const hid = (k: string) => !FA_KEY_COLS.includes(k) && layout.hidden.has(k);
  const shownIn = (keys: string[]) => keys.filter((k) => !hid(k)).length;
  // danh sách Phân loại theo danh mục (chưa nạp xong/danh mục trống thì lùi về Đất/Than để form vẫn dùng được)
  const classOptionList: { code: string; value: string; label: string }[] = classOptionsRaw.length
    ? classOptionsRaw.map((c) => ({ code: c.code, value: classificationKeyOf(c.code), label: c.name || c.code }))
    : FUEL_ADJUST_CLASSIFICATIONS.map((c) => ({ code: c.value, value: c.value, label: c.label }));
  // giá trị đã lưu chưa có trong danh mục vẫn hiện để không mất dữ liệu
  const classOptionsOf = (current: string) =>
    current && !classOptionList.some((c) => c.value === current) ? [{ code: current, value: current, label: current }, ...classOptionList] : classOptionList;

  // 2026-12-08 (chủ dự án: "thêm lọc như ở bảng vào trong các ô nhập liệu"): phễu lọc kiểu Excel ở tiêu đề cột — chỉ ẨN dòng, Lưu vẫn
  // lưu tất cả; ô chọn danh mục lọc theo chữ "mã - tên", cột HSNL điều chỉnh theo số trung bình đang hiện
  const rowText = (r: Row, _i: number, key: string): string => {
    if (key === "vehicle") {
      if (r.rawKey) return r.rawKey;
      const v = vehicles.find((x) => x.code === r.vehicleCode);
      return v ? refLabel(v.code, v.name) : r.vehicleCode.trim();
    }
    if (key === "rank") return r.rawKey ? "" : r.rankCode.trim();
    if (key === "cls") {
      if (r.rawKey) return "";
      const c = classOptionList.find((x) => x.value === r.classification);
      return c ? refLabel(c.code, c.label) : r.classification.trim();
    }
    const [a, k] = key.split(".") as [AreaGroup, string];
    if (!r.months[a]) return "";
    if (k === "yearly") {
      const avg = averageOf(r.months[a]);
      return avg !== null ? avg.toFixed(2) : "";
    }
    const m = /^m(\d+)$/.exec(k ?? "");
    return m ? String(r.months[a][Number(m[1]) - 1] ?? "").trim() : "";
  };
  const rowFilter = useFlatRowFilter(rows, rowText, (r) => String(r.id));
  /** Tới dòng lỗi — dòng đang bị lọc ẩn thì bỏ lọc trước. */
  const jumpTo = (id: string) => {
    if (rowFilter.hidden.has(id)) {
      rowFilter.clear();
      setTimeout(() => jumpToRowEl(tableWrapRef.current, id), 50);
    } else jumpToRowEl(tableWrapRef.current, id);
  };

  // Nháp bản nhập dở (chỉ Thêm mới) — xem lib/useDraft.tsx
  const draftValue = useMemo(() => ({ year, areaGroups, rows }), [year, areaGroups, rows]);
  const draft = useDraft(
    "fuel-adjust-add",
    draftValue,
    open && mode === "create",
    (v) => v.rows.every((r) => !r.vehicleCode && !r.rankCode && !r.classification && Object.values(r.months).every((m) => m.every((x) => !String(x ?? "").trim()))),
    { title: "Thêm mới Hệ số điều chỉnh NLĐM" },
    (d) => applyDraft(d),
  );
  /** Đổ nháp vào bảng (cấp lại id vì idRef khởi đầu từ 0 sau khi tải lại trang). */
  const restoreDraft = () => {
    const d = draft.restore();
    if (d) applyDraft(d);
  };
  const applyDraft = (d: typeof draftValue) => {
    setYear(d.year);
    setAreaGroups(d.areaGroups.length ? d.areaGroups : ["CS"]);
    setRows(d.rows.length ? d.rows.map((r) => ({ ...r, id: nextId() })) : [blankRow()]);
  };

  /**
   * 2026-12-05 (chủ dự án: "ghi dòng số: lỗi nhé", "tương tự các UI tạo mới khác cũng báo thế này nhé"): kiểm MỌI dòng, gom đủ lỗi
   * theo số dòng (STT) + cột. Chưa chọn Chủng loại xe / Chất lượng / Phân loại = "thiếu" (chỉ báo khi Xác nhận); hệ số không phải
   * số, dòng trùng nhau, giá trị không có trong danh mục (chỉ khi Thêm mới — Sửa/Sao chép giữ giá trị cũ để không mất dữ liệu) = báo ngay.
   */
  const computeErrors = (): RowErrors[] => {
    const keyOfRow = (r: Row) => r.rawKey ?? rowKeyOf(r.vehicleCode, r.rankCode, r.classification as FuelAdjustClassification);
    const complete = (r: Row) => !!r.rawKey || (!!r.vehicleCode && !!r.rankCode && !!r.classification);
    const keys = rows.map((r) => (complete(r) ? keyOfRow(r) : ""));
    return rows
      .map((r, i): RowErrors => {
        const p: RowProblem[] = [];
        if (!r.rawKey) {
          if (!r.vehicleCode) p.push({ keys: ["vehicle"], msg: "thiếu Chủng loại xe" });
          else if (mode === "create" && vehicles.length && !vehicles.some((v) => v.code === r.vehicleCode))
            p.push({ keys: ["vehicle"], msg: `Chủng loại xe «${r.vehicleCode}» không có trong danh mục` });
          if (!r.rankCode) p.push({ keys: ["rank"], msg: "thiếu Chất lượng" });
          else if (mode === "create" && !QUALITY_OPTIONS.includes(r.rankCode))
            p.push({ keys: ["rank"], msg: `Chất lượng «${r.rankCode}» phải là A, B hoặc C` });
          if (!r.classification) p.push({ keys: ["cls"], msg: "thiếu Phân loại" });
          else if (mode === "create" && classOptionsRaw.length && !classOptionList.some((c) => c.value === r.classification))
            p.push({ keys: ["cls"], msg: `Phân loại «${r.classification}» không có trong danh mục` });
        }
        // Khoá chỉ lấy CHỮ ĐẦU của mã hạng, nên "C" và "C1" cho ra cùng một dòng — báo trùng (đánh dấu mọi dòng liên quan)
        if (keys[i]) {
          const others = keys.map((k, j) => (j !== i && k === keys[i] ? j + 1 : 0)).filter(Boolean);
          if (others.length)
            p.push({ keys: r.rawKey ? ["vehicle"] : ["vehicle", "rank", "cls"], msg: `trùng Chủng loại xe + Chất lượng + Phân loại với dòng ${others.join(", ")}` });
        }
        areaGroups.forEach((a) =>
          r.months[a].forEach((m, mi) => {
            const raw = String(m ?? "").trim();
            if (raw && Number.isNaN(Number(raw.replace(",", "."))))
              p.push({ keys: [faKey(a, `m${mi + 1}`)], msg: `Tháng ${mi + 1}${areaGroups.length > 1 ? ` — ${a}` : ""}: «${raw}» không phải số` });
          }),
        );
        return { id: String(r.id), n: i + 1, where: "", problems: p };
      })
      .filter((e) => e.problems.length > 0);
  };

  // kiểm ngay khi nhập (300ms sau khi ngừng gõ) — trước lần Xác nhận đầu chỉ báo ô sai, chưa báo ô thiếu
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => rowErrors.live(computeErrors()), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, rows, areaGroups, mode, vehicles, classOptionsRaw]);

  if (!open) return null;

  const isEdit = mode === "editYear";

  const addRow = () => setRows((prev) => [...prev, blankRow()]);
  /** "+" ở đầu dòng: chèn một dòng trống ngay dưới. */
  const addRowAfter = (id: number) =>
    setRows((prev) => {
      const at = prev.findIndex((r) => r.id === id);
      const next = [...prev];
      next.splice(at + 1, 0, blankRow());
      return next;
    });
  const removeRow = (id: number) => setRows((prev) => (prev.length === 1 ? prev : prev.filter((r) => r.id !== id)));
  /** Sao chép NGANG (2026-12-10): nhân đôi dòng xuống dưới (chép cả khoá + 12 tháng, sửa khoá sau) / chép 12 tháng sang dòng khác (khoá dòng đích giữ nguyên). */
  const duplicateRow = (id: number) =>
    setRows((prev) => {
      const at = prev.findIndex((r) => r.id === id);
      if (at < 0) return prev;
      const s = prev[at];
      const clone: Row = { ...s, id: nextId(), months: Object.fromEntries(Object.entries(s.months).map(([a, m]) => [a, [...m]])) as Row["months"] };
      return [...prev.slice(0, at + 1), clone, ...prev.slice(at + 1)];
    });
  const copyRowTo = (id: number, spec: string) => {
    const at = rows.findIndex((r) => r.id === id);
    if (at < 0) return;
    const parsed = parseRowSpec(spec, at + 1, rows.length);
    if (!parsed.ok) return void toast.error(parsed.error);
    const want = new Set(parsed.targets.filter((n) => n <= rows.length));
    if (want.size === 0) return void toast.error(`Bảng chỉ có ${rows.length} dòng.`);
    const src = rows[at];
    setRows((prev) =>
      prev.map((r, idx) => (want.has(idx + 1) ? { ...r, months: Object.fromEntries(Object.entries(src.months).map(([a, m]) => [a, [...m]])) as Row["months"] } : r)),
    );
    toast.success(`Đã chép 12 tháng của dòng ${at + 1} sang ${want.size} dòng.`);
  };
  const setRowField = (id: number, field: "vehicleCode" | "rankCode" | "classification", value: string) =>
    setRows((prev) => prev.map((r) => (r.id !== id ? r : { ...r, [field]: value })));

  /** Khoá dòng — dùng chung cho kiểm tra trùng, tạo dòng và ghi ô. */
  const keyOf = (r: Row) => r.rawKey ?? rowKeyOf(r.vehicleCode, r.rankCode, r.classification as FuelAdjustClassification);
  const setMonthValue = (id: number, area: AreaGroup, monthIdx: number, value: string) =>
    setRows((prev) =>
      prev.map((r) =>
        r.id !== id ? r : { ...r, months: { ...r.months, [area]: r.months[area].map((m, i) => (i === monthIdx ? value : m)) } },
      ),
    );
  const hasValueIn = (r: Row, a: AreaGroup) => r.months[a].some((m) => m.trim());

  // ── Menu "⋯" ở tiêu đề cột: Chủng loại xe / Chất lượng / Phân loại (mỗi cột một nguồn danh sách riêng → chỉ "điền"),
  // và từng cột Tháng của mỗi nhóm khu vực (số → chép được sang cột tháng khác). Cột HSNL điều chỉnh tự tính nên không có menu.
  const KEY_FIELD: Record<string, "vehicleCode" | "rankCode" | "classification"> = { vehicle: "vehicleCode", rank: "rankCode", cls: "classification" };
  /** `CS.m3` → nhóm CS, tháng thứ 3 (chỉ số 2); cột khác → null. */
  const monthOf = (colKey: string): { a: AreaGroup; i: number } | null => {
    const [a, k] = colKey.split(".");
    const m = /^m(\d+)$/.exec(k ?? "");
    return m ? { a: a as AreaGroup, i: Number(m[1]) - 1 } : null;
  };
  const colLabelOf = (colKey: string) => faCols.find((c) => c.key === colKey)?.label ?? colKey;
  const fillColumn = (colKey: string) => {
    const label = colLabelOf(colKey);
    const field = KEY_FIELD[colKey];
    const mo = monthOf(colKey);
    // dòng có khoá ngoài quy ước (rawKey) không có ô Chủng loại xe/Chất lượng/Phân loại → bỏ qua ở các cột này
    const get = (r: Row): string => (field ? (r.rawKey ? "" : r[field]) : mo ? r.months[mo.a][mo.i] : "");
    const src = pickSourceRow(rows, focusedRow.current, (r) => !rowFilter.isHidden(r) && isFilled(get(r)));
    if (src < 0) return void toast.error(`Chưa có ô nào của cột "${label}" có giá trị để điền.`);
    const v = get(rows[src]);
    // đang lọc: chỉ điền dòng đang hiện
    setRows((prev) =>
      prev.map((r) =>
        rowFilter.isHidden(r)
          ? r
          : field
            ? r.rawKey
              ? r
              : { ...r, [field]: v }
            : mo
              ? { ...r, months: { ...r.months, [mo.a]: r.months[mo.a].map((m, i) => (i === mo.i ? v : m)) } }
              : r,
      ),
    );
    toast.success(`Đã điền cả cột "${label}" theo dòng ${src + 1}.`);
  };
  const copyColumn = (srcKey: string, dstKey: string) => {
    const s = monthOf(srcKey);
    const d = monthOf(dstKey);
    if (!s || !d) return;
    setRows((prev) =>
      prev.map((r) =>
        rowFilter.isHidden(r) ? r : { ...r, months: { ...r.months, [d.a]: r.months[d.a].map((m, i) => (i === d.i ? r.months[s.a][s.i] : m)) } },
      ),
    ); // đang lọc: chỉ chép dòng đang hiện
    toast.success(`Đã chép cột "${colLabelOf(srcKey)}" sang cột "${colLabelOf(dstKey)}".`);
  };

  const switchVersion = (id: number) => {
    const g = sourceVersions?.find((v) => v.versionId === id);
    if (!g) return;
    setVersionId(id);
    loadGrid(g);
    setError(null);
    rowErrors.clear();
  };

  /** Nhập nhanh (ảnh/Excel): mỗi dòng nguồn = Chủng loại xe, Chất lượng, Phân loại, rồi 12 tháng (cột "HSNL điều chỉnh" phía sau tự bỏ qua) — vào nhóm khu vực chọn ĐẦU TIÊN. */
  const quickFields: CatalogField[] = [
    { key: "vehicleCode", label: "Chủng loại xe", type: "select", required: true, optionsPath: "/vehicle-fuel-classes" },
    { key: "rankCode", label: "Chất lượng", type: "select", required: true },
    { key: "classification", label: "Phân loại", type: "select", required: true, optionsPath: "/classifications" },
    ...Array.from({ length: MONTH_COUNT }, (_, i): CatalogField => ({ key: `m${i + 1}`, label: `Tháng ${i + 1}`, type: "number" })),
  ];
  const quickOptions = {
    vehicleCode: vehicles.map((v) => ({ value: v.code, label: refLabel(v.code, v.name), alt: [v.name] })),
    rankCode: QUALITY_OPTIONS.map((q) => ({ value: q, label: q })),
    classification: classOptionList.map((c) => ({ value: c.value, label: c.label, alt: [c.value, c.code] })),
  };
  const addQuickRows = (list: Record<string, string>[]) =>
    setRows((prev) => {
      const untouched =
        prev.length === 1 && !prev[0].vehicleCode && !prev[0].rankCode && !prev[0].classification && !prev[0].rawKey && !hasValueIn(prev[0], "CS") && !hasValueIn(prev[0], "KC");
      const added: Row[] = list.map((v) => {
        const months = emptyByArea();
        months[areaGroups[0]] = Array.from({ length: MONTH_COUNT }, (_, i) => (v[`m${i + 1}`] ?? "").replace(",", "."));
        return { id: nextId(), vehicleCode: v.vehicleCode, rankCode: v.rankCode, classification: v.classification as FuelAdjustClassification, months };
      });
      return [...(untouched ? [] : prev), ...added];
    });

  /** Lỗi chung (không gắn với dòng) — lỗi theo dòng đã kiểm ở computeErrors. */
  const validate = (): string | null => {
    if (!isEdit) {
      const hasAnyValue = rows.some((r) => areaGroups.some((a) => hasValueIn(r, a)));
      if (!hasAnyValue) return "Chưa nhập hệ số tháng nào.";
    }
    if (mode === "copyYear" && allVersions.some((v) => (v.effectiveFrom ?? "").startsWith(`${year}-`)))
      return `Năm ${year} đã có dữ liệu HS điều chỉnh NLĐM — chọn năm khác hoặc dùng Sửa.`;
    return null;
  };

  const handleSubmit = async () => {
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
    const msg = validate();
    if (msg) {
      setError(msg);
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      let grid: MatrixGrid;
      if (isEdit) {
        grid = await matrixService.getGrid(CODE, versionId ?? undefined);
      } else {
        const effectiveFrom = `${year}-01-01`;
        const effectiveTo = `${year}-12-31`;
        const existingVersion = mode === "create" ? allVersions.find((v) => v.effectiveFrom === effectiveFrom) : undefined;
        grid = existingVersion
          ? await matrixService.getGrid(CODE, existingVersion.versionId)
          : await matrixService.createVersion(CODE, { effectiveFrom, effectiveTo, note: `HS điều chỉnh NLĐM năm ${year}`, copyCells: false });
      }
      const original = grid;

      const rowKeys = rows.map(keyOf);
      if (isEdit) {
        const wanted = new Set(rowKeys);
        for (const r of original.rows) {
          if (!wanted.has(r.key)) grid = await matrixService.removeRow(CODE, grid.versionId, r.key);
        }
      }
      const existingRowKeys = new Set(grid.rows.map((r) => r.key));
      const newRowKeys = rowKeys.filter((k) => !existingRowKeys.has(k));
      if (newRowKeys.length > 0) {
        grid = await matrixService.addRows(CODE, grid.versionId, [...new Set(newRowKeys)].map((k) => ({ key: k, label: k })));
      }

      // Cột mang cả tháng lẫn nhóm khu vực (QĐ-12): tạo 12 cột tháng + cột hệ số năm của mỗi nhóm có dữ liệu (hoặc đã có sẵn trong lưới).
      const existingColKeys = new Set(grid.cols.map((c) => c.key));
      const activeAreas = AREA_GROUPS.map((a) => a.value).filter((a) => (areaGroups.includes(a) && rows.some((r) => hasValueIn(r, a))) || existingColKeys.has(yearlyColumnKeyOf(a)));
      const newCols: { key: string; label: string }[] = [];
      activeAreas.forEach((a) => {
        Array.from({ length: MONTH_COUNT }, (_, i) => i + 1).forEach((m) => {
          const k = monthColumnKeyOf(m, a);
          if (!existingColKeys.has(k)) newCols.push({ key: k, label: `Tháng ${m} — ${a}` });
        });
        const yk = yearlyColumnKeyOf(a);
        if (!existingColKeys.has(yk)) newCols.push({ key: yk, label: `${YEARLY_COL_LABEL} — ${a}` });
      });
      if (newCols.length > 0) grid = await matrixService.addCols(CODE, grid.versionId, newCols);

      const cellPayload: MatrixCellUpsert[] = [];
      for (const r of rows) {
        const rowKey = keyOf(r);
        for (const a of activeAreas) {
          r.months[a].forEach((m, i) => {
            const colKey = monthColumnKeyOf(i + 1, a);
            const raw = m.trim();
            const num = raw ? Number(raw.replace(",", ".")) : NaN;
            if (raw && !Number.isNaN(num)) cellPayload.push({ rowKey, colKey, value: num });
            else if (isEdit && original.cells?.[rowKey]?.[colKey] != null) cellPayload.push({ rowKey, colKey, value: null });
          });
          const yk = yearlyColumnKeyOf(a);
          const avg = averageOf(r.months[a]);
          if (avg !== null) cellPayload.push({ rowKey, colKey: yk, value: Math.round(avg * 1e6) / 1e6 });
          else if (isEdit && original.cells?.[rowKey]?.[yk] != null) cellPayload.push({ rowKey, colKey: yk, value: null });
        }
      }
      if (cellPayload.length > 0) {
        await matrixService.saveCells(CODE, grid.versionId, cellPayload);
      }

      toast.success(`Đã lưu ${rows.length} dòng HS điều chỉnh NLĐM.`);
      if (mode === "create") draft.clear();
      onSaved();
      onClose();
    } catch (e: unknown) {
      const res = (e as { response?: { data?: { message?: string } } }).response;
      setError(res?.data?.message ?? "Lưu thất bại. Kiểm tra lại dữ liệu.");
    } finally {
      setSubmitting(false);
    }
  };

  const title = isEdit ? "Sửa HS điều chỉnh NLDM" : mode === "copyYear" ? "Sao chép HS điều chỉnh NLDM" : "Thêm mới HS điều chỉnh NLDM";
  const subtitle = isEdit
    ? "Sửa hệ số từng tháng của các dòng đã có (không thêm/bớt dòng). Hệ số năm tự động cập nhật (trung bình 12 tháng)."
    : mode === "copyYear"
      ? "Chọn năm đích, chỉnh lại nếu cần rồi lưu — bảng sẽ được tạo mới cho năm đó."
      : "Chọn năm và nhóm khu vực, sau đó nhập hệ số cho từng tháng. Hệ số năm được hệ thống tự động cập nhật (trung bình 12 tháng).";

  const vehicleOptions = (current: string) =>
    current && !vehicles.some((v) => v.code === current) ? [{ id: -1, code: current, name: "" }, ...vehicles] : vehicles;
  // chỉ chọn A / B / C; giá trị cũ khác (nếu dòng đã lưu mang mã dài) vẫn hiện để không mất dữ liệu
  const rankOptions = (current: string) =>
    current && !QUALITY_OPTIONS.includes(current) ? [current, ...QUALITY_OPTIONS] : QUALITY_OPTIONS;

  const STT_W = 124;
  const ACTION_W = 43;
  const tableWidth = STT_W + ACTION_W + faCols.reduce((s, c) => (hid(c.key) ? s : s + layout.widthOf(c.key)), 0);

  return (
    <>
    <div
      className="tkc-modal-overlay"
      style={isFullscreen ? { padding: 0 } : undefined}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal"
        style={isFullscreen ? { width: "100%", height: "100%", maxHeight: "100%", borderRadius: 0 } : { width: "min(1560px, 100%)" }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="modal-header">
          <div>
            <h2>{title}</h2>
            <p>{subtitle}</p>
          </div>
          <button
            className="close-modal"
            style={{ marginLeft: "auto", marginRight: 6 }}
            aria-label={isFullscreen ? "Thu nhỏ cửa sổ" : "Phóng to cửa sổ"}
            title={isFullscreen ? "Thu nhỏ cửa sổ" : "Phóng to cửa sổ"}
            onClick={() => setIsFullscreen((v) => !v)}
          >
            <DIcon name={isFullscreen ? "minimize" : "maximize"} />
          </button>
          <button className="close-modal" aria-label="Đóng" onClick={onClose}>
            <DIcon name="x" />
          </button>
        </div>

        <div className="modal-body">
          {draft.pending && (
            <DraftBanner
              savedAt={draft.pending.savedAt}
              summary={`${draft.pending.data.rows.length} dòng`}
              onRestore={restoreDraft}
              onDiscard={draft.discard}
            />
          )}
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: 14, marginBottom: 18 }}>
            {isEdit && sourceVersions && sourceVersions.length > 1 ? (
              <div className="form-group" style={{ width: 260 }}>
                <label>Phiên bản (trong năm) *</label>
                <select className="field" value={String(versionId ?? "")} onChange={(e) => switchVersion(Number(e.target.value))}>
                  {sourceVersions.map((v, i) => (
                    <option key={v.versionId} value={String(v.versionId)}>
                      {versionLabelOf(v, i)}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="form-group" style={{ width: 140 }}>
                <label>Năm *</label>
                <select className="field" value={String(year)} disabled={isEdit} onChange={(e) => setYear(Number(e.target.value))}>
                  {(YEAR_OPTIONS.includes(year) ? YEAR_OPTIONS : [year, ...YEAR_OPTIONS]).map((y) => (
                    <option key={y} value={String(y)}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="form-group" style={{ width: 200 }}>
              <label>Nhóm khu vực *</label>
              {/* Ô chọn xổ xuống có tick: mỗi nhóm chọn sinh một khối "Hệ số - <nhóm>" như bảng xem. Luôn giữ ít nhất 1 nhóm. */}
              <AreaMultiSelect value={areaGroups} onChange={setAreaGroups} />
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
            {!isEdit && (
              <button className="btn add-row-btn" style={{ margin: 0 }} onClick={addRow}>
                <DIcon name="plus" /> Thêm dòng
              </button>
            )}
            {mode === "create" && (
              <button className="btn" type="button" style={{ margin: 0 }} onClick={() => setQuickOpen(true)} title="Chụp ảnh bảng / chọn file Excel — tự tách xe, chất lượng, phân loại và 12 tháng">
                <DIcon name="upload" /> Nhập liệu thông minh (Ảnh/Excel)
              </button>
            )}
            <ColumnToggleButton layout={layout} columns={faHideable} />
            <TableLayoutButton layout={layout} columns={faCols} />
            <FlatFilterStatus filter={rowFilter} total={rows.length} />
          </div>

          {/* 2026-12-05 (chủ dự án: "ghi dòng số: lỗi nhé"): khung lỗi theo dòng ngay trên bảng — bấm một dòng lỗi để tới dòng đó */}
          <div style={{ marginBottom: rowErrors.list.length ? 8 : 0 }}>
            <FlatErrorPanel errors={rowErrors} onJump={jumpTo} />
          </div>
          <div ref={tableWrapRef} className="modal-table-scroll entry-clean-wrap" style={{ overflow: "auto", maxHeight: "calc(100vh - 340px)" }}>
            <table className={`entry-table entry-clean ${layout.tableClass}`} style={{ tableLayout: "fixed", width: tableWidth, minWidth: 0 }}>
              <colgroup>
                <col style={{ width: STT_W }} />
                {faCols.map((c) => (
                  <col key={c.key} hidden={hid(c.key)} style={{ width: layout.widthOf(c.key) }} />
                ))}
                <col style={{ width: ACTION_W }} />
              </colgroup>
              <thead>
                <tr>
                  <th rowSpan={2} className="fa-group">
                    STT
                  </th>
                  <th colSpan={Math.max(1, shownIn(FA_KEY_COLS))} hidden={shownIn(FA_KEY_COLS) === 0} className="fa-group">
                    Chủng loại xe (NL) + Chất lượng + Phân loại
                  </th>
                  {areaGroups.map((a) => (
                    <th key={a} colSpan={Math.max(1, shownIn(faAreaKeys(a)))} hidden={shownIn(faAreaKeys(a)) === 0} className="fa-group">
                      {areaGroups.length > 1 ? `Hệ số - ${a}` : "Hệ số"}
                    </th>
                  ))}
                  <th rowSpan={2} />
                </tr>
                <tr>
                  {faCols.map((c) => {
                    const isKey = FA_KEY_COLS.includes(c.key);
                    return (
                      <th
                        key={c.key}
                        hidden={hid(c.key)}
                        className={`fa-sub${isKey ? "" : " fa-center"}${c.key.endsWith(".yearly") ? " fa-yearly" : ""}`}
                        style={{ position: "relative" }}
                      >
                        <ThHead label={<>{isKey ? c.label : faShortLabel(c.key)}</>} center={!isKey}>
                        <FlatFilterButton filter={rowFilter} colKey={c.key} title={c.label} container={tableWrapRef} />
                        {(isKey || monthOf(c.key)) && (
                          <ColumnFillMenu
                            label={c.label}
                            onFill={() => fillColumn(c.key)}
                            copyTargets={
                              isKey
                                ? undefined
                                : faCols.filter((x) => x.key !== c.key && !hid(x.key) && monthOf(x.key)).map((x) => ({ key: x.key, label: x.label }))
                            }
                            onCopyTo={(k) => copyColumn(c.key, k)}
                            className={isKey ? undefined : "ml-0.5 inline-flex rounded p-0 text-blue-700 hover:bg-blue-100"}
                          />
                        )}
                        </ThHead>
                        <ColResizer colKey={c.key} layout={layout} />
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody onFocusCapture={onFocusCapture}>
                {rows.map((r, ri) => {
                  const rid = String(r.id);
                  if (rowFilter.isHidden(r, ri)) return null; // 2026-12-08: dòng bị lọc chỉ ẩn, STT giữ số gốc
                  const sp = rowErrors.sttProps(rid);
                  // thuộc tính ô lỗi theo mẫu chung; nền đỏ nhạt đặt inline vì CSS .entry-clean tô nền hàng chẵn đè lớp bg-red-100
                  const cell = (key: string, hidden?: boolean, extraClass?: string) => {
                    const ep = rowErrors.cellProps(rid, key);
                    return {
                      ...ep,
                      hidden,
                      className: [extraClass, ep.className].filter(Boolean).join(" ") || undefined,
                      style: { ...ep.style },
                    };
                  };
                  return (
                    <tr key={r.id} data-row-id={rid} {...dnd.rowProps(ri)}>
                      {/* STT + nút thêm/xoá dòng đã ở đầu dòng (cạnh STT) */}
                      <td {...sp} style={{ textAlign: "center", paddingTop: 9, ...sp.style }}>
                        <div className="entry-stt" style={{ justifyContent: "center" }}>
                          <span className="dnd-handle" {...dnd.handleProps(ri)} title="Kéo để đổi vị trí" aria-label="Kéo để đổi vị trí">
                            <DIcon name="grip" />
                          </span>
                          <span className="entry-stt-no">{ri + 1}</span>
                          <RowCopyMenu rowNo={ri + 1} onDuplicate={isEdit ? undefined : () => duplicateRow(r.id)} onCopyTo={(spec) => copyRowTo(r.id, spec)} />
                          {!isEdit && (
                          <span className="time-actions">
                            <button className="icon-mini" title="Thêm dòng vào bên dưới" aria-label="Thêm dòng vào bên dưới" onClick={() => addRowAfter(r.id)}>
                              <DIcon name="plus" />
                            </button>
                            {rows.length > 1 && (
                              <button className="icon-mini x" title="Xoá dòng này" aria-label="Xoá dòng này" onClick={() => removeRow(r.id)}>
                                <DIcon name="x" />
                              </button>
                            )}
                          </span>
                          )}
                        </div>
                      </td>
                      {r.rawKey ? (
                        <td colSpan={Math.max(1, shownIn(FA_KEY_COLS))} {...cell("vehicle", shownIn(FA_KEY_COLS) === 0)} title={rowErrors.cell(rid, "vehicle") ?? "Dòng có khoá ngoài quy ước — giữ nguyên"}>
                          <span className="entry-text" style={{ fontWeight: 700 }}>{r.rawKey}</span>
                        </td>
                      ) : (
                        <>
                          <td {...cell("vehicle", hid("vehicle"))}>
                            <select className="field" value={r.vehicleCode} onChange={(e) => setRowField(r.id, "vehicleCode", e.target.value)}>
                              <option value="">Chọn xe</option>
                              {vehicleOptions(r.vehicleCode).map((v) => (
                                <option key={v.id} value={v.code} {...refOptionProps(v.code, v.name)} />
                              ))}
                            </select>
                          </td>
                          <td {...cell("rank", hid("rank"))}>
                            <select className="field" value={r.rankCode} onChange={(e) => setRowField(r.id, "rankCode", e.target.value)}>
                              <option value="">Chọn</option>
                              {rankOptions(r.rankCode).map((q) => (
                                <option key={q} value={q}>
                                  {q}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td {...cell("cls", hid("cls"))}>
                            <select className="field" value={r.classification} onChange={(e) => setRowField(r.id, "classification", e.target.value)}>
                              <option value="">Chọn</option>
                              {classOptionsOf(r.classification).map((c) => (
                                <option key={c.value} value={c.value} {...refOptionProps(c.code, c.label)} />
                              ))}
                            </select>
                          </td>
                        </>
                      )}
                      {areaGroups.map((a) => {
                        const avg = averageOf(r.months[a]);
                        return (
                          <Fragment key={a}>
                            <td hidden={hid(faKey(a, "yearly"))} className="fa-avg">{avg !== null ? avg.toFixed(2) : ""}</td>
                            {r.months[a].map((m, mi) => (
                              <td key={mi} {...cell(faKey(a, `m${mi + 1}`), hid(faKey(a, `m${mi + 1}`)))}>
                                <input
                                  className="field"
                                  style={{ textAlign: "center" }}
                                  type="number"
                                  step="any"
                                  value={m}
                                  onChange={(e) => setMonthValue(r.id, a, mi, e.target.value)}
                                />
                              </td>
                            ))}
                          </Fragment>
                        );
                      })}
                      <td />
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {error && <div className="form-error">{error}</div>}
        </div>

        <div className="modal-footer">
          <button className="btn" onClick={onClose} disabled={submitting}>
            Huỷ
          </button>
          <button className="btn btn-primary" onClick={handleSubmit} disabled={submitting}>
            {submitting ? "Đang lưu..." : isEdit ? "Lưu thay đổi" : "Xác nhận"}
          </button>
        </div>
      </div>
    </div>
    {quickOpen && (
      <CatalogQuickImportDialog
          prepare={expandRowKeys}
        fields={quickFields}
        options={quickOptions}
        nounPhrase="hệ số điều chỉnh NLĐM"
        ignoreExtra
        onOptionsChanged={() => {
          void queryClient.invalidateQueries({ queryKey: ["vehicle-fuel-classes-options"] });
          void queryClient.invalidateQueries({ queryKey: ["classifications-options"] });
        }}
        onAdd={addQuickRows}
        onClose={() => setQuickOpen(false)}
      />
    )}
    </>
  );
}
