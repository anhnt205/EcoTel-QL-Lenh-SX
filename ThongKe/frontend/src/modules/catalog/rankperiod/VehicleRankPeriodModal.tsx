import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import api from "@/config/api.config";
import { ThHead } from "@/components/table/ThHead";
import { RowCopyMenu } from "@/components/table/RowCopyMenu";
import { ColumnFillMenu } from "@/components/table/ColumnFillMenu";
import { ComboboxInput } from "@/components/ui/combobox-input";
import { DatePickerString } from "@/components/common/DatePickerString";
import { parseRowSpec } from "@/lib/rowCopy";
import { fillColumnRows, isFilled, pickSourceRow, useFocusedRow } from "@/lib/columnFill";
import { DraftBanner, useDraft } from "@/lib/useDraft";
import { refLabel } from "../design/refLookup";
import { fmtDMY } from "../design/dateDMY";
import DIcon from "../design/DIcon";
import { ColResizer, TableLayoutButton, useTableLayout, type LayoutColumn } from "../design/tableLayout";
import "@/styles/catalog-design.css";
import { FlatErrorPanel, jumpToRowEl, useFlatRowErrors } from "@/modules/dataentry/components/FlatRowErrors";
import { FlatFilterButton, FlatFilterStatus, useFlatRowFilter } from "@/modules/dataentry/components/FlatRowFilter";
import type { RowErrors, RowProblem } from "@/modules/dataentry/shared/flatRowErrors";
import { shiftForCopy, splitByDay, type VehicleRankBatch } from "./types";

/**
 * Thêm / Sửa / Sao chép một lượt HẠNG XE THEO THỜI GIAN (2026-12-24, chủ dự án: "Sẽ có Thời gian chung - Thời gian riêng Số xe- Hạng xe
 * (logic giống màn Tỷ trọng ấy)"): trên cùng chọn Thời gian chung (Từ ngày – Đến ngày); mỗi dòng một xe + Hạng xe/máy + Thời gian riêng
 * (mặc định = Thời gian chung, phải nằm trong Thời gian chung); một xe tách được nhiều khoảng (nút Tách). Cùng một xe không chồng ngày —
 * kể cả với lượt khác (máy chủ kiểm). Lưu cả lượt trong MỘT lần gọi (POST /vehicle-rank-periods/batch).
 */

type Mode = "create" | "edit" | "copy";

interface Line {
  key: number;
  id?: number;
  /** "Số xe" đang nhập/chọn — ô hiện số xe, id chỉ tra ra lúc kiểm/lưu */
  vehicle: string;
  /** mã Hạng xe/máy */
  rank: string;
  from: string;
  to: string;
  note: string;
}

const PATH = "/vehicle-rank-periods";
const LAYOUT_COLS: LayoutColumn[] = [
  { key: "vehicle", label: "Số xe *" },
  { key: "rank", label: "Hạng xe/máy *" },
  { key: "time", label: "Thời gian riêng *" },
  { key: "note", label: "Ghi chú" },
];
const LAYOUT_FLOOR: Record<string, number> = { vehicle: 180, rank: 160, time: 330, note: 220 };
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const today = () => new Date().toISOString().slice(0, 10);
const monthStart = () => `${today().slice(0, 8)}01`;
const monthEnd = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getFullYear(), d.getMonth() + 1, 0)).toISOString().slice(0, 10);
};

interface Opt {
  id: number;
  code?: string | null;
  name?: string | null;
  vehicleNumber?: string | null;
}

