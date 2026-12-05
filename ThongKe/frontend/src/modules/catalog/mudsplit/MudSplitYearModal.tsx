import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ComboboxInput } from "@/components/ui/combobox-input";
import DIcon from "../design/DIcon";
import { MonthRangePicker, splitByMonth } from "../design/MonthInput";
import { createCatalogService } from "../catalogService";
import { ColumnFillMenu } from "@/components/table/ColumnFillMenu";
import { copyColumnRows, fillColumnRows, isFilled, pickSourceRow, useFocusedRow } from "@/lib/columnFill";
import "@/styles/catalog-design.css";
import { DraftBanner, useDraft } from "@/lib/useDraft";
import { periodToRange, rangeToPeriod } from "../shiftnorm/shiftNormTypes";
import { planLine, type FlatOp, type MudCargo, type MudLine, type MudSplitResponse } from "./mudSplitTypes";
import type { VehicleInfo } from "./MudSplitYearTable";
import { FlatErrorPanel, jumpToRowEl, useFlatRowErrors } from "@/modules/dataentry/components/FlatRowErrors";
import type { RowErrors, RowProblem } from "@/modules/dataentry/shared/flatRowErrors";

/**
 * Thêm / Sửa cả năm / Sao chép năm — HỆ SỐ TÁCH BÙN THEO XE theo năm (giống Định mức ca / Tỷ trọng): trên cùng chọn NĂM; mỗi dòng
 * một Số xe + Thời gian riêng (theo tháng, mặc định cả năm) + 4 cột như sheet ĐẤT. Lưu xuống: mỗi chủng loại hàng bùn một bản ghi.
 */

type Mode = "create" | "editYear" | "copyYear";
type NumKey = "tronNk" | "tronKr" | "chanNk" | "chanKr";

interface Line {
  key: number;
  /**
   * MÃ xe đang nhập/chọn (2026-12-05, chủ dự án: "combo box hiện mã-tên để chọn, sau khi chọn thì hiện mã trong ô"): ô hiện mã
   * thay vì id; id chỉ tra ra lúc kiểm tra/lưu (`idOf`).
   */
  vehicleCode: string;
  from: string;
  to: string;
  tronNk: string;
  tronKr: string;
  chanNk: string;
  chanKr: string;
  note: string;
  /** bản ghi phẳng gốc (chỉ khi Sửa) */
  records: MudSplitResponse[];
}

const currentYear = new Date().getFullYear();
const YEAR_OPTIONS = Array.from({ length: 7 }, (_, i) => currentYear - 3 + i);
const service = createCatalogService<MudSplitResponse>("/mud-split-coefficients");
const withYear = (iso: string, y: number) => `${y}${iso.slice(4)}`;
const fixFeb = (iso: string) => {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Number(iso.slice(8, 10)) > last ? `${iso.slice(0, 8)}${String(last).padStart(2, "0")}` : iso;
};
const str = (v: number | null) => (v == null ? "" : String(v));
const ERR_STT_BG = {}; // 2026-12-05: "không cần tô ở số thứ tự" — STT không tô
const ERR_CELL_BG = {}; // 2026-12-05: "khoanh ô đỏ là được" — chỉ viền (mẫu chung), không tô nền
const parseNum = (s: string): number | null | "bad" => {
  const t = s.trim().replace(",", ".");
  if (!t) return null;
  const v = Number(t);
  return Number.isNaN(v) ? "bad" : v;
};
const NUM_COLS: { key: NumKey; label: string }[] = [
  { key: "tronNk", label: "Bùn NK tách từ bùn trộn" },
  { key: "tronKr", label: "Bùn KR tách từ bùn trộn" },
  { key: "chanNk", label: "BùnC" },
  { key: "chanKr", label: "Bùn khối rời tách từ bùn chặn" },
];

