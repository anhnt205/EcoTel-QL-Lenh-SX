import { fmtCross, type CrossTable, type ExcavatorSummaryRow, EXCAVATOR_SUMMARY_HEAD } from "./crossForm";
import { DAILY3A_ATTRS, daily3a } from "./pxvt03";

const TD = "border border-black px-1.5 py-0.5";
const pad = (n: number) => String(n).padStart(2, "0");
const COMPANY = "CÔNG TY CP THAN CAO SƠN-TKV";
export const DAILY3A_SUBTITLE = "(Ban hành kèm theo quy định số          /QĐ-TCS-KT ngày ..... tháng ..... năm .....)";

export const daily3aTitle = (day: string, month: number, year: number, shift: string) =>
  `BÁO CÁO SẢN LƯỢNG NGÀY ${day ? pad(Number(day)) : "....."} THÁNG ${pad(month)} NĂM ${year}${shift ? ` — CA ${shift}` : ""}`;

/** Đầu tờ đúng mẫu 3A: công ty + đơn vị bên trái, số hiệu mẫu bên phải, tiêu đề và dòng ban hành ở giữa. */
export function Daily3aHeading({ unit, formCode, title }: { unit: string; formCode: string; title: string }) {
  return (
    <div>
      <div className="flex items-start justify-between">
        <div className="text-center">
          <div>{COMPANY}</div>
          <div>ĐƠN VỊ: {unit}</div>
        </div>
        <div className="font-bold">{formCode}</div>
      </div>
      <div className="my-3 text-center">
        <div className="text-[16pt] font-bold">{title}</div>
        <div className="whitespace-pre italic">{DAILY3A_SUBTITLE}</div>
      </div>
    </div>
  );
}

