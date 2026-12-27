import { useEffect, useMemo, useRef, useState } from "react";
import { FlatErrorPanel, jumpToRowEl, useFlatRowErrors } from "@/modules/dataentry/components/FlatRowErrors";
import type { RowErrors } from "@/modules/dataentry/shared/flatRowErrors";
import { detectHeader, looksLikeHeader, type MapTarget } from "@/lib/importMapping";
import { loadXlsx } from "@/lib/xlsx";
import DIcon from "./design/DIcon";
import { recognizeImage } from "./design/ocr";
import { useQuickImportPaste } from "./design/useQuickImportPaste";
import { matchRefOption, type RefOption } from "./design/refLookup";
import type { CatalogConfig, CatalogField } from "./types";
import * as allConfigs from "./configs";
import { CatalogFormModal } from "./CatalogFormModal";
import { createCatalogService } from "./catalogService";
import { toast } from "sonner";
import "@/styles/catalog-design.css";

/** Màn danh mục (cấu hình) có đường dẫn API này — để biết tạo mục thiếu vào đâu. Lấy thẳng từ `configs.ts`, không phải khai báo lại. */
export const configByPath = (path: string): CatalogConfig | undefined =>
  Object.values(allConfigs).find(
    (c): c is CatalogConfig => typeof c === "object" && c !== null && (c as CatalogConfig).basePath === path && Array.isArray((c as CatalogConfig).fields),
  );

/** Giá trị chưa có trong danh mục tham chiếu của một cột chọn (đã bỏ trùng). */
interface MissingRef {
  fieldLabel: string;
  value: string;
  config: CatalogConfig;
}

/** Điền sẵn form "Thêm mới" bằng giá trị đang thiếu: mã = tên = giá trị đã dán (người dùng sửa/điền thêm được). */
export const prefillOf = (config: CatalogConfig, value: string): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  if (config.fields.some((f) => f.key === "code")) out.code = value;
  if (config.fields.some((f) => f.key === "name")) out.name = value;
  return out;
};

/** Tạo nhanh được không: chỉ cần mã/tên (không có trường bắt buộc nào khác phải chọn). */
export const quickCreatable = (config: CatalogConfig): boolean =>
  config.fields.some((f) => f.key === "code" || f.key === "name") &&
  config.fields.filter((f) => !f.readOnly && f.required).every((f) => f.key === "code" || f.key === "name");

/** `label` = chữ hiển thị ("mã - tên"); `code` = khoá khớp chính khi dán/nhập; `alt` = tên, chỉ dự phòng khi duy nhất. */
type Opt = RefOption;

const NUM = /^-?\d+([.,]\d+)?$/;
/** So khớp không phân biệt hoa/thường, dấu tiếng Việt và dấu cách thừa. */
const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Tách một dòng chữ thành các ô: ưu tiên TAB (copy từ Excel), không có thì cách nhau từ 2 dấu cách trở lên (ảnh chụp). */
const splitCells = (line: string): string[] => {
  const cells = (line.includes("\t") ? line.split("\t") : line.split(/\s{2,}/)).map((c) => c.trim());
  while (cells.length > 0 && cells[cells.length - 1] === "") cells.pop();
  return cells;
};

interface RowCheck {
  ok: boolean;
  problems: string[];
  /** `problems` kèm khoá trường (cột) liên quan — cho mẫu báo lỗi chung (2026-12-05). */
  issues: { msg: string; keys: string[] }[];
  badCells: Set<number>;
  /** Giá trị gửi vào biểu mẫu: theo khoá trường; ô select = giá trị (id) của lựa chọn đã khớp. */
  values: Record<string, string>;
}

/**
 * Cửa sổ "Nhập nhanh" dùng chung cho các danh mục thường (cửa sổ Thêm mới chung): ảnh chụp bảng (OCR) / file Excel / chữ copy từ Excel →
 * mỗi dòng thành một dòng của biểu mẫu, các ô đi theo THỨ TỰ cột của biểu mẫu. Ô chọn (tham chiếu danh mục khác) được khớp theo tên;
 * thiếu ô bắt buộc, sai số, trùng mã, tên chưa có trong danh mục → dòng đỏ kèm lý do; mọi ô sửa được ngay trong bảng xem trước.
 */
