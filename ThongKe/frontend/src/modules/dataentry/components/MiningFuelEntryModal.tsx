import { useEffect, useMemo, useRef, useState } from "react";
import { Fuel, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ComboboxInput } from "@/components/ui/combobox-input";
import { ColumnFillMenu } from "@/components/table/ColumnFillMenu";
import { RowCopyMenu } from "@/components/table/RowCopyMenu";
import { ThHead } from "@/components/table/ThHead";
import { parseRowSpec } from "@/lib/rowCopy";
import { isFilled, pickSourceRow, useFocusedRow } from "@/lib/columnFill";
import { FlatColumnToggle, useHiddenColumns, visibleColumns, type ToggleCol } from "@/modules/dataentry/components/FlatColumnToggle";
import { FlatColResizer, FlatLayoutButton, FlatLayoutStyle, flatDensityClass, useFlatColumnWidths, useFlatRowDensity } from "@/modules/dataentry/components/FlatTableLayout";
import { useMasterData } from "@/modules/dataentry/hooks/useMasterData";
import { DraftBanner, useDraft } from "@/lib/useDraft";
import { saveExcavationFuel, type ExcavationFuelItem } from "@/modules/dataentry/services/excavationTripReportService";
import { FlatFilterButton, FlatFilterStatus, useFlatRowFilter } from "@/modules/dataentry/components/FlatRowFilter";

/**
 * THÊM MỚI BÁO NHIÊN LIỆU KHAI THÁC — báo RIÊNG, không qua form chuyến (2026-12-04, chủ dự án: "Nhiên liệu của khai thác sẽ báo
 * riêng nhé, dùng bảng hiện tại, thêm nút Thêm mới ở bảng nhiên liệu"). Mỗi dòng: Ngày + Ca + Máy xúc 
 * + NL tồn đầu / NL lĩnh / NL tồn cuối; NL sử dụng = tồn đầu + lĩnh − tồn cuối. Máy chủ ghi vào phiếu máy xúc đã có (đã báo
 * chuyến) hoặc tạo phiếu chỉ có nhiên liệu. Dán từ Excel nhiều dòng/cột được (bộ dán chung của bảng).
 */

interface Row {
  key: number;
  year: string;
  month: string;
  day: string;
  shift: string;
  excavator: string;
  begin: string;
  received: string;
  end: string;
  /** Chỉnh sửa: id phiếu đang giữ nhiên liệu của dòng — đổi Ngày / Ca / Máy xúc thì máy chủ chuyển nhiên liệu sang phiếu mới */
  reportId?: number;
}

/**
 * Cột của bảng (2026-12-09, chủ dự án: rà soát biểu Tạo mới phải đủ lọc cột / điền-chép cột & dòng / chỉnh độ rộng-chiều cao /
 * ẩn-hiện cột). `req` = cột bắt buộc, luôn hiện (không ẩn được). `fill` = có menu "⋯" điền cả cột; `copyTo` = chép cả cột sang
 * các cột cùng loại (chỉ 3 cột nhiên liệu — các cột còn lại mỗi cột một nguồn danh sách riêng nên chỉ "điền").
 */
type FuelCol = ToggleCol & { w: number; fill?: boolean; copyTo?: string[]; auto?: boolean };
const FUEL_KEYS = ["begin", "received", "end"];
const FUEL_COLS: FuelCol[] = [
  { key: "year", label: "Năm", w: 74, req: true, fill: true },
  { key: "month", label: "Tháng", w: 62, req: true, fill: true },
  { key: "day", label: "Ngày", w: 62, req: true, fill: true },
  { key: "shift", label: "Ca", w: 76, req: true, fill: true },
  { key: "excavator", label: "Máy xúc", w: 150, req: true, fill: true },
  { key: "begin", label: "NL tồn đầu (lít)", w: 110, fill: true, copyTo: FUEL_KEYS },
  { key: "received", label: "NL lĩnh (lít)", w: 100, fill: true, copyTo: FUEL_KEYS },
  { key: "end", label: "NL tồn cuối (lít)", w: 110, fill: true, copyTo: FUEL_KEYS },
  { key: "used", label: "NL sử dụng (lít)", w: 110, auto: true },
  { key: "unit", label: "ĐVQL máy", w: 130, auto: true },
];

const num = (s: string): number | null | "bad" => {
  const t = s.trim().replace(/\s/g, "").replace(",", ".");
  if (!t) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : "bad";
};