export function Daily3aTable({ table, empty }: { table: CrossTable; empty: string }) {
  const m = daily3a(table);
  const scale = (j: number) => table.columns[j].scale;
  const num = (cells: (number | null)[]) => cells.map((v, j) => <td key={j} className={`${TD} text-right tabular-nums`}>{fmtCross(v, scale(j))}</td>);
  const head = `${TD} text-center`;
  return (
    <table className="w-full border-collapse" data-testid="daily3a">
      <thead>
        {DAILY3A_ATTRS.map((label, i) => (
          <tr key={label}>
            <th colSpan={2} className={`${head} min-w-[170px] font-normal`}>{label}</th>
            {m.routes.map((a, j) => <th key={j} className={`${head} min-w-[72px] font-normal`}>{a[i]}</th>)}
            {i === 0 && m.groups.map((g) => <th key={g.name} colSpan={g.span} rowSpan={2} className={head}>{g.name}</th>)}
            {i === 2 && m.totals.map((t, j) => <th key={j} rowSpan={5} className={`${head} min-w-[72px]`}>{t.label}</th>)}
          </tr>
        ))}
        <tr>
          <th colSpan={2} className={`${head} font-normal`}>Số xe</th>
          {table.columns.map((_, j) => <th key={j} className={head} />)}
        </tr>
      </thead>
      <tbody>
        {m.blocks.length === 0 && (
          <tr><td colSpan={2 + table.columns.length} className={`${TD} py-6 text-center italic text-slate-500`}>{empty}</td></tr>
        )}
        {m.blocks.map((b) => [
          ...b.rows.map((r, i) => (
            <tr key={`${b.ca}-${r.label}`}>
              {i === 0 && <td rowSpan={b.rows.length} className={`${TD} w-[70px] text-center align-middle`}>{b.ca}</td>}
              <td className={`${TD} text-center`}>{r.label}</td>
              {num(r.cells)}
            </tr>
          )),
          <tr key={`${b.ca}-sum`} className="bg-slate-50 font-bold">
            <td colSpan={2} className={TD}>{b.sum.label}</td>
            {num(b.sum.cells)}
          </tr>,
        ])}
        {m.day.map((d, i) => (
          <tr key={d.label} className="bg-amber-50 font-bold">
            {i === 0 && <td rowSpan={m.day.length} className={`${TD} text-center align-middle`}>Cộng cả<br />ngày</td>}
            <td className={`${TD} whitespace-nowrap`}>{d.label}</td>
            {num(d.cells)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export async function exportDaily3a(
  table: CrossTable,
  head: { unit: string; formCode: string; title: string },
  note: string,
  signers: string[],
  summary: ExcavatorSummaryRow[],
  file: string,
) {
  const [{ default: Excel }, { saveWorkbook }, { MODERATE_MARGINS }] = await Promise.all([import("exceljs"), import("@/lib/excelBook"), import("@/lib/paperHeading")]);
  const m = daily3a(table);
  const wb = new Excel.Workbook();
  const ws = wb.addWorksheet("Mẫu 3A", { pageSetup: { margins: MODERATE_MARGINS, paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  const n = 2 + table.columns.length;
  const border = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } } as const;
  const text = (r: number, c1: number, c2: number, value: string, bold = false, align: "center" | "left" | "right" = "center", italic = false, size = 12) => {
    if (c2 > c1) ws.mergeCells(r, c1, r, c2);
    const cell = ws.getCell(r, c1);
    cell.value = value;
    cell.font = { name: "Times New Roman", bold, italic, size };
    cell.alignment = { horizontal: align, vertical: "middle", wrapText: align !== "right" };
  };
  const side = Math.min(4, Math.max(2, Math.floor(n / 2)));
  text(1, 1, side, COMPANY);
  text(1, n - side + 1, n, head.formCode, true, "right");
  text(2, 1, side, `ĐƠN VỊ: ${head.unit}`);
  text(3, 1, n, head.title, true, "center", false, 16);
  text(4, 1, n, DAILY3A_SUBTITLE, false, "center", true);

  // bảng: 7 hàng thuộc tính tuyến + hàng "Số xe"
  const top = 6;
  const put = (r: number, c: number, value: string | number | null, rs = 1, cs = 1) => {
    ws.getCell(r, c).value = value;
    if (rs > 1 || cs > 1) ws.mergeCells(r, c, r + rs - 1, c + cs - 1);
  };
  DAILY3A_ATTRS.forEach((label, i) => {
    put(top + i, 1, label, 1, 2);
    m.routes.forEach((a, j) => put(top + i, 3 + j, a[i] ?? ""));
  });
  let c = 3 + m.routes.length;
  for (const g of m.groups) {
    put(top, c, g.name, 2, g.span);
    c += g.span;
  }
  m.totals.forEach((t, j) => put(top + 2, 3 + m.routes.length + j, t.label, 5, 1));
  put(top + 7, 1, "Số xe", 1, 2);
  let r = top + 8;
  const cells = (values: (number | null)[]) => values.forEach((v, j) => put(r, 3 + j, v === null || v === 0 ? null : v));
  const bold: number[] = [];
  for (const b of m.blocks) {
    const from = r;
    for (const row of b.rows) {
      put(r, 2, row.label);
      cells(row.cells);
      r++;
    }
    put(from, 1, b.ca, b.rows.length, 1);
    put(r, 1, b.sum.label, 1, 2);
    cells(b.sum.cells);
    bold.push(r++);
  }
  const dayFrom = r;
  for (const d of m.day) {
    put(r, 2, d.label);
    cells(d.cells);
    bold.push(r++);
  }
  if (m.day.length) put(dayFrom, 1, "Cộng cả ngày", m.day.length, 1);
  for (let row = top; row < r; row++)
    for (let col = 1; col <= n; col++) {
      const cell = ws.getCell(row, col);
      cell.border = border;
      const header = row < top + 8;
      cell.font = { name: "Times New Roman", size: 11, bold: bold.includes(row) || (header && col > 2 + m.routes.length) };
      cell.alignment = { horizontal: header || col <= 2 ? "center" : "right", vertical: "middle", wrapText: true };
      if (!header && col > 2) cell.numFmt = (table.columns[col - 3]?.scale ?? 0) > 0 ? "#,##0.000" : "#,##0";
    }

  r++;
  text(r, 1, n, note, false, "left");
  r += 2;
  text(r, 1, side, signers[0] ?? "", true);
  text(r, n - side + 1, n, signers[1] ?? "", true);
  if (summary.length) {
    r += 6;
    const width = 2 + EXCAVATOR_SUMMARY_HEAD.length;
    const line = (label: string, values: (string | number | null)[], strong: boolean) => {
      text(r, 1, 2, label, strong, "left");
      values.forEach((v, j) => (ws.getCell(r, 3 + j).value = v));
      for (let col = 1; col <= width; col++) {
        const cell = ws.getCell(r, col);
        cell.border = border;
        if (col > 2) {
          cell.font = { name: "Times New Roman", size: 11, bold: strong };
          cell.numFmt = "#,##0";
          cell.alignment = { wrapText: true, horizontal: "right" };
        }
      }
      r++;
    };
    line("Tổng hợp theo máy xúc", [...EXCAVATOR_SUMMARY_HEAD], true);
    for (const s of summary) line(s.label, s.cells.map((v) => v || null), s.total);
  }
  ws.getColumn(1).width = 10;
  ws.getColumn(2).width = 18;
  for (let col = 3; col <= n; col++) ws.getColumn(col).width = 11;
  await saveWorkbook(wb, file);
}
