import { useEffect, useMemo, useRef, useState } from "react";
import { FlatErrorPanel, jumpToRowEl, useFlatRowErrors } from "@/modules/dataentry/components/FlatRowErrors";
import type { RowErrors } from "@/modules/dataentry/shared/flatRowErrors";
import { loadXlsx } from "@/lib/xlsx";
import { CatalogFormModal } from "../CatalogFormModal";
import api from "@/config/api.config";
import { excavationAreaConfig, machineConfig, mudMarkConfig, seamGroupConfig, suffixConfig } from "../configs";
import type { CatalogConfig } from "../types";
import DIcon from "../design/DIcon";
import { recognizeImage } from "../design/ocr";
import { useQuickImportPaste } from "../design/useQuickImportPaste";
import { normText } from "../design/quickLoad";
import { refLabel } from "../design/refLookup";
import "@/styles/catalog-design.css";
import { toast } from "sonner";
import { ColumnFillMenu } from "@/components/table/ColumnFillMenu";
import { isFilled, pickSourceRow, useFocusedRow } from "@/lib/columnFill";

import {
  DEFAULT_PARTS,
  KEY_PARTS,
  MISSING_LABEL,
  norm,
  parseQuickItem,
  repairKey,
  splitCells,
  splitLine,
  validateFields,
  type Item,
  type MissingItem,
  type MissingKind,
  type QuickCatalogs,
  type QuickRow,
  type QuickValueCol,
} from "./stdQuickParse";

// các kiểu/hàm dùng ở nơi khác vẫn import từ file này
export type { MissingItem, MissingKind, QuickCatalogs, QuickRow, QuickValueCol };
export { parseQuickItem };

/**
 * Cửa sổ "Nhập nhanh từ Excel" (bản thử): ảnh chụp bảng Excel (dán Ctrl+V / chọn ảnh), file Excel, hoặc chữ copy từ Excel →
 * tự tách mỗi dòng thành khoá (6 ô) + các ô số liệu, đối chiếu danh mục; dòng chưa tách/khớp được bôi ĐỎ kèm lý do.
 * Cả khoá lẫn các ô số liệu đều sửa được ngay trong bảng xem trước; chỉ dòng hợp lệ mới được thêm vào bảng STD.
 */
