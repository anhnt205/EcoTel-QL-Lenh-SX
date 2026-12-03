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

/**
 * Thêm / Sửa cả năm / Sao chép năm — HỆ SỐ TÁCH BÙN THEO XE theo năm (giống Định mức ca / Tỷ trọng): trên cùng chọn NĂM; mỗi dòng
 * một Số xe + Thời gian riêng (theo tháng, mặc định cả năm) + 4 cột như sheet ĐẤT. Lưu xuống: mỗi chủng loại hàng bùn một bản ghi.
 */

type Mode = "create" | "editYear" | "copyYear";
type NumKey = "tronNk" | "tronKr" | "chanNk" | "chanKr";

interface Line {
  key: number;
  vehicleId: string;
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

  const blank = (y: number): Line => ({ key: nextKey(), vehicleId: "", from: `${y}-01-01`, to: `${y}-12-31`, tronNk: "", tronKr: "", chanNk: "", chanKr: "", note: "", records: [] });

  useEffect(() => {
    if (!open) return;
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
          vehicleId: l.vehicleId == null ? "" : String(l.vehicleId),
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

  // 2026-12-04 (chủ dự án: "check hết các UI tạo mới xem cái nào chưa có [lưu bản nháp] thì bổ sung"): nháp của Thêm mới (lib/useDraft.tsx)
  const draftValue = useMemo(() => ({ year, lines }), [year, lines]);
  const draft = useDraft(
    mode === "create" ? "mud-split-add" : null,
    draftValue,
    open && mode === "create",
    (v) => v.lines.every((l) => !l.vehicleId && ![l.tronNk, l.tronKr, l.chanNk, l.chanKr, l.note].some((s) => s.trim())),
    { title: "Hệ số tách bùn theo xe" },
    (d) => {
      setYear(d.year);
      setLines(d.lines);
    },
  );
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

  // Menu "⋯" ở tiêu đề cột: Điền cả cột / chép cột (4 cột số chép sang nhau được)
  const FILL_COLS: { key: string; label: string; fields: (keyof Line)[] }[] = [
    { key: "vehicleId", label: "Số xe", fields: ["vehicleId"] },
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

  const validate = (list: Line[]): string | null => {
    for (const [i, l] of list.entries()) {
      const n = i + 1;
      if (!l.vehicleId || !vehicles.has(Number(l.vehicleId))) return `Dòng ${n}: chưa chọn Số xe (chọn trong danh sách).`;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(l.from) || !/^\d{4}-\d{2}-\d{2}$/.test(l.to)) return `Dòng ${n}: chưa chọn Thời gian.`;
      if (l.from.slice(0, 4) !== String(year) || l.to.slice(0, 4) !== String(year)) return `Dòng ${n}: Thời gian phải nằm trong năm ${year}.`;
      const vals = NUM_COLS.map((c) => parseNum(l[c.key]));
      const bad = vals.findIndex((v) => v === "bad" || (typeof v === "number" && v < 0));
      if (bad >= 0) return `Dòng ${n}: "${NUM_COLS[bad].label}" phải là số không âm.`;
      if (vals.every((v) => v == null)) return `Dòng ${n}: cần nhập ít nhất một giá trị m3/chuyến.`;
    }
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        if (a.vehicleId === b.vehicleId && a.from <= b.to && b.from <= a.to) return `Xe "${codeOf(a.vehicleId)}": dòng ${i + 1} và dòng ${j + 1} chồng thời gian.`;
      }
    return null;
  };

  const handleSave = async () => {
    const list = lines.filter((l) => l.vehicleId || NUM_COLS.some((c) => l[c.key].trim()) || l.note.trim());
    if (!list.length) return void toast.error("Chưa có dòng nào để lưu.");
    if (!cargos.length) return void toast.error("Chưa có chủng loại hàng bùn nào (mã bắt đầu B.TRON / B.chan) trong danh mục Chủng loại hàng.");
    const err = validate(list);
    if (err) return void toast.error(err);
    // Kế hoạch ghi: mỗi dòng × mỗi chủng loại hàng bùn → tạo / sửa / xoá bản ghi phẳng
    const ops: FlatOp[] = [];
    for (const l of list) {
      const v = (k: NumKey) => parseNum(l[k]) as number | null;
      ops.push(
        ...planLine(
          { vehicleId: Number(l.vehicleId), period: rangeToPeriod(l.from, l.to), tronNk: v("tronNk"), tronKr: v("tronKr"), chanNk: v("chanNk"), chanKr: v("chanKr"), note: l.note.trim() || null },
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

          <div className="modal-table-scroll entry-clean-wrap">
            <table className="entry-table entry-clean" style={{ tableLayout: "fixed", width: "100%", minWidth: 1300 }}>
              <colgroup>
                <col style={{ width: 52 }} />
                <col style={{ width: 150 }} />
                <col style={{ width: 80 }} />
                <col style={{ width: 100 }} />
                <col style={{ width: 230 }} />
                <col style={{ width: 120 }} />
                <col style={{ width: 120 }} />
                <col style={{ width: 110 }} />
                <col style={{ width: 130 }} />
                <col />
                <col style={{ width: 110 }} />
              </colgroup>
              <thead>
                <tr>
                  <th rowSpan={2} style={{ textAlign: "center" }}>STT</th>
                  <th rowSpan={2}>Số xe *{fillMenu("vehicleId")}</th>
                  <th rowSpan={2}>ĐVQL xe</th>
                  <th rowSpan={2}>Chủng loại xe</th>
                  <th rowSpan={2} style={{ textAlign: "center" }}>Thời gian *{fillMenu("time")}</th>
                  <th colSpan={2} style={{ textAlign: "center" }}>Bùn trộn (B.TRON, B.TRON.CN)</th>
                  <th colSpan={2} style={{ textAlign: "center" }}>Bùn chặn (B.chan, B.Chan.CN)</th>
                  <th rowSpan={2}>Ghi chú{fillMenu("note")}</th>
                  <th rowSpan={2} />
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
                  const v = l.vehicleId ? vehicles.get(Number(l.vehicleId)) : undefined;
                  return (
                    <tr key={l.key}>
                      <td style={{ textAlign: "center" }}>{i + 1}</td>
                      <td>
                        <ComboboxInput options={vehicleOpts} value={l.vehicleId} onChange={(val) => set(l.key, { vehicleId: val })} placeholder="Chọn số xe" />
                      </td>
                      <td style={{ color: "#5b6f8f" }}>{v?.unit ?? ""}</td>
                      <td style={{ color: "#5b6f8f" }}>{v?.type ?? ""}</td>
                      <td>
                        <MonthRangePicker from={l.from} to={l.to} onChange={(from, to) => set(l.key, { from, to })} />
                      </td>
                      {NUM_COLS.map((c) => (
                        <td key={c.key}>
                          <input className="field" inputMode="decimal" style={{ textAlign: "right" }} value={l[c.key]} onChange={(e) => set(l.key, { [c.key]: e.target.value } as Partial<Line>)} />
                        </td>
                      ))}
                      <td>
                        <input className="field" value={l.note} onChange={(e) => set(l.key, { note: e.target.value })} placeholder="Ghi chú..." />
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
