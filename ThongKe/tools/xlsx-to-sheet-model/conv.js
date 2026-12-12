// Chuyển một sheet Excel thành mô hình JSON gọn cho báo cáo "bảng tính" (SheetReportPage).
const ExcelJS = require("/app/node_modules/exceljs");
const fs = require("fs");
const CONFIG = JSON.parse(fs.readFileSync("/sp/conv-config.json", "utf8"));
const argb = (c) => (c && c.argb && c.argb.length === 8 && c.argb !== "FF000000" ? "#" + c.argb.slice(2) : undefined);
const hasRef = (f) => /(\$?[A-Z]{1,3}\$?\d+)/.test(f.replace(/"[^"]*"/g, ""));
const colName = (n) => { let s = ""; for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s; return s; };
(async () => {
  const books = {};
  for (const cfg of CONFIG) {
    const wb = (books[cfg.file] ??= await new ExcelJS.Workbook().xlsx.readFile(`/sp/${cfg.file}`).then(() => null).catch(() => null)) || (books[cfg.file] = await (async () => { const w = new ExcelJS.Workbook(); await w.xlsx.readFile(`/sp/${cfg.file}`); return w; })());
    const ws = wb.worksheets.find((w) => w.name === cfg.sheet) || wb.worksheets[cfg.index];
    if (!ws) throw new Error("no sheet " + cfg.sheet);
    const maxRow = cfg.maxRow || ws.dimensions.model.bottom, maxCol = cfg.maxCol || ws.dimensions.model.right;
    const styles = [], styleIdx = new Map();
    const styleOf = (c, master) => {
      const f = master.font || {}, a = master.alignment || {}, b = master.border || {}, fl = master.fill;
      const o = {};
      if (f.bold) o.b = 1; if (f.italic) o.i = 1; if (f.underline) o.u = 1;
      if (f.size && f.size !== 11) o.sz = f.size; const fc = argb(f.color); if (fc) o.fc = fc;
      if (fl && fl.type === "pattern" && fl.pattern === "solid") { const bg = argb(fl.fgColor); if (bg && bg !== "#FFFFFF") o.bg = bg; }
      if (a.horizontal) o.h = a.horizontal === "centerContinuous" ? "center" : a.horizontal; if (a.vertical) o.v = a.vertical; if (a.wrapText) o.w = 1;
      const edge = (s) => (s && s.style ? 1 : 0);
      const bd = (edge(c.border?.top) ? 1 : 0) | (edge(c.border?.right) ? 2 : 0) | (edge(c.border?.bottom) ? 4 : 0) | (edge(c.border?.left) ? 8 : 0);
      if (bd) o.bd = bd;
      if (master.numFmt && master.numFmt !== "General") o.nf = master.numFmt;
      const k = JSON.stringify(o);
      if (k === "{}") return 0;
      if (!styleIdx.has(k)) { styles.push(o); styleIdx.set(k, styles.length); }
      return styleIdx.get(k);
    };
    const merges = (ws.model.merges || []).map((m) => { const [a, b] = m.split(":"); const p = (x) => { const mm = /([A-Z]+)(\d+)/.exec(x); let c = 0; for (const ch of mm[1]) c = c * 26 + ch.charCodeAt(0) - 64; return [Number(mm[2]), c]; }; const [r1, c1] = p(a), [r2, c2] = p(b); return [r1, c1, Math.min(r2, maxRow), Math.min(c2, maxCol)]; }).filter(([r1, c1]) => r1 <= maxRow && c1 <= maxCol);
    const cells = [];
    for (let r = 1; r <= maxRow; r++) {
      const row = ws.getRow(r);
      for (let c = 1; c <= maxCol; c++) {
        const cell = row.getCell(c);
        const si = styleOf(cell, cell.isMerged ? cell.master : cell);
        if (!cell.isMerged && cell.alignment?.horizontal === "centerContinuous" && cell.value !== null && cell.value !== "") {
          let k = c + 1;
          while (k <= maxCol && row.getCell(k).alignment?.horizontal === "centerContinuous" && (row.getCell(k).value === null || row.getCell(k).value === "")) k++;
          if (k > c + 1) { merges.push([r, c, r, k - 1]); console.log("centerContinuous", cfg.code, r, c, "->", k - 1); }
        }
        let v = cell.value, kind = null, val = null;
        const data = r >= cfg.dataStart;
        if (cell.isMerged && cell.master !== cell) { if (si) cells.push([r, c, si]); continue; }
        if (v && typeof v === "object" && (v.formula || v.sharedFormula)) {
          let f; try { f = cell.formula; } catch { f = null; }
          if (!f) { kind = "i"; }
          else if (f.includes("!") || !hasRef(f)) kind = "i";
          else { kind = "f"; val = f; }
        } else if (v && typeof v === "object" && v.richText) { kind = "t"; val = v.richText.map((t) => t.text).join(""); }
        else if (v && typeof v === "object" && v.error) kind = null;
        else if (typeof v === "number") { if (data) kind = c === 1 ? "n" : "i"; else kind = c === 1 ? "n" : null; val = v; }
        else if (typeof v === "string" && v.trim() !== "") { kind = data && !cfg.keepAllText && !(cfg.keepTextCols || [1]).includes(c) ? null : "t"; val = v; }
        else if (v instanceof Date) kind = null;
        if (kind === "t" || kind === "n" || kind === "f") cells.push([r, c, si, kind, val]);
        else if (kind === "i") cells.push([r, c, si, "i"]);
        else if (si) cells.push([r, c, si]);
      }
    }
    const widths = []; const hiddenCols = [];
    for (let c = 1; c <= maxCol; c++) { const col = ws.getColumn(c); widths.push(Math.round((col.width || 9) * 10) / 10); if (col.hidden) hiddenCols.push(c); }
    const heights = {}, hiddenRows = [];
    for (let r = 1; r <= maxRow; r++) { const row = ws.getRow(r); if (row.height) heights[r] = Math.round(row.height); if (row.hidden) { console.log("hidden row", cfg.code, r, r >= cfg.dataStart ? "(bỏ ẩn)" : ""); if (r < cfg.dataStart) hiddenRows.push(r); } }
    const model = { rows: maxRow, cols: maxCol, dataStart: cfg.dataStart, widths, heights, hiddenCols, hiddenRows, merges, styles, cells, landscape: true };
    fs.writeFileSync(`/p/frontend/src/modules/report/sheet/models/${cfg.code}.json`, JSON.stringify(model));
    console.log(cfg.code, ws.name, maxRow + "x" + maxCol, "cells", cells.length, "styles", styles.length, "inputs", cells.filter((x) => x[3] === "i").length, "formulas", cells.filter((x) => x[3] === "f").length);
  }
})();