export function StdQuickImportDialog({
  catalogs,
  valueCols: allValueCols,
  onAdd,
  onCatalogsChanged,
  onClose,
}: {
  catalogs: QuickCatalogs;
  /** Các cột số liệu của bảng STD theo thứ tự (Đất…; Than SX… nếu có). */
  valueCols: QuickValueCol[];
  onAdd: (rows: QuickRow[]) => void;
  /** Gọi sau khi tạo thêm mục danh mục — để cửa sổ cha nạp lại danh mục. */
  onCatalogsChanged: () => void;
  onClose: () => void;
}) {
  const [items, setItems] = useState<Item[]>([]);
  // BƯỚC 1 — người dùng TÍCH các cột số liệu sẽ nhập (theo thứ tự cột của bảng STD); BƯỚC 2 — dán: ô số thứ n đi vào cột tích thứ n.
  const [ticked, setTicked] = useState<Set<string>>(() => new Set(allValueCols.map((c) => c.key)));
  const valueCols = useMemo(() => allValueCols.filter((c) => ticked.has(c.key)), [allValueCols, ticked]);
  const [paste, setPaste] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { focusedRow, onFocusCapture } = useFocusedRow();

  // GHÉP Ô SỐ → CỘT: mặc định ô số thứ n vào cột tích thứ n; người dùng chọn lại được khi nhận diện sai (-1 = bỏ ô đó)
  const [srcPos, setSrcPos] = useState<Record<string, number>>({});
  const posOf = (c: QuickValueCol, ci: number) => srcPos[c.key] ?? ci;
  // BƯỚC 1 (cột khoá): tích "Khoá ghép" (1 ô dạng a_b_c_d) HOẶC tích từng cột khoá riêng (mỗi cột một ô, theo thứ tự cột của bảng)
  const [keyTicked, setKeyTicked] = useState<Set<string>>(() => new Set(["joined"]));
  const joinedMode = keyTicked.has("joined");
  const partCols = useMemo(() => KEY_PARTS.filter((p) => keyTicked.has(p.key)), [keyTicked]);
  const keyCount = joinedMode ? 1 : partCols.length;
  const keyRef = useRef({ joinedMode, kCount: partCols.length });
  keyRef.current = { joinedMode, kCount: partCols.length };
  const toggleKey = (k: string) =>
    setKeyTicked((prev) => {
      if (k === "joined") return prev.has("joined") ? new Set(DEFAULT_PARTS) : new Set(["joined"]);
      const next = new Set(prev);
      next.delete("joined");
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next.size === 0 ? new Set(["joined"]) : next;
    });
  /** Khoá + ô số của một dòng theo kiểu đang chọn (khoá ghép: như lúc dán; tích từng cột: ghép từ các ô đầu, số liệu là các ô còn lại). */
  const views = useMemo(
    () =>
      items.map((it): Pick<Item, "text" | "nums"> =>
        joinedMode
          ? { text: it.text, nums: it.nums }
          : {
              text: it.textOverride ?? partCols.map((_, i) => (it.cells[i] ?? "").trim()).filter(Boolean).join("_"),
              nums: it.cells.slice(partCols.length).map((c) => c.trim().replace(",", ".")),
            },
      ),
    [items, joinedMode, partCols],
  );
  const nPos = useMemo(() => views.reduce((m, v) => Math.max(m, v.nums.length), 0), [views]);
  const parsed = useMemo(
    () =>
      views.map((it, idx) => {
        const nums = valueCols.map((c, ci) => (posOf(c, ci) >= 0 ? (it.nums[posOf(c, ci)] ?? "") : ""));
        const p = parseQuickItem({ text: it.text, nums }, catalogs, valueCols);
        // Người dùng đã gõ tay đè ô khoá nào → dùng giá trị đó, kiểm lại với danh mục (lỗi tách khoá cũ không còn áp dụng; lỗi ô số giữ nguyên)
        const ov = items[idx]?.fieldOv;
        if (ov && Object.keys(ov).length > 0) {
          const v = validateFields({ ...p.row.fields, ...ov }, catalogs);
          const keepNum = (s: string) => s.startsWith("Ô số liệu") || s.startsWith("Thừa số liệu");
          p.problems = [...v.problems, ...p.problems.filter(keepNum)];
          p.issues = [...v.issues, ...p.issues.filter((x) => keepNum(x.msg))];
          p.missing = v.missing;
          p.row = { ...p.row, fields: v.fields };
          p.ok = p.problems.length === 0;
        }
        const used = new Set(valueCols.map((c, ci) => posOf(c, ci)));
        const lost = it.nums.map((n, k) => (n.trim() && !used.has(k) ? k + 1 : 0)).filter(Boolean);
        if (lost.length > 0) {
          const msg = `Thừa số liệu: ô số  chưa gán vào cột nào (chọn ở khu "Ghép ô số → cột bảng")`;
          p.problems.push(msg);
          p.issues.push({ msg });
          p.ok = false;
        }
        return p;
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [views, items, catalogs, valueCols, srcPos],
  );
  // các giá trị còn thiếu (bỏ trùng, không phân biệt hoa/thường/dấu chấm cuối)
  const missingAll = useMemo(() => {
    const seen = new Map<string, MissingItem>();
    parsed.forEach((p) => p.missing.forEach((m) => seen.set(`${m.kind}|${norm(m.value)}`, m)));
    return [...seen.values()];
  }, [parsed]);
  /** Mục đang chuẩn bị tạo: người dùng chọn danh mục đích (hệ thống có thể đoán sai) rồi mở form "Thêm mới" thông thường của danh mục đó. */
  const [pick, setPick] = useState<{ value: string; kind: MissingKind } | null>(null);
  const [formFor, setFormFor] = useState<{ value: string; kind: MissingKind; prefill: Record<string, unknown> } | null>(null);
  const configOf: Record<MissingKind, CatalogConfig> = {
    seamGroup: seamGroupConfig,
    excavator: machineConfig,
    excavationArea: excavationAreaConfig,
    mudMark: mudMarkConfig,
    suffix: suffixConfig,
  };
  /** Điền sẵn form "Thêm mới" bằng giá trị đang thiếu (người dùng vẫn sửa/điền thêm các trường khác được). */
  const prefillOf = (kind: MissingKind, v: string): Record<string, unknown> => {
    const g = v.toUpperCase();
    if (kind === "seamGroup") return { code: v, name: v };
    if (kind === "excavationArea") return { code: v, name: v, areaGroup: g === "CS" || g === "KC" ? g : "" };
    if (kind === "mudMark") return { name: v };
    // dấu chấm cuối thường là nhiễu OCR/Excel (so khớp cũng bỏ qua) — không đưa vào số máy
    if (kind === "excavator") return { vehicleNumber: v.replace(/[.\s]+$/, ""), name: v.replace(/[.\s]+$/, "") };
    return { suffix: v };
  };
  /** Mở form "Thêm mới" của danh mục đích. Máy xúc: điền sẵn chủng loại máy = "Máy xúc" (tra theo tên trong danh mục chủng loại máy). */
  const openForm = async (p: { value: string; kind: MissingKind }) => {
    const prefill = prefillOf(p.kind, p.value);
    if (p.kind === "excavator") {
      try {
        const res = await api.get("/device-types", { params: { group: "MAY", size: 500 } });
        const list = (res.data?.data?.content ?? res.data?.data ?? []) as { id: number; name: string }[];
        const hit = list.find((t) => normText(t.name) === "may xuc");
        if (hit) prefill.categoryId = String(hit.id);
      } catch {
        /* không tra được thì để trống, người dùng tự chọn trong form */
      }
    }
    setFormFor({ ...p, prefill });
  };

  // các cột số liệu liền nhau cùng nhóm → một ô tiêu đề lớn (vd "Đất CN") phía trên
  const hasGroups = valueCols.some((c) => c.group);
  const colGroups = useMemo(() => {
    const out: { group?: string; cols: QuickValueCol[] }[] = [];
    valueCols.forEach((c) => {
      const last = out[out.length - 1];
      if (last && last.group === c.group && c.group) last.cols.push(c);
      else out.push({ group: c.group, cols: [c] });
    });
    return out;
  }, [valueCols]);

  const okCount = parsed.filter((p) => p.ok).length;
  const badCount = parsed.length - okCount;

  // 2026-12-05 (chủ dự án: "trường nào chưa nhận được cũng nháy đỏ", "ghi dòng số: lỗi nhé", "tương tự … nhập liệu thông minh nữa"):
  // MẪU BÁO LỖI CHUNG (FlatRowErrors) — dữ liệu đã dán xong nên báo ĐỦ (kể cả ô thiếu); mỗi lần kết quả tách đổi thì ô lỗi nháy đỏ lại.
  // Khoá ô: "__key" = ô khoá ghép, tên trường khoá (seamGroup…), "v:<cột số>" = ô số liệu.
  const rowErrors = useFlatRowErrors();
  const tableRef = useRef<HTMLDivElement>(null);
  const errs = useMemo<RowErrors[]>(
    () =>
      parsed.flatMap((p, i): RowErrors[] =>
        p.ok
          ? []
          : [
              {
                id: String(i),
                n: i + 1,
                where: "",
                problems: p.issues.map((x) => ({
                  msg: x.msg,
                  keys: [
                    ...(x.fields ?? []).map((f) => (f === "key" ? "__key" : f)),
                    ...(x.nums ?? []).flatMap((k) => (valueCols[k] ? [`v:${valueCols[k].key}`] : [])),
                  ],
                })),
              },
            ],
      ),
    [parsed, valueCols],
  );
  const errSig = JSON.stringify(errs);
  useEffect(() => {
    rowErrors.submit(errs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errSig]);

  /** Thêm các dòng chữ vào danh sách chờ (mỗi dòng có dấu _ mới là dòng khoá). */
  const appendText = (text: string) => {
    const { joinedMode: joined, kCount } = keyRef.current;
    const got: Item[] = text
      .split(/\r?\n/)
      .filter((l) => l.trim())
      .map((l): Item => ({ ...(l.includes("_") ? splitLine(l.trim()) : { text: "", nums: [] }), cells: splitCells(l) }))
      // khoá ghép: dòng phải có dấu _ ; tích từng cột khoá: dòng phải có đủ ô cho các cột khoá đã tích
      .filter((it) => (joined ? it.text !== "" : it.cells.length >= kCount && it.cells.some(Boolean)));
    if (got.length === 0 && text.trim())
      setError(
        joined
          ? "Không thấy dòng khoá nào (có dấu _ như 13-1._75_P16._CS) trong nội dung vừa dán. Nếu Excel để mỗi thành phần khoá một cột riêng, hãy tích các cột khoá riêng ở Bước 1."
          : `Không thấy dòng nào đủ ${kCount} ô cho các cột khoá đã tích (các ô cách nhau bằng Tab khi copy từ Excel).`,
      );
    else setError(null);
    setItems((prev) => [...prev, ...got]);
  };

  /** Đọc file Excel (.xlsx/.xls/.csv): mỗi dòng của sheet đầu có ô chứa dấu _ (cột khoá) → khoá + các ô đi sau (giữ nguyên ô trống để thẳng cột). */
  const readExcel = async (file: File) => {
    setError(null);
    try {
      setBusy("Đang đọc file Excel…");
      const XLSX = await loadXlsx();
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, blankrows: false, defval: "" });
      const { joinedMode: joined, kCount } = keyRef.current;
      const got: Item[] = rows
        .map((r) => r.map((c) => String(c ?? "").trim()))
        .filter((r) => (joined ? r.some((c) => c.includes("_")) : r.length >= kCount && r.some(Boolean)))
        .map((r) => {
          const k = r.findIndex((c) => c.includes("_"));
          if (k < 0) return { text: "", nums: [], cells: r };
          const nums = r.slice(k + 1).map((c) => (c === "" ? "" : c.replace(",", ".")));
          while (nums.length > 0 && nums[nums.length - 1] === "") nums.pop();
          return { text: repairKey(r[k]), nums, cells: r };
        });
      if (got.length === 0)
        setError(
          joined
            ? "Không thấy cột khoá nào (ô có dấu _ như 13-1._75_P16._CS) trong sheet đầu của file."
            : `Không thấy dòng nào đủ ${kCount} ô cho các cột khoá đã tích trong sheet đầu của file.`,
        );
      setItems((prev) => [...prev, ...got]);
    } catch {
      setError("Không đọc được file Excel này.");
    } finally {
      setBusy(null);
    }
  };

  const runOcr = async (img: Blob) => {
    setError(null);
    try {
      // khoá chỉ gồm chữ/số và - . _ , nên giới hạn ký tự cho đỡ đọc nhầm
      const text = await recognizeImage(img, {
        lang: "eng",
        whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._, ",
        onStatus: setBusy,
      });
      const { joinedMode: joined, kCount } = keyRef.current;
      const got: Item[] = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) =>
          joined ? l.includes("_") || /,\s*(cs|kc)\b/i.test(l) || /\.\s+(cs|kc)\b/i.test(l) : splitCells(l).length >= kCount && l !== "",
        )
        .map((l): Item => ({ ...splitLine(l), cells: splitCells(l) }));
      if (got.length === 0) setError("Không đọc được dòng khoá nào trong ảnh. Thử chụp rõ/to hơn, hoặc copy chữ từ Excel rồi dán.");
      setItems((prev) => [...prev, ...got]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Đọc ảnh thất bại.");
    } finally {
      setBusy(null);
    }
  };

  // Ctrl+V ở đâu trong lúc cửa sổ mở cũng được; ưu tiên CHỮ copy từ Excel, chỉ khi không có chữ mới đọc ảnh (xem hook).
  const pasteRef = useRef<HTMLTextAreaElement>(null);
  useQuickImportPaste({ onText: appendText, onImage: (img) => void runOcr(img), textareaRef: pasteRef, busy: !!busy });

  // sửa chữ khoá → tách lại từ đầu (bỏ các ô khoá đã gõ tay đè)
  const withKey = (it: Item, text: string): Item => (joinedMode ? { ...it, text, fieldOv: undefined } : { ...it, textOverride: text, fieldOv: undefined });
  const setKey = (i: number, text: string) => setItems((prev) => prev.map((it, j) => (j === i ? withKey(it, text) : it)));
  /** Gõ tay một ô khoá (nhóm vỉa, nhóm tầng, máy xúc, ký hiệu bùn, khu vực xúc, hậu tố) khi máy tách sai. */
  const withField = (it: Item, key: keyof QuickRow["fields"], v: string): Item => ({ ...it, fieldOv: { ...it.fieldOv, [key]: v } });
  const setField = (i: number, key: keyof QuickRow["fields"], v: string) => setItems((prev) => prev.map((it, j) => (j === i ? withField(it, key, v) : it)));
  const setNum = (i: number, c: number, v: string) => setItems((prev) => prev.map((it, j) => (j === i ? withNum(it, c, v) : it)));
  const withNum = (it: Item, c: number, v: string): Item => {
        if (!joinedMode) {
          const cells = [...it.cells];
          while (cells.length <= partCols.length + c) cells.push("");
          cells[partCols.length + c] = v;
          return { ...it, cells };
        }
        const nums = [...it.nums];
        while (nums.length <= c) nums.push("");
        nums[c] = v;
        return { ...it, nums };
  };

  // ── Menu "⋯" ở tiêu đề cột của bảng xem trước: điền cả cột theo ô đang chọn / chép cả cột sang cột khác ──
  // Ghi qua đúng các hàm sửa ô ở trên (withKey/withField/withNum) để giữ nguyên cách tách lại khoá như khi gõ tay.
  // Nhóm tầng + các ô số liệu chép qua lại được; mỗi ô khoá khác gắn danh mục riêng; ô "Nhóm vỉa + Máy xúc" là khoá ghép.
  type FillCol = { id: string; label: string; kind: string; get: (i: number) => string; set: (it: Item, v: string) => Item };
  const PART_LABELS: [keyof QuickRow["fields"], string][] = [
    ["seamGroup", "Nhóm vỉa"],
    ["benchGroup", "Nhóm tầng"],
    ["excavator", "Máy xúc"],
    ["mudMark", "Ký hiệu bùn"],
    ["excavationArea", "Khu vực xúc"],
    ["suffix", "Hậu tố"],
  ];
  const fillCols: FillCol[] = [
    { id: "__key", label: "Nhóm vỉa + Máy xúc", kind: "key", get: (i) => views[i]?.text ?? "", set: (it, v) => withKey(it, v) },
    ...PART_LABELS.map(([k, label]): FillCol => ({
      id: k,
      label,
      kind: k === "benchGroup" ? "num" : `part:${k}`,
      get: (i) => items[i]?.fieldOv?.[k] ?? parsed[i]?.row.fields[k] ?? "",
      set: (it, v) => withField(it, k, v),
    })),
    ...valueCols.flatMap((c, ci): FillCol[] => {
      const pos = posOf(c, ci);
      if (pos < 0) return []; // cột "— bỏ qua —": ô bị khoá
      return [{ id: `v:${c.key}`, label: `${c.group ? `${c.group} – ` : ""}${c.short ?? c.label}`, kind: "num", get: (i) => views[i]?.nums[pos] ?? "", set: (it, v) => withNum(it, pos, v) }];
    }),
  ];
  const fillMenu = (id: string) => {
    const col = fillCols.find((x) => x.id === id);
    if (!col) return null;
    const targets = fillCols.filter((x) => x.id !== id && x.kind === col.kind).map((x) => ({ key: x.id, label: x.label }));
    return (
      <ColumnFillMenu
        label={col.label}
        onFill={() => {
          const src = pickSourceRow(parsed.map((_, i) => i), focusedRow.current, (i) => isFilled(col.get(i)));
          if (src < 0) return void toast.error(`Chưa có ô nào của cột "${col.label}" có giá trị để điền.`);
          const v = col.get(src);
          setItems((prev) => prev.map((it, i) => (i === src ? it : col.set(it, v))));
          toast.success(`Đã điền cả cột "${col.label}" theo dòng ${src + 1}.`);
        }}
        copyTargets={targets.length ? targets : undefined}
        onCopyTo={(dstId) => {
          const dst = fillCols.find((x) => x.id === dstId);
          if (!dst) return;
          setItems((prev) => prev.map((it, i) => dst.set(it, col.get(i))));
          toast.success(`Đã chép cột "${col.label}" sang cột "${dst.label}".`);
        }}
      />
    );
  };

  const th = { border: "1px solid #8fa9cc", padding: "5px 8px", fontSize: 13, background: "#e8f0fb", textAlign: "left" as const, whiteSpace: "nowrap" as const };
  const td = { border: "1px solid #b4c8e2", padding: "3px 6px", fontSize: 13, verticalAlign: "top" as const };
  /** thuộc tính <td> theo mẫu báo lỗi chung, gộp với kiểu ô sẵn có */
  const tdErr = (id: string, key: string) => {
    const ep = rowErrors.cellProps(id, key);
    return { ...ep, style: { ...td, ...ep.style } };
  };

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
          </div>
          <button className="close-modal" style={{ marginLeft: "auto" }} aria-label="Đóng" onClick={onClose}>
            <DIcon name="x" />
          </button>
        </div>

        <div className="modal-body">
          <div style={{ border: "1px solid #b4c8e2", background: "#f7faff", borderRadius: 8, padding: "8px 12px", marginBottom: 12 }}>
            <div style={{ fontSize: 13, marginBottom: 6 }}>
              <b>Bước 1 – Tích các cột số liệu sẽ nhập</b>
              <span style={{ color: "#6f819d" }}>
                {" "}
                (đúng thứ tự các cột trong dữ liệu Excel của bạn: các cột khoá đứng ĐẦU, rồi tới các cột số liệu; cột không tích thì không lấy).
              </span>
              <b style={{ marginLeft: 12 }}>Bước 2 – Dán</b> chữ/ảnh copy từ Excel hoặc chọn file.
              {items.length > 0 && <span style={{ color: "#6f819d" }}> Đổi cột tích sau khi dán thì ô số được ghép lại theo thứ tự mới (chỉnh tay ở khu "Ghép ô số → cột bảng").</span>}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 18px" }}>
              {/* Cột khoá: tích "Khoá ghép" (1 ô a_b_c_d) HOẶC tích từng cột khoá riêng — luôn đứng ĐẦU dữ liệu dán */}
              <div style={{ flexBasis: "100%", display: "flex", flexWrap: "wrap", gap: "6px 18px", alignItems: "center" }}>
                <b style={{ fontSize: 13 }}>Cột khoá:</b>
                <label style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center", cursor: "pointer", opacity: joinedMode ? 1 : 0.6 }}>
                  <input type="checkbox" className="checkbox" checked={joinedMode} onChange={() => toggleKey("joined")} />
                  {joinedMode && <span style={{ color: "#0954c7", fontWeight: 700 }}>1.</span>}
                  Khoá ghép
                  <span style={{ color: "#6f819d" }}>(1 ô: nhóm vỉa_nhóm tầng_máy xúc_[ký hiệu bùn_]khu vực[_hậu tố], vd 13-1._75_P16._CS)</span>
                </label>
                <span style={{ color: "#6f819d", fontSize: 13 }}>hoặc từng cột riêng:</span>
                {KEY_PARTS.map((p) => {
                  const on = keyTicked.has(p.key);
                  return (
                    <label key={p.key} style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center", cursor: "pointer", opacity: on ? 1 : 0.6 }}>
                      <input type="checkbox" className="checkbox" checked={on} onChange={() => toggleKey(p.key)} />
                      {on && <span style={{ color: "#0954c7", fontWeight: 700 }}>{partCols.findIndex((x) => x.key === p.key) + 1}.</span>}
                      {p.label}
                      {p.required ? " *" : ""}
                    </label>
                  );
                })}
              </div>
              {allValueCols.map((c) => {
                const on = ticked.has(c.key);
                return (
                  <label key={c.key} style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center", cursor: "pointer", opacity: on ? 1 : 0.6 }}>
                    <input
                      type="checkbox"
                      className="checkbox"
                      checked={on}
                      onChange={() =>
                        setTicked((prev) => {
                          const next = new Set(prev);
                          if (next.has(c.key)) next.delete(c.key);
                          else next.add(c.key);
                          return next;
                        })
                      }
                    />
                    {on && <span style={{ color: "#0954c7", fontWeight: 700 }}>{valueCols.findIndex((v) => v.key === c.key) + keyCount + 1}.</span>}
                    {c.group ? `${c.group} – ` : ""}
                    {c.short ?? c.label}
                  </label>
                );
              })}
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
                if (paste.trim()) appendText(paste);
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
                  setItems([]);
                  rowErrors.clear();
                }}
                disabled={!!busy || items.length === 0}
              >
                Xoá hết
              </button>
            </div>
          </div>

          {busy && <p style={{ color: "#0954c7", margin: "0 0 8px" }}>{busy}</p>}
          {error && <div className="form-error">{error}</div>}

          {parsed.length > 0 && (
            <>
              <p style={{ margin: "0 0 8px", fontSize: 13 }}>
                <b style={{ color: "#1a7f37" }}>{okCount}</b> dòng hợp lệ
                {badCount > 0 && (
                  <>
                    {" · "}
                    <b style={{ color: "#d82e40" }}>{badCount}</b> dòng chưa tách/khớp được — sửa trực tiếp ở cột "Nhóm vỉa + Máy xúc", các ô khoá (Nhóm vỉa … Hậu tố) hoặc các ô số liệu bên dưới
                  </>
                )}
              </p>
              {missingAll.length > 0 && (
                <div style={{ border: "1px solid #f0b4bb", background: "#fff6f7", borderRadius: 8, padding: "8px 12px", marginBottom: 10 }}>
                  <div style={{ marginBottom: 6 }}>
                    <b style={{ fontSize: 13 }}>Chưa có trong danh mục ({missingAll.length})</b>
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {missingAll.map((m) => (
                      <button
                        key={`${m.kind}|${m.value}`}
                        className="btn"
                        style={{ height: 28, fontSize: 12 }}
                        disabled={!!busy}
                        onClick={() => setPick({ value: m.value, kind: m.kind })}
                      >
                        + {MISSING_LABEL[m.kind]}: {m.value}
                      </button>
                    ))}
                  </div>
                  {pick && (
                    <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10, marginTop: 10, paddingTop: 10, borderTop: "1px dashed #f0b4bb" }}>
                      <span style={{ fontSize: 13 }}>
                        Tạo <code>{pick.value}</code> vào danh mục:
                      </span>
                      <select className="field" style={{ height: 30, width: 180 }} value={pick.kind} onChange={(e) => setPick({ ...pick, kind: e.target.value as MissingKind })}>
                        {(Object.keys(MISSING_LABEL) as MissingKind[]).map((k) => (
                          <option key={k} value={k}>
                            {MISSING_LABEL[k]}
                          </option>
                        ))}
                      </select>
                      <button
                        className="btn btn-primary"
                        style={{ height: 30 }}
                        onClick={() => {
                          void openForm(pick);
                          setPick(null);
                        }}
                      >
                        Tạo mới…
                      </button>
                      <button className="btn" style={{ height: 30 }} onClick={() => setPick(null)}>
                        Huỷ
                      </button>
                    </div>
                  )}
                </div>
              )}
              <div style={{ border: "1px solid #b4c8e2", background: "#f7faff", borderRadius: 8, padding: "8px 12px", marginBottom: 10 }}>
                <div style={{ marginBottom: 6 }}>
                  <b style={{ fontSize: 13 }}>Ghép ô số → cột bảng</b>
                  <span style={{ marginLeft: 8, fontSize: 12, color: "#6f819d" }}>
                    Mỗi cột bảng lấy số từ ô số thứ mấy của dữ liệu dán (tự theo thứ tự cột đã tích); chọn lại nếu nhận diện sai, hoặc "— bỏ qua —" để không lấy.
                  </span>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {valueCols.map((c, ci) => (
                    <div key={c.key} style={{ width: 170 }}>
                      <div style={{ fontSize: 12, color: "#5b6f8f", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginBottom: 2 }} title={`${c.group ? c.group + " – " : ""}${c.short ?? c.label}`}>
                        <b>{c.group ? `${c.group} – ` : ""}{c.short ?? c.label}</b>
                      </div>
                      <select className="field" style={{ height: 30, width: "100%" }} value={posOf(c, ci)} onChange={(e) => setSrcPos((prev) => ({ ...prev, [c.key]: Number(e.target.value) }))}>
                        <option value={-1}>— bỏ qua —</option>
                        {Array.from({ length: Math.max(nPos, valueCols.length) }, (_, k) => (
                          <option key={k} value={k}>
                            Ô số {k + 1}
                            {views[0]?.nums[k] ? ` (vd ${views[0].nums[k]})` : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
              {/* gợi ý mã trong danh mục cho các ô khoá gõ tay được — danh sách hiện "mã - tên" (label), chọn xong ô giữ giá trị như cũ */}
              <datalist id="tkstd-dl-seamGroup">{catalogs.seamGroups.map((x) => <option key={x.code} value={x.code} label={refLabel(x.code, x.name)} />)}</datalist>
              <datalist id="tkstd-dl-excavator">{catalogs.excavators.map((x) => <option key={x.code} value={x.code} label={refLabel(x.code, x.name)} />)}</datalist>
              <datalist id="tkstd-dl-mudMark">{catalogs.mudMarks.map((x) => <option key={x.name} value={x.name} label={refLabel(x.code, x.name)} />)}</datalist>
              <datalist id="tkstd-dl-excavationArea">{catalogs.excavationAreas.map((x) => <option key={x.code} value={x.code} label={refLabel(x.code, x.name)} />)}</datalist>
              <datalist id="tkstd-dl-suffix">{catalogs.suffixes.map((x) => <option key={x.suffix} value={x.suffix} />)}</datalist>
              {/* 2026-12-05 (chủ dự án: "ghi dòng số: lỗi nhé"): khung lỗi chung "Dòng N: lỗi" phía TRÊN bảng, bấm để tới dòng */}
              <div style={{ marginBottom: rowErrors.list.length ? 8 : 0 }}>
                <FlatErrorPanel errors={rowErrors} onJump={(id) => jumpToRowEl(tableRef.current, id)} />
              </div>
              <div ref={tableRef} style={{ overflow: "auto", maxHeight: "46vh", border: "1px solid #8fa9cc", borderRadius: 8 }}>
                <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 1100 + valueCols.length * 90, background: "#fff" }}>
                  <thead style={{ position: "sticky", top: 0, zIndex: 1 }}>
                    <tr>
                      <th rowSpan={hasGroups ? 2 : 1} style={{ ...th, width: 56 }}>STT</th>
                      {/* 2026-12-05 (chủ dự án: "đưa icon xóa/sao chép lên đầu dòng nhé"): nút bỏ dòng ngay sau STT */}
                      <th rowSpan={hasGroups ? 2 : 1} style={{ ...th, width: 40 }} />
                      <th rowSpan={hasGroups ? 2 : 1} style={{ ...th, minWidth: 260 }}>Nhóm vỉa + Máy xúc{fillMenu("__key")}</th>
                      <th rowSpan={hasGroups ? 2 : 1} style={th}>Nhóm vỉa{fillMenu("seamGroup")}</th>
                      <th rowSpan={hasGroups ? 2 : 1} style={th}>Nhóm tầng{fillMenu("benchGroup")}</th>
                      <th rowSpan={hasGroups ? 2 : 1} style={th}>Máy xúc{fillMenu("excavator")}</th>
                      <th rowSpan={hasGroups ? 2 : 1} style={th}>Ký hiệu bùn{fillMenu("mudMark")}</th>
                      <th rowSpan={hasGroups ? 2 : 1} style={th}>Khu vực xúc{fillMenu("excavationArea")}</th>
                      <th rowSpan={hasGroups ? 2 : 1} style={th}>Hậu tố{fillMenu("suffix")}</th>
                      {hasGroups
                        ? colGroups.map((g, gi) =>
                            g.group ? (
                              <th key={gi} colSpan={g.cols.length} style={{ ...th, textAlign: "center" }}>
                                {g.group}
                              </th>
                            ) : (
                              g.cols.map((c) => (
                                <th key={c.key} rowSpan={2} style={{ ...th, textAlign: "right" }}>
                                  {c.label}
                                  {fillMenu(`v:${c.key}`)}
                                </th>
                              ))
                            ),
                          )
                        : valueCols.map((c) => (
                            <th key={c.key} style={{ ...th, textAlign: "right" }}>
                              {c.label}
                              {fillMenu(`v:${c.key}`)}
                            </th>
                          ))}
                    </tr>
                    {hasGroups && (
                      <tr>
                        {colGroups.flatMap((g) =>
                          g.group
                            ? g.cols.map((c) => (
                                <th key={c.key} style={{ ...th, textAlign: "right" }}>
                                  {c.short ?? c.label}
                                  {fillMenu(`v:${c.key}`)}
                                </th>
                              ))
                            : [],
                        )}
                      </tr>
                    )}
                  </thead>
                  <tbody onFocusCapture={onFocusCapture}>
                    {parsed.map((p, i) => (
                      <tr key={i} data-row-id={String(i)}>
                        {(() => {
                          const sp = rowErrors.sttProps(String(i));
                          return (
                            <td {...sp} style={{ ...td, textAlign: "center", ...sp.style }}>
                              {i + 1}
                            </td>
                          );
                        })()}
                        <td style={{ ...td, textAlign: "center" }}>
                          <button className="icon-mini x" aria-label="Bỏ dòng này" title="Bỏ dòng này" onClick={() => setItems((prev) => prev.filter((_, j) => j !== i))}>
                            <DIcon name="x" />
                          </button>
                        </td>
                        <td {...tdErr(String(i), "__key")}>
                          <input
                            className="field"
                            style={{ height: 30, width: "100%", minWidth: 240, fontFamily: "monospace" }}
                            value={views[i].text}
                            onChange={(e) => setKey(i, e.target.value)}
                          />
                          {/* lý do lỗi của dòng giờ ở khung lỗi chung phía trên bảng ("Dòng N: …") + ô lỗi tô đỏ (rê chuột xem) */}
                          {/* tạo ngay mục còn thiếu của DÒNG này (không phải cuộn lên khung "Chưa có trong danh mục" ở đầu danh sách) */}
                          {p.missing.length > 0 && (
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4, maxWidth: 360 }}>
                              {p.missing.map((m) => (
                                <button
                                  key={`${m.kind}|${m.value}`}
                                  className="btn"
                                  type="button"
                                  style={{ height: 24, fontSize: 12, padding: "0 8px" }}
                                  disabled={!!busy}
                                  onClick={() => void openForm({ value: m.value, kind: m.kind })}
                                >
                                  + Tạo {MISSING_LABEL[m.kind].toLowerCase()}: {m.value}
                                </button>
                              ))}
                            </div>
                          )}
                        </td>
                        {(
                          [
                            ["seamGroup", 150],
                            ["benchGroup", 70],
                            ["excavator", 90],
                            ["mudMark", 90],
                            ["excavationArea", 90],
                            ["suffix", 80],
                          ] as [keyof QuickRow["fields"], number][]
                        ).map(([k, w]) => (
                          <td key={k} {...tdErr(String(i), k)}>
                            {/* gõ tay được: khi máy tách khoá sai (vd nhầm ký hiệu bùn với khu vực xúc) thì sửa thẳng ô này; gõ/chọn mã trong danh mục */}
                            <input
                              className="field"
                              style={{ height: 30, width: w }}
                              list={k === "benchGroup" ? undefined : `tkstd-dl-${k}`}
                              inputMode={k === "benchGroup" ? "decimal" : undefined}
                              title="Gõ hoặc chọn mã trong danh mục để sửa nếu máy tách sai"
                              value={items[i].fieldOv?.[k] ?? p.row.fields[k]}
                              onChange={(e) => setField(i, k, e.target.value)}
                            />
                          </td>
                        ))}
                        {valueCols.map((c, ci) => (
                          <td key={c.key} {...tdErr(String(i), `v:${c.key}`)}>
                            <input
                              className="field"
                              style={{ height: 30, width: 84, textAlign: "right", ...(p.badNums.has(ci) ? { borderColor: "#d82e40" } : null) }}
                              inputMode="decimal"
                              disabled={posOf(c, ci) < 0}
                              value={posOf(c, ci) >= 0 ? (views[i].nums[posOf(c, ci)] ?? "") : ""}
                              onChange={(e) => setNum(i, posOf(c, ci), e.target.value)}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn" onClick={onClose}>
            Đóng
          </button>
          <button
            className="btn btn-primary"
            disabled={okCount === 0 || !!busy}
            onClick={() => {
              onAdd(parsed.filter((p) => p.ok).map((p) => p.row));
              // thêm xong thì đóng cửa sổ, quay về bảng Thêm mới (dòng chưa hợp lệ không được thêm)
              onClose();
            }}
          >
            Thêm {okCount} dòng hợp lệ vào bảng
          </button>
        </div>
      </div>

      {formFor && (
        // bọc trong lớp riêng để form "Thêm mới" thông thường nổi lên trên cửa sổ này
        <div style={{ position: "fixed", inset: 0, zIndex: 500 }}>
          <CatalogFormModal
            config={configOf[formFor.kind]}
            open
            editing={null}
            copyFrom={formFor.prefill}
            onClose={() => setFormFor(null)}
            onSaved={() => {
              setFormFor(null);
              onCatalogsChanged();
            }}
          />
        </div>
      )}
    </div>
  );
}
