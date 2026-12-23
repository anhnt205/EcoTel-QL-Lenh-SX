import { saveWorkbook } from "@/lib/excelBook";
import { parseDateLoose, parseNumber } from "./entryLogic";
import { LINES, calcLines, signersOf, tonHidden, totalsOf, type Card } from "./theKho";

/** Cột Excel của người ký thứ `i` trong `n` người */
export function signerColumn(i: number, n: number): string {
  if (n === 5) return "ADEGI"[i];
  return "ABCDEFGHI"[n <= 1 ? 0 : Math.round((i * 8) / (n - 1))];
}

/** Tải xuống các tờ thẻ kho: mỗi tờ một sheet, bố cục như thẻ giấy Mẫu 01 (2026-12-20) đã điền số liệu, Tồn là số đã tính. */
export async function exportTheKho(cards: Card[], fileName: string): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const used = new Set<string>();
  for (const card of cards) {
    let name = `Tờ ${card.head.toSo || used.size + 1}${card.head.tenBan.trim() ? ` ${card.head.tenBan.trim()}` : ""}`.replace(/[\\/?*[\]:]/g, "-").slice(0, 28);
    while (used.has(name)) name += "'";
    used.add(name);
    const ws = wb.addWorksheet(name, { pageSetup: { orientation: "portrait", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 1 } });
    [6, 12, 13, 13, 34, 13, 13, 13, 16].forEach((w, i) => (ws.getColumn(i + 1).width = w));
    const h = card.head;
    const set = (addr: string, value: string, o: { bold?: boolean; size?: number; center?: boolean; italic?: boolean } = {}) => {
      const c = ws.getCell(addr);
      c.value = value;
      c.font = { name: "Times New Roman", size: o.size ?? 12, bold: o.bold, italic: o.italic };
      c.alignment = { horizontal: o.center ? "center" : "left", vertical: "middle", wrapText: false };
    };
    ws.mergeCells("A1:I1");
    set("A1", "(Ban hành kèm theo quy định số  11384/QĐ-TCS-KT ngày 29 tháng 12 năm 2021)", { italic: true, size: 11, center: true });
    set("A2", "CÔNG TY CỔ PHẦN THAN CAO SƠN - TKV", { bold: true });
    ws.mergeCells("F2:I2");
    set("F2", "MẪU 25A-STTT-KT", { bold: true, center: true });
    set("A3", `ĐƠN VỊ: ${h.donVi}`, { bold: true });
    ws.mergeCells("F3:I3");
    set("F3", "( Ban hành theo thông tư số: 99/2025/TT-BTC", { center: true, size: 11 });
    ws.mergeCells("F4:I4");
    set("F4", "ngày 27/10/2025 của Bộ tài chính )", { center: true, size: 11 });
    ws.mergeCells("A6:I6");
    set("A6", "THẺ KHO THAN", { bold: true, size: 20, center: true });
    ws.getRow(6).height = 30;
    const info: string[] = [
      `Ngày lập thẻ: ${h.ngayLap}`,
      `Tờ số: ${h.toSo}`,
      `Tên, nhãn hiệu quy cách (Chủng loại): ${h.chungLoai}`,
      `Đơn vị tính: ${h.dvt}`,
      `Kho than: ${h.khoThan}`,
      `Độ tro (AK): ${h.doTro}`,
      `NGƯỜI LẬP THẺ (ghi rõ họ tên): ${h.nguoiLap}`,
    ];
    info.forEach((t, i) => {
      ws.mergeCells(`A${7 + i}:I${7 + i}`);
      set(`A${7 + i}`, t, { bold: i === info.length - 1 });
    });
    // bảng
    const top = 15;
    const border = { top: { style: "thin" as const }, left: { style: "thin" as const }, bottom: { style: "thin" as const }, right: { style: "thin" as const } };
    const head = (addr: string, t: string) => {
      const c = ws.getCell(addr);
      if (t) c.value = t; // ô phụ của vùng gộp: chỉ kẻ khung, không gán giá trị (sẽ ghi đè ô chính)
      c.font = { name: "Times New Roman", size: 12, bold: true };
      c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      c.border = border;
    };
    for (const [a, b, t] of [["A", "A", "SỐ TT"], ["B", "B", "Ngày tháng nhập/xuất"], ["E", "E", "NỘI DUNG - DIỄN GIẢI"], ["I", "I", "Ký xác nhận của kế toán"]] as const) {
      ws.mergeCells(`${a}${top}:${b}${top + 1}`);
      head(`${a}${top}`, t);
      head(`${a}${top + 1}`, "");
    }
    ws.mergeCells(`C${top}:D${top}`);
    head(`C${top}`, "Số hiệu chứng từ");
    head(`D${top}`, "");
    ws.mergeCells(`F${top}:H${top}`);
    head(`F${top}`, "Số lượng");
    head(`G${top}`, "");
    head(`H${top}`, "");
    [["C", "Nhập"], ["D", "Xuất"], ["F", "Nhập"], ["G", "Xuất"], ["H", "Tồn"]].forEach(([c, t]) => head(`${c}${top + 1}`, t));
    ws.getRow(top).height = 24;
    "ABCDEFGHI".split("").forEach((c, i) => {
      const cell = ws.getCell(`${c}${top + 2}`);
      cell.value = "ABCDEFGHI"[i];
      cell.alignment = { horizontal: "center" };
      cell.border = border;
    });
    const calc = calcLines(card.lines);
    const hidden = tonHidden(card.lines);
    const totals = totalsOf(card.lines, calc);
    const first = top + 3;
    for (let i = 0; i < LINES; i++) {
      const l = card.lines[i];
      const r = first + i;
      const date = parseDateLoose(l.ngay);
      const vals: (string | number | Date | null)[] = [
        i + 1,
        date ? new Date(`${date}T00:00:00Z`) : null,
        l.ctNhap.trim() || null,
        l.ctXuat.trim() || null,
        l.noiDung.trim() || null,
        parseNumber(l.nhap),
        parseNumber(l.xuat),
        l.ton.trim() || !hidden[i] ? calc[i].ton : null,
        l.ky.trim() || null,
      ];
      vals.forEach((v, c) => {
        const cell = ws.getCell(r, c + 1);
        cell.value = v;
        cell.border = border;
        cell.font = { name: "Times New Roman", size: 12 };
        if (c === 1) cell.numFmt = "dd/mm/yyyy";
        if (c >= 5 && c <= 7) cell.numFmt = "#,##0.###";
        cell.alignment = { horizontal: c === 0 ? "center" : c >= 5 && c <= 7 ? "right" : "left", vertical: "middle" };
      });
    }
    const sum = first + LINES;
    ws.mergeCells(`A${sum}:E${sum}`);
    set(`A${sum}`, "CỘNG", { bold: true, center: true });
    [[6, totals.nhap], [7, totals.xuat], [8, totals.tonCuoi]].forEach(([c, v]) => {
      const cell = ws.getCell(sum, c as number);
      cell.value = v as number | null;
      cell.numFmt = "#,##0.###";
      cell.font = { name: "Times New Roman", size: 12, bold: true };
      cell.alignment = { horizontal: "right" };
    });
    for (let c = 1; c <= 9; c++) ws.getCell(sum, c).border = border;
    // chữ ký + ghi chú
    const sig = sum + 2;
    // thành phần ký động (2026-12-23): 5 người như mẫu giữ đúng cột A, D, E, G, I; số người khác → dàn đều A…I
    const signers = signersOf(card);
    signers.forEach((x, i) => {
      const c = signerColumn(i, signers.length);
      set(`${c}${sig}`, x.title, { bold: true });
      set(`${c}${sig + 1}`, "( Ký, ghi họ tên)", { italic: true, size: 11 });
      if (x.name.trim()) set(`${c}${sig + 4}`, x.name.trim(), { bold: true });
    });
    set(`A${sig + 5}`, "Ghi chú: In 02 mặt, mặt sau để chữ ký ; Phiếu được đóng dấu của Công ty CP Than Cao Sơn-TKV", { italic: true, size: 11 });
  }
  await saveWorkbook(wb, fileName);
}
