import { Building2, PenLine } from "lucide-react";
import { useMemo } from "react";
import { FIELD, Section } from "../conveyor/ConveyorForm";
import { keyOf, prepare, rawOf, tableRegion, type Overrides, type SheetModel } from "./sheetModel";

interface Field {
  r: number;
  c: number;
  text: string;
  label: string;
}

/** Các dòng chữ của đầu trang (phía trên bảng) và cuối trang (phía dưới bảng: người ký…) của mẫu — để sửa ở khung bên trái như báo cáo 1. */
export function textFields(model: SheetModel, overrides: Overrides, year: number, month: number): { head: Field[]; foot: Field[] } {
  const reg = tableRegion(model);
  if (!reg) return { head: [], foot: [] };
  const p = prepare(model);
  const hiddenRows = new Set(model.hiddenRows);
  const all: (Field & { zone: "head" | "foot" })[] = [];
  for (let r = 1; r <= model.rows; r++) {
    if (hiddenRows.has(r) || (r >= reg.top && r <= reg.bottom)) continue;
    for (let c = 1; c <= model.cols; c++) {
      if (p.covered.has(r * 4096 + c)) continue;
      const raw = rawOf(p, overrides, r, c, year, month);
      if (raw.kind !== "text" || !raw.text.trim()) continue;
      all.push({ r, c, text: raw.text, label: "", zone: r < reg.top ? "head" : "foot" });
    }
  }
  // đặt tên dễ hiểu như khung "Đầu trang" của Báo cáo động: Công ty / Đơn vị / Quốc hiệu / Tiêu ngữ / Tiêu đề / Thời gian
  const nameOf = (t: string): string | null =>
    /^s*CÔNG TY/i.test(t) ? "Công ty" : /^s*ĐƠN VỊ/i.test(t) ? "Đơn vị" : /CỘNG HÒA/i.test(t) ? "Quốc hiệu" : /Độc lập/i.test(t) ? "Tiêu ngữ" : /^s*(THÁNG|THs?d)/i.test(t) ? "Thời gian" : /^s*(BÁO CÁO|THEO DÕI)/i.test(t) ? "Tiêu đề báo cáo" : null;
  const label = (list: typeof all) =>
    list.map((f) => {
      const same = list.filter((x) => x.r === f.r);
      const side = same.length > 1 ? (same.indexOf(f) === 0 ? " (bên trái)" : same.indexOf(f) === same.length - 1 ? " (bên phải)" : " (giữa)") : "";
      return { ...f, label: nameOf(f.text) ?? `Dòng ${f.r}${side}` };
    });
  return { head: label(all.filter((f) => f.zone === "head")), foot: label(all.filter((f) => f.zone === "foot")) };
}

export default function SheetForm({
  model,
  overrides,
  year,
  month,
  readOnly,
  onChange,
  onFocusCell,
  numberFrom = 1,
}: {
  model: SheetModel;
  overrides: Overrides;
  year: number;
  month: number;
  readOnly?: boolean;
  onChange: (key: string, value: string | number) => void;
  onFocusCell: (cell: { r: number; c: number } | null) => void;
  /** số thứ tự của khối đầu tiên (trang có khối "Tiêu đề báo cáo" / "Đầu trang" chuẩn đứng trước thì bắt đầu từ 3) */
  numberFrom?: number;
}) {
  const { head, foot } = useMemo(() => textFields(model, overrides, year, month), [model, overrides, year, month]);
  const field = (f: Field) => (
    <label key={`${f.r},${f.c}`} className="block">
      <span className="text-xs font-semibold text-slate-700">{f.label}</span>
      <textarea
        value={f.text}
        disabled={readOnly}
        onFocus={() => onFocusCell({ r: f.r, c: f.c })}
        onBlur={() => onFocusCell(null)}
        onChange={(e) => onChange(keyOf(f.r, f.c), e.target.value)}
        rows={Math.max(1, Math.ceil(f.text.length / 44), f.text.split("\n").length)}
        spellCheck={false}
        className={`${FIELD} resize-y`}
      />
    </label>
  );
  return (
    <div className="space-y-3" data-testid="sheet-form">
      {head.length > 0 && (
        <Section title={`${numberFrom}. Tiêu đề và đầu trang`} hint="Các dòng chữ phía trên bảng: cơ quan, quốc hiệu, tên biểu, ngày lập. Sửa ở đây thì tờ bên phải đổi theo." tone="blue" icon={Building2}>
          {head.map(field)}
        </Section>
      )}
      {foot.length > 0 && (
        <Section title={`${numberFrom + (head.length ? 1 : 0)}. Cuối trang, người ký`} hint="Các dòng chữ phía dưới bảng: chức danh, người ký, ghi chú." tone="blue" icon={PenLine}>
          {foot.map(field)}
        </Section>
      )}
      {head.length === 0 && foot.length === 0 && <div className="text-xs text-slate-500">Mẫu này không có đầu trang / cuối trang riêng; gõ trực tiếp vào bảng bên phải.</div>}
    </div>
  );
}
