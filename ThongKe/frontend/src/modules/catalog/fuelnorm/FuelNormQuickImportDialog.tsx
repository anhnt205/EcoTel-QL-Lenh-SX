import { useEffect, useMemo, useRef, useState } from "react";
import { FlatErrorPanel, jumpToRowEl, useFlatRowErrors } from "@/modules/dataentry/components/FlatRowErrors";
import type { RowErrors, RowProblem } from "@/modules/dataentry/shared/flatRowErrors";
import DIcon from "../design/DIcon";
import { recognizeImage } from "../design/ocr";
import { useQuickImportPaste } from "../design/useQuickImportPaste";
import { excelToCells, textToCells } from "../design/quickLoad";
import { parseNum, type MxResult } from "../design/MatrixQuickImportDialog";
import { detectHeader, type MapTarget } from "@/lib/importMapping";
import { CatalogFormModal } from "../CatalogFormModal";
import { configByPath, prefillOf, quickCreatable } from "../CatalogQuickImportDialog";
import { createCatalogService } from "../catalogService";
import { toast } from "sonner";
import "@/styles/catalog-design.css";

/**
 * "Nhập liệu thông minh (Ảnh/Excel)" của Định mức nhiên liệu — CÙNG khung với cửa sổ của danh mục thường (Xe…), chỉ khác trường thông tin:
 *  Bước 1 — tích các cột sẽ nhập (Cung độ, Độ dốc theo thứ tự cột của Excel; các cột còn lại là cột giá trị "Chủng loại xe (NL). Phân loại_Cung độ");
 *  Bước 2 — dán chữ/ảnh copy từ Excel hoặc chọn file;
 *  "Ghép cột Excel → biểu mẫu" (Dòng đầu là tên cột + chọn cột cho từng cột đầu); bảng xem trước đúng dạng bảng của form Thêm mới;
 *  ô lỗi tô đỏ, sửa trực tiếp, bỏ từng dòng; chỉ các dòng hợp lệ được thêm.
 * Cột giá trị được nhận ra theo TÊN tiêu đề (đối chiếu danh mục Chủng loại xe (NL) + Phân loại); không có dòng tên cột (ảnh chụp mất tiêu đề) thì
 * lấy theo thứ tự các cột đang có trong form.
 */
type Target = "skip" | "distance" | "slope" | "value";
const FIXED: { key: "distance" | "slope"; label: string; required?: boolean }[] = [
  { key: "distance", label: "Cung độ" },
  { key: "slope", label: "Độ dốc", required: true },
];

const th = { border: "1px solid #8fa9cc", padding: "5px 6px", fontSize: 13, background: "#e8f0fb", textAlign: "left" as const, verticalAlign: "top" as const };
const td = { border: "1px solid #b4c8e2", padding: "3px 5px", fontSize: 13, verticalAlign: "top" as const };
const redCell = { borderColor: "#d82e40", borderWidth: 2, background: "#fdecee", color: "#b4172b", fontWeight: 600 };

interface Col {
  j: number;
  t: Target;
  key?: string | null;
  reason?: string | null;
}