export function VehicleRankPeriodModal({
  open,
  mode,
  batch,
  onClose,
  onSaved,
}: {
  open: boolean;
  mode: Mode;
  batch?: VehicleRankBatch;
  onClose: () => void;
  onSaved: () => void;
}) {
  const seq = useRef(1);
  const nextKey = () => seq.current++;
  const [groupFrom, setGroupFrom] = useState(monthStart());
  const [groupTo, setGroupTo] = useState(monthEnd());
  const [lines, setLines] = useState<Line[]>([]);
  const [saving, setSaving] = useState(false);
  const { focusedRow, onFocusCapture } = useFocusedRow();
  const rowErrors = useFlatRowErrors();
  const tableWrapRef = useRef<HTMLDivElement>(null);

  const vehiclesQ = useQuery({
    queryKey: ["vehicle-rank-period", "vehicles"],
    queryFn: async () => {
      const res = await api.get("/devices", { params: { categoryGroup: "XE", size: 2000 } });
      const d = res.data?.data;
      return (Array.isArray(d) ? d : d?.content ?? []) as Opt[];
    },
    enabled: open,
  });
  const ranksQ = useQuery({
    queryKey: ["vehicle-rank-period", "ranks"],
    queryFn: async () => {
      const res = await api.get("/vehicle-ranks", { params: { size: 2000 } });
      const d = res.data?.data;
      return (Array.isArray(d) ? d : d?.content ?? []) as Opt[];
    },
    enabled: open,
  });
  // Số xe như màn Xe: Số xe, trống thì mã thiết bị
  const vehicleKey = (x: Opt) => (x.vehicleNumber || x.code || String(x.id)).trim();
  const vehicleOpts = useMemo(
    () => (vehiclesQ.data ?? []).map((x) => ({ value: vehicleKey(x), label: refLabel(vehicleKey(x), x.name ?? undefined) || vehicleKey(x) })),
    [vehiclesQ.data],
  );
  const rankKey = (x: Opt) => (x.code || x.name || String(x.id)).trim();
  const rankOpts = useMemo(
    () => (ranksQ.data ?? []).map((x) => ({ value: rankKey(x), label: refLabel(x.code ?? undefined, x.name ?? undefined) || rankKey(x) })),
    [ranksQ.data],
  );
  const vehicleIdOf = (v: string) => (vehiclesQ.data ?? []).find((x) => vehicleKey(x).toLowerCase() === v.trim().toLowerCase())?.id;
  const rankIdOf = (v: string) => (ranksQ.data ?? []).find((x) => rankKey(x).toLowerCase() === v.trim().toLowerCase())?.id;

  const lineText = (l: Line, _i: number, key: string): string => {
    if (key === "vehicle") return l.vehicle.trim();
    if (key === "rank") return l.rank.trim();
    if (key === "time") return l.from && l.to ? `${fmtDMY(l.from)} – ${fmtDMY(l.to)}` : "";
    return l.note.trim();
  };
  const rowFilter = useFlatRowFilter(lines, lineText, (l) => String(l.key));
  const layout = useTableLayout("popup:vehicle-rank-period", LAYOUT_COLS, [] as never[], () => "", (k) => LAYOUT_FLOOR[k] ?? 150, 0);
  const jumpTo = (id: string) => {
    if (rowFilter.hidden.has(id)) {
      rowFilter.clear();
      setTimeout(() => jumpToRowEl(tableWrapRef.current, id), 50);
    } else jumpToRowEl(tableWrapRef.current, id);
  };

  const blank = (f: string, t: string): Line => ({ key: nextKey(), vehicle: "", rank: "", from: f, to: t, note: "" });

  // nạp dữ liệu mỗi lần mở
  useEffect(() => {
    if (!open) return;
    rowErrors.clear();
    if (mode === "create" || !batch?.records.length) {
      setGroupFrom(monthStart());
      setGroupTo(monthEnd());
      setLines([blank(monthStart(), monthEnd())]);
      return;
    }
    const shift = mode === "copy" ? shiftForCopy(batch.groupFrom, batch.groupTo) : (d: string) => d;
    setGroupFrom(shift(batch.groupFrom));
    setGroupTo(shift(batch.groupTo));
    setLines(
      [...batch.records]
        .sort((a, b) => a.id - b.id)
        .map((r) => ({
          key: nextKey(),
          id: mode === "edit" ? r.id : undefined,
          vehicle: r.vehicleNumber ?? "",
          rank: r.vehicleRankCode ?? "",
          from: shift(r.effectiveFrom),
          to: shift(r.effectiveTo),
          note: r.note ?? "",
        })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, batch]);

  const draftValue = useMemo(() => ({ groupFrom, groupTo, lines }), [groupFrom, groupTo, lines]);
  const draft = useDraft(
    mode === "create" ? "vehicle-rank-period-add" : null,
    draftValue,
    open && mode === "create",
    (v) => v.lines.every((l) => !l.vehicle.trim() && !l.rank.trim() && !l.note.trim()),
    { title: "Hạng xe theo thời gian" },
    (d) => {
      setGroupFrom(d.groupFrom);
      setGroupTo(d.groupTo);
      setLines(d.lines);
    },
  );

  const isBlankLine = (l: Line) => !(l.vehicle.trim() || l.rank.trim() || l.note.trim());
  const commonOk = isDay(groupFrom) && isDay(groupTo) && groupFrom <= groupTo;

  /** Kiểm mọi dòng (bỏ dòng trống hẳn); số dòng = STT đang thấy. Ô trống bắt buộc chỉ báo khi bấm Xác nhận. */
  const computeErrors = (): RowErrors[] => {
    const filled = lines.map((l, i) => ({ l, n: i + 1 })).filter(({ l }) => !isBlankLine(l));
    const probs = new Map<number, RowProblem[]>(filled.map(({ l }) => [l.key, []]));
    for (const { l } of filled) {
      const ps = probs.get(l.key)!;
      if (!l.vehicle.trim()) ps.push({ keys: ["vehicle"], msg: "thiếu Số xe" });
      else if (vehiclesQ.data && vehicleIdOf(l.vehicle) == null) ps.push({ keys: ["vehicle"], msg: `Số xe "${l.vehicle.trim()}" không có trong danh mục Xe` });
      if (!l.rank.trim()) ps.push({ keys: ["rank"], msg: "thiếu Hạng xe/máy" });
      else if (ranksQ.data && rankIdOf(l.rank) == null) ps.push({ keys: ["rank"], msg: `Hạng xe "${l.rank.trim()}" không có trong danh mục Hạng xe/máy` });
      if (!isDay(l.from) || !isDay(l.to)) ps.push({ keys: ["time"], msg: "thiếu Thời gian riêng" });
      else if (l.from > l.to) ps.push({ keys: ["time"], msg: "Thời gian riêng: Từ ngày phải trước Đến ngày" });
      else if (commonOk && (l.from < groupFrom || l.to > groupTo))
        ps.push({ keys: ["time"], msg: `Thời gian riêng phải nằm trong Thời gian chung ${fmtDMY(groupFrom)} – ${fmtDMY(groupTo)}` });
    }
    // cùng xe chồng ngày → báo ở CẢ HAI dòng
    for (let i = 0; i < filled.length; i++)
      for (let j = i + 1; j < filled.length; j++) {
        const a = filled[i];
        const b = filled[j];
        const same = a.l.vehicle.trim() && a.l.vehicle.trim().toLowerCase() === b.l.vehicle.trim().toLowerCase();
        if (same && isDay(a.l.from) && isDay(a.l.to) && isDay(b.l.from) && isDay(b.l.to) && a.l.from <= b.l.to && b.l.from <= a.l.to) {
          probs.get(a.l.key)!.push({ keys: ["vehicle", "time"], msg: `xe "${a.l.vehicle.trim()}" chồng ngày với dòng ${b.n}` });
          probs.get(b.l.key)!.push({ keys: ["vehicle", "time"], msg: `xe "${a.l.vehicle.trim()}" chồng ngày với dòng ${a.n}` });
        }
      }
    return filled.map(({ l, n }) => ({ id: String(l.key), n, where: "", problems: probs.get(l.key)! })).filter((e) => e.problems.length > 0);
  };
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => rowErrors.live(computeErrors()), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lines, groupFrom, groupTo, vehiclesQ.data, ranksQ.data]);

  if (!open) return null;

  const title =
    mode === "edit"
      ? `Sửa hạng xe — ${fmtDMY(batch?.groupFrom)} – ${fmtDMY(batch?.groupTo)}`
      : mode === "copy"
        ? "Sao chép hạng xe sang thời gian khác"
        : "Thêm hạng xe theo thời gian";
  const set = (key: number, patch: Partial<Line>) => setLines((p) => p.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  /** Đổi Thời gian chung: dòng nào đang bám đầu/cuối chung cũ thì đi theo đầu/cuối mới. */
  const changeGroup = (f: string, t: string) => {
    setLines((p) => p.map((l) => ({ ...l, from: l.from === groupFrom ? f : l.from, to: l.to === groupTo ? t : l.to })));
    setGroupFrom(f);
    setGroupTo(t);
  };
  const split = (l: Line) => {
    const s = splitByDay(l.from, l.to);
    if (!s) return void toast.info("Khoảng thời gian chỉ có 1 ngày — không tách được.");
    setLines((p) => {
      const i = p.findIndex((x) => x.key === l.key);
      const next = [...p];
      next.splice(i, 1, { ...l, to: s.firstTo }, { ...l, key: nextKey(), id: undefined, from: s.secondFrom, note: "" });
      return next;
    });
  };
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
    setLines((p) => p.map((l, i) => (want.has(i + 1) ? { ...l, vehicle: s.vehicle, rank: s.rank, from: s.from, to: s.to, note: s.note } : l)));
    toast.success(`Đã chép dòng ${at + 1} sang ${want.size} dòng.`);
  };
  const remove = (key: number) => setLines((p) => (p.length <= 1 ? [blank(groupFrom, groupTo)] : p.filter((l) => l.key !== key)));

  const FILL_COLS: { key: string; label: string; fields: ("vehicle" | "rank" | "from" | "to" | "note")[] }[] = [
    { key: "vehicle", label: "Số xe", fields: ["vehicle"] },
    { key: "rank", label: "Hạng xe/máy", fields: ["rank"] },
    { key: "time", label: "Thời gian riêng", fields: ["from", "to"] },
    { key: "note", label: "Ghi chú", fields: ["note"] },
  ];
  const fillMenu = (colKey: string) => {
    const c = FILL_COLS.find((x) => x.key === colKey)!;
    return (
      <ColumnFillMenu
        label={c.label}
        onFill={() => {
          const src = pickSourceRow(lines, focusedRow.current, (l) => !rowFilter.isHidden(l) && c.fields.every((f) => isFilled(l[f])));
          if (src < 0) return void toast.error(`Chưa có ô nào của cột "${c.label}" có giá trị để điền.`);
          setLines((p) => fillColumnRows(p, src, c.fields).map((x, i) => (rowFilter.isHidden(p[i]) ? p[i] : x)));
          toast.success(`Đã điền cả cột "${c.label}" theo dòng ${src + 1}.`);
        }}
      />
    );
  };

  const handleSave = async () => {
    if (!commonOk) return void toast.error("Thời gian chung: chọn đủ Từ ngày – Đến ngày (Từ ngày trước Đến ngày).");
    const list = lines.filter((l) => !isBlankLine(l));
    if (!list.length) return void toast.error("Chưa có dòng nào để lưu.");
    const errs = computeErrors();
    rowErrors.submit(errs);
    if (errs.length) {
      const ns = errs.slice(0, 5).map((e) => e.n).join(", ");
      return void toast.error(`${errs.length} dòng có lỗi (dòng ${ns}${errs.length > 5 ? ", …" : ""}) — chưa lưu.`);
    }
    const keep = new Set(list.filter((l) => l.id).map((l) => l.id!));
    const removeIds = mode === "edit" ? (batch?.records ?? []).map((r) => r.id).filter((id) => !keep.has(id)) : [];
    setSaving(true);
    try {
      await api.post(`${PATH}/batch`, {
        groupFrom,
        groupTo,
        removeIds,
        rows: list.map((l) => ({
          id: l.id ?? null,
          deviceId: vehicleIdOf(l.vehicle),
          vehicleRankId: rankIdOf(l.rank),
          effectiveFrom: l.from,
          effectiveTo: l.to,
          note: l.note.trim() || null,
        })),
      });
      toast.success(`Đã lưu ${list.length} dòng hạng xe (${fmtDMY(groupFrom)} – ${fmtDMY(groupTo)}). Sản lượng các tháng liên quan đang được tính lại.`);
      if (mode === "create") draft.clear();
      onSaved();
      onClose();
    } catch (e: unknown) {
      const res = (e as { response?: { data?: { message?: string } } }).response;
      toast.error(res?.data?.message ?? "Lưu hạng xe thất bại.");
    } finally {
      setSaving(false);
    }
  };

  const sttTd = (id: string) => {
    const sp = rowErrors.sttProps(id);
    return { ...sp, style: { textAlign: "center" as const, ...sp.style } };
  };
  const errTd = (id: string, key: string) => rowErrors.cellProps(id, key);

  return (
    <div
      className="tkc-modal-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal" style={{ width: "min(1200px, 100%)" }} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-header">
          <div>
            <h2>{title}</h2>
            <p>
              Chọn Thời gian chung; mỗi dòng một xe với Hạng xe/máy và Thời gian riêng (mặc định bằng Thời gian chung, phải nằm trong Thời gian chung). Bấm Tách để chia một
              xe thành nhiều khoảng.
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
              summary={`${fmtDMY(draft.pending.data.groupFrom)} – ${fmtDMY(draft.pending.data.groupTo)} — ${draft.pending.data.lines.length} dòng`}
              onRestore={() => {
                const d = draft.restore();
                if (d) {
                  setGroupFrom(d.groupFrom);
                  setGroupTo(d.groupTo);
                  setLines(d.lines);
                }
              }}
              onDiscard={draft.discard}
            />
          )}
          <div className="entry-top" style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: 14, marginBottom: 16 }}>
            <div className="form-group" style={{ width: 360 }}>
              <label>Thời gian chung *</label>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <DatePickerString value={groupFrom} onChange={(v) => changeGroup(v, groupTo)} placeholder="Từ ngày" className="w-full" popoverClassName="z-[200]" />
                <span>–</span>
                <DatePickerString value={groupTo} onChange={(v) => changeGroup(groupFrom, v)} placeholder="Đến ngày" className="w-full" popoverClassName="z-[200]" />
              </div>
            </div>
            <button className="btn" type="button" onClick={() => setLines((p) => [...p, blank(groupFrom, groupTo)])}>
              + Thêm xe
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
                  {LAYOUT_COLS.map((c) => (
                    <th key={c.key} style={c.key === "time" ? { textAlign: "center" } : undefined}>
                      <ThHead label={c.label} center={c.key === "time"}>
                        <FlatFilterButton filter={rowFilter} colKey={c.key} title={c.label.replace(" *", "")} container={tableWrapRef} />
                        {fillMenu(c.key)}
                      </ThHead>
                      <ColResizer colKey={c.key} layout={layout} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody onFocusCapture={onFocusCapture}>
                {lines.map((l, i) => {
                  const id = String(l.key);
                  if (rowFilter.isHidden(l, i)) return null;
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
                      <td {...errTd(id, "vehicle")}>
                        <ComboboxInput options={vehicleOpts} value={l.vehicle} onChange={(v) => set(l.key, { vehicle: v })} placeholder="Chọn số xe" wideList />
                      </td>
                      <td {...errTd(id, "rank")}>
                        <ComboboxInput options={rankOpts} value={l.rank} onChange={(v) => set(l.key, { rank: v })} placeholder="Chọn hạng xe" wideList />
                      </td>
                      <td {...errTd(id, "time")}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <DatePickerString value={l.from} onChange={(v) => set(l.key, { from: v })} placeholder="Từ ngày" className="w-full" popoverClassName="z-[200]" />
                          <span>–</span>
                          <DatePickerString value={l.to} onChange={(v) => set(l.key, { to: v })} placeholder="Đến ngày" className="w-full" popoverClassName="z-[200]" />
                        </div>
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
            {saving ? "Đang lưu..." : mode === "edit" ? "Lưu thay đổi" : "Xác nhận"}
          </button>
        </div>
      </div>
    </div>
  );
}
