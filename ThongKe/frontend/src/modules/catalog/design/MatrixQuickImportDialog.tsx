import { useEffect, useMemo, useRef, useState } from "react";
import { FlatErrorPanel, jumpToRowEl, useFlatRowErrors } from "@/modules/dataentry/components/FlatRowErrors";
import type { RowErrors, RowProblem } from "@/modules/dataentry/shared/flatRowErrors";
import DIcon from "./DIcon";
import { recognizeImage } from "./ocr";
import { useQuickImportPaste } from "./useQuickImportPaste";
import { excelToCells, normText, textToCells } from "./quickLoad";
import { CatalogFormModal } from "../CatalogFormModal";
import { configByPath, prefillOf, quickCreatable } from "../CatalogQuickImportDialog";
import { createCatalogService } from "../catalogService";
import { toast } from "sonner";
import "@/styles/catalog-design.css";

/** Một giá trị chọn được của trục: `value` là khoá thật, `label` hiện cho người dùng, `alt` là các cách gọi khác cũng được nhận. */
export interface MxOpt {
  value: string;
  label: string;
  alt?: string[];
  /** Có thì các ô chọn gom lựa chọn theo nhóm (vd "Chủng loại xe" / "Số xe") — nhóm xuất hiện theo thứ tự đầu tiên của nó. */
  group?: string;
}

/** Một trục của bảng (dòng hoặc cột). */
export interface MxAxis {
  /** Tên trục để hiện trong thông báo, vd "Mã chủng loại hàng". */
  label: string;
  options: MxOpt[];
  /** Có thì trục nhận cả giá trị KHÔNG nằm trong `options` (vd cung độ là số tự do): trả về khoá chuẩn hoá, null = không hợp lệ. */
  free?: (raw: string) => string | null;
  /** Giải thích VÌ SAO một tiêu đề/nhãn không nhận ra (hiện ở danh sách lỗi); không có thì dùng câu chung. */
  explain?: (raw: string) => string | null;
}

export interface MxResult {
  rows: string[];
  cols: string[];
  cells: { row: string; col: string; value: string }[];
  /** Giá trị đọc được ở các cột phụ (`sideCols`), theo khoá — vd danh sách Cung độ. */
  side?: Record<string, string[]>;
  /** Từng dòng hợp lệ theo ĐÚNG thứ tự dán (kể cả các dòng trùng nhãn khi `allowDuplicateRows`): nhãn dòng + các ô. */
  entries?: { row: string; cells: { col: string; value: string }[] }[];
}

/**
 * Chữ hiện trong ô chọn ĐÃ ĐÓNG (2026-12-05, chủ dự án: "combo box hiện mã-tên để chọn, sau khi chọn thì hiện mã"): nhãn dạng
 * "mã - tên" → chỉ mã; nhãn khác giữ nguyên. Danh sách tìm kiếm vẫn hiện nhãn đầy đủ qua `data-label` (lib/selectSearch).
 */
const shortText = (o: MxOpt) => (o.label.startsWith(`${o.value} - `) ? o.value : o.label);

const NUM = /^-?\d+([.,]\d+)?$/;
/** Số kiểu Excel Việt Nam: "1.054,0" (chấm ngăn nghìn, phẩy thập phân) → "1054.0"; số thường "12,5"/"12.5" → "12.5"; không phải số → null. */
export const parseNum = (raw: string): string | null => {
  const v = raw.trim().replace(/\s+/g, "");
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(v) && (v.includes(",") || (v.match(/\./g) ?? []).length > 1)) return v.replace(/\./g, "").replace(",", ".");
  return NUM.test(v) ? v.replace(",", ".") : null;
};
/** Tiêu đề cột là số thứ tự → không phải dữ liệu. */
const SKIP_HEAD = new Set(["stt", "tt", "no", "#", "so tt", "so thu tu"]);

type ColInfo = { kind: "label" } | { kind: "skip"; auto: boolean } | { kind: "ok"; key: string } | { kind: "bad"; reason: string } | { kind: "side"; key: string };

/**
 * Cửa sổ "Nhập nhanh" dùng chung cho các màn dạng BẢNG HAI CHIỀU (Mô hình, Năng suất xe, Tỷ trọng, lưới chung…):
 * ảnh chụp bảng (OCR) / file Excel / chữ copy từ Excel → cấu trúc lấy ngay từ dữ liệu trong bảng:
 *  - dòng đầu là TIÊU ĐỀ CỘT, mỗi cột được nhận ra theo tên; cột không nhận ra tô đỏ (chọn lại hoặc bỏ cột);
 *  - cột nhãn dòng (mã chủng loại hàng, cung độ…) tự dò là cột có nhiều ô khớp nhất — đổi được bằng tay;
 *  - các ô còn lại là giá trị số, sửa được ngay trong bảng xem trước; dòng sai tô đỏ kèm lý do.
 * Màn gọi nhận kết quả (`onApply`) và tự ghép vào bảng của mình.
 */
