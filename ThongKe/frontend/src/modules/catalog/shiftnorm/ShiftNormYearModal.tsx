import { useEffect, useMemo, useRef, useState } from "react";
import { ThHead } from "@/components/table/ThHead";
import { RowCopyMenu } from "@/components/table/RowCopyMenu";
import { parseRowSpec } from "@/lib/rowCopy";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@/config/api.config";
import { ComboboxInput } from "@/components/ui/combobox-input";
import { refLabel } from "../design/refLookup";
import DIcon from "../design/DIcon";
import { ColResizer, TableLayoutButton, useTableLayout, type LayoutColumn } from "../design/tableLayout";
import { MonthRangePicker, splitByMonth } from "../design/MonthInput";
import { createCatalogService } from "../catalogService";
import { ColumnFillMenu } from "@/components/table/ColumnFillMenu";
import { copyColumnRows, fillColumnRows, isFilled, pickSourceRow, useFocusedRow } from "@/lib/columnFill";
import "@/styles/catalog-design.css";
import { DraftBanner, useDraft } from "@/lib/useDraft";
import { periodToRange, rangeToPeriod, type ShiftNormResponse } from "./shiftNormTypes";
import { FlatErrorPanel, jumpToRowEl, useFlatRowErrors } from "@/modules/dataentry/components/FlatRowErrors";
import { FlatFilterButton, FlatFilterStatus, useFlatRowFilter } from "@/modules/dataentry/components/FlatRowFilter";
import type { RowErrors, RowProblem } from "@/modules/dataentry/shared/flatRowErrors";

/**
 * Thêm / Sửa cả năm / Sao chép năm — danh mục ĐỊNH MỨC CA THEO MÁY XÚC (2026-12-03, chủ dự án: "danh mục Định mức ca theo máy
 * xúc, bạn để theo năm chung, và bên dưới sẽ set thời gian riêng nhé, tham khảo thời gian của bảng tỷ trọng/mô hình", "tỷ trọng/
 * mô hình đều set tháng mà"): trên cùng chọn NĂM chung; bên dưới mỗi dòng một máy xúc + Thời gian riêng (theo THÁNG, mặc định
 * cả năm 01–12) + Định mức ca; một máy tách được nhiều khoảng thời gian (nút Tách). Lưu xuống vẫn PHẲNG như cũ.
 */

type Mode = "create" | "editYear" | "copyYear";

interface Line {
  key: number;
  id?: number;
  /**
   * MÃ máy xúc đang nhập/chọn (2026-12-05, chủ dự án: "combo box hiện mã-tên để chọn, sau khi chọn thì hiện mã trong ô"): ô hiện
   * mã thay vì id; id chỉ tra ra lúc kiểm tra/lưu (`idOf`).
   */
  excavatorCode: string;
  from: string;
  to: string;
  norm: string;
  note: string;
}

const currentYear = new Date().getFullYear();
const YEAR_OPTIONS = Array.from({ length: 7 }, (_, i) => currentYear - 3 + i);
const service = createCatalogService<ShiftNormResponse>("/shift-norms");
/** Cột dữ liệu của bảng (không gồm STT / nút Tách-Xoá) cho "Hiển thị bảng"; bề rộng tối thiểu theo ô nhập (px). */
const LAYOUT_COLS: LayoutColumn[] = [
  { key: "excavatorId", label: "Máy xúc *" },
  { key: "time", label: "Thời gian *" },
  { key: "norm", label: "Định mức ca *" },
  { key: "note", label: "Ghi chú" },
];
const LAYOUT_FLOOR: Record<string, number> = { excavatorId: 230, time: 260, norm: 150, note: 220 };
const withYear = (iso: string, y: number) => `${y}${iso.slice(4)}`;
const ERR_STT_BG = {}; // 2026-12-05: "không cần tô ở số thứ tự" — STT không tô
const ERR_CELL_BG = {}; // 2026-12-05: "khoanh ô đỏ là được" — chỉ viền (mẫu chung), không tô nền
const fixFeb = (iso: string) => {
  // đổi năm có thể làm 29/02 sai — lấy lại ngày cuối tháng
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Number(iso.slice(8, 10)) > last ? `${iso.slice(0, 8)}${String(last).padStart(2, "0")}` : iso;
};

