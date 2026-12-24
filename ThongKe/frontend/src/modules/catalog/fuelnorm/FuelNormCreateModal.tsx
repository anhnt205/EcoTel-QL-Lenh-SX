import { useEffect, useMemo, useRef, useState } from "react";
import { ThHead } from "@/components/table/ThHead";
import { RowCopyMenu } from "@/components/table/RowCopyMenu";
import { parseRowSpec } from "@/lib/rowCopy";
import { DraftBanner, useDraft } from "@/lib/useDraft";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@/config/api.config";
import DIcon from "../design/DIcon";
import { NumberChipsInput, normNumber } from "../design/NumberChipsInput";
import type { MxResult } from "../design/MatrixQuickImportDialog";
import { FuelNormQuickImportDialog } from "./FuelNormQuickImportDialog";
import { normText } from "../design/quickLoad";
import { moveItem, useRowDnD } from "../design/useRowDnD";
import { matrixService, type MatrixCellUpsert, type MatrixGrid } from "../matrix/matrixService";
import "@/styles/catalog-design.css";
import { buildColumnKey, parseColumnKey, parseVehicleSuffixKey, vehicleSuffixKeyOf } from "./fuelNormKeys";
import { refOptionProps } from "../design/refLookup";
import { FlatErrorPanel, jumpToRowEl, useFlatRowErrors } from "@/modules/dataentry/components/FlatRowErrors";
import type { RowErrors, RowProblem } from "@/modules/dataentry/shared/flatRowErrors";
import { ColumnFillMenu } from "@/components/table/ColumnFillMenu";
import { isFilled, pickSourceRow, useFocusedRow } from "@/lib/columnFill";
import { FlatFilterButton, FlatFilterStatus, useFlatRowFilter } from "@/modules/dataentry/components/FlatRowFilter";
import { ColResizer, ColumnToggleButton, TableLayoutButton, useTableLayout } from "../design/tableLayout";

const DMNL_CODE = "DMNL";

interface VehicleFuelClassOption {
  id: number;
  code: string;
  name: string;
}

interface ClassificationOption {
  id: number;
  code: string;
  name: string;
}

/** Một nhóm cột: Chủng loại xe (NL) + Phân loại (mã trong danh mục Phân loại → hậu tố). Mỗi nhóm trải ra một cột cho MỖI cung độ trong danh sách Cung độ. */
interface ColumnGroup {
  id: number;
  vehicleCode: string;
  suffix: string;
}

/** Một dòng dữ liệu: một Độ dốc trong một khoảng thời gian (một độ dốc có thể có nhiều dòng = nhiều khoảng thời gian). */
interface Row {
  id: number;
  slope: string;
  from: string;
  to: string;
  /** phiên bản gốc của dòng khi Sửa/Sao chép (để biết phiên bản nào cần cập nhật) */
  versionId?: number;
  /** khoá dòng đã có trong lưới (Sửa) — dòng mới tự sinh khoá riêng, nên Độ dốc trùng vẫn là các dòng riêng */
  rowKey?: string;
}

/** Mảng rỗng cố định cho useTableLayout (bảng này không đo chữ theo dòng — bề rộng cột theo tiêu đề + mức tối thiểu). */
const NO_ROWS: Row[] = [];
/** Bề rộng cột "Thao tác" (+ / chép / x) và cột "Thêm nhóm" cuối bảng. */
const ACT_W = 108;
const ADDGROUP_W = 130;
/** Bề rộng nhóm cột khi chưa có giá trị cột nào (chỉ hiện dòng gợi ý). */
const EMPTY_GROUP_W = 260;
/** Khoá "ẩn cột" theo GIÁ TRỊ CỘT (đuôi `_<giá trị>`): ẩn/hiện cột đó ở mọi nhóm cùng lúc — nhóm luôn còn ít nhất một cột. */
const hideKeyOf = (d: string) => `hv:${d}`;
const insertAt = <T,>(arr: T[], index: number, v: T): T[] => [...arr.slice(0, index), v, ...arr.slice(index)];

const currentYear = new Date().getFullYear();
const YEAR_OPTIONS = Array.from({ length: 7 }, (_, i) => currentYear - 3 + i);

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const cellKey = (groupId: number, distance: string) => `${groupId}|${distance}`;

/** Dời một ngày yyyy-MM-dd sang năm khác (29/02 sang năm không nhuận → 28/02). */
const shiftToYear = (iso: string, y: number) => {
  if (!ISO.test(iso)) return iso;
  const mmdd = iso.slice(5);
  const d = mmdd === "02-29" && new Date(y, 1, 29).getMonth() !== 1 ? "02-28" : mmdd;
  return `${y}-${d}`;
};

/**
 * Modal "Thêm mới Định mức nhiên liệu" (DMNL) — cấu trúc đúng như bảng Excel gốc:
 *
 *   | Cung độ | Độ dốc | HD785-7.BK_0,05 | HD785-7.BK_0,2 | HD785-7.BK_0,4 | … |
 *
 *  - **Cung độ** và **Độ dốc** là HAI danh sách dọc ĐỘC LẬP (chọn nhiều ở trên, đặt cạnh nhau theo thứ tự như Excel), không phải cặp khoá.
 *  - Dòng dữ liệu = ĐỘ DỐC (hàng của lưới DMNL), cả bảng thuộc MỘT năm (chọn Năm ở trên, không có cột Thời gian).
 *  - Mỗi nhóm cột tự chọn **Chủng loại xe + Phân loại** (Phân loại lấy từ danh mục Phân loại, mã = hậu tố); nhóm trải ra một cột cho mỗi cung độ,
 *    tiêu đề tự ghép `<xe>.<phân loại>_<cung độ>` — cung độ ở đuôi là TỰ ĐỘNG theo danh sách Cung độ (cột tương ứng).
 *  - Lưu: các dòng cùng khoảng thời gian gộp vào MỘT phiên bản lưới (đã có phiên bản trùng ngày bắt đầu thì ghi bổ sung vào phiên bản đó).
 */
export type FuelNormModalMode = "create" | "editYear" | "copyYear";

/** Cột tồn tại sẵn trong một phiên bản: `<xe>.<phân loại>|<cung độ số>` → khoá cột thật (khoá cũ có thể viết "0,05" hoặc "0.05"). */
const colKeyMapOf = (g: MatrixGrid) => {
  const m = new Map<string, string>();
  g.cols.forEach((c) => {
    const p = parseColumnKey(c.key);
    if (p) m.set(`${p.vehicleSuffixKey}|${p.distance}`, c.key);
  });
  return m;
};