export function MatrixQuickImportDialog({
  title,
  rowAxis,
  colAxis,
  unknownCol = "error",
  allowDuplicateRows = false,
  sideCols = [],
  hideLabelPicker = false,
  rowCreate,
  colCreate,
  onApply,
  onClose,
}: {
  title: string;
  rowAxis: MxAxis;
  colAxis: MxAxis;
  /** Cột có tiêu đề lạ: "error" = tô đỏ bắt chọn lại; "ignore" = tự bỏ qua (vd cột Tên, Ghi chú không cần). */
  unknownCol?: "error" | "ignore";
  /** Cho phép nhiều dòng cùng khoá (vd Độ dốc lặp lại): không báo lỗi trùng; dòng sau ghi đè ô có giá trị của dòng trước. */
  allowDuplicateRows?: boolean;
  /** Cột phụ: tiêu đề trùng nhãn thì KHÔNG phải dữ liệu bảng mà là một danh sách riêng (vd cột "Cung độ"); giá trị số trả về ở `res.side[key]`. */
  sideCols?: { key: string; label: string }[];
  /** Ẩn ô "Cột chứa …": cột nhãn dòng chỉ lấy theo tiêu đề / thứ tự ở Bước 1, không cho đổi tay (tránh chọn nhầm cột khác). */
  hideLabelPicker?: boolean;
  /** Có thì nhãn dòng chưa có trong danh mục (`basePath`, vd "/cargo-types") tạo được ngay tại đây; `onChanged` để màn gọi tải lại danh sách lựa chọn. */
  rowCreate?: { basePath: string; onChanged: () => void };
  /** Tiêu đề cột chưa nhận ra: `missingOf` cho biết các phần chưa có trong danh mục (path = API danh mục đích) để tạo ngay tại đây. */
  colCreate?: { missingOf: (raw: string) => { path: string; label: string; value: string }[]; onChanged: () => void };
  onApply: (res: MxResult) => void;
  onClose: () => void;
}) {
  /** [0] = dòng tiêu đề, còn lại là dữ liệu; mọi dòng cùng độ dài. */
  const [table, setTable] = useState<string[][]>([]);
  const [labelCol, setLabelCol] = useState(0);
  /** BƯỚC 1: cột phụ (vd Cung độ) nào có trong dữ liệu; chỉ số cột → khoá cột phụ sau khi dán. */
  const [sideTick, setSideTick] = useState<Set<string>>(() => new Set(sideCols.map((s) => s.key)));
  const [sideAt, setSideAt] = useState<Record<number, string>>({});
  /** Chọn tay: chỉ số cột → khoá ("" = bỏ cột). */
  const [colOv, setColOv] = useState<Record<number, string>>({});
  /** BƯỚC 1 cho trục cột có ít giá trị (vd Tỷ trọng QA / không QA): chỉ tích cột sẽ nhập, bỏ tích thì cột đó bị bỏ qua dù có trong dữ liệu dán. */
  const tickable = !colAxis.free && colAxis.options.length > 0 && colAxis.options.length <= 10;
  const [colTick, setColTick] = useState<Set<string>>(() => new Set(colAxis.options.map((o) => o.value)));
  /** Chọn tay: chỉ số dòng trong `table` → khoá ("" = chưa chọn). */
  const [rowOv, setRowOv] = useState<Record<number, string>>({});
  const [paste, setPaste] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  /** Các <option> của ô chọn cột; có `group` thì bọc <optgroup> theo nhóm (2026-12-10: "cho tôi chọn theo CHỦNG LOẠI XE" — chủng loại xe đứng đầu, số xe sau). */
  const renderOpts = (opts: MxOpt[], text: (o: MxOpt) => string, withLabel = false) => {
    const opt = (o: MxOpt) => (
      <option key={o.value} value={o.value} {...(withLabel ? { "data-label": o.label } : null)}>
        {text(o)}
      </option>
    );
    if (!opts.some((o) => o.group)) return opts.map(opt);
    const groups = [...new Set(opts.map((o) => o.group ?? ""))];
    return groups.map((g) => (
      <optgroup key={g} label={g || "Khác"}>
        {opts.filter((o) => (o.group ?? "") === g).map(opt)}
      </optgroup>
    ));
  };

  const makeResolver = (axis: MxAxis) => {
    const map = new Map<string, string>();
    axis.options.forEach((o) => {
      [o.value, o.label, ...(o.alt ?? [])].forEach((t) => {
        const k = normText(t);
        if (k && !map.has(k)) map.set(k, o.value);
      });
    });
    return (raw: string): string | null => {
      const k = normText(raw);
      if (!k) return null;
      return map.get(k) ?? (axis.free ? axis.free(raw.trim()) : null);
    };
  };
  const rowRes = useMemo(() => makeResolver(rowAxis), [rowAxis]); // eslint-disable-line react-hooks/exhaustive-deps
  const colRes = useMemo(() => makeResolver(colAxis), [colAxis]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = (all: string[][]) => {
    const data = all.filter((r) => r.some((c) => c !== ""));
    if (data.length < 2) {
      setError("Cần ít nhất một dòng tiêu đề và một dòng dữ liệu.");
      return;
    }
    const maxLen = Math.max(...data.map((r) => r.length));
    const padded = data.map((r) => {
      const x = r.slice();
      // ảnh chụp hay làm mất ô góc trái-trên (trống) → tiêu đề ngắn hơn dữ liệu đúng 1 ô thì chèn ô trống lại
      if (r === data[0] && x.length === maxLen - 1) x.unshift("");
      while (x.length < maxLen) x.push("");
      return x;
    });
    const lay = layoutOf(padded, sideTick);
    setLabelCol(lay.labelCol);
    setSideAt(lay.sideAt);
    setColOv({});
    setRowOv({});
    setTable(padded);
    setError(null);
  };

  /**
   * Vị trí các cột ĐẦU bảng theo BƯỚC 1 (cột phụ đã tích, rồi cột nhãn dòng): đọc theo TÊN cột nếu tiêu đề có tên đó,
   * không thì theo THỨ TỰ (ảnh chụp hay mất tiêu đề) — cột phụ đã tích đứng trước cột nhãn dòng.
   */
  const layoutOf = (padded: string[][], ticked: Set<string>) => {
    const head = padded[0];
    const body = padded.slice(1);
    const sides = sideCols.filter((s) => ticked.has(s.key));
    const nameOf = (label: string) => head.findIndex((h) => normText(h) === normText(label));
    const byName = nameOf(rowAxis.label);
    let best = -1;
    let bestN = -1;
    for (let j = 0; j < Math.min(4 + sides.length, head.length); j++) {
      if (SKIP_HEAD.has(normText(head[j]))) continue;
      const n = body.filter((r) => rowRes(r[j]) != null).length;
      if (n > bestN) {
        best = j;
        bestN = n;
      }
    }
    const sideAt: Record<number, string> = {};
    // Có cột phụ ở Bước 1 (vd Cung độ, Độ dốc): các cột ĐẦU đã tích được hiểu THEO THỨ TỰ — cột 1, cột 2… của dữ liệu dán chính là các cột đó, không đoán theo tên
    if (sideCols.length > 0) {
      sides.forEach((s, i) => (sideAt[i] = s.key));
      return { labelCol: Math.min(sides.length, head.length - 1), sideAt };
    }
    if (byName >= 0) return { labelCol: byName, sideAt };
    return { labelCol: Math.max(0, best), sideAt };
  };
  const toggleSide = (key: string) => {
    const next = new Set(sideTick);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setSideTick(next);
    if (table.length > 0) {
      const lay = layoutOf(table, next);
      setLabelCol(lay.labelCol);
      setSideAt(lay.sideAt);
      setColOv({});
      setRowOv({});
    }
  };

  const runOcr = async (img: Blob) => {
    setError(null);
    try {
      load(textToCells(await recognizeImage(img, { lang: "vie", onStatus: setBusy })));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Đọc ảnh thất bại.");
    } finally {
      setBusy(null);
    }
  };
  const readExcel = async (file: File) => {
    setError(null);
    try {
      setBusy("Đang đọc file Excel…");
      load(await excelToCells(file));
    } catch {
      setError("Không đọc được file Excel này.");
    } finally {
      setBusy(null);
    }
  };
  // Ctrl+V ở đâu trong lúc cửa sổ mở cũng được; ưu tiên CHỮ copy từ Excel, chỉ khi không có chữ mới đọc ảnh (xem hook).
  const pasteRef = useRef<HTMLTextAreaElement>(null);
  useQuickImportPaste({ onText: (t) => load(textToCells(t)), onImage: (img) => void runOcr(img), textareaRef: pasteRef, busy: !!busy });

  const header = table[0] ?? [];
  const body = table.slice(1);

  const colInfo: ColInfo[] = useMemo(() => {
    const seen = new Map<string, number>();
    return header.map((h, j): ColInfo => {
      if (j === labelCol) return { kind: "label" };
      if (sideAt[j] && colOv[j] === undefined) return { kind: "side", key: sideAt[j] };
      let info: ColInfo;
      if (colOv[j] !== undefined) info = colOv[j] === "" ? { kind: "skip", auto: false } : { kind: "ok", key: colOv[j] };
      else if (SKIP_HEAD.has(normText(h)) || (!h.trim() && body.every((r) => !(r[j] ?? "").trim()))) info = { kind: "skip", auto: true };
      else {
        const key = colRes(h);
        info = key
          ? tickable && !colTick.has(key)
            ? { kind: "skip", auto: true } // bỏ tích ở Bước 1 → không lấy cột này
            : { kind: "ok", key }
          : unknownCol === "ignore"
            ? { kind: "skip", auto: true }
            : {
                kind: "bad",
                reason: h.trim()
                  ? colAxis.explain?.(h.trim()) ?? `“${h.trim()}” không khớp ${colAxis.label} nào trong danh mục (kiểm tra chính tả/mã, hoặc thêm vào danh mục trước)`
                  : "Ô tiêu đề cột đang trống nhưng bên dưới có dữ liệu",
              };
      }
      if (info.kind === "ok") {
        if (seen.has(info.key)) return { kind: "bad", reason: `Trùng ${colAxis.label} “${colAxis.options.find((o) => o.value === info.key)?.label ?? info.key}” với cột ${(seen.get(info.key) ?? 0) + 1} — mỗi cột phải khác nhau` };
        seen.set(info.key, j);
      }
      return info;
    });
  }, [header, body, labelCol, colOv, colRes, unknownCol, colAxis, sideAt, tickable, colTick]);

  /** Cột đã tích ở Bước 1 nhưng chưa thấy trong dữ liệu dán (để người dùng biết còn thiếu / chọn lại cột). */
  const notFoundCols = useMemo(() => {
    if (!tickable || header.length === 0) return [] as string[];
    const got = new Set(colInfo.flatMap((c) => (c.kind === "ok" ? [c.key] : [])));
    return colAxis.options.filter((o) => colTick.has(o.value) && !got.has(o.value)).map((o) => o.label);
  }, [tickable, header.length, colInfo, colAxis.options, colTick]);

  const colLabelOf = (key: string) => colAxis.options.find((o) => o.value === key)?.label ?? key;
  const rowLabelOf = (key: string) => rowAxis.options.find((o) => o.value === key)?.label ?? key;

  const rowInfo = useMemo(() => {
    const seen = new Map<string, number>();
    return body.map((r, i) => {
      const idx = i + 1;
      const raw = (r[labelCol] ?? "").trim();
      const key = rowOv[idx] !== undefined ? rowOv[idx] || null : rowRes(raw);
      // 2026-12-05: mỗi lỗi kèm khoá ô (= chỉ số cột, chuỗi) cho mẫu báo lỗi chung; trống = lỗi chung của dòng (tô STT)
      const problems: RowProblem[] = [];
      const badCells = new Set<number>();
      let badLabel = false;
      const labelKeys = labelCol >= 0 ? [String(labelCol)] : undefined;
      if (!key) {
        badLabel = true;
        problems.push({ msg: raw ? `${rowAxis.label} "${raw}" chưa nhận ra` : `Thiếu ${rowAxis.label}`, keys: labelKeys });
      } else if (seen.has(key) && !allowDuplicateRows) {
        badLabel = true;
        problems.push({ msg: `${rowAxis.label} "${rowLabelOf(key)}" bị trùng với dòng ${seen.get(key)}`, keys: labelKeys });
      } else if (!seen.has(key)) seen.set(key, i + 1);
      let count = 0;
      colInfo.forEach((c, j) => {
        if (c.kind !== "ok") return;
        const v = (r[j] ?? "").trim();
        if (!v) return;
        if (parseNum(v) == null) {
          badCells.add(j);
          problems.push({ msg: `${colLabelOf(c.key)} "${v}" không phải số`, keys: [String(j)] });
        } else count++;
      });
      if (count === 0 && badCells.size === 0) problems.push({ msg: "Dòng không có giá trị nào" });
      return { idx, key, problems, badCells, badLabel, ok: problems.length === 0 };
    });
  }, [body, labelCol, rowOv, rowRes, colInfo, allowDuplicateRows]); // eslint-disable-line react-hooks/exhaustive-deps

  const okCount = rowInfo.filter((r) => r.ok).length;
  const badCount = rowInfo.length - okCount;
  const badColCount = colInfo.filter((c) => c.kind === "bad").length;

  // 2026-12-05 (chủ dự án: "trường nào chưa nhận được cũng nháy đỏ", "ghi dòng số: lỗi nhé", "tương tự … nhập liệu thông minh nữa"):
  // MẪU BÁO LỖI CHUNG (FlatRowErrors) cho LỖI THEO DÒNG — dữ liệu đã dán xong nên báo ĐỦ (kể cả ô thiếu); mỗi lần kết quả đổi thì ô lỗi
  // nháy đỏ lại. id dòng = số dòng (STT) đang hiện; khoá ô = chỉ số cột. Lỗi theo CỘT (tiêu đề lạ/trùng) giữ danh sách riêng dưới bảng.
  const rowErrors = useFlatRowErrors();
  const tableRef = useRef<HTMLDivElement>(null);
  const errs = useMemo<RowErrors[]>(
    () => rowInfo.flatMap((r): RowErrors[] => (r.ok ? [] : [{ id: String(r.idx), n: r.idx, where: "", problems: r.problems }])),
    [rowInfo],
  );
  const errSig = JSON.stringify(errs);
  useEffect(() => {
    rowErrors.submit(errs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errSig]);

  // Mục chưa có trong danh mục (nhãn dòng, hoặc phần của tiêu đề cột) → tạo ngay tại đây (không phải đóng cửa sổ, sang danh mục khác rồi quay lại)
  type MissingItem = { path: string; label: string; value: string };
  const missingItems = useMemo(() => {
    const seen = new Map<string, MissingItem>();
    if (rowCreate && labelCol >= 0) {
      body.forEach((r, i) => {
        const raw = (r[labelCol] ?? "").trim();
        if (raw && rowOv[i + 1] === undefined && !rowRes(raw)) seen.set(`${rowCreate.basePath}|${normText(raw)}`, { path: rowCreate.basePath, label: rowAxis.label, value: raw });
      });
    }
    if (colCreate) {
      colInfo.forEach((c, j) => {
        const h = (header[j] ?? "").trim();
        if (c.kind === "bad" && h) colCreate.missingOf(h).forEach((m) => seen.set(`${m.path}|${normText(m.value)}`, m));
      });
    }
    return [...seen.values()];
  }, [rowCreate, colCreate, labelCol, body, rowOv, rowRes, colInfo, header, rowAxis.label]);
  const [formFor, setFormFor] = useState<MissingItem | null>(null);
  const formCfg = formFor ? configByPath(formFor.path) : undefined;
  const notifyChanged = () => {
    rowCreate?.onChanged();
    colCreate?.onChanged();
  };
  const createAllIn = async (path: string) => {
    const config = configByPath(path);
    if (!config) return;
    const todo = missingItems.filter((m) => m.path === path);
    setBusy(`Đang tạo ${todo.length} mục vào ${config.title}…`);
    try {
      await createCatalogService(config.basePath).bulkCreate(todo.map((m) => ({ ...prefillOf(config, m.value), ...(config.fixedValues ?? {}) })));
      toast.success(`Đã tạo ${todo.length} mục vào ${config.title}.`);
      notifyChanged();
    } catch (e) {
      const res = (e as { response?: { data?: { message?: string } } }).response;
      setError(res?.data?.message ?? `Tạo vào ${config.title} thất bại.`);
    } finally {
      setBusy(null);
    }
  };

  /** Đổi VAI TRÒ của một cột bất kỳ: nhãn dòng / bỏ cột / một giá trị của trục cột / (trục tự do) đọc theo tiêu đề. */
  const setRole = (j: number, v: string) => {
    if (v === "__label") {
      const old = labelCol;
      setSideAt((p) => Object.fromEntries(Object.entries(p).filter(([k]) => Number(k) !== j)));
      setLabelCol(j);
      setColOv((p) => {
        const n = { ...p };
        delete n[j];
        if (old >= 0 && old !== j) n[old] = "";
        return n;
      });
      setRowOv({});
      return;
    }
    if (j === labelCol) setLabelCol(-1);
    setColOv((p) => {
      const n = { ...p };
      if (v === "__data") delete n[j];
      else n[j] = v;
      return n;
    });
  };

  const setCell = (r: number, c: number, v: string) =>
    setTable((prev) => prev.map((cells, j) => (j !== r ? cells : cells.map((x, k) => (k === c ? v : x)))));

  const apply = () => {
    const okCols = colInfo.flatMap((c, j) => (c.kind === "ok" ? [{ j, key: c.key }] : []));
    const cells: MxResult["cells"] = [];
    const rows: string[] = [];
    const entries: NonNullable<MxResult["entries"]> = [];
    rowInfo.forEach((ri) => {
      if (!ri.ok || !ri.key) return;
      if (!rows.includes(ri.key)) rows.push(ri.key);
      const own: { col: string; value: string }[] = [];
      okCols.forEach(({ j, key }) => {
        const v = (table[ri.idx][j] ?? "").trim();
        if (!v) return;
        const value = parseNum(v) ?? v.replace(",", ".");
        cells.push({ row: ri.key!, col: key, value });
        own.push({ col: key, value });
      });
      entries.push({ row: ri.key, cells: own });
    });
    // cột phụ (vd Cung độ): gom các số hợp lệ ở MỌI dòng dữ liệu (không phụ thuộc dòng có hợp lệ hay không)
    const side: Record<string, string[]> = {};
    colInfo.forEach((c, j) => {
      if (c.kind !== "side") return;
      const vals = body.map((r) => parseNum(r[j] ?? "")).filter((v): v is string => v != null);
      side[c.key] = [...new Set([...(side[c.key] ?? []), ...vals])];
    });
    onApply({ rows, cols: [...new Set(cells.map((c) => c.col))], cells, side, entries });
    // thêm xong thì đóng cửa sổ, quay về bảng Thêm mới (dòng chưa hợp lệ không được thêm)
    onClose();
  };

  const th = { border: "1px solid #8fa9cc", padding: "5px 6px", fontSize: 13, background: "#e8f0fb", textAlign: "left" as const, verticalAlign: "top" as const };
  const td = { border: "1px solid #b4c8e2", padding: "3px 5px", fontSize: 13, verticalAlign: "top" as const };
  /** Chỉ ô lỗi được tô: viền đỏ đậm + nền hồng, để tìm thấy ngay giữa bảng lớn. */
  const red = { borderColor: "#d82e40", borderWidth: 2, background: "#fdecee", color: "#b4172b", fontWeight: 600 };

  return (
    <div className="tkc-modal-overlay" style={{ zIndex: 400 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ width: "min(1500px, 98vw)", maxHeight: "94vh" }} role="dialog" aria-modal="true" aria-label="Nhập liệu thông minh (Ảnh/Excel)">
        <div className="modal-header">
          <div>
            <h2>Nhập liệu thông minh (Ảnh/Excel)</h2>
            <p style={{ marginBottom: 2 }}>Có 2 cách nhập dữ liệu:</p>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.5 }}>
              <li>
                <b>Cách 1 – Nhập từ ảnh:</b> Chụp ảnh bảng Excel rồi dán trực tiếp bằng Ctrl+V hoặc chọn ảnh từ máy tính.
              </li>
              <li>
                <b>Cách 2 – Nhập từ Excel:</b> Sao chép các ô dữ liệu trong Excel rồi dán trực tiếp bằng Ctrl+V hoặc chọn tệp Excel từ máy tính.
              </li>
            </ul>
            <p style={{ marginTop: 6 }}>
              Dòng đầu là tiêu đề cột, cột nhãn dòng là <b>{rowAxis.label}</b> ({title}).
            </p>
          </div>
          <button className="close-modal" style={{ marginLeft: "auto" }} aria-label="Đóng" onClick={onClose}>
            <DIcon name="x" />
          </button>
        </div>

        <div className="modal-body">
          <div style={{ border: "1px solid #b4c8e2", background: "#f7faff", borderRadius: 8, padding: "8px 12px", marginBottom: 12 }}>
            <div style={{ fontSize: 13, marginBottom: 6 }}>
              <b>Bước 1 – Tích các cột sẽ nhập</b>
              <span style={{ color: "#6f819d" }}> (đúng thứ tự cột trong dữ liệu Excel của bạn; cột không tích thì không lấy).</span>
              <b style={{ marginLeft: 12 }}>Bước 2 – Dán</b> chữ/ảnh copy từ Excel hoặc chọn file.
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 18px" }}>
              {(() => {
                const on = sideCols.filter((s) => sideTick.has(s.key));
                return (
                  <>
                    {sideCols.map((s) => {
                      const t = sideTick.has(s.key);
                      return (
                        <label key={s.key} style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center", cursor: "pointer", opacity: t ? 1 : 0.6 }}>
                          <input type="checkbox" className="checkbox" checked={t} onChange={() => toggleSide(s.key)} />
                          {t && <span style={{ color: "#0954c7", fontWeight: 700 }}>{on.findIndex((x) => x.key === s.key) + 1}.</span>}
                          {s.label}
                        </label>
                      );
                    })}
                    <label style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center", cursor: "default" }} title="Cột bắt buộc có trong dữ liệu">
                      <input type="checkbox" className="checkbox" checked onChange={() => undefined} />
                      <span style={{ color: "#0954c7", fontWeight: 700 }}>{on.length + 1}.</span>
                      {rowAxis.label} *
                    </label>
                    {tickable ? (
                      colAxis.options.map((o) => {
                        const t = colTick.has(o.value);
                        return (
                          <label key={o.value} style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center", cursor: "pointer", opacity: t ? 1 : 0.6 }} title="Tích = lấy cột này khi dán; bỏ tích = bỏ qua cột này (không bắt buộc đủ cột)">
                            <input
                              type="checkbox"
                              className="checkbox"
                              checked={t}
                              onChange={() => {
                                setColTick((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(o.value)) next.delete(o.value);
                                  else next.add(o.value);
                                  return next;
                                });
                                setColOv({});
                              }}
                            />
                            {o.label}
                          </label>
                        );
                      })
                    ) : (
                      <label style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center", cursor: "default" }} title="Các cột giá trị — không bắt buộc đủ hết: có cột nào nhập cột đó, ô trống để nguyên (đọc theo tên tiêu đề cột)">
                        <input type="checkbox" className="checkbox" checked onChange={() => undefined} />
                        <span style={{ color: "#0954c7", fontWeight: 700 }}>{on.length + 2}…</span>
                        {colAxis.label} <span style={{ color: "#6f819d" }}>(có cột nào nhập cột đó — không bắt buộc đủ)</span>
                      </label>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "flex-start", marginBottom: 12 }}>
            <textarea
              className="field"
              style={{ flex: "1 1 420px", minHeight: 64, fontFamily: "monospace", fontSize: 13 }}
              placeholder="Dán chữ copy từ Excel vào đây (Ctrl+V) — hoặc dán ảnh chụp ở bất kỳ đâu trong cửa sổ này."
              ref={pasteRef}
              autoFocus
              value={paste}
              onChange={(e) => setPaste(e.target.value)}
              onBlur={() => {
                if (paste.trim()) load(textToCells(paste));
                setPaste("");
              }}
              disabled={!!busy}
            />
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <button className="btn" type="button" onClick={() => fileRef.current?.click()} disabled={!!busy}>
                Tải lên (xlsx, jpg, jpeg, png)
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.xls,.csv,.jpg,.jpeg,.png"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  // ảnh → đọc chữ (OCR); còn lại → file Excel
                  if (f) void (f.type.startsWith("image/") || /\.(jpe?g|png)$/i.test(f.name) ? runOcr(f) : readExcel(f));
                  e.target.value = "";
                }}
              />
              <button
                className="btn"
                type="button"
                onClick={() => {
                  setTable([]);
                  rowErrors.clear();
                }}
                disabled={!!busy || table.length === 0}
              >
                Xoá hết
              </button>
            </div>
          </div>

          {busy && <p style={{ color: "#0954c7", margin: "0 0 8px" }}>{busy}</p>}
          {error && <div className="form-error">{error}</div>}

          {table.length > 0 && (
            <>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12, margin: "0 0 8px", fontSize: 13 }}>
                {labelCol < 0 && <b style={{ color: "#d82e40" }}>Chưa có cột nào là {rowAxis.label} — chọn ở tiêu đề cột.</b>}
                <span style={{ color: "#6f819d" }}>Mỗi cột chọn được vai trò riêng ở ô chọn trên tiêu đề (nhãn dòng · giá trị · bỏ cột).</span>
                <span>
                  <b style={{ color: "#1a7f37" }}>{okCount}</b> dòng hợp lệ
                  {badCount > 0 && (
                    <>
                      {" · "}
                      <b style={{ color: "#d82e40" }}>{badCount}</b> dòng chưa hợp lệ
                    </>
                  )}
                  {allowDuplicateRows && (() => {
                    const keys = rowInfo.filter((r) => r.ok && r.key).map((r) => r.key);
                    const dup = keys.length - new Set(keys).size;
                    return dup > 0 ? <span style={{ color: "#5b6f8f" }}> · {dup} dòng trùng {rowAxis.label} (được phép — ô có giá trị ở dòng sau ghi đè dòng trước)</span> : null;
                  })()}
                  {badColCount > 0 && (
                    <>
                      {" · "}
                      <b style={{ color: "#d82e40" }}>{badColCount}</b> cột chưa nhận ra (xem lý do ở danh sách đỏ dưới bảng)
                    </>
                  )}
                </span>
              </div>

              {notFoundCols.length > 0 && (
                <p style={{ margin: "0 0 8px", fontSize: 12, color: "#b45309" }}>
                  Đã tích ở Bước 1 nhưng chưa thấy trong dữ liệu dán: <b>{notFoundCols.join(", ")}</b> — chọn cột đúng ở ô chọn trên tiêu đề, hoặc bỏ tích nếu không nhập.
                </p>
              )}
              {missingItems.length > 0 && (
                <div style={{ border: "1px solid #f0b4bb", background: "#fff6f7", borderRadius: 8, padding: "8px 12px", marginBottom: 10 }}>
                  <div style={{ marginBottom: 6 }}>
                    <b style={{ fontSize: 13 }}>Chưa có trong danh mục ({missingItems.length})</b>
                    <span style={{ marginLeft: 8, fontSize: 12, color: "#6f819d" }}>Bấm để tạo ngay; dòng/cột đỏ tự khớp lại sau khi tạo.</span>
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {missingItems.map((m) => (
                      <button key={`${m.path}|${m.value}`} className="btn" style={{ height: 28, fontSize: 12 }} disabled={!!busy} onClick={() => setFormFor(m)}>
                        + {m.label}: {m.value}
                      </button>
                    ))}
                  </div>
                  {[...new Set(missingItems.map((m) => m.path))].map((path) => {
                    const config = configByPath(path);
                    return config && quickCreatable(config) ? (
                      <button key={path} className="btn btn-primary" style={{ height: 30, marginTop: 8, marginRight: 8 }} disabled={!!busy} title="Mã và tên lấy đúng như giá trị đã dán; sửa lại sau trong danh mục nếu cần" onClick={() => void createAllIn(path)}>
                        Tạo nhanh {missingItems.filter((m) => m.path === path).length} mục vào {config.title}
                      </button>
                    ) : null;
                  })}
                </div>
              )}
              {/* 2026-12-05 (chủ dự án: "ghi dòng số: lỗi nhé"): khung lỗi chung "Dòng N: lỗi" phía TRÊN bảng, bấm để tới dòng */}
              <div style={{ marginBottom: rowErrors.list.length ? 8 : 0 }}>
                <FlatErrorPanel errors={rowErrors} onJump={(id) => jumpToRowEl(tableRef.current, id)} />
              </div>
              <div ref={tableRef} style={{ overflow: "auto", maxHeight: "52vh", border: "1px solid #8fa9cc", borderRadius: 8 }}>
                <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 120 + header.length * 120, background: "#fff" }}>
                  <thead style={{ position: "sticky", top: 0, zIndex: 1 }}>
                    <tr>
                      <th style={{ ...th, width: 40 }}>#</th>
                      {/* 2026-12-05 (chủ dự án: "đưa icon xóa/sao chép lên đầu dòng nhé"): nút bỏ dòng ngay sau STT */}
                      <th style={{ ...th, width: 38 }} />
                      {header.map((h, j) => {
                        const info = colInfo[j];
                        if (info.kind === "label")
                          return (
                            <th key={j} style={{ ...th, minWidth: 150 }}>
                              <select className="field" style={{ height: 28, width: "100%", fontWeight: 700 }} value="__label" disabled={hideLabelPicker} onChange={(e) => setRole(j, e.target.value)}>
                                <option value="__label">★ {rowAxis.label}</option>
                                <option value="">— bỏ cột —</option>
                                {colAxis.free ? <option value="__data">Cột dữ liệu (theo tiêu đề)</option> : renderOpts(colAxis.options, (o) => o.label)}
                              </select>
                              <div style={{ fontWeight: 400, fontSize: 11, color: "#5b6f8f", marginTop: 2 }}>{h.trim() ? `(cột “${h.trim()}”)` : ""}</div>
                            </th>
                          );
                        if (info.kind === "side")
                          return (
                            <th key={j} style={{ ...th, minWidth: 110 }}>
                              {h.trim() || "Cung độ"}
                              <div style={{ fontWeight: 400, fontSize: 11, color: "#5b6f8f" }}>đưa vào danh sách riêng</div>
                            </th>
                          );
                        const value = info.kind === "ok" ? info.key : "";
                        return (
                          <th key={j} style={{ ...th, minWidth: 130, background: info.kind === "bad" ? "#fdecee" : info.kind === "skip" ? "#f1f3f6" : th.background }}>
                            <label style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 4, fontWeight: 500, fontSize: 12, cursor: info.kind === "skip" && info.auto ? "default" : "pointer" }}>
                              <input
                                type="checkbox"
                                checked={info.kind !== "skip"}
                                disabled={info.kind === "skip" && info.auto}
                                onChange={(e) =>
                                  setColOv((p) => {
                                    const n = { ...p };
                                    if (e.target.checked) delete n[j];
                                    else n[j] = "";
                                    return n;
                                  })
                                }
                              />
                              {info.kind === "skip" && info.auto ? "tự bỏ qua" : "nhập cột này"}
                            </label>
                            {colAxis.free ? (
                              <input
                                className="field"
                                style={{ height: 28, width: "100%", ...(info.kind === "bad" ? red : null) }}
                                value={h}
                                onChange={(e) => {
                                  setCell(0, j, e.target.value);
                                  setColOv((p) => {
                                    const n = { ...p };
                                    delete n[j];
                                    return n;
                                  });
                                }}
                              />
                            ) : (
                              <select
                                className="field"
                                style={{ height: 28, width: "100%", ...(info.kind === "bad" ? red : null) }}
                                value={value}
                                onChange={(e) => setRole(j, e.target.value)}
                              >
                                <option value="">{info.kind === "bad" ? `⚠ ${h.trim() || "(trống)"} — chọn…` : "— bỏ cột —"}</option>
                                {!hideLabelPicker && <option value="__label">★ {rowAxis.label} (nhãn dòng)</option>}
                                {renderOpts(colAxis.options, shortText, true)}
                              </select>
                            )}
                            <div style={{ fontWeight: 400, fontSize: 11, color: "#5b6f8f", marginTop: 2 }}>
                              {info.kind === "skip" ? "bỏ qua" : info.kind === "ok" && h.trim() && normText(h).replace(/,/g, ".") !== normText(colLabelOf(info.key)).replace(/,/g, ".") ? `ảnh: “${h.trim()}”` : ""}
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {rowInfo.map((ri) => {
                      const r = table[ri.idx];
                      const id = String(ri.idx);
                      const sp = rowErrors.sttProps(id);
                      /** thuộc tính <td> ô theo mẫu báo lỗi chung, gộp với kiểu ô sẵn có */
                      const tdErr = (j: number) => {
                        const ep = rowErrors.cellProps(id, String(j));
                        return { ...ep, style: { ...td, ...ep.style } };
                      };
                      return (
                        <tr key={ri.idx} data-row-id={id}>
                          <td {...sp} style={{ ...td, textAlign: "center", ...sp.style }}>
                            {ri.idx}
                          </td>
                          <td style={{ ...td, textAlign: "center" }}>
                            <button
                              className="icon-mini x"
                              aria-label="Bỏ dòng này"
                              title="Bỏ dòng này"
                              onClick={() => {
                                const del = ri.idx;
                                setTable((prev) => prev.filter((_, i) => i !== del));
                                setRowOv((p) =>
                                  Object.fromEntries(
                                    Object.entries(p).flatMap(([k, v]) => {
                                      const n = Number(k);
                                      return n === del ? [] : [[n > del ? n - 1 : n, v]];
                                    }),
                                  ),
                                );
                              }}
                            >
                              <DIcon name="x" />
                            </button>
                          </td>
                          {header.map((_, j) => {
                            const info = colInfo[j];
                            if (info.kind === "label")
                              return (
                                <td key={j} {...tdErr(j)}>
                                  {rowAxis.free ? (
                                    <input
                                      className="field"
                                      style={{ height: 30, width: "100%", ...(ri.badLabel ? red : null) }}
                                      value={r[j] ?? ""}
                                      onChange={(e) => {
                                        setCell(ri.idx, j, e.target.value);
                                        setRowOv((p) => {
                                          const n = { ...p };
                                          delete n[ri.idx];
                                          return n;
                                        });
                                      }}
                                    />
                                  ) : (
                                    <select
                                      className="field"
                                      style={{ height: 30, width: "100%", ...(ri.badLabel ? red : null) }}
                                      value={ri.key ?? ""}
                                      onChange={(e) => setRowOv((p) => ({ ...p, [ri.idx]: e.target.value }))}
                                    >
                                      <option value="">{ri.badLabel && (r[j] ?? "").trim() ? `⚠ ${(r[j] ?? "").trim()}` : "—"}</option>
                                      {rowAxis.options.map((o) => (
                                        <option key={o.value} value={o.value} data-label={o.label}>
                                          {shortText(o)}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                </td>
                              );
                            if (info.kind !== "ok")
                              return (
                                <td key={j} style={{ ...td, color: "#8a97ab", background: "#f7f8fa" }}>
                                  {r[j]}
                                </td>
                              );
                            return (
                              <td key={j} {...tdErr(j)}>
                                <input
                                  className="field"
                                  style={{ height: 30, width: "100%", textAlign: "right", ...(ri.badCells.has(j) ? red : null) }}
                                  value={r[j] ?? ""}
                                  onChange={(e) => setCell(ri.idx, j, e.target.value)}
                                />
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {badColCount > 0 && (
                <ul style={{ margin: "8px 0 0 18px", padding: 0, fontSize: 12, color: "#d82e40" }}>
                  {[
                    ...colInfo
                      .reduce((m, c, j) => {
                        if (c.kind === "bad") m.set(c.reason, [...(m.get(c.reason) ?? []), j + 1]);
                        return m;
                      }, new Map<string, number[]>())
                      .entries(),
                  ]
                    .slice(0, 12)
                    .map(([reason, cols]) => (
                      <li key={reason}>
                        {cols.length} cột ({cols.slice(0, 6).join(", ")}
                        {cols.length > 6 ? ", …" : ""}): {reason}
                      </li>
                    ))}
                </ul>
              )}
            </>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn" onClick={onClose}>
            Đóng
          </button>
          <button className="btn btn-primary" disabled={okCount === 0 || !!busy} onClick={apply} title={badColCount > 0 ? `${badColCount} cột chưa nhận ra sẽ được bỏ qua, chỉ thêm các cột/dòng hợp lệ` : undefined}>
            Thêm {okCount} dòng hợp lệ vào bảng
          </button>
        </div>
        {formFor && formCfg && (
          // lớp riêng để form "Thêm mới" của danh mục tham chiếu nổi lên trên cửa sổ này
          <div style={{ position: "fixed", inset: 0, zIndex: 500 }}>
            <CatalogFormModal
              config={formCfg}
              open
              editing={null}
              copyFrom={prefillOf(formCfg, formFor.value)}
              onClose={() => setFormFor(null)}
              onSaved={() => {
                setFormFor(null);
                notifyChanged();
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