/** Một dòng đưa vào form khi CHỈNH SỬA (các ô chữ, như trên bảng). */
export type FuelFormInit = { year: string; month: string; day: string; shift: string; excavator: string; begin: string; received: string; end: string; reportId?: number };

export function MiningFuelEntryModal({ open, onClose, onSaved, initial }: { open: boolean; onClose: () => void; onSaved: () => void; /** có → chế độ Chỉnh sửa: sửa được mọi ô như bảng nhập chuyến (2026-12-22, chủ dự án: "bạn để mở ra cho tôi sửa") */ initial?: FuelFormInit[] }) {
  const editing = !!initial?.length;
  const md = useMasterData();
  const seq = useRef(1);
  const today = new Date();
  const blank = (prev?: Row): Row => ({
    key: seq.current++,
    year: prev?.year ?? String(today.getFullYear()),
    month: prev?.month ?? String(today.getMonth() + 1),
    day: prev?.day ?? String(today.getDate()),
    shift: prev?.shift ?? (md.shiftOptions[0]?.value ?? "1"),
    excavator: "",
    begin: "",
    received: "",
    end: "",
  });
  const [rows, setRows] = useState<Row[]>([]);
  const [saving, setSaving] = useState(false);
  const rowBlank = (r: Row) => [r.excavator, r.begin, r.received, r.end].every((v) => !v.trim());
  // Nháp bản nhập dở (lib/useDraft.tsx) — nút "Bản nháp" ở góc phải mở lại form này
  const draft = useDraft<Row[]>("mining-fuel-add", rows, open, (v) => v.every(rowBlank), { title: "Nhiên liệu Khai thác" }, (d) => d.length && setRows(d));

  useEffect(() => {
    if (open) setRows(initial?.length ? initial.map((r) => ({ ...blank(), ...r })) : [blank()]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const excavatorOpts = md.excavatorCodeOptions;
  const set = (key: number, patch: Partial<Row>) => setRows((p) => p.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const addRow = () => setRows((p) => [...p, blank(p[p.length - 1])]);
  // ĐVQL máy = đơn vị quản lý MÁY XÚC đã chọn (tự điền, chỉ xem — như cột ĐVQL máy của bảng nhiên liệu)
  const unitOf = (r: Row) => {
    const d = md.excavatorOptions.find((o) => o.value === r.excavator.trim())?.rawData as { department?: { code?: string; name?: string } | null; departmentName?: string } | undefined;
    return d?.department?.code || d?.department?.name || d?.departmentName || "";
  };
  const used = (r: Row) => {
    const b = num(r.begin), g = num(r.received), e = num(r.end);
    if (b === "bad" || g === "bad" || e === "bad" || (b == null && g == null && e == null)) return "";
    return String(Math.round(((b ?? 0) + (g ?? 0) - (e ?? 0)) * 1000) / 1000);
  };

  // 2026-12-08 (chủ dự án: "thêm lọc như ở bảng vào trong các ô nhập liệu"): phễu lọc kiểu Excel ở tiêu đề cột — chỉ ẨN dòng,
  // Lưu vẫn lưu tất cả; Ca / Máy xúc / Thẻ lương lọc theo chữ hiển thị, NL sử dụng theo số đã tính
  const scrollRef = useRef<HTMLDivElement>(null);
  const cellText = (r: Row, _i: number, key: string): string => {
    const v = String(r[key as keyof Row] ?? "").trim();
    switch (key) {
      case "shift":
        return md.shiftOptions.find((o) => o.value === v)?.label ?? v;
      case "excavator":
        return excavatorOpts.find((o) => o.value === v)?.label ?? v;
      case "used":
        return used(r);
      case "unit":
        return unitOf(r);
      default:
        return v;
    }
  };
  const rowFilter = useFlatRowFilter(rows, cellText, (r) => String(r.key));
  const fh = (key: string, label: string) => <FlatFilterButton filter={rowFilter} colKey={key} title={label} container={scrollRef} />;

  // ── Ẩn/hiện cột, độ rộng cột, chiều cao hàng (nhớ theo máy) — cùng bộ với hai biểu nhập Vận tải/Khai thác
  const [hiddenCols, setHiddenCols] = useHiddenColumns("tk.flatEntry.miningFuel.hiddenCols.v1");
  const cols = useMemo(() => visibleColumns(FUEL_COLS, hiddenCols), [hiddenCols]);
  const colW = useFlatColumnWidths("tk.flatEntry.miningFuel.colWidths.v1");
  const [rowDensity, setRowDensity] = useFlatRowDensity("tk.flatEntry.miningFuel.rowDensity.v1");
  const ACTION_W = 70;
  const totalW = 44 + ACTION_W + cols.reduce((n, c) => n + colW.widthOf(c.key, c.w), 0);

  // ── Điền cả cột / sao chép cả cột (menu "⋯" ở tiêu đề — components/table/ColumnFillMenu, hàm thuần ở lib/columnFill) ──
  // Đang lọc thì chỉ tác động các dòng ĐANG HIỆN (giống các biểu Danh mục). Ô nguồn = ô đang đứng, không có thì dòng đầu có giá trị.
  const { focusedRow, onFocusCapture } = useFocusedRow();
  const colLabel = (key: string) => FUEL_COLS.find((c) => c.key === key)?.label ?? key;
  const fillColumn = (key: string) => {
    const get = (r: Row) => r[key as keyof Row] as string;
    const src = pickSourceRow(rows, focusedRow.current, (r) => !rowFilter.isHidden(r) && isFilled(get(r)));
    if (src < 0) return void toast.error(`Chưa có ô nào của cột "${colLabel(key)}" có giá trị để điền.`);
    const v = get(rows[src]);
    setRows((p) => p.map((r) => (rowFilter.isHidden(r) ? r : { ...r, [key]: v })));
    toast.success(`Đã điền cả cột "${colLabel(key)}" theo dòng ${src + 1}.`);
  };
  const copyColumn = (srcKey: string, dstKey: string) => {
    setRows((p) => p.map((r) => (rowFilter.isHidden(r) ? r : { ...r, [dstKey]: r[srcKey as keyof Row] })));
    toast.success(`Đã chép cột "${colLabel(srcKey)}" sang cột "${colLabel(dstKey)}".`);
  };
  /** Nhân đôi dòng: bản sao nằm ngay dưới, chép đủ nội dung (người dùng sửa tiếp máy xúc / số liệu). */
  const copyRow = (key: number) =>
    setRows((p) => {
      const i = p.findIndex((r) => r.key === key);
      if (i < 0) return p;
      const next = [...p];
      next.splice(i + 1, 0, { ...p[i], key: seq.current++, reportId: undefined }); // bản sao là dòng MỚI, không gắn phiếu cũ
      return next;
    });

  /** Sao chép NGANG (2026-12-10): chép nội dung MỘT dòng sang các dòng khác theo số dòng ("3", "3-5", "2,4,7"); số dòng vượt bảng thì tự thêm dòng. */
  const copyRowTo = (key: number, spec: string) => {
    const at = rows.findIndex((r) => r.key === key);
    if (at < 0) return;
    const parsed = parseRowSpec(spec, at + 1, 2000);
    if (!parsed.ok) return void toast.error(parsed.error);
    const max = Math.max(...parsed.targets);
    setRows((p) => {
      const next = p.map((r) => ({ ...r }));
      while (next.length < max) next.push(blank());
      const src = next[at];
      for (const n of parsed.targets) {
        const { key: _k, reportId: _id, ...keep } = src;
        Object.assign(next[n - 1], keep);
      }
      return next;
    });
    toast.success(`Đã chép dòng ${at + 1} sang ${parsed.targets.length} dòng.`);
  };

  const lookups = useMemo(() => {
    const shiftId = (v: string) => {
      const k = v.trim().toLowerCase().replace(/^ca\s+/, "");
      const o = md.shiftOptions.find((s) => s.value.toLowerCase() === k);
      return o ? Number((o.rawData as { id?: number })?.id) : undefined;
    };
    const excavatorId = (v: string) => {
      const k = v.trim().toLowerCase();
      const d = (md.rawExcavators as { id: number; code?: string; name?: string }[]).find(
        (x) => (x.code ?? "").toLowerCase() === k || (x.name ?? "").toLowerCase() === k,
      );
      return d?.id;
    };
    return { shiftId, excavatorId };
  }, [md.shiftOptions, md.rawExcavators]);

  if (!open) return null;

  const handleSave = async () => {
    const list = rows.filter((r) => r.excavator.trim() || r.begin.trim() || r.received.trim() || r.end.trim());
    if (!list.length) return void toast.error("Chưa có dòng nào để lưu.");
    const items: ExcavationFuelItem[] = [];
    for (const [i, r] of list.entries()) {
      const n = `Dòng ${i + 1}`;
      const y = Number(r.year), m = Number(r.month), d = Number(r.day);
      const date = new Date(y, m - 1, d);
      if (!y || !m || !d || date.getMonth() !== m - 1) return void toast.error(`${n}: Ngày/Tháng/Năm không hợp lệ.`);
      const shiftId = lookups.shiftId(r.shift);
      if (!shiftId) return void toast.error(`${n}: chưa chọn Ca.`);
      const excavatorDeviceId = lookups.excavatorId(r.excavator);
      if (!excavatorDeviceId) return void toast.error(`${n}: Máy xúc "${r.excavator}" không có trong danh mục.`);
      const vals = [num(r.begin), num(r.received), num(r.end)];
      if (vals.some((v) => v === "bad")) return void toast.error(`${n}: nhiên liệu phải là số.`);
      items.push({
        reportDate: `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
        shiftId,
        excavatorDeviceId,
        fuelBeginning: vals[0] as number | null,
        fuelReceived: vals[1] as number | null,
        fuelEnding: vals[2] as number | null,
        sourceReportId: r.reportId ?? null,
      });
    }
    setSaving(true);
    try {
      await saveExcavationFuel(items);
      toast.success(`Đã lưu ${items.length} dòng nhiên liệu.`);
      draft.clear();
      onSaved();
      onClose();
    } catch (e: unknown) {
      const res = (e as { response?: { data?: { message?: string } } }).response;
      // không có phản hồi / 502-503: thường là máy chủ đang khởi động lại sau cập nhật — chưa lưu gì, bấm lại là được
      toast.error(res?.data?.message ?? (!res || (res as { status?: number }).status === 502 || (res as { status?: number }).status === 503
        ? "Chưa lưu được: máy chủ đang khởi động lại (vừa cập nhật). Đợi ít giây rồi bấm Xác nhận lại — dữ liệu đã nhập vẫn còn."
        : "Lưu nhiên liệu thất bại."));
    } finally {
      setSaving(false);
    }
  };

  const cell = "h-8 w-full rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-1.5 text-xs outline-none focus:border-blue-500";
  const th = "border border-gray-200 dark:border-gray-700 px-1.5 py-2 text-left font-bold";
  const td = "border border-gray-200 dark:border-gray-700 px-1 py-1";

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl bg-white shadow-xl dark:bg-gray-900">
        <div className="flex items-start justify-between border-b border-gray-200 px-5 py-4 dark:border-gray-800">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-gray-900 dark:text-gray-100">
              <Fuel className="h-5 w-5 text-blue-600" /> {editing ? "Chỉnh sửa" : "Thêm mới"} báo nhiên liệu Khai thác
            </h2>
            <p className="mt-0.5 text-xs text-gray-500">
              Mỗi dòng một máy xúc trong một ca. Máy xúc đã báo chuyến trong ca đó thì nhiên liệu ghi vào phiếu đó; chưa có thì tạo phiếu riêng cho nhiên liệu. Các ô nhiên liệu KHÔNG bắt buộc — có số nào nhập số đó.
            </p>
          </div>
          <button onClick={onClose} className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800" aria-label="Đóng">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col">
        {/* thanh công cụ: ẩn/hiện cột + chiều cao hàng / độ rộng cột (cùng nút với biểu nhập Vận tải/Khai thác) */}
        <div className="flex shrink-0 items-center justify-end gap-2 px-5 pt-3">
          <FlatColumnToggle cols={FUEL_COLS} hidden={hiddenCols} onChange={setHiddenCols} floating />
          <FlatLayoutButton density={rowDensity} onDensity={setRowDensity} colW={colW} columns={cols} />
        </div>
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto px-5 py-4">
          <FlatLayoutStyle />
          {draft.pending && (
            <DraftBanner
              savedAt={draft.pending.savedAt}
              summary={`${draft.pending.data.filter((r) => !rowBlank(r)).length} dòng`}
              onRestore={() => {
                const d = draft.restore();
                if (d?.length) setRows(d);
              }}
              onDiscard={draft.discard}
            />
          )}
          {rowFilter.active && (
            <div className="mb-2">
              <FlatFilterStatus filter={rowFilter} total={rows.length} />
            </div>
          )}
          <table
            className={`border-collapse text-xs ${colW.custom ? "" : "w-full"} ${flatDensityClass(rowDensity)}`}
            style={{ minWidth: colW.custom ? totalW : 1000, width: colW.custom ? totalW : undefined }}
          >
            <thead className="bg-blue-500 text-white dark:bg-blue-500 dark:text-white">
              <tr>
                <th className={th} style={{ width: 44 }}>STT</th>
                <th className={th} style={{ width: ACTION_W }} />
                {cols.map((c) => (
                  <th key={c.key} className={`${th} relative [&_button]:text-white [&_button]:hover:bg-blue-600/50 ${c.auto ? "bg-blue-400 dark:bg-blue-400" : ""}`} style={{ width: colW.widthOf(c.key, c.w) }}>
                    <FlatColResizer colKey={c.key} width={colW.widthOf(c.key, c.w)} layout={colW} />
                    <ThHead label={<>{c.label}{c.req ? " *" : ""}</>}>
                      {c.fill && (
                        <ColumnFillMenu
                          label={c.label}
                          onFill={() => fillColumn(c.key)}
                          copyTargets={c.copyTo?.filter((k) => k !== c.key && cols.some((x) => x.key === k)).map((k) => ({ key: k, label: colLabel(k) }))}
                          onCopyTo={(k) => copyColumn(c.key, k)}
                        />
                      )}
                      {fh(c.key, c.label)}
                    </ThHead>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody onFocusCapture={onFocusCapture}>
              {rows.map((r, i) => rowFilter.isHidden(r, i) ? null : (
                <tr key={r.key} data-r={i}>
                  <td className={`${td} text-center text-gray-500`}>{i + 1}</td>
                  {/* nút dòng ngay sau STT (giống biểu Vận tải/Khai thác): nhân đôi dòng + xoá dòng */}
                  <td className={`${td} text-center`}>
                    <div className="flex items-center justify-center gap-1">
                      <RowCopyMenu rowNo={i + 1} onDuplicate={() => copyRow(r.key)} onCopyTo={(spec) => copyRowTo(r.key, spec)} />
                      <button type="button" title="Xoá dòng" onClick={() => setRows((p) => (p.length <= 1 ? [blank()] : p.filter((x) => x.key !== r.key)))} className="rounded p-1 text-red-600 hover:bg-red-50">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                  {cols.map((c) => {
                    switch (c.key) {
                      case "year":
                      case "month":
                      case "day":
                        return <td key={c.key} className={td}><input className={cell} inputMode="numeric" value={r[c.key]} onChange={(e) => set(r.key, { [c.key]: e.target.value })} /></td>;
                      case "shift":
                        return (
                          <td key={c.key} className={td}>
                            <select className={cell} value={r.shift} onChange={(e) => set(r.key, { shift: e.target.value })}>
                              {md.shiftOptions.map((o) => (
                                <option key={o.value} value={o.value}>{o.label}</option>
                              ))}
                            </select>
                          </td>
                        );
                      case "excavator":
                        return <td key={c.key} className={td}><ComboboxInput options={excavatorOpts} value={r.excavator} onChange={(v) => set(r.key, { excavator: v })} placeholder="Máy xúc" className="h-8 text-xs" /></td>;
                      case "begin":
                      case "received":
                      case "end":
                        return <td key={c.key} className={td}><input className={`${cell} text-right`} inputMode="decimal" value={r[c.key]} onChange={(e) => set(r.key, { [c.key]: e.target.value })} /></td>;
                      case "unit":
                        return <td key={c.key} className={`${td} bg-gray-50 font-semibold dark:bg-gray-800/60`}>{unitOf(r)}</td>;
                      default:
                        return <td key={c.key} className={`${td} bg-gray-50 text-right font-semibold dark:bg-gray-800/60`}>{used(r)}</td>;
                    }
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <Button variant="ghost" size="sm" onClick={addRow} className="mt-3 gap-1.5 text-sm text-blue-700 hover:bg-blue-50 dark:text-blue-400">
            <Plus className="h-4 w-4" /> Thêm dòng
          </Button>
        </div>
        </div>

        <div className="flex justify-end gap-3 border-t border-gray-200 px-5 py-4 dark:border-gray-800">
          <Button variant="outline" onClick={onClose} disabled={saving}>Huỷ</Button>
          <Button onClick={handleSave} disabled={saving} className="bg-blue-600 font-semibold text-white hover:bg-blue-700">
            {saving ? "Đang lưu..." : "Xác nhận"}
          </Button>
        </div>
      </div>
    </div>
  );
}