export function MudSplitYearModal({
  open,
  mode,
  yearLines,
  vehicles,
  vehicleOpts,
  cargos,
  onClose,
  onSaved,
}: {
  open: boolean;
  mode: Mode;
  yearLines?: MudLine[];
  vehicles: Map<number, VehicleInfo>;
  vehicleOpts: { value: string; label: string }[];
  cargos: MudCargo[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const seq = useRef(1);
  const nextKey = () => seq.current++;
  const [year, setYear] = useState(currentYear);
  const [lines, setLines] = useState<Line[]>([]);
  const [saving, setSaving] = useState(false);
  const { focusedRow, onFocusCapture } = useFocusedRow();
  // 2026-12-05 (chủ dự án: "tương tự các UI tạo mới khác cũng báo thế này nhé"): mẫu báo lỗi chung theo dòng (FlatRowErrors)
  const rowErrors = useFlatRowErrors();
  const tableWrapRef = useRef<HTMLDivElement>(null);

  const blank = (y: number): Line => ({ key: nextKey(), vehicleCode: "", from: `${y}-01-01`, to: `${y}-12-31`, tronNk: "", tronKr: "", chanNk: "", chanKr: "", note: "", records: [] });

  useEffect(() => {
    if (!open) return;
    rowErrors.clear();
    if (mode === "create" || !yearLines?.length) {
      setYear(currentYear);
      setLines([blank(currentYear)]);
      return;
    }
    const y0 = Number(periodToRange(yearLines[0].period)?.from.slice(0, 4)) || currentYear;
    const y = mode === "copyYear" ? y0 + 1 : y0;
    setYear(y);
    const sorted = [...yearLines].sort((a, b) => (a.vehicleName ?? "").localeCompare(b.vehicleName ?? "", "vi", { numeric: true }) || a.period.localeCompare(b.period));
    setLines(
      sorted.map((l) => {
        const rg = periodToRange(l.period) ?? { from: `${y0}-01-01`, to: `${y0}-12-31` };
        return {
          key: nextKey(),
          // vehicleName của API là MÃ xe (MudSplitCoefficientService.toMap)
          vehicleCode: l.vehicleId == null ? "" : l.vehicleName ?? vehicles.get(l.vehicleId)?.code ?? String(l.vehicleId),
          from: mode === "copyYear" ? fixFeb(withYear(rg.from, y)) : rg.from,
          to: mode === "copyYear" ? fixFeb(withYear(rg.to, y)) : rg.to,
          tronNk: str(l.tronNk),
          tronKr: str(l.tronKr),
          chanNk: str(l.chanNk),
          chanKr: str(l.chanKr),
          note: l.note ?? "",
          records: mode === "editYear" ? l.records : [],
        };
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, yearLines]);

  const codeOf = useMemo(() => (id: string) => vehicles.get(Number(id))?.code ?? id, [vehicles]);
  /** id xe theo mã đang nhập; undefined = không có trong danh sách. */
  const idOf = useMemo(() => {
    const byCode = new Map<string, number>();
    for (const [id, v] of vehicles) if (!byCode.has(v.code.trim())) byCode.set(v.code.trim(), id);
    return (code: string) => byCode.get(code.trim());
  }, [vehicles]);

  // 2026-12-04 (chủ dự án: "check hết các UI tạo mới xem cái nào chưa có [lưu bản nháp] thì bổ sung"): nháp của Thêm mới (lib/useDraft.tsx)
  const draftValue = useMemo(() => ({ year, lines }), [year, lines]);
  const draft = useDraft(
    mode === "create" ? "mud-split-add" : null,
    draftValue,
    open && mode === "create",
    (v) => v.lines.every((l) => !l.vehicleCode && ![l.tronNk, l.tronKr, l.chanNk, l.chanKr, l.note].some((s) => s.trim())),
    { title: "Hệ số tách bùn theo xe" },
    (d) => {
      setYear(d.year);
      // nháp cũ (trước 2026-12-05) lưu id xe ở `vehicleId` → đổi sang mã
      setLines(d.lines.map((l) => {
        const old = (l as Line & { vehicleId?: string }).vehicleId;
        return { ...l, vehicleCode: l.vehicleCode ?? (old ? codeOf(old) : "") };
      }));
    },
  );

  const isBlankLine = (l: Line) => !(l.vehicleCode ||NUM_COLS.some((c) => l[c.key].trim()) || l.note.trim());
  /**
   * 2026-12-05 (chủ dự án: "ghi dòng số: lỗi nhé", "tương tự các UI tạo mới khác cũng báo thế này nhé"): kiểm TẤT CẢ dòng (bỏ dòng
   * trống hẳn), số dòng = STT đang thấy (trước: đếm lại sau khi lọc dòng trống nên lệch). Ô trống bắt buộc = "thiếu …" (chỉ báo khi
   * bấm Xác nhận); giá trị sai / số xe không có trong danh sách / chồng thời gian = báo ngay khi đang nhập.
   * `strict`: lúc bấm Xác nhận luôn kiểm số xe (khi đang nhập chỉ kiểm khi danh sách xe đã nạp, tránh báo nhầm lúc đang tải).
   */
  const computeErrors = (strict: boolean): RowErrors[] => {
    const filled = lines.map((l, i) => ({ l, n: i + 1 })).filter(({ l }) => !isBlankLine(l));
    const probs = new Map<number, RowProblem[]>(filled.map(({ l }) => [l.key, []]));
    for (const { l } of filled) {
      const ps = probs.get(l.key)!;
      if (!l.vehicleCode) ps.push({ keys: ["vehicleId"], msg: "thiếu Số xe" });
      else if ((strict || vehicles.size > 0) && idOf(l.vehicleCode) == null)
        ps.push({ keys: ["vehicleId"], msg: `Số xe "${l.vehicleCode}" không có trong danh sách` });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(l.from) || !/^\d{4}-\d{2}-\d{2}$/.test(l.to)) ps.push({ keys: ["time"], msg: "thiếu Thời gian" });
      else if (l.from.slice(0, 4) !== String(year) || l.to.slice(0, 4) !== String(year)) ps.push({ keys: ["time"], msg: `Thời gian phải nằm trong năm ${year}` });
      const vals = NUM_COLS.map((c) => parseNum(l[c.key]));
      NUM_COLS.forEach((c, k) => {
        const v = vals[k];
        if (v === "bad" || (typeof v === "number" && v < 0)) ps.push({ keys: [c.key], msg: `"${c.label}" phải là số không âm` });
      });
      if (vals.every((v) => v == null)) ps.push({ keys: NUM_COLS.map((c) => c.key), msg: "thiếu giá trị m3/chuyến (nhập ít nhất một cột)" });
    }
    // cùng xe chồng thời gian → báo ở CẢ HAI dòng
    for (let i = 0; i < filled.length; i++)
      for (let j = i + 1; j < filled.length; j++) {
        const a = filled[i];
        const b = filled[j];
        if (a.l.vehicleCode && a.l.vehicleCode.trim() === b.l.vehicleCode.trim() && a.l.from <= b.l.to && b.l.from <= a.l.to) {
          probs.get(a.l.key)!.push({ keys: ["vehicleId", "time"], msg: `xe "${a.l.vehicleCode}" chồng thời gian với dòng ${b.n}` });
          probs.get(b.l.key)!.push({ keys: ["vehicleId", "time"], msg: `xe "${a.l.vehicleCode}" chồng thời gian với dòng ${a.n}` });
        }
      }
    return filled
      .map(({ l, n }) => ({ id: String(l.key), n, where: "", problems: probs.get(l.key)! }))
      .filter((e) => e.problems.length > 0);
  };
  // kiểm trực tiếp khi đang nhập/dán (300ms sau lần sửa cuối) — trước lần Xác nhận đầu chỉ báo ô sai, chưa báo ô thiếu
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => rowErrors.live(computeErrors(false)), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lines, year, vehicles]);

  if (!open) return null;

  const title = mode === "editYear" ? `Sửa hệ số tách bùn — Năm ${year}` : mode === "copyYear" ? "Sao chép hệ số tách bùn sang năm khác" : "Thêm hệ số tách bùn theo xe";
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
      next.splice(i, 1, { ...l, to: s.firstTo }, { ...l, key: nextKey(), records: [], from: s.secondFrom, note: "" });
      return next;
    });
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

  // Menu "⋯" ở tiêu đề cột: Điền cả cột / chép cột (4 cột số chép sang nhau được)
  const FILL_COLS: { key: string; label: string; fields: (keyof Line)[] }[] = [
    { key: "vehicleId", label: "Số xe", fields: ["vehicleCode"] },
    { key: "time", label: "Thời gian", fields: ["from", "to"] },
    ...NUM_COLS.map((c) => ({ key: c.key, label: c.label, fields: [c.key] as (keyof Line)[] })),
    { key: "note", label: "Ghi chú", fields: ["note"] },
  ];
  const fillMenu = (colKey: string) => {
    const c = FILL_COLS.find((x) => x.key === colKey)!;
    const isNum = NUM_COLS.some((n) => n.key === colKey);
    const targets = isNum ? NUM_COLS.filter((n) => n.key !== colKey) : [];
    return (
      <ColumnFillMenu
        label={c.label}
        onFill={() => {
          const src = pickSourceRow(lines, focusedRow.current, (l) => c.fields.every((f) => isFilled(l[f])));
          if (src < 0) return void toast.error(`Chưa có ô nào của cột "${c.label}" có giá trị để điền.`);
          setLines((p) => fillColumnRows(p, src, c.fields as string[]));
          toast.success(`Đã điền cả cột "${c.label}" theo dòng ${src + 1}.`);
        }}
        copyTargets={targets.length ? targets.map((x) => ({ key: x.key, label: x.label })) : undefined}
        onCopyTo={(dst) => {
          setLines((p) => copyColumnRows(p, colKey, dst));
          toast.success(`Đã chép cột "${c.label}" sang cột "${NUM_COLS.find((x) => x.key === dst)?.label ?? dst}".`);
        }}
      />
    );
  };

  const handleSave = async () => {
    const list = lines.filter((l) => !isBlankLine(l));
    if (!list.length) return void toast.error("Chưa có dòng nào để lưu.");
    if (!cargos.length) return void toast.error("Chưa có chủng loại hàng bùn nào (mã bắt đầu B.TRON / B.chan) trong danh mục Chủng loại hàng.");
    // 2026-12-05 (chủ dự án: "khi ấn xác nhận phải báo thiếu chỗ nào, nháy đỏ lên"): báo đủ mọi dòng lỗi (kể cả ô thiếu) + nháy đỏ
    const errs = computeErrors(true);
    rowErrors.submit(errs);
    if (errs.length) {
      const ns = errs.slice(0, 5).map((e) => e.n).join(", ");
      return void toast.error(`${errs.length} dòng có lỗi (dòng ${ns}${errs.length > 5 ? ", …" : ""}) — chưa lưu.`);
    }
    // Kế hoạch ghi: mỗi dòng × mỗi chủng loại hàng bùn → tạo / sửa / xoá bản ghi phẳng
    const ops: FlatOp[] = [];
    for (const l of list) {
      const v = (k: NumKey) => parseNum(l[k]) as number | null;
      ops.push(
        ...planLine(
          { vehicleId: Number(idOf(l.vehicleCode)), period: rangeToPeriod(l.from, l.to), tronNk: v("tronNk"), tronKr: v("tronKr"), chanNk: v("chanNk"), chanKr: v("chanKr"), note: l.note.trim() || null },
          l.records,
          cargos,
        ),
      );
    }
    if (mode === "editYear") {
      const kept = new Set(list.flatMap((l) => l.records.map((r) => r.id)));
      for (const r of (yearLines ?? []).flatMap((l) => l.records)) if (!kept.has(r.id)) ops.push({ kind: "delete", id: r.id });
    }
    setSaving(true);
    try {
      // Thứ tự: xoá → sửa → thêm (tránh báo chồng thời gian tạm thời khi tách/gộp khoảng tháng)
      const del = ops.filter((o): o is Extract<FlatOp, { kind: "delete" }> => o.kind === "delete").map((o) => o.id);
      if (del.length) await service.bulkRemove(del);
      for (const o of ops) if (o.kind === "update") await service.update(o.id, o.payload as never);
      const created = ops.filter((o): o is Extract<FlatOp, { kind: "create" }> => o.kind === "create").map((o) => o.payload);
      if (created.length) await service.bulkCreate(created as never[]);
      toast.success(`Đã lưu ${list.length} dòng hệ số tách bùn năm ${year}.`);
      if (mode === "create") draft.clear();
      onSaved();
      onClose();
    } catch (e: unknown) {
      const res = (e as { response?: { data?: { message?: string } } }).response;
      toast.error(res?.data?.message ?? "Lưu hệ số tách bùn thất bại.");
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
      <div className="modal" style={{ width: "min(1400px, 100%)" }} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-header">
          <div>
            <h2>{title}</h2>
            <p>
              Chọn Năm chung; mỗi dòng một Số xe với Thời gian riêng (theo tháng, mặc định cả năm) và giá trị m3/chuyến như bảng mô hình theo xe của sheet ĐẤT.
              Bùn trộn áp cho B.TRON, B.TRON.CN; Bùn chặn áp cho B.chan, B.Chan.CN.
            </p>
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
              + Thêm dòng
            </button>
          </div>

          {rowErrors.list.length > 0 && (
            <div style={{ marginBottom: 10 }}>
              <FlatErrorPanel errors={rowErrors} onJump={(id) => jumpToRowEl(tableWrapRef.current, id)} />
            </div>
          )}

          <div ref={tableWrapRef} className="modal-table-scroll entry-clean-wrap">
            <table className="entry-table entry-clean" style={{ tableLayout: "fixed", width: "100%", minWidth: 1300 }}>
              {/* 2026-12-05 (chủ dự án: "đưa icon xóa/sao chép lên đầu dòng nhé"): cột nút Tách / Xoá đứng ngay sau STT */}
              <colgroup>
                <col style={{ width: 52 }} />
                <col style={{ width: 110 }} />
                <col style={{ width: 150 }} />
                <col style={{ width: 80 }} />
                <col style={{ width: 100 }} />
                <col style={{ width: 230 }} />
                <col style={{ width: 120 }} />
                <col style={{ width: 120 }} />
                <col style={{ width: 110 }} />
                <col style={{ width: 130 }} />
                <col />
              </colgroup>
              <thead>
                <tr>
                  <th rowSpan={2} style={{ textAlign: "center" }}>STT</th>
                  <th rowSpan={2} />
                  <th rowSpan={2}>Số xe *{fillMenu("vehicleId")}</th>
                  <th rowSpan={2}>ĐVQL xe</th>
                  <th rowSpan={2}>Chủng loại xe</th>
                  <th rowSpan={2} style={{ textAlign: "center" }}>Thời gian *{fillMenu("time")}</th>
                  <th colSpan={2} style={{ textAlign: "center" }}>Bùn trộn (B.TRON, B.TRON.CN)</th>
                  <th colSpan={2} style={{ textAlign: "center" }}>Bùn chặn (B.chan, B.Chan.CN)</th>
                  <th rowSpan={2}>Ghi chú{fillMenu("note")}</th>
                </tr>
                <tr>
                  {NUM_COLS.map((c) => (
                    <th key={c.key} style={{ textAlign: "right" }}>
                      {c.label}
                      {fillMenu(c.key)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody onFocusCapture={onFocusCapture}>
                {lines.map((l, i) => {
                  const vid = l.vehicleCode ? idOf(l.vehicleCode) : undefined;
                  const v = vid != null ? vehicles.get(vid) : undefined;
                  const id = String(l.key);
                  return (
                    <tr key={l.key} data-row-id={id}>
                      <td {...sttTd(id)}>{i + 1}</td>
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
                      <td {...errTd(id, "vehicleId")}>
                        <ComboboxInput options={vehicleOpts} value={l.vehicleCode} onChange={(val) => set(l.key, { vehicleCode: val })} placeholder="Chọn số xe" />
                      </td>
                      <td style={{ color: "#5b6f8f" }}>{v?.unit ?? ""}</td>
                      <td style={{ color: "#5b6f8f" }}>{v?.type ?? ""}</td>
                      <td {...errTd(id, "time")}>
                        <MonthRangePicker from={l.from} to={l.to} onChange={(from, to) => set(l.key, { from, to })} />
                      </td>
                      {NUM_COLS.map((c) => (
                        <td key={c.key} {...errTd(id, c.key)}>
                          <input className="field" inputMode="decimal" style={{ textAlign: "right" }} value={l[c.key]} onChange={(e) => set(l.key, { [c.key]: e.target.value } as Partial<Line>)} />
                        </td>
                      ))}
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
