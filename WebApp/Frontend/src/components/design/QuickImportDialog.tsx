import React, { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "../../styles/catalog-design.css";
import DIcon from "./DIcon";
import { recognizeImage } from "../../lib/ocr";
import { useQuickImportPaste } from "../../lib/useQuickImportPaste";
import { matchOption, normText } from "./SearchPick";
import { detectHeader, looksLikeHeader, type MapTarget } from "../../lib/importMapping";
import type { MRField, MRRow } from "./MultiRowModal";


/** Tách một dòng chữ thành các ô: ưu tiên TAB (copy từ Excel), không có thì cách nhau từ 2 dấu cách trở lên (ảnh chụp). */
const splitCells = (line: string): string[] => {
    const cells = (line.includes("\t") ? line.split("\t") : line.split(/\s{2,}/)).map((c) => c.trim());
    while (cells.length > 0 && cells[cells.length - 1] === "") cells.pop();
    return cells;
};

interface RowCheck {
    ok: boolean;
    problems: string[];
    badCells: Set<number>;
    /** giá trị gửi vào bảng nhập: theo khoá trường; ô chọn = giá trị của lựa chọn đã khớp */
    values: MRRow;
}

/**
 * Cửa sổ "Nhập liệu thông minh (Ảnh/Excel)" cho bảng nhập nhiều dòng của Điều phối — cùng cách dùng với Thống kê:
 * dán ảnh chụp bảng (OCR) / chọn file Excel / dán chữ copy từ Excel → mỗi dòng thành một dòng của bảng nhập, các ô đi theo
 * THỨ TỰ cột. Ô chọn được khớp theo giá trị/nhãn (không phân biệt dấu); thiếu ô bắt buộc, trùng mã, giá trị chưa có trong
 * danh mục → dòng đỏ kèm lý do, sửa ngay trong bảng xem trước; chỉ dòng hợp lệ được thêm vào bảng.
 */
export default function QuickImportDialog({
    fields,
    noun,
    codeKey,
    onAdd,
    onClose,
}: {
    fields: MRField[];
    noun: string;
    codeKey?: string;
    onAdd: (rows: MRRow[]) => void;
    onClose: () => void;
}) {
    // Dữ liệu NGUỒN đúng như dán/tải vào + cách ghép cột nguồn → trường của bảng nhập. Bảng xem trước (`rows`) suy ra từ hai thứ đó:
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
    // mật khẩu không nhập qua ảnh/Excel: bỏ khỏi cột của cửa sổ này (nhập tay trong bảng)
    const cols = useMemo(() => fields.filter((f) => f.type !== "password" && !f.disabled), [fields]);

    // BƯỚC 1 — người dùng TÍCH các cột sẽ nhập (theo thứ tự cột của bảng nhập); BƯỚC 2 — dán: cột thứ n của dữ liệu đi vào cột tích thứ n.
    const [ticked, setTicked] = useState<Set<string>>(() => new Set(fields.filter((f) => f.type !== "password" && !f.disabled).map((f) => f.key)));
    const activeIdx = useMemo(() => cols.map((_, i) => i).filter((i) => ticked.has(cols[i].key)), [cols, ticked]);
    const targets = useMemo<MapTarget[]>(() => activeIdx.map((i) => ({ key: cols[i].key, label: cols[i].label })), [cols, activeIdx]);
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
        const colOfField = cols.map(() => -1);
        for (let j = 0; j < nCols; j++) {
            const fi = fieldOfColIn(mapOver, j);
            if (fi >= 0 && colOfField[fi] === -1) colOfField[fi] = j;
        }
        const keys: number[] = [];
        const out: string[][] = [];
        dataRows.forEach((r, k) => {
            if (dropped.has(k)) return;
            keys.push(k);
            out.push(cols.map((_, fi) => edits[`${k}:${fi}`] ?? (colOfField[fi] >= 0 ? (r[colOfField[fi]] ?? "") : "")));
        });
        return { rows: out, rowKeys: keys };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [raw, hasHeader, headerMap, mapOver, edits, dropped, cols]);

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
    };

    /** Nạp dữ liệu: lần đầu tự nhận dòng tên cột (nếu có); các lần dán thêm thì bỏ dòng tên cột lặp lại rồi nối vào. */
    const appendCells = (all: string[][]) => {
        const nonEmpty = all.filter((r) => r.some((c) => c !== ""));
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
            const XLSX = await import("xlsx");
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
            appendText(await recognizeImage(img, { lang: "vie", onStatus: setBusy }));
        } catch (e) {
            setError(e instanceof Error ? e.message : "Đọc ảnh thất bại.");
        } finally {
            setBusy(null);
        }
    };

    // Ctrl+V ở đâu trong lúc cửa sổ mở cũng được; ưu tiên CHỮ copy từ Excel, chỉ khi không có chữ mới đọc ảnh
    const pasteRef = useRef<HTMLTextAreaElement>(null);
    useQuickImportPaste({ onText: appendText, onImage: (img) => void runOcr(img), textareaRef: pasteRef, busy: !!busy });

    const check = (cells: string[], index: number): RowCheck => {
        const values: MRRow = {};
        const problems: string[] = [];
        const badCells = new Set<number>();
        cols.forEach((f, i) => {
            const raw = (cells[i] ?? "").trim();
            if (f.type === "select") {
                const hit = raw ? matchOption(f.options ?? [], raw) : undefined;
                values[f.key] = hit ? hit.value : "";
                if (raw && !hit) {
                    badCells.add(i);
                    problems.push(`${f.label} "${raw}" chưa có trong danh mục`);
                }
            } else if (f.type === "multi") {
                const parts = raw.split(/[,;]/).map((s) => s.trim()).filter(Boolean);
                const hits = parts.map((p) => matchOption(f.options ?? [], p));
                values[f.key] = Array.from(new Set(hits.filter(Boolean).map((o) => o!.value))).join(",");
                hits.forEach((h, k) => {
                    if (!h) {
                        badCells.add(i);
                        problems.push(`${f.label} "${parts[k]}" chưa có trong danh mục`);
                    }
                });
            } else values[f.key] = raw;
            if (f.required && !values[f.key]) {
                badCells.add(i);
                if (!problems.some((p) => p.startsWith(f.label))) problems.push(`Thiếu ${f.label}`);
            }
        });
        if (codeKey) {
            const ci = cols.findIndex((f) => f.key === codeKey);
            const code = (cells[ci] ?? "").trim().toLowerCase();
            if (ci >= 0 && code && rows.findIndex((r) => (r[ci] ?? "").trim().toLowerCase() === code) !== index) {
                badCells.add(ci);
                problems.push(`Mã "${cells[ci]}" bị trùng với dòng trước`);
            }
        }
        return { ok: problems.length === 0, problems, badCells, values };
    };

    const checks = useMemo(() => rows.map((r, i) => check(r, i)), [rows, cols, codeKey]); // eslint-disable-line react-hooks/exhaustive-deps
    const okCount = checks.filter((c) => c.ok).length;
    const badCount = checks.length - okCount;

    // sửa ô trong bảng xem trước: ghi đè lên giá trị ghép từ nguồn (không đụng dữ liệu nguồn)
    const setCell = (r: number, c: number, v: string) => setEdits((prev) => ({ ...prev, [`${rowKeys[r]}:${c}`]: v }));

    const th: React.CSSProperties = { border: "1px solid #8fa9cc", padding: "5px 8px", fontSize: 13, background: "#e8f0fb", textAlign: "left", whiteSpace: "nowrap" };
    const td: React.CSSProperties = { border: "1px solid #b4c8e2", padding: "3px 6px", fontSize: 13, verticalAlign: "top" };

    return createPortal(
        <div className="tkc-modal-overlay" style={{ zIndex: 1400 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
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
                            Nhập {noun}: nếu dữ liệu có dòng TÊN CỘT trùng tên cột của bảng nhập thì ghép theo tên cột; không thì ghép theo thứ tự ({cols.map((f) => f.label).join(" · ")}). Luôn chọn lại được từng cột ở khu "Ghép cột" bên dưới.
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
                            {cols.map((f, fi) => {
                                const on = ticked.has(f.key);
                                return (
                                    <label key={f.key} style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center", cursor: "pointer", opacity: on ? 1 : 0.6 }}>
                                        <input type="checkbox" checked={on} onChange={() => toggleTick(f.key)} />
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
                            style={{ flex: "1 1 420px", minHeight: 64, height: "auto", padding: "8px 11px", fontFamily: "monospace", fontSize: 13 }}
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
                                    <b style={{ fontSize: 13 }}>Ghép cột Excel → bảng nhập</b>
                                    <label style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center", cursor: "pointer" }}>
                                        <input
                                            type="checkbox"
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
                                                        <option key={cols[fi].key} value={fi}>
                                                            {cols[fi].label}
                                                            {cols[fi].required ? " *" : ""}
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
                            <div style={{ overflow: "auto", maxHeight: "52vh", border: "1px solid #8fa9cc", borderRadius: 8 }}>
                                <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 200 + cols.length * 160, background: "#fff" }}>
                                    <thead style={{ position: "sticky", top: 0, zIndex: 1 }}>
                                        <tr>
                                            <th style={{ ...th, width: 44 }}>#</th>
                                            {cols.map((f) => (
                                                <th key={f.key} style={th}>
                                                    {f.label}
                                                    {f.required ? " *" : ""}
                                                </th>
                                            ))}
                                            <th style={{ ...th, width: 40 }} />
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {checks.map((c, i) => (
                                            <tr key={i} style={c.ok ? undefined : { background: "#fdecee" }}>
                                                <td style={{ ...td, textAlign: "center", color: "#5b6f8f" }}>{i + 1}</td>
                                                {cols.map((f, ci) => {
                                                    const bad = c.badCells.has(ci);
                                                    const style: React.CSSProperties = { height: 30, width: "100%", minWidth: 120, ...(bad ? { borderColor: "#d82e40" } : null) };
                                                    return (
                                                        <td key={f.key} style={td}>
                                                            {f.type === "select" ? (
                                                                <select
                                                                    className="field"
                                                                    style={style}
                                                                    value={(f.options ?? []).find((o) => o.value === c.values[f.key])?.label ?? ""}
                                                                    onChange={(e) => setCell(i, ci, e.target.value)}
                                                                >
                                                                    <option value="">{bad && rows[i][ci] ? `⚠ ${rows[i][ci]}` : "—"}</option>
                                                                    {(f.options ?? []).map((o) => (
                                                                        <option key={o.value} value={o.label}>
                                                                            {o.label}
                                                                        </option>
                                                                    ))}
                                                                </select>
                                                            ) : (
                                                                <input className="field" style={style} value={rows[i][ci] ?? ""} onChange={(e) => setCell(i, ci, e.target.value)} />
                                                            )}
                                                        </td>
                                                    );
                                                })}
                                                <td style={{ ...td, textAlign: "center" }}>
                                                    <button className="remove-line" aria-label="Bỏ dòng này" title="Bỏ dòng này" onClick={() => setDropped((prev) => new Set(prev).add(rowKeys[i]))}>
                                                        <DIcon name="x" />
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            {badCount > 0 && (
                                <ul style={{ margin: "8px 0 0 18px", padding: 0, fontSize: 12, color: "#d82e40" }}>
                                    {checks.flatMap((c, i) => (c.ok ? [] : [<li key={i}>Dòng {i + 1}: {c.problems.join("; ")}</li>])).slice(0, 12)}
                                </ul>
                            )}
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
                            onClose();
                        }}
                    >
                        Thêm {okCount} dòng hợp lệ vào bảng
                    </button>
                </div>
            </div>
        </div>,
        document.body,
    );
}