export function FuelNormCreateModal({
  open,
  mode = "create",
  sourceVersions,
  onClose,
  onSaved,
}: {
  open: boolean;
  mode?: FuelNormModalMode;
  /** Các phiên bản (đủ lưới) của năm nguồn — dùng cho Sửa / Sao chép. */
  sourceVersions?: MatrixGrid[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = mode === "editYear";
  const queryClient = useQueryClient();
  const [year, setYear] = useState(currentYear);
  // Danh sách thô có thể chứa MỘT mục trống (dòng vừa bấm "+", đang gõ giá trị); danh sách sạch dùng để sinh cột/kiểm tra
  const [distancesRaw, setDistances] = useState<string[]>([]);
  /** Giá trị của các cột ngang (đuôi "<xe>.<phân loại>_<giá trị>") — ĐỘC LẬP với Cung độ ở cột dọc bên trái. */
  const [colVals, setColVals] = useState<string[]>([]);
  const [slopesRaw, setSlopes] = useState<string[]>([]);
  const [blankDistance, setBlankDistance] = useState("");
  const [blankSlope, setBlankSlope] = useState("");
  const distances = distancesRaw.filter(Boolean);
  const slopes = slopesRaw.filter(Boolean);
  const [groups, setGroups] = useState<ColumnGroup[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [values, setValues] = useState<Record<number, Record<string, string>>>({});
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Khi Sửa: cấu trúc ĐÃ NẠP của từng phiên bản gốc — chỉ xoá những dòng/cột đã nạp mà người dùng bỏ đi, không đụng phần khác. */
  const originRef = useRef<Map<number, { rowKeys: string[]; colKeys: string[]; effectiveFrom: string | null }>>(new Map());
  const idRef = useRef(0);
  const nextId = () => ++idRef.current;
  const yearRef = useRef(year);
  yearRef.current = year;

  // Kéo thả đổi vị trí NHÓM dòng của một độ dốc (đổi thứ tự độ dốc)
  const dnd = useRowDnD((f, t) => setSlopes((prev) => moveItem(prev, f, t)));
  // Menu "⋯" ở tiêu đề từng cột giá trị: điền cả cột theo ô đang chọn / chép cả cột sang cột giá trị khác
  const { focusedRow, onFocusCapture } = useFocusedRow();

  useEffect(() => {
    if (!open) return;
    setError(null);
    originRef.current = new Map();
    if (mode !== "create" && sourceVersions && sourceVersions.length > 0) {
      // Nạp dữ liệu năm nguồn vào đúng cấu trúc của bảng Thêm mới
      // Không còn cột Thời gian: một năm = một bảng. Năm có nhiều phiên bản (dữ liệu cũ) thì lấy phiên bản dài nhất (thường là cả năm); phiên bản khác giữ nguyên, không bị đụng tới.
      const span = (g: MatrixGrid) => Date.parse(g.effectiveTo ?? g.effectiveFrom ?? "") - Date.parse(g.effectiveFrom ?? "");
      const vs = [[...sourceVersions].sort((a, b) => (span(b) || 0) - (span(a) || 0))[0]];
      const baseYear = Number((vs[0].effectiveFrom ?? "").slice(0, 4)) || currentYear;
      const targetYear = mode === "copyYear" ? baseYear + 1 : baseYear;
      const shift = (iso: string | null, fallback: string) => (iso ? (mode === "copyYear" ? shiftToYear(iso, targetYear) : iso) : fallback);
      const distSet = new Set<number>();
      const groupMap = new Map<string, { vehicleCode: string; suffix: string }>();
      vs.forEach((v) => {
        v.cols.forEach((c) => {
          const p = parseColumnKey(c.key);
          const s = p ? parseVehicleSuffixKey(p.vehicleSuffixKey) : null;
          if (!p || !s) return;
          distSet.add(p.distance);
          groupMap.set(p.vehicleSuffixKey, { vehicleCode: s.vehicleCode, suffix: s.suffix });
        });
        if (mode === "editYear") originRef.current.set(v.versionId, { rowKeys: v.rows.map((r) => r.key), colKeys: v.cols.map((c) => c.key), effectiveFrom: v.effectiveFrom });
      });
      const dList = [...distSet].sort((a, b) => a - b).map(String);
      // MỌI dòng của bảng gốc theo đúng thứ tự đã lưu (kể cả Độ dốc trùng); Cung độ đi kèm lấy từ `aux`
      const srcRows = [...vs[0].rows].sort((a, b) => a.sortOrder - b.sortOrder);
      const sList = srcRows.map((r) => String(Number(r.numericValue ?? r.key)));
      const vertical = srcRows.length > 0 && srcRows.every((r) => r.aux) ? srcRows.map((r) => String(r.aux)) : dList;
      const gList: ColumnGroup[] = [...groupMap.entries()]
        .sort((a, b) => a[0].localeCompare(b[0], "vi", { numeric: true }))
        .map(([, g]) => ({ id: nextId(), vehicleCode: g.vehicleCode, suffix: g.suffix }));
      const rList: Row[] = [];
      const vals: Record<number, Record<string, string>> = {};
      for (const row of srcRows) {
        const s = String(Number(row.numericValue ?? row.key));
        for (const v of vs) {
          const colMap = colKeyMapOf(v);
          const id = nextId();
          rList.push({ id, slope: s, from: shift(v.effectiveFrom, `${targetYear}-01-01`), to: shift(v.effectiveTo, `${targetYear}-12-31`), versionId: v.versionId, rowKey: mode === "editYear" ? row.key : undefined });
          vals[id] = {};
          for (const g of gList) {
            for (const d of dList) {
              const ck = colMap.get(`${vehicleSuffixKeyOf(g.vehicleCode, g.suffix)}|${Number(d)}`);
              const val = ck ? v.cells?.[row.key]?.[ck] : undefined;
              if (val != null) vals[id][cellKey(g.id, d)] = String(val);
            }
          }
        }
      }
      setYear(targetYear);
      setDistances(vertical);
      setColVals(dList);
      setSlopes(sList);
      setGroups(gList.length ? gList : [{ id: nextId(), vehicleCode: "", suffix: "" }]);
      setRows(rList);
      setValues(vals);
    } else {
      setYear(currentYear);
      setDistances([]);
      setColVals([]);
      setSlopes([]);
      setGroups([{ id: nextId(), vehicleCode: "", suffix: "" }]);
      setRows([]);
      setValues({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Đồng bộ dòng theo danh sách Độ dốc: độ dốc bị bỏ thì xoá dòng; độ dốc mới thêm một dòng cả năm; dòng giữ thứ tự theo ô chọn.
  useEffect(() => {
    // Mỗi mục của danh sách Độ dốc = MỘT dòng (Độ dốc được phép trùng: hai mục cùng giá trị là hai dòng riêng, giữ nguyên thứ tự).
    setRows((prev) => {
      const pool = new Map<string, Row[]>();
      prev.forEach((r) => pool.set(r.slope, [...(pool.get(r.slope) ?? []), r]));
      return slopesRaw.map(
        (s): Row =>
          pool.get(s)?.shift() ?? { id: nextId(), slope: s, from: prev[0]?.from ?? `${yearRef.current}-01-01`, to: prev[0]?.to ?? `${yearRef.current}-12-31` },
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slopesRaw]);

  const { data: vehicles = [] } = useQuery({
    queryKey: ["vehicle-fuel-classes-options"],
    queryFn: async () => {
      const res = await api.get("/vehicle-fuel-classes", { params: { size: 1000 } });
      return (res.data?.data?.content ?? res.data?.data ?? []) as VehicleFuelClassOption[];
    },
    enabled: open,
  });
  const { data: classifications = [] } = useQuery({
    queryKey: ["classifications-options"],
    queryFn: async () => {
      const res = await api.get("/classifications", { params: { size: 1000 } });
      return (res.data?.data?.content ?? res.data?.data ?? []) as ClassificationOption[];
    },
    enabled: open,
  });
  const { data: versions = [] } = useQuery({
    queryKey: ["matrix-versions", DMNL_CODE],
    queryFn: () => matrixService.versions(DMNL_CODE),
    enabled: open,
  });

  // Nháp bản nhập dở (chỉ Thêm mới) — xem lib/useDraft.tsx; nút "Bản nháp" ở góc phải mở lại đúng cửa sổ này.
  const draftValue = useMemo(
    () => ({ year, distancesRaw, colVals, slopesRaw, groups, rows, values }),
    [year, distancesRaw, colVals, slopesRaw, groups, rows, values],
  );
  const draft = useDraft(
    "fuel-norm-add",
    draftValue,
    open && mode === "create",
    (v) => v.distancesRaw.filter(Boolean).length === 0 && (v.colVals ?? []).length === 0 && v.slopesRaw.filter(Boolean).length === 0 && v.groups.every((g) => !g.vehicleCode && !g.suffix),
    { title: "Thêm mới Định mức nhiên liệu" },
    (d) => applyDraft(d),
  );
  /** Đổ nháp vào bảng: cấp lại id nhóm cột / dòng (bộ đếm id khởi đầu từ 0 sau khi tải lại trang) và đổi khoá ô theo id mới. */
  const applyDraft = (d: typeof draftValue) => {
    const gmap = new Map<number, number>();
    const rmap = new Map<number, number>();
    const g2 = d.groups.map((g) => {
      const id = nextId();
      gmap.set(g.id, id);
      return { ...g, id };
    });
    const r2 = d.rows.map((r) => {
      const id = nextId();
      rmap.set(r.id, id);
      return { ...r, id };
    });
    const vals: Record<number, Record<string, string>> = {};
    Object.entries(d.values).forEach(([rid, cells]) => {
      const nr = rmap.get(Number(rid));
      if (nr == null) return;
      vals[nr] = Object.fromEntries(
        Object.entries(cells).map(([ck, v]) => {
          const [g, dist] = ck.split("|");
          const ng = gmap.get(Number(g));
          return [ng != null ? `${ng}|${dist}` : ck, v];
        }),
      );
    });
    setYear(d.year);
    setDistances(d.distancesRaw);
    setColVals(d.colVals ?? d.distancesRaw.filter(Boolean));
    setSlopes(d.slopesRaw);
    setGroups(g2.length ? g2 : [{ id: nextId(), vehicleCode: "", suffix: "" }]);
    setRows(r2);
    setValues(vals);
  };

  // ── 2026-12-05 (chủ dự án: "làm luôn" — Định mức nhiên liệu theo MẪU BÁO LỖI CHUNG, xem FlatRowErrors): nhóm cột thiếu/trùng
  // → "Cột k: …" (tô ô tiêu đề nhóm); dòng thiếu Cung độ / Độ dốc → "Dòng N: …". Thiếu chỉ báo khi Xác nhận, trùng báo ngay.
  const rowErrors = useFlatRowErrors();
  const tableWrapRef = useRef<HTMLDivElement>(null);
  const computeErrors = (): RowErrors[] => {
    const out: RowErrors[] = [];
    const complete = groups.map((g) => !!g.vehicleCode && !!g.suffix);
    const keys = groups.map((g, i) => (complete[i] ? vehicleSuffixKeyOf(g.vehicleCode, g.suffix) : null));
    groups.forEach((g, gi) => {
      const p: RowProblem[] = [];
      if (!complete[gi]) {
        const miss = [!g.vehicleCode && "Chủng loại xe", !g.suffix && "Phân loại"].filter(Boolean).join(" + ");
        p.push({ keys: ["head"], msg: `thiếu ${miss}`, missing: true });
      } else {
        const dups = keys.flatMap((k, j) => (j !== gi && k === keys[gi] ? [j + 1] : []));
        if (dups.length) p.push({ keys: ["head"], msg: `trùng nhóm cột với cột ${dups.join(", ")}` });
      }
      if (p.length) out.push({ id: `col:${g.id}`, n: 0, where: "", label: `Cột ${gi + 1}`, problems: p });
    });
    rows.forEach((r, si) => {
      const p: RowProblem[] = [];
      if (distancesRaw[si] === "") p.push({ keys: ["distance"], msg: "thiếu Cung độ", missing: true });
      if (r.slope === "") p.push({ keys: ["slope"], msg: "thiếu Độ dốc", missing: true });
      if (p.length) out.push({ id: `row:${r.id}`, n: si + 1, where: "", problems: p });
    });
    distancesRaw.slice(slopesRaw.length).forEach((d, i) => {
      if (d === "") out.push({ id: `extra:${i}`, n: slopesRaw.length + i + 1, where: "", problems: [{ keys: ["distance"], msg: "thiếu Cung độ", missing: true }] });
    });
    return out;
  };
  useEffect(() => {
    if (open) rowErrors.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => rowErrors.live(computeErrors()), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, groups, rows, distancesRaw, slopesRaw]);

  // ── 2026-12-09 (chủ dự án: các biểu tạo mới lưới nhiều dòng phải đủ lọc cột / chép cột-dòng / chỉnh hàng-cột / ẩn cột) ──
  // Lọc kiểu Excel ở tiêu đề cột (Cung độ, Độ dốc, từng cột giá trị): chỉ ẨN dòng, Lưu vẫn lưu tất cả. Khoá dòng = `row:<id>` (khớp khung lỗi).
  const rowFilter = useFlatRowFilter(
    rows,
    (r, i, key) => (key === "distance" ? (distancesRaw[i] ?? "").trim() : key === "slope" ? r.slope.trim() : (values[r.id]?.[key] ?? "").trim()),
    (r) => `row:${r.id}`,
  );
  // Bố cục bảng: kéo cột / kiểu cột / chiều cao hàng, nhớ theo trình duyệt. Khoá cột giá trị theo "<xe>.<phân loại>_<giá trị>" (bền qua các lần mở);
  // nhóm chưa chọn đủ xe + phân loại dùng khoá tạm theo id nhóm.
  const layoutKeyOf = (g: ColumnGroup, d: string) => (g.vehicleCode && g.suffix ? `v:${buildColumnKey(vehicleSuffixKeyOf(g.vehicleCode, g.suffix), Number(d))}` : `g${g.id}:${d}`);
  const layoutCols = useMemo(
    () => [
      { key: "distance", label: "Cung độ" },
      { key: "slope", label: "Độ dốc" },
      ...groups.flatMap((g) =>
        colVals.map((d) => ({ key: layoutKeyOf(g, d), label: g.vehicleCode && g.suffix ? buildColumnKey(vehicleSuffixKeyOf(g.vehicleCode, g.suffix), Number(d)) : `…_${d}` })),
      ),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [groups, colVals],
  );
  const layout = useTableLayout(
    "fuelnorm-create",
    layoutCols,
    NO_ROWS,
    () => "",
    // mỗi nhóm cột phải đủ rộng chứa 2 ô chọn (Chủng loại xe, Phân loại) + nút "+"/"x": ít giá trị cột thì nới từng cột ra
    (k) => (k === "distance" || k === "slope" ? 130 : Math.max(128, Math.ceil(260 / Math.max(1, colVals.length)))),
    70,
  );

  if (!open) return null;

  /** "+" ở ô: chèn một mục trống ngay dưới vị trí `index` để gõ giá trị mới (chỉ một mục trống mỗi danh sách). */
  const insertBlank = (set: (fn: (p: string[]) => string[]) => void, reset: () => void, index: number) => {
    reset();
    set((prev) => (prev.includes("") ? prev : [...prev.slice(0, index + 1), "", ...prev.slice(index + 1)]));
  };
  /** Chốt giá trị vừa gõ ở mục trống: hợp lệ → điền vào đúng vị trí; rỗng/sai/trùng → bỏ mục trống (sai thì báo lỗi). */
  const commitBlank = (raw: string, set: (fn: (p: string[]) => string[]) => void, clear: () => void, allowDup = false) => {
    const n = normNumber(raw);
    if (raw.trim() && n == null) setError(`Phải là số: ${raw.trim()}`);
    set((prev) => {
      const at = prev.indexOf("");
      if (at < 0) return prev;
      if (n == null || (!allowDup && prev.some((d) => d !== "" && Number(d) === Number(n)))) return prev.filter((d) => d !== "");
      const next = [...prev];
      next[at] = n;
      return next;
    });
    clear();
  };
  const removeAt = (set: (fn: (p: string[]) => string[]) => void, index: number) => set((prev) => prev.filter((_, i) => i !== index));
  /**
   * Ô gõ của dòng mới (Cung độ / Độ dốc cùng một dòng, dùng chung một cặp +/x): Enter ở Cung độ → nhảy sang Độ dốc, Enter ở Độ dốc → chốt cả hai;
   * rời khỏi dòng (không phải chuyển giữa hai ô của dòng) cũng chốt cả hai; Esc huỷ cả hai.
   */
  const blankInput = (which: "distance" | "slope", value: string, setValue: (v: string) => void) => (
    <input
      className="field"
      data-blank={which}
      style={{ flex: "1 1 0", minWidth: 110, width: "100%", height: 30 }}
      autoFocus={which === "distance" || !blankDistanceActive}
      inputMode="decimal"
      placeholder={which === "distance" ? "Cung độ" : "Độ dốc"}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const next = which === "distance" ? e.currentTarget.closest("tr")?.querySelector<HTMLInputElement>("input[data-blank=slope]") : null;
          if (next) next.focus();
          else commitBlankAll();
        } else if (e.key === "Escape") cancelBlankAll();
      }}
      onBlur={(e) => {
        const to = e.relatedTarget as HTMLElement | null;
        if (to?.dataset?.blank && to.closest("tr") === e.currentTarget.closest("tr")) return;
        commitBlankAll();
      }}
    />
  );
  const actionButtons = (onAdd: () => void, onRemove: (() => void) | null, what: string, onCopy?: () => void) => (
    <span className="time-actions">
      <button className="icon-mini" onClick={onAdd} title={`Thêm ${what} vào dòng dưới`} aria-label={`Thêm ${what} vào dòng dưới`}>
        <DIcon name="plus" />
      </button>
      {onCopy && (
        <button className="icon-mini" onClick={onCopy} title="Chép dòng này (kèm giá trị) xuống dòng dưới" aria-label="Chép dòng này xuống dòng dưới">
          <DIcon name="copy" />
        </button>
      )}
      {onRemove && (
        <button className="icon-mini x" onClick={onRemove} title={`Xoá ${what} này`} aria-label={`Xoá ${what} này`}>
          <DIcon name="x" />
        </button>
      )}
    </span>
  );
  const cancelBlankDistance = () => {
    setBlankDistance("");
    setDistances((p) => p.filter((d) => d !== ""));
  };
  const cancelBlankSlope = () => {
    setBlankSlope("");
    setSlopes((p) => p.filter((d) => d !== ""));
  };
  const blankDistanceActive = distancesRaw.includes("");
  const commitBlankAll = () => {
    if (distancesRaw.includes("")) commitBlank(blankDistance, setDistances, () => setBlankDistance(""), true);
    if (slopesRaw.includes("")) commitBlank(blankSlope, setSlopes, () => setBlankSlope(""), true);
  };
  const cancelBlankAll = () => {
    cancelBlankDistance();
    cancelBlankSlope();
  };
  /** "+" dùng chung: chèn dòng mới (Cung độ + Độ dốc cùng trống) ngay dưới dòng `index`. */
  const addRowBelow = (index: number) => {
    setBlankDistance("");
    setBlankSlope("");
    insertBlank(setDistances, () => undefined, index);
    insertBlank(setSlopes, () => undefined, index);
  };
  /**
   * "Chép dòng": thêm ngay dưới dòng `index` một dòng cùng Cung độ + Độ dốc và cùng các giá trị đã nhập. Chèn ĐỒNG THỜI vào danh sách
   * dòng, hai danh sách Cung độ / Độ dốc và bảng giá trị (cùng một lần cập nhật) để bước đồng bộ dòng theo Độ dốc khớp đúng từng dòng
   * theo thứ tự — kể cả khi Độ dốc trùng nhau.
   */
  const copyRowAt = (index: number) => {
    const src = rows[index];
    if (!src) return;
    const id = nextId();
    setRows((prev) => {
      const at = prev.findIndex((x) => x.id === src.id);
      return insertAt(prev, at < 0 ? prev.length : at + 1, { ...src, id, versionId: undefined, rowKey: undefined });
    });
    setValues((prev) => ({ ...prev, [id]: { ...(prev[src.id] ?? {}) } }));
    setSlopes((prev) => insertAt(prev, index + 1, src.slope));
    if (index < distancesRaw.length) setDistances((prev) => insertAt(prev, index + 1, prev[index] ?? ""));
    toast.success(`Đã chép dòng ${index + 1} xuống dòng ${index + 2}.`);
  };
  /**
   * Sao chép NGANG (2026-12-10): chép thời gian + mọi giá trị của MỘT dòng sang các dòng khác theo số dòng ("3", "3-5", "2,4,7").
   * Cung độ và Độ dốc là khoá của dòng nên giữ nguyên.
   */
  const copyRowTo = (index: number, spec: string) => {
    const src = rows[index];
    if (!src) return;
    const parsed = parseRowSpec(spec, index + 1, rows.length);
    if (!parsed.ok) return void toast.error(parsed.error);
    const ids = new Set(parsed.targets.map((n) => rows[n - 1]?.id).filter((x): x is number => x != null));
    if (ids.size === 0) return void toast.error(`Bảng chỉ có ${rows.length} dòng.`);
    setRows((prev) => prev.map((r) => (ids.has(r.id) ? { ...r, from: src.from, to: src.to } : r)));
    setValues((prev) => {
      const next = { ...prev };
      for (const id of ids) next[id] = { ...(prev[src.id] ?? {}) };
      return next;
    });
    toast.success(`Đã chép dòng ${index + 1} sang ${ids.size} dòng.`);
  };
  /** "x" dùng chung: xoá cả Cung độ lẫn Độ dốc của dòng `index`. */
  const removeRowAt = (index: number) => {
    removeAt(setDistances, index);
    removeAt(setSlopes, index);
  };

  const changeYear = (y: number) => {
    setYear(y);
    setRows((prev) => prev.map((r) => ({ ...r, from: shiftToYear(r.from, y), to: shiftToYear(r.to, y) })));
  };

  // ── nhóm cột ──
  const addGroupAfter = (id: number) =>
    setGroups((prev) => {
      const at = prev.findIndex((g) => g.id === id);
      const next = [...prev];
      next.splice(at + 1, 0, { id: nextId(), vehicleCode: "", suffix: "" });
      return next;
    });
  const addGroup = () => setGroups((prev) => [...prev, { id: nextId(), vehicleCode: "", suffix: "" }]);
  const removeGroup = (id: number) => setGroups((prev) => (prev.length === 1 ? prev : prev.filter((g) => g.id !== id)));
  const setGroupField = (id: number, field: "vehicleCode" | "suffix", value: string) =>
    setGroups((prev) => prev.map((g) => (g.id !== id ? g : { ...g, [field]: value })));

  const setCell = (rowId: number, key: string, value: string) =>
    setValues((prev) => ({ ...prev, [rowId]: { ...(prev[rowId] ?? {}), [key]: value } }));

  const groupKeyOf = (g: ColumnGroup) => vehicleSuffixKeyOf(g.vehicleCode, g.suffix);
  const colKeyOf = (g: ColumnGroup, distance: string) => buildColumnKey(groupKeyOf(g), Number(distance));

  // ── Menu "⋯" ở tiêu đề cột giá trị (mỗi ô lá = một cột `<nhóm>|<giá trị cột>`; Cung độ/Độ dốc chỉ hiển thị nên không có menu) ──
  const valueColLabel = (g: ColumnGroup, d: string) => (g.vehicleCode && g.suffix ? colKeyOf(g, d) : `…_${d}`);
  const valueCols = groups.flatMap((g) => colVals.map((d) => ({ key: cellKey(g.id, d), label: valueColLabel(g, d), d })));
  const fillValueColumn = (ck: string) => {
    const label = valueCols.find((c) => c.key === ck)?.label ?? ck;
    const src = pickSourceRow(rows, focusedRow.current, (r) => isFilled(values[r.id]?.[ck]) && !rowFilter.isHidden(r, rows.indexOf(r)));
    if (src < 0) return void toast.error(`Chưa có ô nào của cột "${label}" có giá trị để điền.`);
    const v = values[rows[src].id]?.[ck] ?? "";
    setValues((prev) => {
      const out = { ...prev };
      rows.forEach((r, i) => {
        if (rowFilter.isHidden(r, i)) return; // đang lọc: chỉ điền dòng đang hiện
        out[r.id] = { ...(prev[r.id] ?? {}), [ck]: v };
      });
      return out;
    });
    toast.success(`Đã điền cả cột "${label}" theo dòng ${src + 1}.`);
  };
  const copyValueColumn = (srcCk: string, dstCk: string) => {
    setValues((prev) => {
      const out = { ...prev };
      rows.forEach((r, i) => {
        if (rowFilter.isHidden(r, i)) return; // đang lọc: chỉ chép dòng đang hiện
        out[r.id] = { ...(prev[r.id] ?? {}), [dstCk]: prev[r.id]?.[srcCk] ?? "" };
      });
      return out;
    });
    const lb = (ck: string) => valueCols.find((c) => c.key === ck)?.label ?? ck;
    toast.success(`Đã chép cột "${lb(srcCk)}" sang cột "${lb(dstCk)}".`);
  };

  // ── Nhập liệu thông minh (ảnh/Excel): dòng = Độ dốc, cột = "<xe>.<phân loại>_<cung độ>" ──
  /** Tiêu đề cột trong bảng nguồn → khoá cột chuẩn; xe và phân loại phải có trong danh mục. */
  const quickColKey = (raw: string): string | null => {
    const p = parseColumnKey(raw.trim().replace(/\s+/g, ""));
    const s = p ? parseVehicleSuffixKey(p.vehicleSuffixKey) : null;
    if (!p || !s) return null;
    const v = vehicles.find((x) => normText(x.code) === normText(s.vehicleCode));
    const c = classifications.find((x) => normText(x.code) === normText(s.suffix));
    return v && c ? buildColumnKey(vehicleSuffixKeyOf(v.code, c.code), p.distance) : null;
  };
  /** Vì sao một tiêu đề cột không nhận ra — nhóm theo nguyên nhân để người dùng biết cần thêm gì vào danh mục. */
  const explainColKey = (raw: string): string | null => {
    const t = raw.trim().replace(/\s+/g, "");
    const us = t.lastIndexOf("_");
    if (us < 0) return "Tiêu đề thiếu phần Cung độ (dạng đúng: Chủng loại xe.Phân loại_Cung độ, vd CAT777E.BK_0,05)";
    if (Number.isNaN(Number(t.slice(us + 1).replace(",", ".")))) return `Cung độ “${t.slice(us + 1)}” không phải số`;
    const p = parseColumnKey(t);
    const s = p ? parseVehicleSuffixKey(p.vehicleSuffixKey) : null;
    if (!s) return "Tiêu đề thiếu dấu chấm giữa Chủng loại xe và Phân loại (dạng đúng: CAT777E.BK_0,05)";
    const v = vehicles.find((x) => normText(x.code) === normText(s.vehicleCode));
    const c = classifications.find((x) => normText(x.code) === normText(s.suffix));
    if (v && c) return null;
    // cụm "Chủng loại xe + Phân loại + Cung độ": cho biết từng phần đạt/không; cung độ tự do nên luôn hợp lệ khi là số
    const part = (ok: boolean, label: string, val: string, where: string) => `${label} “${val}” ${ok ? "✓" : `✗ chưa có trong danh mục ${where}`}`;
    return [part(!!v, "Chủng loại xe (NL)", s.vehicleCode, "Chủng loại xe (NL)"), part(!!c, "Phân loại", s.suffix, "Phân loại"), "Cung độ ✓ (số hợp lệ, tự thêm)"].join(" · ");
  };
  /** Các phần của tiêu đề cột chưa có trong danh mục (để tạo ngay trong cửa sổ nhập thông minh). */
  const missingColParts = (raw: string): { path: string; label: string; value: string }[] => {
    const p = parseColumnKey(raw.trim().replace(/\s+/g, ""));
    const s = p ? parseVehicleSuffixKey(p.vehicleSuffixKey) : null;
    if (!s) return [];
    const out: { path: string; label: string; value: string }[] = [];
    if (!vehicles.some((x) => normText(x.code) === normText(s.vehicleCode))) out.push({ path: "/vehicle-fuel-classes", label: "Chủng loại xe (NL)", value: s.vehicleCode });
    if (!classifications.some((x) => normText(x.code) === normText(s.suffix))) out.push({ path: "/classifications", label: "Phân loại", value: s.suffix });
    return out;
  };
  /** Thêm độ dốc, cung độ, nhóm cột thấy trong bảng nguồn (nhóm trống đầu tiên được dùng lại) rồi điền giá trị. */
  const applyQuick = (res: MxResult) => {
    const eq = (a: string, b: string) => Number(a) === Number(b);
    // Độ dốc được phép TRÙNG và giữ NGUYÊN như đã nhập: mỗi dòng của bảng nguồn là MỘT dòng riêng; lần thứ k của một độ dốc dùng lại dòng thứ k đã có (nếu có), còn lại thêm mới
    const keyOf = (s: string) => String(Number(s));
    const entries = res.entries ?? res.rows.map((r) => ({ row: r, cells: res.cells.filter((c) => c.row === r).map(({ col, value }) => ({ col, value })) }));
    const nextSlopes = slopesRaw.filter(Boolean);
    const existingIds = new Map<string, number[]>();
    rows.forEach((r) => {
      if (r.slope !== "") existingIds.set(keyOf(r.slope), [...(existingIds.get(keyOf(r.slope)) ?? []), r.id]);
    });
    const seenCount = new Map<string, number>();
    const entryRowId: number[] = [];
    const newRows: Row[] = [];
    entries.forEach((en) => {
      const k = keyOf(en.row);
      const n = seenCount.get(k) ?? 0;
      seenCount.set(k, n + 1);
      const ids = existingIds.get(k) ?? [];
      if (n < ids.length) entryRowId.push(ids[n]);
      else {
        const slope = normNumber(en.row) ?? en.row;
        nextSlopes.push(slope);
        const nr: Row = { id: nextId(), slope, from: rows[0]?.from ?? `${year}-01-01`, to: rows[0]?.to ?? `${year}-12-31` };
        newRows.push(nr);
        entryRowId.push(nr.id);
      }
    });
    // cung độ + nhóm cột
    const nextDist = [...colVals];
    // Giá trị của các cột ngang = phần ĐUÔI tiêu đề cột ("<xe>.<phân loại>_<giá trị>") — ĐỘC LẬP với cột Cung độ dọc bên trái (cột Cung độ của bảng nguồn đi vào danh sách Cung độ dọc).
    const distOf = new Map<number, string>();
    const nextGroups = [...groups];
    const groupIdOf = new Map<string, number>();
    nextGroups.forEach((g) => g.vehicleCode && g.suffix && groupIdOf.set(groupKeyOf(g), g.id));
    res.cols.forEach((ck) => {
      const p = parseColumnKey(ck);
      const s = p ? parseVehicleSuffixKey(p.vehicleSuffixKey) : null;
      if (!p || !s) return;
      if (!distOf.has(p.distance)) {
        const have = nextDist.find((d) => eq(d, String(p.distance)));
        if (!have) nextDist.push(String(p.distance));
        distOf.set(p.distance, have ?? String(p.distance));
      }
      if (!groupIdOf.has(p.vehicleSuffixKey)) {
        const blankAt = nextGroups.findIndex((g) => !g.vehicleCode && !g.suffix);
        const id = blankAt >= 0 ? nextGroups[blankAt].id : nextId();
        const ng: ColumnGroup = { id, vehicleCode: s.vehicleCode, suffix: s.suffix };
        if (blankAt >= 0) nextGroups[blankAt] = ng;
        else nextGroups.push(ng);
        groupIdOf.set(p.vehicleSuffixKey, id);
      }
    });
    nextDist.sort((a, b) => Number(a) - Number(b));
    setSlopes(nextSlopes);
    setColVals(nextDist);
    // cột "Cung độ" dọc của bảng nguồn → danh sách Cung độ dọc (giữ thứ tự, cho phép trùng để khớp từng dòng độ dốc)
    if (res.side?.distance?.length)
      setDistances((p) => [...p.filter(Boolean), ...res.side!.distance.map((x) => normNumber(x) ?? x)]); // giữ nguyên thứ tự và các giá trị trùng — mỗi mục đi kèm một dòng độ dốc
    setGroups(nextGroups);
    if (newRows.length) setRows((prev) => [...prev, ...newRows]);
    setValues((prev) => {
      const out = { ...prev };
      entries.forEach((en, i) => {
        const rowId = entryRowId[i];
        en.cells.forEach((c) => {
          const p = parseColumnKey(c.col);
          const gid = p ? groupIdOf.get(p.vehicleSuffixKey) : undefined;
          const d = p ? distOf.get(p.distance) : undefined;
          if (gid != null && d != null) out[rowId] = { ...(out[rowId] ?? {}), [cellKey(gid, d)]: c.value };
        });
      });
      return out;
    });
    toast.success(`Đã thêm ${entries.length} dòng độ dốc (${entries.reduce((a, e) => a + e.cells.length, 0)} ô) từ bảng nguồn.`);
  };

  const validate = (): string | null => {
    if (distancesRaw.includes("") || slopesRaw.includes("")) return "Có dòng chưa nhập Cung độ / Độ dốc.";
    if (colVals.length === 0) return "Chọn ít nhất một giá trị cột (Chủng loại xe. Phân loại_Giá trị).";
    if (slopes.length === 0) return "Chọn ít nhất một Độ dốc.";
    if (groups.some((g) => !g.vehicleCode || !g.suffix)) return "Có cột chưa chọn đủ Chủng loại xe + Phân loại.";
    // Sao chép = tạo bản MỚI: năm đích không được trùng năm đã có dữ liệu
    if (mode === "copyYear" && versions.some((v) => (v.effectiveFrom ?? "").startsWith(`${year}-`)))
      return `Năm ${year} đã có dữ liệu định mức nhiên liệu — chọn năm khác để sao chép (hoặc dùng Sửa).`;
    const keys = groups.map(groupKeyOf);
    if (new Set(keys).size !== keys.length) return "Có cột bị trùng nhau (cùng Chủng loại xe + Phân loại).";
    if (!rows.some((r) => groups.some((g) => colVals.some((d) => values[r.id]?.[cellKey(g.id, d)]?.trim())))) return "Chưa nhập giá trị nào.";
    return null;
  };

  const handleSubmit = async () => {
    // lỗi theo cột / dòng (mẫu chung) trước, rồi mới tới lỗi chung của cả bảng
    const errs = computeErrors();
    rowErrors.submit(errs);
    if (errs.length) {
      setError(null);
      toast.error(`${errs.length} chỗ chưa đủ / sai (${errs.slice(0, 4).map((e) => e.label ?? `dòng ${e.n}`).join(", ")}${errs.length > 4 ? ", …" : ""}) — chưa lưu.`);
      return;
    }
    const msg = validate();
    if (msg) return setError(msg);
    setError(null);
    setSubmitting(true);
    try {
      // Các dòng cùng khoảng thời gian → cùng một phiên bản lưới
      const byPeriod = new Map<string, Row[]>();
      for (const r of rows) byPeriod.set(`${r.from}|${r.to}`, [...(byPeriod.get(`${r.from}|${r.to}`) ?? []), r]);

      let saved = 0;
      const usedOrigin = new Set<number>();
      for (const [period, group] of [...byPeriod.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
        const [from, to] = period.split("|");
        const existing = versions.find((v) => v.effectiveFrom === from);
        let grid: MatrixGrid = existing
          ? await matrixService.getGrid(DMNL_CODE, existing.versionId)
          : await matrixService.createVersion(DMNL_CODE, { effectiveFrom: from, effectiveTo: to, note: `Định mức nhiên liệu năm ${year}`, copyCells: false });
        // Sửa: phiên bản gốc của năm (trùng ngày bắt đầu) → cập nhật tại chỗ; chỉ xoá phần đã nạp mà người dùng bỏ đi
        const origin = isEdit && existing ? originRef.current.get(existing.versionId) : undefined;
        if (origin && existing) usedOrigin.add(existing.versionId);
        if (origin && grid.effectiveTo !== to) {
          grid = await matrixService.updateVersion(DMNL_CODE, grid.versionId, {
            effectiveFrom: from,
            effectiveTo: to,
            versionLabel: grid.versionLabel ?? undefined,
            note: grid.note ?? undefined,
          });
        }

        // Mỗi dòng của form = MỘT dòng của bảng, kể cả Độ dốc trùng: dòng đã có giữ khoá cũ, dòng mới tự sinh khoá riêng ("10", "10#2", …).
        const keyOfRow = new Map<number, string>();
        const usedKeys = new Set<string>(group.flatMap((r) => (r.rowKey ? [r.rowKey] : [])));
        group.forEach((r) => {
          if (r.rowKey) return void keyOfRow.set(r.id, r.rowKey);
          const base = String(Number(r.slope));
          let k = base;
          for (let n = 2; usedKeys.has(k); n++) k = `${base}#${n}`;
          usedKeys.add(k);
          keyOfRow.set(r.id, k);
        });
        const rowKeyOfRow = (r: Row) => keyOfRow.get(r.id) as string;
        // khoá cột: dùng lại khoá đang có (có thể viết "0,05") để không sinh cột trùng
        const colMap = colKeyMapOf(grid);
        const colKeyIn = (g: ColumnGroup, d: string) => colMap.get(`${groupKeyOf(g)}|${Number(d)}`) ?? colKeyOf(g, d);

        const wantedRowKeys = new Set(group.map((r) => rowKeyOfRow(r)));
        // Form dựng đủ nhóm cột × mọi giá trị cột (kể cả tổ hợp file nguồn không có) → chỉ TẠO cột thật sự có số liệu; Sửa giữ nguyên các cột đã có.
        const hasData = (g: ColumnGroup, d: string) => group.some((r) => values[r.id]?.[cellKey(g.id, d)]?.trim());
        const wantedColKeys = new Set(groups.flatMap((g) => colVals.filter((d) => isEdit || hasData(g, d)).map((d) => colKeyIn(g, d))));
        if (origin) {
          for (const k of origin.rowKeys) {
            if (!wantedRowKeys.has(k) && grid.rows.some((r) => r.key === k)) grid = await matrixService.removeRow(DMNL_CODE, grid.versionId, k);
          }
          for (const k of origin.colKeys) {
            if (!wantedColKeys.has(k) && grid.cols.some((c) => c.key === k)) grid = await matrixService.removeCol(DMNL_CODE, grid.versionId, k);
          }
        }

        // Gửi MỌI dòng (không chỉ dòng mới): kèm Cung độ đi kèm và thứ tự đúng như form; dòng đã có thì máy chủ chỉ cập nhật phần đi kèm + thứ tự.
        grid = await matrixService.addRows(
          DMNL_CODE,
          grid.versionId,
          group.map((r) => {
            const gi = rows.indexOf(r);
            const aux = distancesRaw[gi];
            return { key: rowKeyOfRow(r), label: String(Number(r.slope)), numericValue: Number(r.slope), sortOrder: gi + 1, aux: aux ? aux : null };
          }),
        );
        const haveCols = new Set(grid.cols.map((c) => c.key));
        const newColKeys = [...wantedColKeys].filter((k) => !haveCols.has(k));
        if (newColKeys.length) grid = await matrixService.addCols(DMNL_CODE, grid.versionId, newColKeys.map((k) => ({ key: k, label: k })));

        const cells: MatrixCellUpsert[] = [];
        for (const r of group) {
          for (const g of groups) {
            for (const d of colVals) {
              const raw = values[r.id]?.[cellKey(g.id, d)]?.trim();
              const num = raw ? Number(raw.replace(",", ".")) : NaN;
              const rowKey = rowKeyOfRow(r);
              const colKey = colKeyIn(g, d);
              if (raw && !Number.isNaN(num)) cells.push({ rowKey, colKey, value: num });
              else if (origin && grid.cells?.[rowKey]?.[colKey] != null) cells.push({ rowKey, colKey, value: null });
            }
          }
        }
        if (cells.length) await matrixService.saveCells(DMNL_CODE, grid.versionId, cells);
        saved += cells.length;
      }
      // Sửa: phiên bản gốc không còn khoảng thời gian nào khớp (người dùng đã đổi/xoá khoảng đó) → xoá
      if (isEdit) {
        for (const id of originRef.current.keys()) {
          if (!usedOrigin.has(id)) await matrixService.deleteVersion(DMNL_CODE, id);
        }
      }
      toast.success(`Đã lưu ${saved} ô định mức nhiên liệu (${byPeriod.size} khoảng thời gian).`);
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

  const title = isEdit ? "Sửa định mức nhiên liệu" : mode === "copyYear" ? "Sao chép định mức nhiên liệu" : "Thêm mới định mức nhiên liệu";
  const subtitle = isEdit
    ? "Sửa thời gian và giá trị định mức đã có (không thêm/bớt cung độ, độ dốc, nhóm cột)."
    : mode === "copyYear"
      ? "Chọn năm đích, chỉnh lại nếu cần rồi lưu — bảng sẽ được tạo mới cho năm đó."
      : "Chọn năm, cung độ và độ dốc; mỗi nhóm cột chọn chủng loại xe + phân loại — rồi nhập định mức.";
  // Cột giá trị đang hiện (nút "Hiển thị cột" ẩn theo giá trị cột, áp cho mọi nhóm; ẩn không xoá số đã nhập — kiểm tra/lưu vẫn chạy trên mọi cột).
  // Nếu bộ ẩn đã nhớ từ lần trước trùng cả các giá trị cột hiện có thì hiện hết, để nhóm cột không bị mất.
  const visVals = (() => {
    const v = colVals.filter((d) => !layout.hidden.has(hideKeyOf(d)));
    return v.length ? v : colVals;
  })();
  const nDist = Math.max(1, visVals.length);
  const groupW = (g: ColumnGroup) => (visVals.length === 0 ? EMPTY_GROUP_W : visVals.reduce((s, d) => s + layout.widthOf(layoutKeyOf(g, d)), 0));
  const tableWidth = 104 + ACT_W + layout.widthOf("distance") + layout.widthOf("slope") + groups.reduce((s, g) => s + groupW(g), 0) + ADDGROUP_W;
  const bodyCols = 4 + nDist * groups.length + 1;
  /** Tới dòng lỗi — dòng đang bị lọc ẩn thì bỏ lọc trước. */
  const jumpTo = (id: string) => {
    if (rowFilter.hidden.has(id)) {
      rowFilter.clear();
      setTimeout(() => jumpToRowEl(tableWrapRef.current, id), 50);
    } else jumpToRowEl(tableWrapRef.current, id);
  };
  // Cung độ nằm cạnh Độ dốc theo THỨ TỰ (như Excel); danh sách Cung độ dài hơn Độ dốc thì các dòng thừa chỉ hiện cung độ
  const extraDistances = distancesRaw.slice(slopesRaw.length);
  const vehicleOptions = (current: string) =>
    current && !vehicles.some((c) => c.code === current) ? [{ id: -1, code: current, name: "" }, ...vehicles] : vehicles;
  const suffixOptions = (current: string) =>
    current && !classifications.some((c) => c.code === current) ? [{ id: -1, code: current, name: "" }, ...classifications] : classifications;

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
              summary={`${draft.pending.data.slopesRaw.filter(Boolean).length} độ dốc`}
              onRestore={() => {
                const d = draft.restore();
                if (d) applyDraft(d);
              }}
              onDiscard={draft.discard}
            />
          )}
          <div className="entry-top" style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: 14, marginBottom: 18 }}>
            <div className="form-group" style={{ width: 120 }}>
              <label>Năm *</label>
              <select className="field" value={String(year)} disabled={isEdit} onChange={(e) => changeYear(Number(e.target.value))}>
                {(YEAR_OPTIONS.includes(year) ? YEAR_OPTIONS : [year, ...YEAR_OPTIONS]).map((y) => (
                  <option key={y} value={String(y)}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group" style={{ minWidth: 280, flex: "1 1 280px" }}>
              <label>Cung độ (km) *</label>
              <NumberChipsInput values={distances} onChange={setDistances} placeholder="Gõ cung độ rồi Enter (vd 0,1) ..." onError={setError} readOnly={isEdit} allowDuplicates />
            </div>

            <div className="form-group" style={{ minWidth: 280, flex: "1 1 280px" }} title="Giá trị ở đuôi tiêu đề các cột ngang (Chủng loại xe. Phân loại_Giá trị) — không liên quan tới Cung độ ở cột dọc">
              <label>Giá trị cột *</label>
              <NumberChipsInput values={colVals} onChange={setColVals} placeholder="Gõ giá trị rồi Enter (vd 0,05) ..." onError={setError} readOnly={isEdit} />
            </div>

            <div className="form-group" style={{ minWidth: 280, flex: "1 1 280px" }}>
              <label>Độ dốc *</label>
              <NumberChipsInput values={slopes} onChange={setSlopes} placeholder="Gõ độ dốc rồi Enter (vd 10) ..." onError={setError} readOnly={isEdit} allowDuplicates />
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
            {mode === "create" && (
              <button className="btn" type="button" onClick={() => setQuickOpen(true)} title="Chụp ảnh bảng / chọn file Excel — tự tách độ dốc, nhóm cột, cung độ và giá trị">
                <DIcon name="upload" /> Nhập liệu thông minh (Ảnh/Excel)
              </button>
            )}
            <TableLayoutButton
              layout={layout}
              columns={layoutCols.filter((c) => c.key === "distance" || c.key === "slope" || visVals.some((d) => groups.some((g) => layoutKeyOf(g, d) === c.key)))}
            />
            {/* chỉ cột giá trị (không bắt buộc) được ẩn; Cung độ / Độ dốc / nhóm cột (chủng loại xe, phân loại) là định danh nên luôn hiện */}
            <ColumnToggleButton layout={layout} columns={colVals.map((d) => ({ key: hideKeyOf(d), label: `Cột giá trị ${d} (mọi nhóm)` }))} />
            <FlatFilterStatus filter={rowFilter} total={rows.length} />
          </div>

          {rowErrors.list.length > 0 && (
            <div style={{ marginBottom: 10 }}>
              <FlatErrorPanel errors={rowErrors} onJump={jumpTo} />
            </div>
          )}
          <div
              ref={tableWrapRef}
              className="modal-table-scroll entry-clean-wrap"
              // bảng tự cuộn trong khung (tiêu đề dính sát mép trên khung, không hở); chừa chỗ cho phần chọn ở trên + chân cửa sổ
              style={{ width: "fit-content", maxWidth: "100%", overflow: "auto", maxHeight: isFullscreen ? "calc(100vh - 300px)" : "calc(100vh - 340px)" }}
            >
            <table className={`entry-table entry-clean vo-table vo-table-3 ${layout.tableClass}`} style={{ tableLayout: "fixed", width: tableWidth, minWidth: 0 }}>
              <colgroup>
                <col style={{ width: 104 }} />
                <col style={{ width: ACT_W }} />
                <col style={{ width: layout.widthOf("distance") }} />
                <col style={{ width: layout.widthOf("slope") }} />
                {groups.flatMap((g) =>
                  visVals.length === 0
                    ? [<col key={`${g.id}-empty`} style={{ width: EMPTY_GROUP_W }} />]
                    : visVals.map((d) => <col key={`${g.id}-${d}`} style={{ width: layout.widthOf(layoutKeyOf(g, d)) }} />),
                )}
                <col style={{ width: ADDGROUP_W }} />
              </colgroup>
              <thead>
                <tr>
                  <th rowSpan={3} style={{ textAlign: "center" }}>
                    STT
                  </th>
                  <th rowSpan={3} style={{ textAlign: "center" }}>
                    Thao tác
                  </th>
                  <th rowSpan={3} style={{ position: "relative" }}>
                    <ThHead label="Cung độ">
                    <FlatFilterButton filter={rowFilter} colKey="distance" title="Cung độ" container={tableWrapRef} />
                    </ThHead>
                    <ColResizer colKey="distance" layout={layout} />
                  </th>
                  <th rowSpan={3} style={{ position: "relative" }}>
                    <ThHead label="Độ dốc">
                    <FlatFilterButton filter={rowFilter} colKey="slope" title="Độ dốc" container={tableWrapRef} />
                    </ThHead>
                    <ColResizer colKey="slope" layout={layout} />
                  </th>
                  <th colSpan={nDist * groups.length} className="fa-group" style={{ textAlign: "center" }}>
                    <div style={{ position: "sticky", left: 8, width: "fit-content", textAlign: "left" }}>Chủng loại xe. Phân loại_Giá trị</div>
                  </th>
                  <th rowSpan={3} className="fa-group">
                    {!isEdit && (
                      <button className="btn vo-addgroup" onClick={addGroup} title="Thêm nhóm cột">
                        <DIcon name="plus" /> Thêm nhóm
                      </button>
                    )}
                  </th>
                </tr>
                <tr>
                  {groups.map((g) => (
                    <th
                      key={g.id}
                      colSpan={nDist}
                      data-row-id={`col:${g.id}`}
                      {...rowErrors.cellProps(`col:${g.id}`, "head")}
                      className={`fa-sub ${rowErrors.cellProps(`col:${g.id}`, "head").className}`}
                    >
                      <div className="vo-grouphead vo-stack" style={{ position: "sticky", left: 8, width: Math.min(210, groupW(g) - 24) }}>
                        <select
                          className="field"
                          style={{ width: "100%", paddingLeft: 8, paddingRight: 22, textOverflow: "ellipsis" }}
                          title={vehicles.find((c) => c.code === g.vehicleCode)?.name ?? ""}
                          value={g.vehicleCode}
                          onChange={(e) => setGroupField(g.id, "vehicleCode", e.target.value)}
                        >
                          <option value="">Chủng loại xe</option>
                          {vehicleOptions(g.vehicleCode).map((c) => (
                            <option key={c.id} value={c.code} title={c.name} {...refOptionProps(c.code, c.name)} />
                          ))}
                        </select>
                        <select
                          className="field"
                          style={{ flex: "1 1 0", minWidth: 0, paddingLeft: 8, paddingRight: 22 }}
                          title={classifications.length === 0 ? "Chưa có Phân loại — thêm ở danh mục Phân loại" : (classifications.find((c) => c.code === g.suffix)?.name ?? "")}
                          value={g.suffix}
                          onChange={(e) => setGroupField(g.id, "suffix", e.target.value)}
                        >
                          <option value="">{classifications.length === 0 ? "Chưa có phân loại" : "Phân loại"}</option>
                          {suffixOptions(g.suffix).map((c) => (
                            <option key={c.id} value={c.code} title={c.name} {...refOptionProps(c.code, c.name)} />
                          ))}
                        </select>
                        {!isEdit && (
                        <span className="time-actions">
                          <button className="icon-mini" title="Thêm nhóm vào bên phải" aria-label="Thêm nhóm vào bên phải" onClick={() => addGroupAfter(g.id)}>
                            <DIcon name="plus" />
                          </button>
                          {groups.length > 1 && (
                            <button className="icon-mini x" title="Xoá nhóm này" aria-label="Xoá nhóm này" onClick={() => removeGroup(g.id)}>
                              <DIcon name="x" />
                            </button>
                          )}
                        </span>
                        )}
                      </div>
                    </th>
                  ))}
                </tr>
                <tr>
                  {groups.flatMap((g) =>
                    colVals.length === 0
                      ? [
                          <th key={`${g.id}-hint`} className="fa-sub" style={{ color: "#8aa0bd", fontWeight: 500 }}>
                            Chọn giá trị cột ...
                          </th>,
                        ]
                      : visVals.map((d) => {
                          const ready = g.vehicleCode && g.suffix;
                          return (
                            <th key={`${g.id}-${d}`} className="fa-sub" style={{ textAlign: "center", position: "relative" }} title={ready ? colKeyOf(g, d) : `_${d}`}>
                              <div style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
                                <span style={{ display: "block", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 12, color: ready ? undefined : "#8aa0bd" }}>
                                  {ready ? colKeyOf(g, d) : `…_${d}`}
                                </span>
                                <FlatFilterButton filter={rowFilter} colKey={cellKey(g.id, d)} title={valueColLabel(g, d)} container={tableWrapRef} />
                                <ColumnFillMenu
                                  label={valueColLabel(g, d)}
                                  onFill={() => fillValueColumn(cellKey(g.id, d))}
                                  // chỉ chép sang các cột đang hiện (cột đã ẩn không thấy kết quả nên không đưa vào)
                                  copyTargets={valueCols.filter((c) => c.key !== cellKey(g.id, d) && visVals.includes(c.d))}
                                  onCopyTo={(k) => copyValueColumn(cellKey(g.id, d), k)}
                                  className="th-icon ml-0.5 inline-flex shrink-0 rounded p-0 text-blue-700 hover:bg-blue-100"
                                />
                              </div>
                              <ColResizer colKey={layoutKeyOf(g, d)} layout={layout} />
                            </th>
                          );
                        }),
                  )}
                </tr>
              </thead>
              <tbody onFocusCapture={onFocusCapture}>
                {slopesRaw.length === 0 && distancesRaw.length === 0 && (
                  <>
                    <tr className="entry-ghost">
                      <td colSpan={bodyCols} className="entry-ghost-hint">
                        Chọn cung độ, độ dốc ...
                      </td>
                    </tr>
                    {[0, 1].map((i) => (
                      <tr key={`ghost${i}`} className="entry-ghost">
                        {Array.from({ length: bodyCols }).map((_, j) => (
                          <td key={j}>
                            <span className="entry-skel" />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </>
                )}
                {rows.map((r, si) => {
                  // dòng thứ si ↔ mục thứ si của danh sách Độ dốc (Độ dốc trùng = các dòng riêng)
                  const first = true;
                  if (rowFilter.isHidden(r, si)) return null; // bị lọc ẩn (Lưu vẫn lưu tất cả dòng)
                  return (
                    <tr key={r.id} data-r={si} data-row-id={`row:${r.id}`} {...dnd.rowProps(si)}>
                      <td style={{ textAlign: "center", fontWeight: 700, color: "#5b6f8f" }}>
                        <div className="entry-stt" style={{ justifyContent: "center" }}>
                          {first ? (
                            <span className="dnd-handle" {...dnd.handleProps(si)} title="Kéo để đổi vị trí" aria-label="Kéo để đổi vị trí">
                              <DIcon name="grip" />
                            </span>
                          ) : (
                            <span className="dnd-handle ghost" />
                          )}
                          <span className="entry-stt-no">{first ? si + 1 : ""}</span>
                          <RowCopyMenu rowNo={si + 1} onCopyTo={(spec) => copyRowTo(si, spec)} />
                        </div>
                      </td>
                      <td style={{ textAlign: "center" }}>
                        {/* cặp +/x DÙNG CHUNG cho cả Cung độ lẫn Độ dốc của dòng — đặt ở cột riêng để không bị hiểu là của riêng cột nào */}
                        {isEdit || r.slope === "" || distancesRaw[si] === "" ? null : actionButtons(() => addRowBelow(si), () => removeRowAt(si), "dòng", () => copyRowAt(si))}
                      </td>
                      <td {...rowErrors.cellProps(`row:${r.id}`, "distance")}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          {distancesRaw[si] === "" ? (
                            blankInput("distance", blankDistance, setBlankDistance)
                          ) : (
                            <span className="entry-text" style={{ fontWeight: 700, color: "#1a4f9d", flex: "1 1 0", minWidth: 0 }}>
                              {distancesRaw[si] ?? ""}
                            </span>
                          )}
                        </div>
                      </td>
                      <td {...rowErrors.cellProps(`row:${r.id}`, "slope")}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          {r.slope === "" ? (
                            blankInput("slope", blankSlope, setBlankSlope)
                          ) : (
                            <span className="entry-text" style={{ fontWeight: 700, color: "#1a4f9d", flex: "1 1 0", minWidth: 0 }}>
                              {r.slope}
                            </span>
                          )}
                        </div>
                      </td>
                      {colVals.length === 0 ? (
                        <td colSpan={groups.length}>
                          <span className="entry-skel" />
                        </td>
                      ) : (
                        groups.flatMap((g) =>
                          visVals.map((d) => (
                            <td key={`${g.id}-${d}`}>
                              <input
                                className="field"
                                style={{ width: 96, margin: "0 auto", display: "block", textAlign: "center" }}
                                type="number"
                                step="any"
                                value={values[r.id]?.[cellKey(g.id, d)] ?? ""}
                                onChange={(e) => setCell(r.id, cellKey(g.id, d), e.target.value)}
                              />
                            </td>
                          )),
                        )
                      )}
                      <td />
                    </tr>
                  );
                })}
                {extraDistances.map((d, i) => rowFilter.active ? null : (
                  <tr key={`extra-${d || "blank"}`} data-row-id={`extra:${i}`}>
                    <td style={{ textAlign: "center", fontWeight: 700, color: "#5b6f8f" }}>
                      <span className="entry-stt-no">{slopesRaw.length + i + 1}</span>
                    </td>
                    <td style={{ textAlign: "center" }}>
                      {isEdit || d === ""
                        ? null
                        : actionButtons(
                            () => insertBlank(setDistances, () => setBlankDistance(""), slopesRaw.length + i),
                            () => removeAt(setDistances, slopesRaw.length + i),
                            "dòng",
                          )}
                    </td>
                    <td {...rowErrors.cellProps(`extra:${i}`, "distance")}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        {d === "" ? (
                          blankInput("distance", blankDistance, setBlankDistance)
                        ) : (
                          <span className="entry-text" style={{ fontWeight: 700, color: "#1a4f9d", flex: "1 1 0", minWidth: 0 }}>
                            {d}
                          </span>
                        )}
                      </div>
                    </td>
                    <td colSpan={bodyCols - 3} style={{ color: "#8aa0bd", fontSize: 12 }}>
                      Cung độ này chưa có độ dốc đi kèm (thêm độ dốc ở ô phía trên nếu cần nhập định mức).
                    </td>
                  </tr>
                ))}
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
            {submitting ? "Đang lưu..." : "Xác nhận"}
          </button>
        </div>
      </div>
    </div>
    {quickOpen && (
      <FuelNormQuickImportDialog
        resolveCol={quickColKey}
        explainCol={explainColKey}
        missingOf={missingColParts}
        onCatalogsChanged={() => {
          void queryClient.invalidateQueries({ queryKey: ["vehicle-fuel-classes-options"] });
          void queryClient.invalidateQueries({ queryKey: ["classifications-options"] });
        }}
        normSlope={normNumber}
        formColumns={groups.filter((g) => g.vehicleCode && g.suffix).flatMap((g) => [...colVals].sort((a, b) => Number(a) - Number(b)).map((d) => colKeyOf(g, d)))}
        onApply={applyQuick}
        onClose={() => setQuickOpen(false)}
      />
    )}
    </>
  );
}