export function ShiftNormYearModal({
  open,
  mode,
  yearRecords,
  onClose,
  onSaved,
}: {
  open: boolean;
  mode: Mode;
  yearRecords?: ShiftNormResponse[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const seq = useRef(1);
  const nextKey = () => seq.current++;
  const [year, setYear] = useState(currentYear);
  const [lines, setLines] = useState<Line[]>([]);
  const [saving, setSaving] = useState(false);
  // Menu "⋯" ở tiêu đề cột: điền cả cột theo ô đang chọn / chép cột (mỗi dòng = đúng một <tr>)
  const { focusedRow, onFocusCapture } = useFocusedRow();
  // 2026-12-05 (chủ dự án: "tương tự các UI tạo mới khác cũng báo thế này nhé"): mẫu báo lỗi chung theo dòng (FlatRowErrors)
  const rowErrors = useFlatRowErrors();
  const tableWrapRef = useRef<HTMLDivElement>(null);

  const excavatorsQ = useQuery({
    queryKey: ["shift-norm", "excavators"],
    queryFn: async () => {
      const res = await api.get("/devices", { params: { categoryGroup: "MAY", size: 1000 } });
      const d = res.data?.data;
      return (Array.isArray(d) ? d : d?.content ?? []) as { id: number; code?: string; name?: string }[];
    },
    enabled: open,
  });
  // giá trị = MÃ (không có mã thì tên), nhãn "mã - tên"
  const keyOfExc = (x: { id: number; code?: string; name?: string }) => (x.code || x.name || String(x.id)).trim();
  const excavatorOpts = useMemo(
    () => (excavatorsQ.data ?? []).map((x) => ({ value: keyOfExc(x), label: refLabel(x.code, x.name) || keyOfExc(x) })),
    [excavatorsQ.data],
  );
  const codeOf = (id: string) => {
    const x = (excavatorsQ.data ?? []).find((e) => String(e.id) === id);
    return x ? keyOfExc(x) : id;
  };
  /** id máy xúc theo mã đang nhập; undefined = không có trong danh mục. */
  const idOf = (code: string) => (excavatorsQ.data ?? []).find((x) => keyOfExc(x) === code.trim())?.id;

  // 2026-12-08 (chủ dự án: "thêm lọc như ở bảng vào trong các ô nhập liệu"): phễu lọc kiểu Excel ở tiêu đề cột — chỉ ẨN dòng, Lưu
  // vẫn lưu tất cả; ô Máy xúc lọc theo chữ "mã - tên", Thời gian theo "MM/yyyy – MM/yyyy"
  const monthText = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  const lineText = (l: Line, _i: number, key: string): string => {
    if (key === "excavatorId") {
      const v = l.excavatorCode.trim();
      return excavatorOpts.find((o) => o.value === v)?.label ?? v;
    }
    if (key === "time") return l.from && l.to ? `${monthText(l.from)} – ${monthText(l.to)}` : "";
    return (key === "norm" ? l.norm : key === "note" ? l.note : "").trim();
  };
  const rowFilter = useFlatRowFilter(lines, lineText, (l) => String(l.key));

  // 2026-12-09 (chủ dự án: mọi biểu "Tạo mới" dạng lưới phải có ô điều chỉnh hàng/cột): kéo mép cột, kiểu cột, chiều cao hàng (nhớ theo trình duyệt)
  const layout = useTableLayout(
    "popup:shift-norm-year",
    LAYOUT_COLS,
    [] as never[],
    () => "",
    (k) => LAYOUT_FLOOR[k] ?? 150,
    0,
  );
  /** Tới dòng lỗi — dòng đang bị lọc ẩn thì bỏ lọc trước. */
  const jumpTo = (id: string) => {
    if (rowFilter.hidden.has(id)) {
      rowFilter.clear();
      setTimeout(() => jumpToRowEl(tableWrapRef.current, id), 50);
    } else jumpToRowEl(tableWrapRef.current, id);
  };

  const blank = (y: number): Line => ({ key: nextKey(), excavatorCode: "", from: `${y}-01-01`, to: `${y}-12-31`, norm: "", note: "" });

  // nạp dữ liệu mỗi lần mở
  useEffect(() => {
    if (!open) return;
    rowErrors.clear();
    if (mode === "create" || !yearRecords?.length) {
      setYear(currentYear);
      setLines([blank(currentYear)]);
      return;
    }
    const src = [...yearRecords].sort((a, b) => a.id - b.id);
    const y0 = Number(periodToRange(src[0].period)?.from.slice(0, 4)) || currentYear;
    const y = mode === "copyYear" ? y0 + 1 : y0;
    setYear(y);
    setLines(
      src.map((r) => {
        const rg = periodToRange(r.period) ?? { from: `${y0}-01-01`, to: `${y0}-12-31` };
        return {
          key: nextKey(),
          id: mode === "editYear" ? r.id : undefined,
          // excavatorName của API là MÃ máy xúc (ShiftNormService.toMap)
          excavatorCode: r.excavatorId == null ? "" : r.excavatorName ?? codeOf(String(r.excavatorId)),
          from: mode === "copyYear" ? fixFeb(withYear(rg.from, y)) : rg.from,
          to: mode === "copyYear" ? fixFeb(withYear(rg.to, y)) : rg.to,
          norm: r.norm == null ? "" : String(r.norm),
          note: r.note ?? "",
        };
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, yearRecords]);

  // 2026-12-04 (chủ dự án: "check hết các UI tạo mới xem cái nào chưa có [lưu bản nháp] thì bổ sung"): nháp của Thêm mới (lib/useDraft.tsx)
  const draftValue = useMemo(() => ({ year, lines }), [year, lines]);
  const draft = useDraft(
    mode === "create" ? "shift-norm-add" : null,
    draftValue,
    open && mode === "create",
    (v) => v.lines.every((l) => !l.excavatorCode && !l.norm.trim() && !l.note.trim()),
    { title: "Định mức ca theo máy xúc" },
    (d) => {
      setYear(d.year);
      // nháp cũ (trước 2026-12-05) lưu id máy xúc ở `excavatorId` → đổi sang mã
      setLines(d.lines.map((l) => {
        const old = (l as Line & { excavatorId?: string }).excavatorId;
        return { ...l, excavatorCode: l.excavatorCode ?? (old ? codeOf(old) : "") };
      }));
    },
  );

  const isBlankLine = (l: Line) => !(l.excavatorCode || l.norm.trim() || l.note.trim());
  /**
   * 2026-12-05 (chủ dự án: "ghi dòng số: lỗi nhé", "tương tự các UI tạo mới khác cũng báo thế này nhé"): kiểm TẤT CẢ dòng (bỏ dòng
   * trống hẳn), số dòng = STT đang thấy (trước: đếm lại sau khi lọc dòng trống nên lệch). Ô trống bắt buộc = "thiếu …" (chỉ báo khi
   * bấm Xác nhận); giá trị sai / không có trong danh mục / chồng thời gian = báo ngay khi đang nhập.
   */
  const computeErrors = (): RowErrors[] => {
    const filled = lines.map((l, i) => ({ l, n: i + 1 })).filter(({ l }) => !isBlankLine(l));
    const probs = new Map<number, RowProblem[]>(filled.map(({ l }) => [l.key, []]));
    for (const { l } of filled) {
      const ps = probs.get(l.key)!;
      if (!l.excavatorCode) ps.push({ keys: ["excavatorId"], msg: "thiếu Máy xúc" });
      else if (excavatorsQ.data && idOf(l.excavatorCode) == null) ps.push({ keys: ["excavatorId"], msg: `Máy xúc "${l.excavatorCode}" không có trong danh mục` });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(l.from) || !/^\d{4}-\d{2}-\d{2}$/.test(l.to)) ps.push({ keys: ["time"], msg: "thiếu Thời gian" });
      else if (l.from.slice(0, 4) !== String(year) || l.to.slice(0, 4) !== String(year)) ps.push({ keys: ["time"], msg: `Thời gian phải nằm trong năm ${year}` });
      const v = Number(l.norm.replace(",", "."));
      if (!l.norm.trim()) ps.push({ keys: ["norm"], msg: "thiếu Định mức ca" });
      else if (Number.isNaN(v)) ps.push({ keys: ["norm"], msg: "Định mức ca phải là số" });
      else if (v < 0) ps.push({ keys: ["norm"], msg: "Định mức ca không được âm" });
    }
    // cùng máy xúc chồng thời gian → báo ở CẢ HAI dòng
    for (let i = 0; i < filled.length; i++)
      for (let j = i + 1; j < filled.length; j++) {
        const a = filled[i];
        const b = filled[j];
        if (a.l.excavatorCode && a.l.excavatorCode.trim() === b.l.excavatorCode.trim() && a.l.from <= b.l.to && b.l.from <= a.l.to) {
          probs.get(a.l.key)!.push({ keys: ["excavatorId", "time"], msg: `máy xúc "${a.l.excavatorCode}" chồng thời gian với dòng ${b.n}` });
          probs.get(b.l.key)!.push({ keys: ["excavatorId", "time"], msg: `máy xúc "${a.l.excavatorCode}" chồng thời gian với dòng ${a.n}` });
        }
      }
    return filled
      .map(({ l, n }) => ({ id: String(l.key), n, where: "", problems: probs.get(l.key)! }))
      .filter((e) => e.problems.length > 0);
  };
  // kiểm trực tiếp khi đang nhập/dán (300ms sau lần sửa cuối) — trước lần Xác nhận đầu chỉ báo ô sai, chưa báo ô thiếu
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => rowErrors.live(computeErrors()), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lines, year, excavatorsQ.data]);

  if (!open) return null;

  const title = mode === "editYear" ? `Sửa định mức ca — Năm ${year}` : mode === "copyYear" ? "Sao chép định mức ca sang năm khác" : "Thêm định mức ca theo máy xúc";
  const set = (key: number, patch: Partial<Line>) => setLines((p) => p.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const changeYear = (y: number) => {
    setYear(y);
    setLines((p) => p.map((l) => ({ ...l, from: fixFeb(withYear(l.from, y)), to: fixFeb(withYear(l.to, y)) })));
  };
  const split = (l: Line) => {
    const s = splitByMonth(l.from, l.to);
    if (!s) return void toast.info("Khoảng thời gian chỉ có 1 tháng — không tách được.");
    setLines((p) => {
      const i = p.findIndex((x) => x.key === l.key);
      const next = [...p];
      next.splice(i, 1, { ...l, to: s.firstTo }, { ...l, key: nextKey(), id: undefined, from: s.secondFrom, note: "" });
      return next;
    });
  };
  /** Sao chép NGANG (2026-12-10): nhân đôi dòng xuống dưới (bản ghi MỚI) / chép nội dung dòng sang các dòng khác ("3", "3-5", "2,4,7"). */
  const duplicate = (key: number) =>
    setLines((p) => {
      const i = p.findIndex((l) => l.key === key);
      if (i < 0) return p;
      return [...p.slice(0, i + 1), { ...p[i], key: nextKey(), id: undefined }, ...p.slice(i + 1)];
    });
  const copyRowTo = (key: number, spec: string) => {
    const at = lines.findIndex((l) => l.key === key);
    if (at < 0) return;
    const parsed = parseRowSpec(spec, at + 1, lines.length);
    if (!parsed.ok) return void toast.error(parsed.error);
    const want = new Set(parsed.targets.filter((n) => n <= lines.length));
    if (want.size === 0) return void toast.error(`Bảng chỉ có ${lines.length} dòng.`);
    const s = lines[at];
    setLines((p) => p.map((l, i) => (want.has(i + 1) ? { ...l, excavatorCode: s.excavatorCode, from: s.from, to: s.to, norm: s.norm, note: s.note } : l)));
    toast.success(`Đã chép dòng ${at + 1} sang ${want.size} dòng.`);
  };
  const remove = (key: number) => setLines((p) => (p.length <= 1 ? [blank(year)] : p.filter((l) => l.key !== key)));
  // Ô STT / ô dữ liệu theo mẫu báo lỗi chung. Bảng .entry-clean tô nền dòng chẵn bằng CSS (thắng lớp bg-red-*) → nền đỏ đặt bằng style.
  const sttTd = (id: string) => {
    const sp = rowErrors.sttProps(id);
    return { ...sp, style: { textAlign: "center" as const, ...(sp.title ? ERR_STT_BG : null), ...sp.style } };
  };
  const errTd = (id: string, key: string) => {
    const ep = rowErrors.cellProps(id, key);
    return { ...ep, style: { ...(ep["data-err"] ? ERR_CELL_BG : null), ...ep.style } };
  };

  /** Cột nhập được → trường của dòng. Không cột nào có cột CÙNG LOẠI để chép sang (số ↔ ghi chú là vô nghĩa) — chỉ "Điền cả cột". */
  const FILL_COLS: { key: string; label: string; fields: ("excavatorCode" | "from" | "to" | "norm" | "note")[] }[] = [
    { key: "excavatorId", label: "Máy xúc", fields: ["excavatorCode"] },
    { key: "time", label: "Thời gian", fields: ["from", "to"] },
    { key: "norm", label: "Định mức ca", fields: ["norm"] },
    { key: "note", label: "Ghi chú", fields: ["note"] },
  ];
  const TEXT_COLS: string[] = [];
  const fillMenu = (colKey: string) => {
    const c = FILL_COLS.find((x) => x.key === colKey)!;
    const targets = TEXT_COLS.includes(colKey) ? FILL_COLS.filter((x) => x.key !== colKey && TEXT_COLS.includes(x.key)) : [];
    return (
      <ColumnFillMenu
        label={c.label}
        onFill={() => {
          const src = pickSourceRow(lines, focusedRow.current, (l) => !rowFilter.isHidden(l) && c.fields.every((f) => isFilled(l[f])));
          if (src < 0) return void toast.error(`Chưa có ô nào của cột "${c.label}" có giá trị để điền.`);
          // đang lọc: chỉ điền dòng đang hiện
          setLines((p) => fillColumnRows(p, src, c.fields).map((x, i) => (rowFilter.isHidden(p[i]) ? p[i] : x)));
          toast.success(`Đã điền cả cột "${c.label}" theo dòng ${src + 1}.`);
        }}
        copyTargets={targets.length ? targets.map((x) => ({ key: x.key, label: x.label })) : undefined}
        onCopyTo={(dst) => {
          setLines((p) => copyColumnRows(p, colKey, dst).map((x, i) => (rowFilter.isHidden(p[i]) ? p[i] : x)));
          toast.success(`Đã chép cột "${c.label}" sang cột "${FILL_COLS.find((x) => x.key === dst)?.label ?? dst}".`);
        }}
      />
    );
  };

  const payloadOf = (l: Line) => ({
    period: rangeToPeriod(l.from, l.to),
    excavatorId: Number(idOf(l.excavatorCode)),
    norm: Number(l.norm.replace(",", ".")),
    note: l.note.trim() || null,
  });

  const handleSave = async () => {
    const list = lines.filter((l) => !isBlankLine(l));
    if (!list.length) return void toast.error("Chưa có dòng nào để lưu.");
    // 2026-12-05 (chủ dự án: "khi ấn xác nhận phải báo thiếu chỗ nào, nháy đỏ lên"): báo đủ mọi dòng lỗi (kể cả ô thiếu) + nháy đỏ
    const errs = computeErrors();
    rowErrors.submit(errs);
    if (errs.length) {
      const ns = errs.slice(0, 5).map((e) => e.n).join(", ");
      return void toast.error(`${errs.length} dòng có lỗi (dòng ${ns}${errs.length > 5 ? ", …" : ""}) — chưa lưu.`);
    }
    setSaving(true);
    try {
      if (mode === "editYear") {
        // Thứ tự: xoá dòng bị bỏ → sửa dòng cũ → thêm dòng mới (tránh báo chồng thời gian tạm thời khi tách/gộp)
        const keep = new Set(list.filter((l) => l.id).map((l) => l.id!));
        const removed = (yearRecords ?? []).map((r) => r.id).filter((id) => !keep.has(id));
        if (removed.length) await service.bulkRemove(removed);
        for (const l of list.filter((x) => x.id)) await service.update(l.id!, payloadOf(l) as never);
        const created = list.filter((x) => !x.id);
        if (created.length) await service.bulkCreate(created.map(payloadOf) as never[]);
      } else {
        await service.bulkCreate(list.map(payloadOf) as never[]);
      }
      toast.success(`Đã lưu ${list.length} dòng định mức ca năm ${year}.`);
      if (mode === "create") draft.clear();
      onSaved();
      onClose();
    } catch (e: unknown) {
      const res = (e as { response?: { data?: { message?: string } } }).response;
      toast.error(res?.data?.message ?? "Lưu định mức ca thất bại.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="tkc-modal-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal" style={{ width: "min(1100px, 100%)" }} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-header">
          <div>
            <h2>{title}</h2>
            <p>Chọn Năm chung; mỗi dòng một máy xúc với Thời gian riêng (theo tháng, mặc định cả năm) và Định mức ca. Bấm Tách để chia một máy thành nhiều khoảng thời gian.</p>
          </div>
          <button className="close-modal" style={{ marginLeft: "auto" }} aria-label="Đóng" onClick={onClose}>
            <DIcon name="x" />
          </button>
        </div>

        <div className="modal-body">
          {draft.pending && (
            <DraftBanner
              savedAt={draft.pending.savedAt}
              summary={`Năm ${draft.pending.data.year} — ${draft.pending.data.lines.length} dòng`}
              onRestore={() => {
                const d = draft.restore();
                if (d) {
                  setYear(d.year);
                  setLines(d.lines);
                }
              }}
              onDiscard={draft.discard}
            />
          )}
          <div className="entry-top" style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: 14, marginBottom: 16 }}>
            <div className="form-group" style={{ width: 140 }}>
              <label>Năm *</label>
              <select className="field" value={String(year)} disabled={mode === "editYear"} onChange={(e) => changeYear(Number(e.target.value))}>
                {(YEAR_OPTIONS.includes(year) ? YEAR_OPTIONS : [year, ...YEAR_OPTIONS]).map((y) => (
                  <option key={y} value={String(y)}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            <button className="btn" type="button" onClick={() => setLines((p) => [...p, blank(year)])}>
              + Thêm máy xúc
            </button>
            <TableLayoutButton layout={layout} columns={LAYOUT_COLS} />
            <FlatFilterStatus filter={rowFilter} total={lines.length} />
          </div>

          {rowErrors.list.length > 0 && (
            <div style={{ marginBottom: 10 }}>
              <FlatErrorPanel errors={rowErrors} onJump={jumpTo} />
            </div>
          )}

          <div ref={tableWrapRef} className="modal-table-scroll entry-clean-wrap">
            <table className={`entry-table entry-clean ${layout.tableClass}`} style={{ tableLayout: "fixed", width: 84 + 110 + layout.totalWidth, minWidth: 0 }}>
              {/* 2026-12-05 (chủ dự án: "đưa icon xóa/sao chép lên đầu dòng nhé"): cột nút Tách / Xoá đứng ngay sau STT */}
              <colgroup>
                <col style={{ width: 84 }} />
                <col style={{ width: 110 }} />
                {LAYOUT_COLS.map((c) => (
                  <col key={c.key} style={{ width: layout.widthOf(c.key) }} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <th style={{ textAlign: "center" }}>STT</th>
                  <th />
                  <th>
                    <ThHead label="Máy xúc *">
                    <FlatFilterButton filter={rowFilter} colKey="excavatorId" title="Máy xúc" container={tableWrapRef} />
                    {fillMenu("excavatorId")}
                    </ThHead>
                    <ColResizer colKey="excavatorId" layout={layout} />
                  </th>
                  <th style={{ textAlign: "center" }}>
                    <ThHead label="Thời gian *" center>
                    <FlatFilterButton filter={rowFilter} colKey="time" title="Thời gian" container={tableWrapRef} />
                    {fillMenu("time")}
                    </ThHead>
                    <ColResizer colKey="time" layout={layout} />
                  </th>
                  <th>
                    <ThHead label="Định mức ca *">
                    <FlatFilterButton filter={rowFilter} colKey="norm" title="Định mức ca" container={tableWrapRef} />
                    {fillMenu("norm")}
                    </ThHead>
                    <ColResizer colKey="norm" layout={layout} />
                  </th>
                  <th>
                    <ThHead label="Ghi chú">
                    <FlatFilterButton filter={rowFilter} colKey="note" title="Ghi chú" container={tableWrapRef} />
                    {fillMenu("note")}
                    </ThHead>
                    <ColResizer colKey="note" layout={layout} />
                  </th>
                </tr>
              </thead>
              <tbody onFocusCapture={onFocusCapture}>
                {lines.map((l, i) => {
                  const id = String(l.key);
                  if (rowFilter.isHidden(l, i)) return null; // 2026-12-08: dòng bị lọc chỉ ẩn, STT giữ số gốc
                  return (
                    <tr key={l.key} data-row-id={id}>
                      <td {...sttTd(id)}>
                        <span className="inline-flex items-center justify-center gap-1">
                          {i + 1}
                          <RowCopyMenu rowNo={i + 1} onDuplicate={() => duplicate(l.key)} onCopyTo={(spec) => copyRowTo(l.key, spec)} />
                        </span>
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 6, justifyContent: "center" }}>
                          <button className="btn" type="button" title="Tách thành 2 khoảng thời gian" onClick={() => split(l)}>
                            Tách
                          </button>
                          <button className="btn" type="button" title="Xoá dòng" aria-label="Xoá dòng" onClick={() => remove(l.key)}>
                            <DIcon name="trash" />
                          </button>
                        </div>
                      </td>
                      <td {...errTd(id, "excavatorId")}>
                        <ComboboxInput options={excavatorOpts} value={l.excavatorCode} onChange={(v) => set(l.key, { excavatorCode: v })} placeholder="Chọn máy xúc" />
                      </td>
                      <td {...errTd(id, "time")}>
                        <MonthRangePicker from={l.from} to={l.to} onChange={(from, to) => set(l.key, { from, to })} />
                      </td>
                      <td {...errTd(id, "norm")}>
                        <input className="field" inputMode="decimal" style={{ textAlign: "right" }} value={l.norm} onChange={(e) => set(l.key, { norm: e.target.value })} />
                      </td>
                      <td {...errTd(id, "note")}>
                        <input className="field" value={l.note} onChange={(e) => set(l.key, { note: e.target.value })} placeholder="Ghi chú..." />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn" onClick={onClose} disabled={saving}>
            Huỷ
          </button>
          <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
            {saving ? "Đang lưu..." : mode === "editYear" ? "Lưu thay đổi" : "Xác nhận"}
          </button>
        </div>
      </div>
    </div>
  );
}