export function FuelNormQuickImportDialog({
  resolveCol,
  explainCol,
  normSlope,
  formColumns,
  missingOf,
  onCatalogsChanged,
  onApply,
  onClose,
}: {
  /** Tiêu đề cột → khoá cột chuẩn "<xe>.<phân loại>_<cung độ>" (đối chiếu danh mục); null = không nhận ra. */
  resolveCol: (raw: string) => string | null;
  /** Vì sao tiêu đề không nhận ra. */
  explainCol: (raw: string) => string | null;
  /** Chuẩn hoá Độ dốc; null = không phải số. */
  normSlope: (raw: string) => string | null;
  /** Các cột đang có trong form Thêm mới, theo thứ tự (dùng khi dữ liệu dán không có dòng tên cột). */
  formColumns: string[];
  /** Các phần của tiêu đề cột chưa có trong danh mục (Chủng loại xe (NL), Phân loại…) — để tạo ngay tại đây; `path` là API của danh mục đích. */
  missingOf?: (raw: string) => { path: string; label: string; value: string }[];
  /** Gọi sau khi tạo thêm mục danh mục — để màn cha nạp lại lựa chọn (cột đỏ tự nhận lại). */
  onCatalogsChanged?: () => void;
  onApply: (res: MxResult) => void;
  onClose: () => void;
}) {
  const [raw, setRaw] = useState<string[][]>([]);
  const [hasHeader, setHasHeader] = useState(true);
  const [mapOver, setMapOver] = useState<Record<number, Target>>({});
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [dropped, setDropped] = useState<Set<number>>(() => new Set());
  const [ticked, setTicked] = useState<Set<string>>(() => new Set(FIXED.map((f) => f.key)));
  const [paste, setPaste] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pasteRef = useRef<HTMLTextAreaElement>(null);

  // BƯỚC 1 — các cột cố định đã tích, theo thứ tự cột của Excel: cột thứ n của dữ liệu đi vào cột tích thứ n; còn lại là cột giá trị.
  const activeFixed = useMemo(() => FIXED.filter((f) => ticked.has(f.key)), [ticked]);
  const targets = useMemo<MapTarget[]>(() => activeFixed.map((f) => ({ key: f.key, label: f.label })), [activeFixed]);
  const nCols = raw.reduce((m, r) => Math.max(m, r.length), 0);
  const headerRow = hasHeader ? raw[0] : undefined;
  const headerMap = useMemo(() => (headerRow ? detectHeader(headerRow, targets) : null), [headerRow, targets]);
  const dataRows = hasHeader ? raw.slice(1) : raw;

  const targetOf = (j: number): Target => {
    if (mapOver[j]) return mapOver[j];
    if (headerMap) {
      const t = headerMap[j];
      return t >= 0 ? activeFixed[t].key : "value";
    }
    return j < activeFixed.length ? activeFixed[j].key : "value";
  };

  const cols: Col[] = useMemo(() => {
    let vi = 0;
    const seen = new Map<string, number>();
    return Array.from({ length: nCols }, (_, j): Col => {
      const t = targetOf(j);
      if (t !== "value") return { j, t };
      const h = (headerRow?.[j] ?? "").trim();
      const idx = vi++;
      let key: string | null;
      let reason: string | null = null;
      if (hasHeader) {
        key = h ? resolveCol(h) : null;
        if (!key) reason = h ? explainCol(h) ?? `“${h}” không khớp cột nào trong danh mục` : "Ô tiêu đề cột đang trống";
      } else {
        key = formColumns[idx] ?? null;
        if (!key) reason = `Cột giá trị thứ ${idx + 1}: dữ liệu không có dòng tên cột và form chưa có cột tương ứng — tick “Dòng đầu là tên cột” nếu có`;
      }
      if (key) {
        if (seen.has(key)) {
          reason = `Trùng cột “${key}” với cột ${(seen.get(key) ?? 0) + 1}`;
          key = null;
        } else seen.set(key, j);
      }
      return { j, t, key, reason };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nCols, mapOver, headerMap, headerRow, hasHeader, activeFixed, resolveCol, explainCol, formColumns]);

  const slopeCol = cols.find((c) => c.t === "slope")?.j ?? -1;
  const distCol = cols.find((c) => c.t === "distance")?.j ?? -1;
  const okValueCols = cols.filter((c) => c.t === "value" && c.key);
  const badValueCols = cols.filter((c) => c.t === "value" && !c.key);

  // Phần tiêu đề cột chưa có trong danh mục → cho tạo ngay tại đây (bỏ trùng theo danh mục + giá trị)
  const missingParts = useMemo(() => {
    if (!missingOf || !hasHeader) return [];
    const seen = new Map<string, { path: string; label: string; value: string }>();
    badValueCols.forEach((c) => {
      const h = (headerRow?.[c.j] ?? "").trim();
      if (h) missingOf(h).forEach((m) => seen.set(`${m.path}|${m.value.toLowerCase()}`, m));
    });
    return [...seen.values()];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missingOf, hasHeader, cols, headerRow]);
  const [formFor, setFormFor] = useState<{ path: string; value: string } | null>(null);
  const formCfg = formFor ? configByPath(formFor.path) : undefined;
  const createAllIn = async (path: string) => {
    const config = configByPath(path);
    if (!config) return;
    const todo = missingParts.filter((m) => m.path === path);
    setBusy(`Đang tạo ${todo.length} mục vào ${config.title}…`);
    try {
      await createCatalogService(config.basePath).bulkCreate(todo.map((m) => ({ ...prefillOf(config, m.value), ...(config.fixedValues ?? {}) })));
      toast.success(`Đã tạo ${todo.length} mục vào ${config.title}.`);
      onCatalogsChanged?.();
    } catch (e) {
      const res = (e as { response?: { data?: { message?: string } } }).response;
      setError(res?.data?.message ?? `Tạo vào ${config.title} thất bại.`);
    } finally {
      setBusy(null);
    }
  };

  const cellOf = (i: number, j: number) => edits[`${i}|${j}`] ?? dataRows[i]?.[j] ?? "";

  const checks = useMemo(
    () =>
      dataRows.flatMap((_, i) => {
        if (dropped.has(i)) return [];
        // 2026-12-05: mỗi lỗi kèm khoá ô (= chỉ số cột nguồn, chuỗi) cho mẫu báo lỗi chung; trống = lỗi chung của dòng (tô STT)
        const problems: RowProblem[] = [];
        const badCells = new Set<number>();
        let slope: string | null = null;
        if (distCol >= 0) {
          const dv = cellOf(i, distCol).trim();
          if (dv && normSlope(dv) == null) {
            badCells.add(distCol);
            problems.push({ msg: `Cung độ "${dv}" không phải số`, keys: [String(distCol)] });
          }
        }
        if (slopeCol < 0) problems.push({ msg: "Chưa có cột Độ dốc" });
        else {
          const sv = cellOf(i, slopeCol).trim();
          slope = sv ? normSlope(sv) : null;
          if (slope == null) {
            badCells.add(slopeCol);
            problems.push({ msg: sv ? `Độ dốc "${sv}" không phải số` : "Thiếu Độ dốc", keys: [String(slopeCol)] });
          }
        }
        const own: { col: string; value: string }[] = [];
        okValueCols.forEach((c) => {
          const v = cellOf(i, c.j).trim();
          if (!v) return;
          const n = parseNum(v);
          if (n == null) {
            badCells.add(c.j);
            problems.push({ msg: `${c.key} "${v}" không phải số`, keys: [String(c.j)] });
          } else own.push({ col: c.key!, value: n });
        });
        if (own.length === 0 && badCells.size === 0) problems.push({ msg: "Dòng không có giá trị nào" });
        return [{ i, slope, own, badCells, problems, ok: problems.length === 0 }];
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dataRows, dropped, edits, slopeCol, okValueCols.length, cols],
  );
  const okCount = checks.filter((c) => c.ok).length;
  const badCount = checks.length - okCount;

  // 2026-12-05 (chủ dự án: "trường nào chưa nhận được cũng nháy đỏ", "ghi dòng số: lỗi nhé", "tương tự … nhập liệu thông minh nữa"):
  // MẪU BÁO LỖI CHUNG (FlatRowErrors) cho LỖI THEO DÒNG — dữ liệu đã dán xong nên báo ĐỦ (kể cả ô thiếu); mỗi lần kết quả đổi thì ô lỗi
  // nháy đỏ lại. id dòng = vị trí dòng trong dữ liệu nguồn; số dòng = STT đang hiện; khoá ô = chỉ số cột nguồn.
  // Lỗi theo CỘT (tiêu đề không nhận ra / trùng) giữ danh sách riêng dưới bảng.
  const rowErrors = useFlatRowErrors();
  const tableRef = useRef<HTMLDivElement>(null);
  const errs = useMemo<RowErrors[]>(
    () => checks.flatMap((c): RowErrors[] => (c.ok ? [] : [{ id: String(c.i), n: c.i + 1, where: "", problems: c.problems }])),
    [checks],
  );
  const errSig = JSON.stringify(errs);
  useEffect(() => {
    rowErrors.submit(errs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errSig]);

  const load = (all: string[][]) => {
    const data = all.filter((r) => r.some((c) => c !== ""));
    if (data.length < 1) {
      setError("Không đọc được dữ liệu nào.");
      return;
    }
    const maxLen = Math.max(...data.map((r) => r.length));
    const padded = data.map((r) => {
      const x = r.slice();
      while (x.length < maxLen) x.push("");
      return x;
    });
    // dòng đầu là tên cột nếu có ô khớp "Cung độ"/"Độ dốc" hoặc nhận ra được một tiêu đề cột giá trị
    const first = padded[0];
    const looksHeader =
      detectHeader(first, FIXED.map((f) => ({ key: f.key, label: f.label }))) !== null || first.some((c) => c.trim() && resolveCol(c.trim()) != null);
    setHasHeader(looksHeader);
    setRaw(padded);
    setMapOver({});
    setEdits({});
    setDropped(new Set());
    setError(null);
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
  useQuickImportPaste({ onText: (t) => load(textToCells(t)), onImage: (img) => void runOcr(img), textareaRef: pasteRef, busy: !!busy });

  const resetAll = () => {
    setRaw([]);
    setMapOver({});
    setEdits({});
    setDropped(new Set());
    setError(null);
    rowErrors.clear();
  };
  const toggleTick = (key: string) => {
    setTicked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
    setMapOver({});
  };

  const apply = () => {
    const good = checks.filter((c) => c.ok && c.slope != null);
    const rows: string[] = [];
    const cells: MxResult["cells"] = [];
    const entries: NonNullable<MxResult["entries"]> = [];
    good.forEach((c) => {
      if (!rows.includes(c.slope!)) rows.push(c.slope!);
      c.own.forEach((o) => cells.push({ row: c.slope!, col: o.col, value: o.value }));
      entries.push({ row: c.slope!, cells: c.own });
    });
    // cột "Cung độ" dọc của bảng nguồn → danh sách Cung độ dọc của form (độc lập với giá trị ở đuôi tiêu đề cột ngang)
    const distVals = distCol >= 0 ? good.map((c) => cellOf(c.i, distCol).trim()).filter(Boolean) : [];
    onApply({ rows, cols: [...new Set(cells.map((c) => c.col))], cells, entries, side: { distance: distVals } });
    // thêm xong thì đóng cửa sổ, quay về bảng Thêm mới (dòng chưa hợp lệ không được thêm)
    onClose();
  };

  const reasonGroups = badValueCols.reduce((m, c) => {
    const r = c.reason ?? "Không nhận ra";
    m.set(r, [...(m.get(r) ?? []), c.j + 1]);
    return m;
  }, new Map<string, number[]>());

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
              Nhập định mức nhiên liệu: nếu dữ liệu có dòng TÊN CỘT thì cột giá trị được nhận theo tên (Chủng loại xe (NL). Phân loại_Cung độ, đối chiếu danh mục); không thì ghép theo thứ tự cột
              (Cung độ · Độ dốc · các cột đang có trong form). Luôn chọn lại được từng cột ở khu "Ghép cột" bên dưới.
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
              {FIXED.map((f) => {
                const on = ticked.has(f.key);
                return (
                  <label key={f.key} style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center", cursor: f.required ? "default" : "pointer", opacity: on ? 1 : 0.6 }}>
                    <input type="checkbox" className="checkbox" checked={on} onChange={() => !f.required && toggleTick(f.key)} />
                    {on && <span style={{ color: "#0954c7", fontWeight: 700 }}>{activeFixed.findIndex((x) => x.key === f.key) + 1}.</span>}
                    {f.label}
                    {f.required ? " *" : ""}
                  </label>
                );
              })}
              <label style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center", cursor: "default" }} title="Các cột giá trị — nhận theo tên tiêu đề cột">
                <input type="checkbox" className="checkbox" checked onChange={() => undefined} />
                <span style={{ color: "#0954c7", fontWeight: 700 }}>{activeFixed.length + 1}…</span>
                Chủng loại xe (NL). Phân loại_Cung độ *
              </label>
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
              <button className="btn" type="button" onClick={resetAll} disabled={!!busy || raw.length === 0}>
                Xoá hết
              </button>
            </div>
          </div>

          {busy && <p style={{ color: "#0954c7", margin: "0 0 8px" }}>{busy}</p>}
          {error && <div className="form-error">{error}</div>}

          {raw.length > 0 && (
            <>
              <p style={{ margin: "0 0 8px", fontSize: 13 }}>
                <b style={{ color: "#1a7f37" }}>{okCount}</b> dòng hợp lệ
                {badCount > 0 && (
                  <>
                    {" · "}
                    <b style={{ color: "#d82e40" }}>{badCount}</b> dòng chưa hợp lệ — sửa trực tiếp trong bảng
                  </>
                )}
                {badValueCols.length > 0 && (
                  <>
                    {" · "}
                    <b style={{ color: "#d82e40" }}>{badValueCols.length}</b> cột chưa nhận ra (bị bỏ qua khi thêm — xem lý do bên dưới)
                  </>
                )}
              </p>
              {onCatalogsChanged && missingParts.length > 0 && (
                <div style={{ border: "1px solid #f0b4bb", background: "#fff6f7", borderRadius: 8, padding: "8px 12px", marginBottom: 10 }}>
                  <div style={{ marginBottom: 6 }}>
                    <b style={{ fontSize: 13 }}>Chưa có trong danh mục ({missingParts.length})</b>
                    <span style={{ marginLeft: 8, fontSize: 12, color: "#6f819d" }}>Bấm để tạo ngay; cột đỏ tự nhận lại sau khi tạo.</span>
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {missingParts.map((m) => (
                      <button key={`${m.path}|${m.value}`} className="btn" style={{ height: 28, fontSize: 12 }} disabled={!!busy} onClick={() => setFormFor({ path: m.path, value: m.value })}>
                        + {m.label}: {m.value}
                      </button>
                    ))}
                  </div>
                  {[...new Set(missingParts.map((m) => m.path))].map((path) => {
                    const config = configByPath(path);
                    return config && quickCreatable(config) ? (
                      <button key={path} className="btn btn-primary" style={{ height: 30, marginTop: 8, marginRight: 8 }} disabled={!!busy} onClick={() => void createAllIn(path)}>
                        Tạo nhanh {missingParts.filter((m) => m.path === path).length} mục vào {config.title}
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
                <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 300 + okValueCols.length * 130, background: "#fff" }}>
                  <thead style={{ position: "sticky", top: 0, zIndex: 1 }}>
                    <tr>
                      <th style={{ ...th, width: 44 }}>#</th>
                      {/* 2026-12-05 (chủ dự án: "đưa icon xóa/sao chép lên đầu dòng nhé"): nút bỏ dòng ngay sau STT */}
                      <th style={{ ...th, width: 40 }} />
                      {distCol >= 0 && <th style={{ ...th, minWidth: 90 }}>Cung độ</th>}
                      <th style={{ ...th, minWidth: 110 }}>Độ dốc *</th>
                      {okValueCols.map((c) => (
                        <th key={c.j} style={{ ...th, minWidth: 130 }} title={c.key ?? ""}>
                          {c.key}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {checks.map((c) => {
                      const id = String(c.i);
                      const sp = rowErrors.sttProps(id);
                      /** thuộc tính <td> ô theo mẫu báo lỗi chung, gộp với kiểu ô sẵn có */
                      const tdErr = (j: number) => {
                        const ep = rowErrors.cellProps(id, String(j));
                        return { ...ep, style: { ...td, ...ep.style } };
                      };
                      return (
                      <tr key={c.i} data-row-id={id}>
                        <td {...sp} style={{ ...td, textAlign: "center", ...sp.style }}>
                          {c.i + 1}
                        </td>
                        <td style={{ ...td, textAlign: "center" }}>
                          <button className="icon-mini x" aria-label="Bỏ dòng này" title="Bỏ dòng này" onClick={() => setDropped((prev) => new Set(prev).add(c.i))}>
                            <DIcon name="x" />
                          </button>
                        </td>
                        {distCol >= 0 && (
                          <td {...tdErr(distCol)}>
                            <input
                              className="field"
                              style={{ height: 30, width: "100%", ...(c.badCells.has(distCol) ? redCell : null) }}
                              value={cellOf(c.i, distCol)}
                              onChange={(e) => setEdits((p) => ({ ...p, [`${c.i}|${distCol}`]: e.target.value }))}
                            />
                          </td>
                        )}
                        <td {...tdErr(slopeCol)}>
                          <input
                            className="field"
                            style={{ height: 30, width: "100%", ...(c.badCells.has(slopeCol) ? redCell : null) }}
                            value={cellOf(c.i, slopeCol)}
                            onChange={(e) => setEdits((p) => ({ ...p, [`${c.i}|${slopeCol}`]: e.target.value }))}
                          />
                        </td>
                        {okValueCols.map((vc) => (
                          <td key={vc.j} {...tdErr(vc.j)}>
                            <input
                              className="field"
                              style={{ height: 30, width: "100%", textAlign: "right", ...(c.badCells.has(vc.j) ? redCell : null) }}
                              value={cellOf(c.i, vc.j)}
                              onChange={(e) => setEdits((p) => ({ ...p, [`${c.i}|${vc.j}`]: e.target.value }))}
                            />
                          </td>
                        ))}
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {reasonGroups.size > 0 && (
                <ul style={{ margin: "8px 0 0 18px", padding: 0, fontSize: 12, color: "#d82e40" }}>
                  {[...reasonGroups.entries()].slice(0, 12).map(([reason, cs]) => (
                    <li key={reason}>
                      {cs.length} cột ({cs.slice(0, 6).join(", ")}
                      {cs.length > 6 ? ", …" : ""}): {reason}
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
          <button className="btn btn-primary" disabled={okCount === 0 || !!busy} onClick={apply}>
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
                onCatalogsChanged?.();
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