export function CatalogQuickImportDialog({
  fields,
  options,
  nounPhrase,
  codeField,
  onAdd,
  onClose,
  onOptionsChanged,
  prepare,
}: {
  fields: CatalogField[];
  options: Record<string, Opt[]>;
  nounPhrase: string;
  /** Trường mã duy nhất (chặn trùng trong danh sách); undefined nếu danh mục không có. */
  codeField?: string;
  /** Bảng nguồn có thêm cột phía sau các trường (vd cột tự tính) thì bỏ qua, không báo "Thừa cột". */
  ignoreExtra?: boolean;
  onAdd: (rows: Record<string, string>[]) => void;
  onClose: () => void;
  /** Gọi sau khi tạo thêm mục danh mục tham chiếu — để cửa sổ cha nạp lại lựa chọn (dòng đỏ tự khớp lại). Không truyền = không hiện nút tạo. */
  onOptionsChanged?: () => void;
  /** Xử lý dữ liệu nguồn trước khi ghép cột (vd tách một cột khoá ghép thành nhiều cột). */
  prepare?: (rows: string[][]) => string[][];
}) {
  // Dữ liệu NGUỒN đúng như dán/tải vào + cách ghép cột nguồn → trường của biểu mẫu. Bảng xem trước (`rows`) suy ra từ hai thứ đó:
  //  - có dòng tên cột trùng tên trường → ghép theo TÊN CỘT; không có → ghép theo thứ tự; người dùng chọn lại từng cột ở khu "Ghép cột".
  const [raw, setRaw] = useState<string[][]>([]);
  const [hasHeader, setHasHeader] = useState(false);
  const [mapOver, setMapOver] = useState<Record<number, number>>({});
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [dropped, setDropped] = useState<Set<number>>(() => new Set());
  const [paste, setPaste] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // BƯỚC 1 — người dùng TÍCH các cột sẽ nhập (theo thứ tự cột của biểu mẫu); BƯỚC 2 — dán: cột thứ n của dữ liệu đi vào cột tích thứ n.
  const [ticked, setTicked] = useState<Set<string>>(() => new Set(fields.map((f) => f.key)));
  const activeIdx = useMemo(() => fields.map((_, i) => i).filter((i) => ticked.has(fields[i].key)), [fields, ticked]);
  const targets = useMemo<MapTarget[]>(() => activeIdx.map((i) => ({ key: fields[i].key, label: fields[i].label })), [fields, activeIdx]);
  const headerRow = hasHeader ? raw[0] : undefined;
  const headerMap = useMemo(() => {
    const m = headerRow ? detectHeader(headerRow, targets) : null;
    return m ? m.map((t) => (t >= 0 ? activeIdx[t] : -1)) : null; // chỉ số trong danh sách tích → chỉ số trường thật
  }, [headerRow, targets, activeIdx]);
  const toggleTick = (key: string) => {
    setTicked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
    setMapOver({});
    setEdits({});
  };
  const dataRows = hasHeader ? raw.slice(1) : raw;
  const nCols = raw.reduce((m, r) => Math.max(m, r.length), 0);
  /** Trường mà cột nguồn `j` đổ vào (-1 = bỏ qua): người dùng đã chọn > theo tên cột > theo thứ tự. */
  const fieldOfColIn = (over: Record<number, number>, j: number) =>
    over[j] ?? (hasHeader ? (headerMap?.[j] ?? -1) : j < activeIdx.length ? activeIdx[j] : -1);
  const { rows, rowKeys } = useMemo(() => {
    const colOfField = fields.map(() => -1);
    for (let j = 0; j < nCols; j++) {
      const fi = fieldOfColIn(mapOver, j);
      if (fi >= 0 && colOfField[fi] === -1) colOfField[fi] = j;
    }
    const keys: number[] = [];
    const out: string[][] = [];
    dataRows.forEach((r, k) => {
      if (dropped.has(k)) return;
      keys.push(k);
      out.push(fields.map((_, fi) => edits[`${k}:${fi}`] ?? (colOfField[fi] >= 0 ? (r[colOfField[fi]] ?? "") : "")));
    });
    return { rows: out, rowKeys: keys };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raw, hasHeader, headerMap, mapOver, edits, dropped, fields]);

  /** Chọn trường đích cho cột nguồn `j`; trường đó đang nhận cột khác thì cột kia chuyển thành "Bỏ qua". */
  const setColMap = (j: number, fi: number) => {
    setMapOver((prev) => {
      const next = { ...prev };
      if (fi >= 0) for (let c = 0; c < nCols; c++) if (c !== j && fieldOfColIn(next, c) === fi) next[c] = -1;
      next[j] = fi;
      return next;
    });
    setEdits({});
  };
  const resetAll = () => {
    setRaw([]);
    setHasHeader(false);
    setMapOver({});
    setEdits({});
    setDropped(new Set());
    rowErrors.clear();
  };

  /** Nạp dữ liệu: lần đầu tự nhận dòng tên cột (nếu có); các lần dán thêm thì bỏ dòng tên cột lặp lại rồi nối vào. */
  const appendCells = (all: string[][]) => {
    const filled = all.filter((r) => r.some((c) => c !== ""));
    const nonEmpty = prepare ? prepare(filled) : filled;
    if (raw.length === 0) {
      const hm = nonEmpty[0] ? detectHeader(nonEmpty[0], targets) : null;
      if ((hm ? nonEmpty.length - 1 : nonEmpty.length) <= 0) return setError("Không thấy dòng dữ liệu nào trong nội dung vừa nạp.");
      setError(null);
      setHasHeader(!!hm);
      setMapOver({});
      setEdits({});
      setDropped(new Set());
      setRaw(nonEmpty);
      return;
    }
    const body = nonEmpty.filter((r) => !looksLikeHeader(r, targets));
    if (body.length === 0) return setError("Không thấy dòng dữ liệu nào trong nội dung vừa nạp.");
    setError(null);
    setRaw((prev) => [...prev, ...body]);
  };

  const appendText = (text: string) =>
    appendCells(
      text
        .split(/\r?\n/)
        .map((l) => l.replace(/\s+$/, ""))
        .filter((l) => l.trim() !== "")
        .map(splitCells),
    );

  const readExcel = async (file: File) => {
    setError(null);
    try {
      setBusy("Đang đọc file Excel…");
      const XLSX = await loadXlsx();
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const data = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, blankrows: false, defval: "" });
      appendCells(
        data.map((r) => {
          const cells = r.map((c) => String(c ?? "").trim());
          while (cells.length > 0 && cells[cells.length - 1] === "") cells.pop();
          return cells;
        }),
      );
    } catch {
      setError("Không đọc được file Excel này.");
    } finally {
      setBusy(null);
    }
  };

  const runOcr = async (img: Blob) => {
    setError(null);
    try {
      const text = await recognizeImage(img, { lang: "vie", onStatus: setBusy });
      appendText(text);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Đọc ảnh thất bại.");
    } finally {
      setBusy(null);
    }
  };

  // Ctrl+V ở đâu trong lúc cửa sổ mở cũng được; ưu tiên CHỮ copy từ Excel, chỉ khi không có chữ mới đọc ảnh (xem hook).
  const pasteRef = useRef<HTMLTextAreaElement>(null);
  useQuickImportPaste({ onText: appendText, onImage: (img) => void runOcr(img), textareaRef: pasteRef, busy: !!busy });

  const check = (cells: string[], index: number): RowCheck => {
    const values: Record<string, string> = {};
    const problems: string[] = [];
    const issues: RowCheck["issues"] = [];
    const add = (msg: string, key: string) => {
      problems.push(msg);
      issues.push({ msg, keys: [key] });
    };
    const badCells = new Set<number>();
    fields.forEach((f, i) => {
      const raw = (cells[i] ?? "").trim();
      if (f.type === "select") {
        const opts = options[f.key] ?? [];
        if (!raw) values[f.key] = "";
        else {
          const hit = matchRefOption(opts, raw);
          if (hit) values[f.key] = hit.value;
          else {
            values[f.key] = "";
            badCells.add(i);
            add(`${f.label} "${raw}" chưa có trong danh mục`, f.key);
          }
        }
      } else if (f.type === "number") {
        if (raw && !NUM.test(raw)) {
          badCells.add(i);
          add(`${f.label} "${raw}" không phải số`, f.key);
        }
        values[f.key] = raw;
      } else if (f.type === "date") {
        const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(raw);
        const iso = m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : raw;
        if (raw && !/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
          badCells.add(i);
          add(`${f.label} "${raw}" không phải ngày (dd/MM/yyyy)`, f.key);
        }
        values[f.key] = iso;
      } else values[f.key] = raw;
      if (f.required && !values[f.key]) {
        badCells.add(i);
        if (!problems.some((p) => p.startsWith(f.label))) add(`Thiếu ${f.label}`, f.key);
      }
    });
    if (codeField) {
      const ci = fields.findIndex((f) => f.key === codeField);
      const code = (cells[ci] ?? "").trim();
      if (code && rows.findIndex((r) => (r[ci] ?? "").trim() === code) !== index) {
        badCells.add(ci);
        add(`Mã "${code}" bị trùng với dòng trước`, codeField);
      }
    }
    return { ok: problems.length === 0, problems, issues, badCells, values };
  };

  const checks = useMemo(() => rows.map((r, i) => check(r, i)), [rows, fields, options, codeField]); // eslint-disable-line react-hooks/exhaustive-deps
  const okCount = checks.filter((c) => c.ok).length;
  const badCount = checks.length - okCount;

  // 2026-12-05 (chủ dự án: "trường nào chưa nhận được cũng nháy đỏ", "ghi dòng số: lỗi nhé", "tương tự … nhập liệu thông minh nữa"):
  // MẪU BÁO LỖI CHUNG (FlatRowErrors) — dữ liệu đã dán xong nên báo ĐỦ (kể cả ô thiếu); mỗi lần kết quả ghép đổi thì ô lỗi nháy đỏ lại.
  // id dòng = vị trí dòng trong dữ liệu nguồn (không đổi khi bỏ dòng khác); số dòng = STT đang hiện; khoá ô = khoá trường.
  const rowErrors = useFlatRowErrors();
  const tableRef = useRef<HTMLDivElement>(null);
  const errs = useMemo<RowErrors[]>(
    () => checks.flatMap((c, i): RowErrors[] => (c.ok ? [] : [{ id: String(rowKeys[i]), n: i + 1, where: "", problems: c.issues }])),
    [checks, rowKeys],
  );
  const errSig = JSON.stringify(errs);
  useEffect(() => {
    rowErrors.submit(errs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errSig]);

  // Giá trị ở cột chọn mà danh mục chưa có → cho tạo ngay tại đây (không phải đóng cửa sổ, sang danh mục khác rồi quay lại)
  const missingRefs = useMemo(() => {
    const seen = new Map<string, MissingRef>();
    checks.forEach((c, i) =>
      fields.forEach((f, ci) => {
        const raw = (rows[i]?.[ci] ?? "").trim();
        if (!f.optionsPath || !raw || !c.badCells.has(ci)) return;
        const config = configByPath(f.optionsPath);
        if (config) seen.set(`${f.key}|${norm(raw)}`, { fieldLabel: f.label, value: raw, config });
      }),
    );
    return [...seen.values()];
  }, [checks, rows, fields]);
  const [formFor, setFormFor] = useState<MissingRef | null>(null);

  /** Tạo cùng lúc mọi mục thiếu của MỘT danh mục (mã = tên = giá trị đã dán) — chỉ khi danh mục đó không đòi trường bắt buộc nào khác. */
  const createAllIn = async (config: CatalogConfig) => {
    const todo = missingRefs.filter((m) => m.config === config);
    setBusy(`Đang tạo ${todo.length} mục vào ${config.title}…`);
    try {
      const service = createCatalogService(config.basePath);
      await service.bulkCreate(todo.map((m) => ({ ...prefillOf(config, m.value), ...(config.fixedValues ?? {}) })));
      toast.success(`Đã tạo ${todo.length} mục vào ${config.title}.`);
      onOptionsChanged?.();
    } catch (e) {
      const res = (e as { response?: { data?: { message?: string } } }).response;
      setError(res?.data?.message ?? `Tạo vào ${config.title} thất bại.`);
    } finally {
      setBusy(null);
    }
  };

  // sửa ô trong bảng xem trước: ghi đè lên giá trị ghép từ nguồn (không đụng dữ liệu nguồn)
  const setCell = (r: number, c: number, v: string) => setEdits((prev) => ({ ...prev, [`${rowKeys[r]}:${c}`]: v }));

  const th = { border: "1px solid #8fa9cc", padding: "5px 8px", fontSize: 13, background: "#e8f0fb", textAlign: "left" as const, whiteSpace: "nowrap" as const };
  const td = { border: "1px solid #b4c8e2", padding: "3px 6px", fontSize: 13, verticalAlign: "top" as const };

  return (
    <div className="tkc-modal-overlay" style={{ zIndex: 400 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ width: "min(1300px, 98vw)", maxHeight: "94vh" }} role="dialog" aria-modal="true" aria-label="Nhập liệu thông minh (Ảnh/Excel)">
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
              Nhập {nounPhrase}: nếu dữ liệu có dòng TÊN CỘT trùng tên cột của biểu mẫu thì ghép theo tên cột; không thì ghép theo thứ tự ({fields.map((f) => f.label).join(" · ")}). Luôn chọn lại được từng cột ở khu "Ghép cột" bên dưới.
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
              {fields.map((f, fi) => {
                const on = ticked.has(f.key);
                return (
                  <label key={f.key} style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center", cursor: "pointer", opacity: on ? 1 : 0.6 }}>
                    <input type="checkbox" className="checkbox" checked={on} onChange={() => toggleTick(f.key)} />
                    {on && <span style={{ color: "#0954c7", fontWeight: 700 }}>{activeIdx.indexOf(fi) + 1}.</span>}
                    {f.label}
                    {f.required ? " *" : ""}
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
              <button className="btn" type="button" onClick={resetAll} disabled={!!busy || raw.length === 0}>
                Xoá hết
              </button>
            </div>
          </div>

          {busy && <p style={{ color: "#0954c7", margin: "0 0 8px" }}>{busy}</p>}
          {error && <div className="form-error">{error}</div>}

          {raw.length > 0 && (
            <>
              <div style={{ border: "1px solid #b4c8e2", background: "#f7faff", borderRadius: 8, padding: "8px 12px", marginBottom: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", marginBottom: 6 }}>
                  <b style={{ fontSize: 13 }}>Ghép cột Excel → biểu mẫu</b>
                  <label style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      className="checkbox"
                      checked={hasHeader}
                      onChange={(e) => {
                        setHasHeader(e.target.checked);
                        setMapOver({});
                        setEdits({});
                        setDropped(new Set());
                      }}
                    />
                    Dòng đầu là tên cột
                  </label>
                  <span style={{ fontSize: 12, color: "#6f819d" }}>
                    Mỗi cột dữ liệu đi vào trường chọn bên dưới (tự ghép theo tên cột nếu có); chọn "— Bỏ qua —" để không lấy cột đó.
                  </span>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {Array.from({ length: nCols }, (_, j) => {
                    const title = hasHeader && raw[0]?.[j] ? raw[0][j] : `Cột ${j + 1}`;
                    const sample = (dataRows[0]?.[j] ?? "").trim();
                    return (
                      <div key={j} style={{ width: 190 }}>
                        <div
                          style={{ fontSize: 12, color: "#5b6f8f", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginBottom: 2 }}
                          title={sample ? `${title} — vd: ${sample}` : title}
                        >
                          <b>{title}</b>
                          {sample && <span style={{ color: "#9aa9c2" }}> · {sample}</span>}
                        </div>
                        <select className="field" style={{ height: 30, width: "100%" }} value={fieldOfColIn(mapOver, j)} onChange={(e) => setColMap(j, Number(e.target.value))}>
                          <option value={-1}>— Bỏ qua —</option>
                          {activeIdx.map((fi) => (
                            <option key={fields[fi].key} value={fi}>
                              {fields[fi].label}
                              {fields[fi].required ? " *" : ""}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>
              </div>
              <p style={{ margin: "0 0 8px", fontSize: 13 }}>
                <b style={{ color: "#1a7f37" }}>{okCount}</b> dòng hợp lệ
                {badCount > 0 && (
                  <>
                    {" · "}
                    <b style={{ color: "#d82e40" }}>{badCount}</b> dòng chưa hợp lệ — sửa trực tiếp trong bảng
                  </>
                )}
              </p>
              {onOptionsChanged && missingRefs.length > 0 && (
                <div style={{ border: "1px solid #f0b4bb", background: "#fff6f7", borderRadius: 8, padding: "8px 12px", marginBottom: 10 }}>
                  <div style={{ marginBottom: 6 }}>
                    <b style={{ fontSize: 13 }}>Chưa có trong danh mục ({missingRefs.length})</b>
                    <span style={{ marginLeft: 8, fontSize: 12, color: "#6f819d" }}>Bấm để tạo ngay; dòng đỏ tự khớp lại sau khi tạo.</span>
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {missingRefs.map((m) => (
                      <button key={`${m.config.basePath}|${m.value}`} className="btn" style={{ height: 28, fontSize: 12 }} disabled={!!busy} onClick={() => setFormFor(m)}>
                        + {m.fieldLabel}: {m.value}
                      </button>
                    ))}
                  </div>
                  {[...new Set(missingRefs.map((m) => m.config))]
                    .filter(quickCreatable)
                    .map((config) => (
                      <button
                        key={config.basePath}
                        className="btn btn-primary"
                        style={{ height: 30, marginTop: 8, marginRight: 8 }}
                        disabled={!!busy}
                        title="Mã và tên lấy đúng như giá trị đã dán; sửa lại sau trong danh mục nếu cần"
                        onClick={() => void createAllIn(config)}
                      >
                        Tạo nhanh {missingRefs.filter((m) => m.config === config).length} mục vào {config.title}
                      </button>
                    ))}
                </div>
              )}
              {/* 2026-12-05 (chủ dự án: "ghi dòng số: lỗi nhé"): khung lỗi chung "Dòng N: lỗi" phía TRÊN bảng, bấm để tới dòng */}
              <div style={{ marginBottom: rowErrors.list.length ? 8 : 0 }}>
                <FlatErrorPanel errors={rowErrors} onJump={(id) => jumpToRowEl(tableRef.current, id)} />
              </div>
              <div ref={tableRef} style={{ overflow: "auto", maxHeight: "52vh", border: "1px solid #8fa9cc", borderRadius: 8 }}>
                <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 200 + fields.length * 160, background: "#fff" }}>
                  <thead style={{ position: "sticky", top: 0, zIndex: 1 }}>
                    <tr>
                      <th style={{ ...th, width: 44 }}>#</th>
                      {/* 2026-12-05 (chủ dự án: "đưa icon xóa/sao chép lên đầu dòng nhé"): nút bỏ dòng ngay sau STT */}
                      <th style={{ ...th, width: 40 }} />
                      {fields.map((f) => (
                        <th key={f.key} style={th}>
                          {f.label}
                          {f.required ? " *" : ""}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {checks.map((c, i) => {
                      const id = String(rowKeys[i]);
                      const sp = rowErrors.sttProps(id);
                      return (
                      <tr key={i} data-row-id={id}>
                        <td {...sp} style={{ ...td, textAlign: "center", ...sp.style }}>
                          {i + 1}
                        </td>
                        <td style={{ ...td, textAlign: "center" }}>
                          <button className="icon-mini x" aria-label="Bỏ dòng này" title="Bỏ dòng này" onClick={() => setDropped((prev) => new Set(prev).add(rowKeys[i]))}>
                            <DIcon name="x" />
                          </button>
                        </td>
                        {fields.map((f, ci) => {
                          const bad = c.badCells.has(ci);
                          const style = { height: 30, width: "100%", minWidth: 120, ...(bad ? { borderColor: "#d82e40" } : null) };
                          const ep = rowErrors.cellProps(id, f.key);
                          return (
                            <td key={f.key} {...ep} style={{ ...td, ...ep.style }}>
                              {f.type === "select" ? (
                                <select
                                  className="field"
                                  style={style}
                                  value={(options[f.key] ?? []).find((o) => o.value === c.values[f.key])?.label ?? ""}
                                  onChange={(e) => setCell(i, ci, e.target.value)}
                                >
                                  <option value="">{bad && rows[i][ci] ? `⚠ ${rows[i][ci]}` : "—"}</option>
                                  {(options[f.key] ?? []).map((o) => (
                                    // ô đóng hiện MÃ, danh sách tìm kiếm hiện "mã - tên" (data-label — lib/selectSearch)
                                    <option key={o.value} value={o.label} data-label={o.label}>
                                      {o.code || o.label}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <input className="field" style={style} value={rows[i][ci] ?? ""} onChange={(e) => setCell(i, ci, e.target.value)} />
                              )}
                            </td>
                          );
                        })}
                      </tr>
                      );
                    })}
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
              onAdd(checks.filter((c) => c.ok).map((c) => c.values));
              // thêm xong thì đóng cửa sổ, quay về bảng Thêm mới (dòng chưa hợp lệ không được thêm)
              onClose();
            }}
          >
            Thêm {okCount} dòng hợp lệ vào bảng
          </button>
        </div>
        {formFor && (
          // bọc trong lớp riêng để form "Thêm mới" của danh mục tham chiếu nổi lên trên cửa sổ này
          <div style={{ position: "fixed", inset: 0, zIndex: 500 }}>
            <CatalogFormModal
              config={formFor.config}
              open
              editing={null}
              copyFrom={prefillOf(formFor.config, formFor.value)}
              onClose={() => setFormFor(null)}
              onSaved={() => {
                setFormFor(null);
                onOptionsChanged?.();
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
